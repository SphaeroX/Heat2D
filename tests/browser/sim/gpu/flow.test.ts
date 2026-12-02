import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GpuFlowSolver } from "../../../../src/sim/gpu/flow";
import flowCode from "../../../../src/sim/gpu/flow.wgsl?raw";
import { rasterizeScene } from "../../../../src/sim/raster/raster-cpu";
import {
  buildFlowGeometry,
  createFlowState,
  type FlowProblem,
  type FlowSideBc,
  maxConvectiveRate,
  NODE,
  project,
  stepFlow,
  uIndex,
} from "../../../../src/sim/ref/flow";
import { divergenceStats, flowProblemFromFields, kineticEnergy } from "../../../../src/sim/ref/flow-analysis";
import type { Side } from "../../../../src/sim/ref/problem";
import { requireDevice } from "../../helpers/gpu";

// GPU-Strömungslöser (Task_13) gegen die f64-Referenz src/sim/ref/flow.ts (selbst gegen Poiseuille,
// Taylor-Green-Ordnung und Projektionsorakel geprüft, tests/unit/sim/ref/flow.test.ts) und gegen
// Erhaltungsorakel (Divergenz, Energieabnahme, NaN-Sperre). Aufarbeitung Task_13, Abschnitt 4.

let device: GPUDevice;
beforeAll(async () => {
  ({ device } = await requireDevice());
});
afterAll(() => device?.destroy());

const MAT = {
  air: { name: "Luft", k: 0.026, rho: 1.2, cp: 1005, phase: "fluid" as const },
  steel: { name: "Stahl", k: 50, rho: 7850, cp: 490, phase: "solid" as const },
};

function channel(nx: number, ny: number, bc: Record<Side, FlowSideBc>, rotate = 0): FlowProblem {
  const fields = rasterizeScene({
    name: "Kanal",
    domain: { width: 2, height: 0.5 },
    grid: { nx, ny },
    initialTemperature: 293.15,
    background: { material: "air" },
    boundary: {
      west: { type: "adiabatic" },
      east: { type: "adiabatic" },
      south: { type: "adiabatic" },
      north: { type: "adiabatic" },
    },
    materials: MAT,
    shapes: [
      {
        id: "z",
        name: "Zylinder",
        geometry: { kind: "ellipse", width: 0.2, height: 0.2 },
        transform: { x: 0.5, y: 0.23, rotation: 0 },
        material: "steel",
        role: { kind: "none" },
      },
      {
        id: "k",
        name: "Keil",
        geometry: { kind: "rect", width: 0.25, height: 0.08 },
        transform: { x: 1.2, y: 0.32, rotation: rotate },
        material: "steel",
        role: { kind: "none" },
      },
    ],
  });
  return flowProblemFromFields(fields, 1, 0.01, bc);
}

const OPEN: Record<Side, FlowSideBc> = {
  west: { type: "inlet", velocity: 1, profile: "parabolic" },
  east: { type: "outlet" },
  south: { type: "wall" },
  north: { type: "wall" },
};

const maxAbsDiff = (a: ArrayLike<number>, b: ArrayLike<number>) => {
  let m = 0;
  for (let k = 0; k < a.length; k++) m = Math.max(m, Math.abs((a[k] as number) - (b[k] as number)));
  return m;
};

describe("GPU-Strömung", () => {
  it("Shader kompiliert ohne Fehler", async () => {
    const m = device.createShaderModule({ code: flowCode });
    const info = await m.getCompilationInfo();
    expect(info.messages.filter((x) => x.type === "error").map((x) => x.message)).toEqual([]);
  });

  it("stimmt mit der f64-Referenz überein (Kanal mit Zylinder und schrägem Keil, fester Δt)", async () => {
    const pr = channel(96, 24, OPEN, 0.5);
    const geo = buildFlowGeometry(pr);
    const ref = createFlowState(geo);
    const gpu = GpuFlowSolver.create(device, pr);
    const dt = 0.004;
    gpu.setTimeControl({ cfl: 0.5, dtFixed: dt });
    gpu.setPressureSolver({ tol: 1e-7, iterations: 40 });
    const steps = 40;
    for (let k = 0; k < steps; k++) stepFlow(pr, geo, ref, dt);
    gpu.step(steps);
    const g = await gpu.readState();
    const clk = await gpu.readClock();
    expect(clk.steps).toBe(steps);
    expect(clk.time).toBeCloseTo(steps * dt, 6);
    const du = maxAbsDiff(g.u, ref.u);
    const dv = maxAbsDiff(g.v, ref.v);
    console.log(`GPU↔f64 Kanal: max|Δu| ${du.toExponential(2)}, max|Δv| ${dv.toExponential(2)} (U_max 1,5)`);
    expect(Math.max(du, dv)).toBeLessThan(1e-4 * 1.5);
    const d = divergenceStats(geo, g.u, g.v);
    console.log(`GPU Divergenz relativ ${d.maxRel.toExponential(2)}`);
    expect(d.maxRel).toBeLessThan(1e-4);
    for (let k = 0; k < g.u.length; k++) if (geo.uKind[k] === NODE.solid) expect(g.u[k]).toBe(0);
    for (let k = 0; k < g.v.length; k++) if (geo.vKind[k] === NODE.solid) expect(g.v[k]).toBe(0);
    gpu.destroy();
  });

  it("CFL-Zeitschritt entsteht auf der GPU aus dem ganzen Feld", async () => {
    const pr = channel(64, 16, OPEN);
    const gpu = GpuFlowSolver.create(device, pr);
    gpu.setTimeControl({ cfl: 0.4 });
    gpu.step(30);
    const before = await gpu.readState();
    const geo = gpu.geometry;
    const rate = maxConvectiveRate(geo, before.u, before.v);
    gpu.step(1);
    const clk = await gpu.readClock();
    expect(clk.maxRate).toBeCloseTo(rate, 3);
    const nu = pr.mu / pr.rho;
    const dtv = (0.2 * (2 / 64) ** 2) / nu;
    expect(clk.dt).toBeCloseTo(Math.min(0.4 / rate, dtv), 6);
    gpu.destroy();
  });

  it("geschlossene Box: kinetische Energie nimmt in jedem Teilschritt ab", async () => {
    const wall: FlowSideBc = { type: "wall" };
    const pr = channel(64, 16, { west: wall, east: wall, south: wall, north: wall });
    const geo = buildFlowGeometry(pr);
    expect(geo.singular).toBe(true);
    const st = createFlowState(geo);
    for (let j = 0; j < 16; j++)
      for (let i = 0; i <= 64; i++)
        if (geo.uKind[uIndex(64, i, j)] === NODE.free)
          st.u[uIndex(64, i, j)] = Math.sin((Math.PI * i) / 64) * Math.cos((Math.PI * (j + 0.5)) / 16);
    project(pr, geo, st, 1);
    const gpu = GpuFlowSolver.create(device, pr);
    gpu.setTimeControl({ cfl: 0.5 });
    gpu.setPressureSolver({ tol: 1e-5, iterations: 20 });
    gpu.setState(st.u, st.v);
    let e = kineticEnergy(pr, geo, st.u, st.v);
    for (let k = 0; k < 40; k++) {
      gpu.step(1);
      const g = await gpu.readState();
      const e1 = kineticEnergy(pr, geo, g.u, g.v);
      expect(e1).toBeLessThan(e);
      e = e1;
    }
    gpu.destroy();
  });

  it("NaN im Feld sperrt die Simulation (Δt = 0, Status gemeldet)", async () => {
    const pr = channel(32, 8, OPEN);
    const gpu = GpuFlowSolver.create(device, pr);
    const geo = gpu.geometry;
    const u = new Float64Array((33 * 8) as number);
    const v = new Float64Array(32 * 9);
    u[uIndex(32, 20, 7)] = Number.NaN;
    gpu.setState(u, v);
    gpu.step(3);
    const clk = await gpu.readClock();
    expect(clk.failed).toBe(true);
    expect(clk.dt).toBe(0);
    expect(clk.steps).toBe(0);
    expect(geo.singular).toBe(false);
    gpu.destroy();
  });

  it("hohe Einlassgeschwindigkeit: Teilschritte werden kleiner, keine NaN", async () => {
    const fast = { ...OPEN, west: { type: "inlet" as const, velocity: 40 } };
    const pr = channel(128, 32, fast, 0.3);
    const gpu = GpuFlowSolver.create(device, pr);
    gpu.setTimeControl({ cfl: 0.5 });
    gpu.step(400);
    const clk = await gpu.readClock();
    const s = await gpu.readState();
    expect(clk.failed).toBe(false);
    expect([...s.u, ...s.v].every(Number.isFinite)).toBe(true);
    // Δt folgt der CFL-Grenze: bei 40 m/s ≥ 40× kleiner als bei 1 m/s (Teilschritte je Sekunde steigen)
    expect(clk.dt).toBeLessThan(0.5 / (40 / (2 / 128)));
    const slow = GpuFlowSolver.create(device, channel(128, 32, OPEN, 0.3));
    slow.setTimeControl({ cfl: 0.5 });
    slow.step(50);
    const c2 = await slow.readClock();
    console.log(
      `Δt bei 40 m/s ${clk.dt.toExponential(2)} s, bei 1 m/s ${c2.dt.toExponential(2)} s, max|u| ${Math.max(...s.u.map(Math.abs)).toFixed(1)} m/s`,
    );
    expect(c2.dt / clk.dt).toBeGreaterThan(20);
    gpu.destroy();
    slow.destroy();
  });
});
