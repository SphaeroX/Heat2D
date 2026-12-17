// Task_70, Punkt 6 (Experiment, Standard aus): Flächengewichte des V-Zyklus in f16 (`shader-f16`), Residuum, A p und
// Abbruch in f32. Prüft gegen die f64-Referenz (src/sim/ref/multigrid.ts): Lösung auf Toleranz (Rückwärtsfehler in f64
// nachgerechnet) bei Leitwertsprüngen über 4 Dekaden und Kontrast Kupfer/Luft 1,5·10⁴ stationär, Iterationszahl
// höchstens eine mehr als mit f32-Gewichten. Ohne Feature: Option wirkungslos (f32-Weg).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { detectWebGpu } from "../../../../src/sim/gpu/detect";
import { GpuHeatSolver } from "../../../../src/sim/gpu/heat-solver";
import { f16WeightsVariant, GpuMultigrid } from "../../../../src/sim/gpu/multigrid";
import multigridCode from "../../../../src/sim/gpu/multigrid.wgsl?raw";
import {
  applyLevel,
  levelDiagonal,
  type MgLevel,
  MultigridPreconditioner,
} from "../../../../src/sim/ref/multigrid";
import { createProblem } from "../../../../src/sim/ref/problem";
import { RefHeatSolver } from "../../../../src/sim/ref-solver";
import { rng } from "../../helpers/scenarios";

let device: GPUDevice;
let hasF16 = false;
beforeAll(async () => {
  const det = await detectWebGpu(navigator);
  if (det.kind !== "ok") throw new Error(`Kein WebGPU-Adapter: ${det.kind}`);
  hasF16 = det.adapter.features.has("shader-f16");
  device = await det.adapter.requestDevice({ requiredFeatures: hasF16 ? ["shader-f16"] : [] });
});
afterAll(() => device?.destroy());

/** Zufälliger Operator mit Sprüngen über 4 Dekaden (10⁻² … 10²), inaktiven Zellen, Senken am linken Rand. */
function randomLevel(nx: number, ny: number, seed: number): MgLevel {
  const r = rng(seed);
  const n = nx * ny;
  const L: MgLevel = {
    nx,
    ny,
    cap: new Float64Array(n),
    s0: new Float64Array(n),
    wx: new Float64Array(n),
    wy: new Float64Array(n),
    active: new Uint8Array(n),
  };
  for (let p = 0; p < n; p++) L.active[p] = r() < 0.1 ? 0 : 1;
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const p = j * nx + i;
      if (!L.active[p]) continue;
      L.cap[p] = r();
      L.s0[p] = i === 0 ? 1 : r() < 0.02 ? r() : 0;
      if (i < nx - 1 && L.active[p + 1]) L.wx[p] = 10 ** (4 * r() - 2);
      if (j < ny - 1 && L.active[p + nx]) L.wy[p] = 10 ** (4 * r() - 2);
    }
  return L;
}

function upload(mg: GpuMultigrid, L: MgLevel, b: Float64Array): void {
  const ops = new Float32Array(4 * L.nx * L.ny);
  for (let p = 0; p < L.nx * L.ny; p++) {
    ops.set(
      L.active[p]
        ? [L.cap[p] as number, L.s0[p] as number, L.wx[p] as number, L.wy[p] as number]
        : [0, -1, 0, 0],
      4 * p,
    );
  }
  device.queue.writeBuffer(mg.opsBuffer, 0, ops);
  device.queue.writeBuffer(mg.vBuffer, mg.seg.B * 4, Float32Array.from(b));
}

async function readF32(buf: GPUBuffer, offsetFloats: number, count: number): Promise<Float32Array> {
  const st = device.createBuffer({
    size: count * 4,
    usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
  });
  const enc = device.createCommandEncoder();
  enc.copyBufferToBuffer(buf, offsetFloats * 4, st, 0, count * 4);
  device.queue.submit([enc.finish()]);
  await st.mapAsync(GPUMapMode.READ);
  const out = new Float32Array(st.getMappedRange().slice(0));
  st.destroy();
  return out;
}

/** MGPCG auf Toleranz 1e-5; Rückwärtsfehler η in f64 mit dem f64-V-Zyklus nachgerechnet (wie multigrid.test.ts). */
async function solve(L: MgLevel, b: Float64Array, f16Weights: boolean) {
  const { nx, ny } = L;
  const mg = new GpuMultigrid(device, nx, ny, { f16Weights });
  upload(mg, L, b);
  mg.setParams(1, 0, 1e-5);
  const enc = device.createCommandEncoder();
  const pass = enc.beginComputePass();
  mg.encodeRebuild(pass);
  mg.encodeBegin(pass, 1);
  mg.encodeIterations(pass, 1, 80);
  mg.encodeFinish(pass, 1);
  pass.end();
  device.queue.submit([enc.finish()]);
  const st = await mg.readStatus();
  const x64 = Float64Array.from(await readF32(mg.vBuffer, mg.seg.X, nx * ny));
  const active = mg.f16Weights;
  mg.destroy();
  const Ax = new Float64Array(nx * ny);
  applyLevel(L, 0, x64, Ax);
  const r = b.map((v, p) => (L.active[p] ? v - (Ax[p] as number) : 0));
  const pre = new MultigridPreconditioner(L, {}, 0);
  const z = new Float64Array(nx * ny);
  const z0 = new Float64Array(nx * ny);
  pre.apply(r, z);
  pre.apply(b, z0);
  const dot = (u: Float64Array, w: Float64Array) => u.reduce((s, v, i) => s + v * (w[i] as number), 0);
  const rz0 = dot(b, z0);
  const d = levelDiagonal(L, 0);
  const dxx = x64.reduce((s, v, p) => s + (L.active[p] ? (d[p] as number) * v * v : 0), 0);
  return {
    st,
    active,
    eta: Math.sqrt(dot(r, z) / rz0),
    floor: 4 * 2 ** -24 * Math.sqrt(dxx / rz0),
  };
}

describe("Experiment f16-Gewichte im V-Zyklus (Task_70)", () => {
  it("Variante ersetzt alle Stellen und kompiliert (mit Feature)", async () => {
    const code = f16WeightsVariant(multigridCode);
    expect(code.startsWith("enable f16;")).toBe(true);
    expect(code).toContain("array<vec2<f16>>");
    expect(code).toContain("return f32(f16(min(x, 65504.0)));");
    expect(code).toContain("return vec2f(cw[k]);");
    expect(code).toContain("cw[k] = vec2<f16>(");
    expect(code).not.toMatch(/apply_at\(0u, /);
    if (!hasF16) return;
    const info = await device.createShaderModule({ code }).getCompilationInfo();
    const errors = info.messages.filter((m) => m.type === "error").map((m) => `${m.lineNum}: ${m.message}`);
    expect(errors).toEqual([]);
  });

  it("Sprünge 10⁴, inaktive Zellen: konvergiert, η (f64) auf Toleranz, Iterationen ≤ f32 + 1", async () => {
    const nx = 128;
    const ny = 96;
    const L = randomLevel(nx, ny, 3);
    const b = Float64Array.from({ length: nx * ny }, (_, p) => (L.active[p] ? Math.cos(p * 0.11) + 0.3 : 0));
    const ref = await solve(L, b, false);
    const h = await solve(L, b, true);
    expect(h.active).toBe(hasF16);
    console.log(
      `f16-Gewichte (Feature ${hasF16}, aktiv ${h.active}): ${h.st.iterations} Iterationen (f32 ${ref.st.iterations}), η f64 ${h.eta.toExponential(6)} (f32 ${ref.eta.toExponential(6)})`,
    );
    expect(h.st.status).toBe(1);
    expect(h.eta).toBeLessThanOrEqual(Math.max(1e-4, h.floor));
    expect(h.st.iterations).toBeLessThanOrEqual(ref.st.iterations + 1);
  });

  it("Stationär lösen, Kupfer/Luft 1,5·10⁴: gleiche Temperaturen wie f64 (±1 mK), Iterationen ≤ f32 + 1", async () => {
    const nx = 96;
    const ny = 64;
    const n = nx * ny;
    const k = new Float64Array(n);
    const q = new Float64Array(n);
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const p = j * nx + i;
        const cu = i > nx / 4 && i < (3 * nx) / 4 && j > ny / 3 && j < (2 * ny) / 3;
        k[p] = cu ? 385 : 0.026;
        if (Math.hypot(i - nx / 2, j - ny / 2) < 4) q[p] = 5e4;
      }
    const pr = createProblem({
      nx,
      ny,
      dx: 1e-3,
      dy: 1e-3,
      k,
      rhoCp: new Float64Array(n).fill(1.2e3),
      q,
      bc: { west: { type: "dirichlet", T: 290 }, east: { type: "robin", h: 10, Tinf: 280 } },
    });
    const run = async (f16: boolean) => {
      const hs = GpuHeatSolver.create(device, pr, { tRef: 290, multigridF16: f16 });
      const res = await hs.solveSteady({ tol: 1e-6 });
      const T = await hs.readTemperature();
      hs.destroy();
      return { res, T };
    };
    const a = await run(false);
    const h = await run(true);
    const ref = new RefHeatSolver(pr, { tRef: 290 });
    await ref.solveSteady({ tol: 1e-12 });
    const T64 = await ref.readTemperature();
    let err = 0;
    for (let p = 0; p < n; p++) err = Math.max(err, Math.abs((h.T[p] as number) - (T64[p] as number)));
    let err32 = 0;
    for (let p = 0; p < n; p++) err32 = Math.max(err32, Math.abs((a.T[p] as number) - (T64[p] as number)));
    console.log(
      `stationär f16: ${h.res.iterations} Iterationen (f32 ${a.res.iterations}), max |T − T_f64| ${err.toExponential(2)} K (f32 ${err32.toExponential(2)} K)`,
    );
    expect(h.res.converged).toBe(true);
    expect(err).toBeLessThan(1e-3);
    expect(h.res.iterations).toBeLessThanOrEqual(a.res.iterations + 1);
  });
});
