// Task_63: Einströmwerte je Seite auf der GPU gegen den f64-Referenzlöser (selbst gegen Randposten, ṁc_pΔT und
// Zustrom-Bilanz geprüft, tests/unit/sim/ref/inflow-channel.test.ts): Kanal mit Einlass 20 °C bei T_b = 0 °C und
// einem Skalar mit Einströmwert je Seite, festes Δt, 40 Teilschritte → T, u, w innerhalb 10⁻⁴ der Spannen;
// Enthalpiestrom des Wärmestromsensors an West- und Ostrand mit dem Wert der jeweiligen Seite.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { SceneDocument } from "../../../../src/core/scene/types";
import { flowProblemFromScene } from "../../../../src/sim/flow-scene";
import { GpuConvection } from "../../../../src/sim/gpu/convection";
import { GpuFlowSolver } from "../../../../src/sim/gpu/flow";
import { GpuHeatSolver } from "../../../../src/sim/gpu/heat-solver";
import { GpuSensorProbe } from "../../../../src/sim/gpu/sensor-probe";
import { inflowTemperature } from "../../../../src/sim/inflow";
import { MODES } from "../../../../src/sim/modes";
import { assembleProblem } from "../../../../src/sim/raster/assemble";
import { rasterizeScene } from "../../../../src/sim/raster/raster-cpu";
import { buildCoefficients } from "../../../../src/sim/ref/coefficients";
import {
  type ConvectionParams,
  type CoupledState,
  GRAVITY,
  stepCoupled,
} from "../../../../src/sim/ref/convection";
import { buildFlowGeometry, createFlowState, uIndex } from "../../../../src/sim/ref/flow";
import { createProblem } from "../../../../src/sim/ref/problem";
import { compileSensors, evaluateSensorsCpu, sensorParts } from "../../../../src/sim/sensors/program";
import { requireDevice } from "../../helpers/gpu";

let device: GPUDevice;
beforeAll(async () => {
  ({ device } = await requireDevice());
});
afterAll(() => device?.destroy());

const maxAbsDiff = (a: ArrayLike<number>, b: ArrayLike<number>) => {
  let m = 0;
  for (let k = 0; k < a.length; k++) m = Math.max(m, Math.abs((a[k] as number) - (b[k] as number)));
  return m;
};

const TB = 273.15;
const TIN = 293.15;
const NX = 64;
const NY = 16;

function channel(): SceneDocument {
  return {
    name: "Kanal",
    domain: { width: 0.4, height: 0.1 },
    grid: { nx: NX, ny: NY },
    initialTemperature: TB,
    background: { material: "air" },
    boundary: {
      west: { type: "adiabatic" },
      east: { type: "adiabatic" },
      south: { type: "adiabatic" },
      north: { type: "adiabatic" },
    },
    materials: {
      air: { name: "Luft", k: 0.0259, rho: 1.2, cp: 1006, phase: "fluid", mu: 1.81e-5, beta: 1 / 293.15 },
    },
    shapes: [],
    flow: {
      boundary: {
        west: { type: "inlet", velocity: 0.05, temperature: TIN },
        east: { type: "outlet" },
        south: { type: "wall" },
        north: { type: "wall" },
      },
    },
  };
}

describe("Einströmwerte je Seite auf der GPU (Task_63)", () => {
  it("Kanal 64 × 16, 40 Teilschritte: T, u, w = f64 innerhalb 10⁻⁴ der Spannen", async () => {
    const doc = channel();
    const fields = rasterizeScene(doc);
    const a = assembleProblem(doc, fields);
    const fp = flowProblemFromScene(doc, fields);
    if (!fp) throw new Error("keine Strömung");
    const tin = inflowTemperature(doc);
    if (!tin) throw new Error("tin fehlt");
    const params: ConvectionParams = { cf: 1.2 * 1006, gBeta: GRAVITY / 293.15, tb: TB, tin };
    const win = { west: 0.002, east: -0.001, south: 0.5, north: 0.5 };
    const n = NX * NY;
    const dt = 0.01;
    const coef = buildCoefficients(a.problem);
    const geo = buildFlowGeometry(fp);
    const st: CoupledState = {
      flow: createFlowState(geo),
      T: Float64Array.from(a.T0),
      time: 0,
      steps: 0,
      scalars: [{ w: new Float64Array(n), D: 2.4e-5, win }],
    };
    for (let k = 0; k < 40; k++) stepCoupled(coef, fp, geo, st, dt, params, { tol: 1e-10 });

    const hs = GpuHeatSolver.create(device, a.problem, { tRef: a.tRef });
    hs.setTemperature(a.T0);
    const fs = GpuFlowSolver.create(device, fp);
    fs.setTimeControl({ cfl: 0.5, dtFixed: dt });
    fs.setPressureSolver({
      tol: MODES.accurate.flow.pressureTol,
      iterations: MODES.accurate.flow.pressureIterations,
    });
    const conv = GpuConvection.create(device, hs, fs, params);
    conv.setScalars([{ w: new Float64Array(n), D: 2.4e-5, win }]);
    conv.step(40);
    const T = await hs.readTemperature();
    const gst = await fs.readState();
    const w = await conv.scalars?.read(0);
    conv.destroy();
    fs.destroy();
    hs.destroy();
    if (!w) throw new Error("kein Skalar");

    let umax = 0;
    for (const u of st.flow.u) umax = Math.max(umax, Math.abs(u));
    const dT = maxAbsDiff(T, st.T) / (TIN - TB);
    const du = maxAbsDiff(gst.u, st.flow.u) / umax;
    const dw = maxAbsDiff(w, st.scalars?.[0]?.w as Float64Array) / win.west;
    console.log(
      `GPU ↔ f64 (Einlass je Seite): T ${dT.toExponential(2)}, u ${du.toExponential(2)}, w ${dw.toExponential(2)}`,
    );
    // der Einlasswert wirkt: Zelle am Einlass deutlich wärmer als T_b
    expect(T[(NY / 2) * NX] as number).toBeGreaterThan(TB + 5);
    expect(dT).toBeLessThan(1e-4);
    expect(du).toBeLessThan(1e-4);
    expect(dw).toBeLessThan(1e-4);
  });

  it("Wärmestromsensor: Enthalpiestrom am West- und Ostrand mit dem Wert der Seite = f64", async () => {
    const nx = 24;
    const ny = 12;
    const L = 0.2;
    const H = 0.03;
    const dx = L / nx;
    const dy = H / ny;
    // Zustrom über West (+x) und Ost (−x), innen beliebig
    const fu = new Float64Array((nx + 1) * ny);
    for (let j = 0; j < ny; j++) {
      fu[uIndex(nx, 0, j)] = 0.01 * dy * (1 + j / ny);
      fu[uIndex(nx, nx, j)] = -0.02 * dy;
      for (let i = 1; i < nx; i++) fu[uIndex(nx, i, j)] = 0.005 * dy;
    }
    const fv = new Float64Array(nx * (ny + 1));
    const problem = createProblem({ nx, ny, dx, dy, k: 0.026, rhoCp: 1200 });
    const T = Float64Array.from({ length: nx * ny }, (_, p) => 290 + 3 * Math.sin(0.4 * (p % nx)));
    const prog = compileSensors(
      [
        { kind: "heatFlux", x: 0, y: H / 2, length: H, angle: 0 },
        { kind: "heatFlux", x: L, y: H / 2, length: H, angle: 0 },
      ],
      problem.grid,
    );
    const tRef = 290;
    const tin = { west: 300, east: 280, south: 290, north: 290 };
    const ref = evaluateSensorsCpu(prog, buildCoefficients(problem), T, undefined, {
      advection: { fu, fv, cf: 1200, tin, tRef },
    });
    const r = sensorParts(ref);
    if (!r) throw new Error("Anteile fehlen");
    // Orakel: einströmend ρc_p ΣF (T_Seite − T_ref)
    let Fw = 0;
    let Fe = 0;
    for (let j = 0; j < ny; j++) {
      Fw += fu[uIndex(nx, 0, j)] as number;
      Fe += fu[uIndex(nx, nx, j)] as number;
    }
    expect(r.advection[0]).toBeCloseTo(1200 * Fw * (300 - tRef), 9);
    expect(r.advection[1]).toBeCloseTo(1200 * Fe * (280 - tRef), 9);

    const solver = GpuHeatSolver.create(device, problem, { tRef });
    solver.setTemperature(T);
    const probe = new GpuSensorProbe(device);
    probe.setProgram(prog);
    const data = Float32Array.from([...fu, ...fv]);
    const fl = device.createBuffer({
      size: data.byteLength,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    });
    device.queue.writeBuffer(fl, 0, data);
    const enc = device.createCommandEncoder();
    const ticket = probe.encode(enc, { ...solver.sensorSource(), advection: { fl, cf: 1200, tin } });
    device.queue.submit([enc.finish()]);
    const out = ticket ? await probe.collect(ticket) : null;
    if (!out) throw new Error("kein Ergebnis");
    const g = sensorParts(out);
    if (!g) throw new Error("Anteile fehlen");
    for (let k = 0; k < 2; k++) {
      const scale = Math.abs(r.advection[k] as number);
      expect(Math.abs((g.advection[k] as number) - (r.advection[k] as number))).toBeLessThan(1e-4 * scale);
    }
    probe.destroy();
    solver.destroy();
    fl.destroy();
  });
});
