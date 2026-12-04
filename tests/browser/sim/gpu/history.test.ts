import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GpuFlowSolver } from "../../../../src/sim/gpu/flow";
import { GpuHeatSolver } from "../../../../src/sim/gpu/heat-solver";
import { GpuHistory, type StateRegion } from "../../../../src/sim/gpu/history";
import { rasterizeScene } from "../../../../src/sim/raster/raster-cpu";
import { flowProblemFromFields } from "../../../../src/sim/ref/flow-analysis";
import { createProblem } from "../../../../src/sim/ref/problem";
import { requireDevice } from "../../helpers/gpu";

// Task_26, Löserebene: Sichern und Zurücksetzen über GPU-Pufferkopien. Orakel ist der ununterbrochene Lauf
// derselben Kernel (Research 8.3): 40 Schritte gegen 17 + Sichern + 9 + Zurücksetzen + 23 – Rohpuffer
// byteweise gleich, Zeit, Schrittzahl und Bilanz gleich; zusätzlich Zurücksetzen in eine Fremdinstanz.

let device: GPUDevice;
beforeAll(async () => {
  ({ device } = await requireDevice());
});
afterAll(() => device?.destroy());

async function raw(regions: readonly StateRegion[]): Promise<Uint8Array> {
  const size = regions.reduce((s, r) => s + r.size, 0);
  const st = device.createBuffer({ size, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
  const enc = device.createCommandEncoder();
  let o = 0;
  for (const r of regions) {
    enc.copyBufferToBuffer(r.buffer, r.offset, st, o, r.size);
    o += r.size;
  }
  device.queue.submit([enc.finish()]);
  await st.mapAsync(GPUMapMode.READ);
  const out = new Uint8Array(st.getMappedRange().slice(0));
  st.unmap();
  st.destroy();
  return out;
}

function heatProblem() {
  const pr = createProblem({ nx: 48, ny: 32, dx: 1e-3, dy: 1e-3, k: 1, rhoCp: 1e6 });
  pr.bc.west = { type: "dirichlet", T: 360 };
  pr.bc.east = { type: "robin", h: 20, Tinf: 290 };
  return pr;
}
const T0 = Float64Array.from({ length: 48 * 32 }, (_, p) => 300 + 10 * Math.sin(p * 0.37));

function makeHeat(dt: number, scheme: "explicit" | "rkl2" | "implicit") {
  const s = GpuHeatSolver.create(device, heatProblem(), { tRef: 300 });
  s.setTemperature(T0);
  s.setTimeStep(dt, scheme);
  return s;
}

describe("GPU-Verlauf, Löserebene", () => {
  for (const [scheme, dt] of [
    ["explicit", 0.2],
    ["rkl2", 4],
    ["implicit", 20],
  ] as const) {
    it(`GpuHeatSolver ${scheme}: Fortsetzung bitgleich, auch in einer Fremdinstanz`, async () => {
      const a = makeHeat(dt, scheme);
      a.step(40);
      const refRaw = await raw(a.stateRegions());
      const refE = await a.readEnergy();
      const b = makeHeat(dt, scheme);
      b.step(17);
      const hist = new GpuHistory(device, b.stateBytes(), 4);
      let enc = device.createCommandEncoder();
      hist.encodeCapture(enc, 0, b.stateRegions());
      device.queue.submit([enc.finish()]);
      const cpu = b.captureCpuState();
      const bal = await b.captureBalance();
      b.step(9);
      enc = device.createCommandEncoder();
      hist.encodeRestore(enc, 0, b.stateRegions());
      device.queue.submit([enc.finish()]);
      b.restoreState(cpu, bal);
      expect(b.time).toBe(17 * (b.plan?.dt as number));
      b.step(23);
      expect(b.stepCount).toBe(40);
      expect(Object.is(b.time, a.time)).toBe(true);
      expect(await raw(b.stateRegions())).toEqual(refRaw);
      const e = await b.readEnergy();
      expect(e.stored).toBe(refE.stored);
      // Zufuhr: f32-Akkumulatoren werden je Diagnose summiert – andere Diagnosezeitpunkte runden anders
      // (Task-Kriterium: Bilanz innerhalb 1e-6·(|E| + |E₀|))
      const e0 = refE.stored - refE.storedChange;
      expect(Math.abs(e.imbalance - refE.imbalance)).toBeLessThanOrEqual(
        1e-6 * (Math.abs(refE.stored) + Math.abs(e0)),
      );

      // Fremdinstanz: gleicher Zustand eingesetzt → gleiche Fortsetzung
      const c = makeHeat(dt, scheme);
      c.step(3);
      enc = device.createCommandEncoder();
      hist.encodeRestore(enc, 0, c.stateRegions());
      device.queue.submit([enc.finish()]);
      c.restoreState(cpu, bal);
      c.step(23);
      expect(await raw(c.stateRegions())).toEqual(refRaw);
      expect(c.stepCount).toBe(40);
      for (const s of [a, b, c]) s.destroy();
      hist.destroy();
    });
  }

  it("GpuFlowSolver (Kanal, CFL-gesteuert): u, v, p und Uhr bitgleich, auch in einer Fremdinstanz", async () => {
    const pr = flowProblemFromFields(
      rasterizeScene({
        name: "Kanal",
        domain: { width: 1, height: 0.25 },
        grid: { nx: 64, ny: 16 },
        initialTemperature: 293.15,
        background: { material: "air" },
        boundary: {
          west: { type: "adiabatic" },
          east: { type: "adiabatic" },
          south: { type: "adiabatic" },
          north: { type: "adiabatic" },
        },
        materials: {
          air: { name: "Luft", k: 0.026, rho: 1.2, cp: 1005, phase: "fluid" },
          steel: { name: "Stahl", k: 50, rho: 7850, cp: 490, phase: "solid" },
        },
        shapes: [
          {
            id: "z",
            name: "Zylinder",
            geometry: { kind: "ellipse", width: 0.08, height: 0.08 },
            transform: { x: 0.3, y: 0.12, rotation: 0 },
            material: "steel",
            role: { kind: "none" },
          },
        ],
      }),
      1,
      0.01,
      {
        west: { type: "inlet", velocity: 1, profile: "parabolic" },
        east: { type: "outlet" },
        south: { type: "wall" },
        north: { type: "wall" },
      },
    );
    const mk = () => {
      const f = GpuFlowSolver.create(device, pr);
      f.setTimeControl({ cfl: 0.5 });
      return f;
    };
    const a = mk();
    a.step(40);
    const refRaw = await raw(a.stateRegions());
    const b = mk();
    b.step(17);
    const hist = new GpuHistory(device, b.stateBytes(), 4);
    let enc = device.createCommandEncoder();
    hist.encodeCapture(enc, 2, b.stateRegions());
    device.queue.submit([enc.finish()]);
    b.step(9);
    enc = device.createCommandEncoder();
    hist.encodeRestore(enc, 2, b.stateRegions());
    device.queue.submit([enc.finish()]);
    b.step(23);
    expect(await raw(b.stateRegions())).toEqual(refRaw);
    const c = mk();
    c.step(5);
    enc = device.createCommandEncoder();
    hist.encodeRestore(enc, 2, c.stateRegions());
    device.queue.submit([enc.finish()]);
    c.step(23);
    expect(await raw(c.stateRegions())).toEqual(refRaw);
    expect((await c.readClock()).steps).toBe(40);
    for (const s of [a, b, c]) s.destroy();
    hist.destroy();
  });

  it("GpuHistory: Plätze nur bei Bedarf, Belegung nie über dem Budget", () => {
    const h = new GpuHistory(device, 1024, 5);
    expect(h.allocatedBytes).toBe(0);
    const src = device.createBuffer({ size: 1024, usage: GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST });
    const enc = device.createCommandEncoder();
    for (const s of [0, 3, 3, 4]) h.encodeCapture(enc, s, [{ buffer: src, offset: 0, size: 1024 }]);
    device.queue.submit([enc.finish()]);
    expect(h.allocatedBytes).toBe(3 * 1024);
    expect(() => h.encodeCapture(device.createCommandEncoder(), 5, [])).toThrow();
    h.destroy();
    src.destroy();
    expect(h.allocatedBytes).toBe(0);
  });
});
