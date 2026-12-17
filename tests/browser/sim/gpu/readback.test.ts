// Task_66: Rücklesungen der Bildschleife. (1) Wasserbilanz als GPU-Reduktion: Σ ε_eff·V·(w + q_b) aus f32-Teilsummen
// je 512 Zellen auf der GPU und f64-Endsumme gegen die f64-Summe über das gelesene Feld (Orakel `GpuScalars.mass`,
// CPU). Toleranz: Produkt ε·w in f32 (ε auf der GPU als f32 gerundet: 2⁻²⁴, Produkt: 2⁻²⁴) und paarweise Summe über
// 512 Werte (log₂ 512 = 9 Stufen je 2⁻²⁴) → |Δ| ≤ 12·2⁻²⁴·Σ|ε w| V; q_b·V·Σε rechnet die CPU in f64. Zellen ohne Fluid
// (ε = 0, Platzhalter −10³⁰) zählen nicht. (2) Partikel lesen nur u, v in f32 (ohne p, ohne f64-Kopie) und
// (3) `readState` legt bei wiederholtem Lesen keine neuen Staging-Puffer an (fester Ring).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GpuConvection } from "../../../../src/sim/gpu/convection";
import { GpuFlowSolver } from "../../../../src/sim/gpu/flow";
import { GpuHeatSolver } from "../../../../src/sim/gpu/heat-solver";
import { openFlowProblem } from "../../../../src/sim/ref/flow-analysis";
import { createProblem } from "../../../../src/sim/ref/problem";
import { requireDevice } from "../../helpers/gpu";

let device: GPUDevice;
beforeAll(async () => {
  ({ device } = await requireDevice());
});
afterAll(() => device?.destroy());

/** Luftkasten mit Hindernis (ε = 0) und Teilzellen (ε = 0,37), Einlass West, Auftrieb. */
function rig(nx: number, ny: number) {
  const h = 0.5 / nx;
  const pr = openFlowProblem({ nx, ny, dx: h, dy: h }, 1.2, 1.8e-5, {
    west: { type: "inlet", velocity: 0.05 },
    east: { type: "outlet" },
    south: { type: "wall" },
    north: { type: "wall" },
  });
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const p = j * nx + i;
      if (Math.abs(i - nx / 2) < nx / 8 && Math.abs(j - ny / 2) < ny / 6) pr.fluid[p] = 0;
      else if (Math.abs(i - nx / 2) <= nx / 8 + 1 && Math.abs(j - ny / 2) <= ny / 6 + 1) pr.fluid[p] = 0.37;
    }
  for (let j = 0; j < ny; j++)
    for (let i = 0; i <= nx; i++) {
      const a = i > 0 ? (pr.fluid[j * nx + i - 1] as number) : 1;
      const b = i < nx ? (pr.fluid[j * nx + i] as number) : 1;
      pr.thetaU[j * (nx + 1) + i] = Math.min(a, b);
    }
  for (let j = 0; j <= ny; j++)
    for (let i = 0; i < nx; i++) {
      const a = j > 0 ? (pr.fluid[(j - 1) * nx + i] as number) : 1;
      const b = j < ny ? (pr.fluid[j * nx + i] as number) : 1;
      pr.thetaV[j * nx + i] = Math.min(a, b);
    }
  const heat = createProblem({
    nx,
    ny,
    dx: h,
    dy: h,
    k: 0.026,
    rhoCp: 1.2 * 1005,
    bc: { south: { type: "dirichlet", T: 305 }, north: { type: "dirichlet", T: 295 } },
  });
  const hs = GpuHeatSolver.create(device, heat, { tRef: 300 });
  hs.setTemperature(new Float64Array(nx * ny).fill(300));
  hs.setTimeStep(hs.dtPos, "rkl2");
  const fs = GpuFlowSolver.create(device, pr);
  fs.setTimeControl({ cfl: 0.5 });
  fs.setPressureSolver({ tol: 1e-4, iterations: 4 });
  const conv = GpuConvection.create(device, hs, fs, { gBeta: 9.81 / 300, tb: 300, cf: 1.2 * 1005 });
  const w = new Float64Array(nx * ny);
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++)
      w[j * nx + i] = 0.003 * Math.sin((3 * Math.PI * (i + 0.5)) / nx) + (i < nx / 3 ? 0.002 : -0.001);
  conv.setScalars([{ w, D: 2.5e-5, win: 0.001, buoyancy: 0.6 }]);
  return {
    hs,
    fs,
    conv,
    destroy() {
      conv.destroy();
      fs.destroy();
      hs.destroy();
    },
  };
}

function countBuffers(): { n: number; restore(): void } {
  const orig = device.createBuffer.bind(device);
  const c = {
    n: 0,
    restore: () => {
      device.createBuffer = orig;
    },
  };
  device.createBuffer = ((d: GPUBufferDescriptor) => {
    c.n++;
    return orig(d);
  }) as GPUDevice["createBuffer"];
  return c;
}

describe("Rücklesungen der Bildschleife (Task_66)", () => {
  for (const [nx, ny] of [
    [160, 96],
    [513, 257],
  ] as const) {
    it(`Wasserbilanz: GPU-Teilsummen + f64-Endsumme = f64-Summe (${nx} × ${ny})`, async () => {
      const r = rig(nx, ny);
      r.conv.step(20);
      const sc = r.conv.scalars;
      if (!sc) throw new Error("keine Skalare");
      const qb = 0.0071;
      const w = await sc.read(0);
      const ref = sc.mass(Float64Array.from(w, (v) => v + qb));
      // Betragssumme für die Toleranz: Σ ε |w| V (ε aus der Menge eines Einheitsfelds je Zelle)
      const absW = Float64Array.from(w, (v) => (v < -1e29 ? 0 : Math.abs(v)));
      const scale = sc.mass(absW);
      const got = await sc.massGpu(0, qb);
      expect(got).not.toBeNull();
      const tol = 12 * 2 ** -24 * scale;
      expect(Math.abs((got as number) - ref), `Δ ${(got as number) - ref}, tol ${tol}`).toBeLessThanOrEqual(
        tol,
      );
      // Zellen ohne Fluid tragen nicht bei: Menge endlich und nahe Σ ε q_b V
      expect(Number.isFinite(got)).toBe(true);
      // wiederholt: keine neuen Puffer
      const c = countBuffers();
      try {
        for (let k = 0; k < 3; k++) await sc.massGpu(0, qb);
      } finally {
        c.restore();
      }
      expect(c.n).toBe(0);
      r.destroy();
    });
  }

  it("Partikel: u, v in f32 ohne p; wiederholtes Lesen ohne neue Puffer", async () => {
    const r = rig(160, 96);
    r.conv.step(10);
    const st = await r.fs.readState();
    const vel = await r.fs.readVelocity();
    expect(vel.u).toBeInstanceOf(Float32Array);
    expect(vel.v).toBeInstanceOf(Float32Array);
    expect(vel.u.length).toBe(st.u.length);
    expect(vel.v.length).toBe(st.v.length);
    expect(Float64Array.from(vel.u)).toEqual(st.u);
    expect(Float64Array.from(vel.v)).toEqual(st.v);
    expect("p" in vel).toBe(false);
    const c = countBuffers();
    try {
      for (let k = 0; k < 5; k++) {
        r.conv.step(1);
        await r.fs.readVelocity();
      }
      // zwei gleichzeitig unterwegs: Ring reicht
      await Promise.all([r.fs.readVelocity(), r.fs.readVelocity()]);
    } finally {
      c.restore();
    }
    expect(c.n).toBe(0);
    r.destroy();
  });

  it("readState: fester Staging-Ring (keine neuen Puffer bei wiederholtem Lesen)", async () => {
    const r = rig(160, 96);
    r.conv.step(5);
    const a = await r.fs.readState();
    const c = countBuffers();
    let b: Awaited<ReturnType<GpuFlowSolver["readState"]>>;
    try {
      for (let k = 0; k < 3; k++) await r.fs.readState();
      b = await r.fs.readState();
    } finally {
      c.restore();
    }
    expect(c.n).toBe(0);
    expect(b.u).toEqual(a.u);
    expect(b.p).toEqual(a.p);
    r.destroy();
  });
});
