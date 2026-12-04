// GPU-Kopplung Strömung + Temperatur (Task_14) gegen die f64-Referenz src/sim/ref/convection.ts (selbst gegen
// Erhaltung, TVD, Bilanz und Hydrostatik geprüft) und gegen das Bilanzorakel (geschlossene Box).
// Aufarbeitung docs/research/Task_14-konvektion-kopplung.md, Abschnitt 4 (Orakel 2 und 9).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { fanNodes, GpuConvection } from "../../../../src/sim/gpu/convection";
import convCode from "../../../../src/sim/gpu/convection.wgsl?raw";
import { GpuFlowSolver } from "../../../../src/sim/gpu/flow";
import { GpuHeatSolver } from "../../../../src/sim/gpu/heat-solver";
import { buildCoefficients } from "../../../../src/sim/ref/coefficients";
import { type CoupledState, GRAVITY, stepCoupled } from "../../../../src/sim/ref/convection";
import { maxStableDt } from "../../../../src/sim/ref/explicit";
import {
  buildFlowGeometry,
  createFlowState,
  type FlowSideBc,
  uIndex,
  vIndex,
} from "../../../../src/sim/ref/flow";
import { openFlowProblem } from "../../../../src/sim/ref/flow-analysis";
import { createProblem, type Side } from "../../../../src/sim/ref/problem";
import { requireDevice } from "../../helpers/gpu";

let device: GPUDevice;
beforeAll(async () => {
  ({ device } = await requireDevice());
});
afterAll(() => device?.destroy());

const WALLS: Record<Side, FlowSideBc> = {
  west: { type: "wall" },
  east: { type: "wall" },
  south: { type: "wall" },
  north: { type: "wall" },
};

/** Box mit festem heißem Block, Quelle und Robin-Rand (wie der f64-Test). */
function box(nx: number, ny: number, bc: Record<Side, FlowSideBc>) {
  const dx = 0.01;
  const n = nx * ny;
  const fixed = new Uint8Array(n);
  const fixedT = new Float64Array(n);
  for (let j = 3; j < 6; j++)
    for (let i = 4; i < 7; i++) {
      fixed[j * nx + i] = 1;
      fixedT[j * nx + i] = 330;
    }
  const q = new Float64Array(n);
  q[(ny - 4) * nx + nx - 5] = 2e4;
  const heat = createProblem({
    nx,
    ny,
    dx,
    dy: dx,
    k: new Float64Array(n).fill(0.026),
    rhoCp: new Float64Array(n).fill(1200),
    q,
    fixed,
    fixedT,
    bc: { west: { type: "robin", h: 10, Tinf: 290 } },
  });
  const flow = openFlowProblem({ nx, ny, dx, dy: dx }, 1.2, 1.8e-5, bc);
  for (let j = 3; j < 6; j++)
    for (let i = 4; i < 7; i++) {
      flow.fluid[j * nx + i] = 0;
      flow.thetaU[uIndex(nx, i, j)] = 0;
      flow.thetaU[uIndex(nx, i + 1, j)] = 0;
      flow.thetaV[vIndex(nx, i, j)] = 0;
      flow.thetaV[vIndex(nx, i, j + 1)] = 0;
    }
  const T = new Float64Array(n).fill(293);
  for (let p = 0; p < n; p++) if (fixed[p] === 1) T[p] = 330;
  return { heat, flow, T };
}

const maxAbs = (a: ArrayLike<number>) => {
  let m = 0;
  for (let k = 0; k < a.length; k++) m = Math.max(m, Math.abs(a[k] as number));
  return m;
};
const maxAbsDiff = (a: ArrayLike<number>, b: ArrayLike<number>) => {
  let m = 0;
  for (let k = 0; k < a.length; k++) m = Math.max(m, Math.abs((a[k] as number) - (b[k] as number)));
  return m;
};

describe("GPU-Konvektion", () => {
  it("Shader kompiliert ohne Fehler", async () => {
    const info = await device.createShaderModule({ code: convCode }).getCompilationInfo();
    expect(info.messages.filter((x) => x.type === "error").map((x) => x.message)).toEqual([]);
  });

  it("stimmt mit der f64-Referenz überein (40 Teilschritte, Einlass/Auslass, Auftrieb)", async () => {
    const nx = 24;
    const ny = 16;
    const bc: Record<Side, FlowSideBc> = {
      west: { type: "inlet", velocity: 0.03 },
      east: { type: "outlet" },
      south: { type: "wall" },
      north: { type: "wall" },
    };
    const { heat, flow, T } = box(nx, ny, bc);
    const params = { cf: 1200, gBeta: GRAVITY / 293, tb: 288 };
    const coef = buildCoefficients(heat);
    const dt = 0.5 * Math.min(0.8 * maxStableDt(coef), 0.05);
    // f64
    const geo = buildFlowGeometry(flow);
    const st: CoupledState = { flow: createFlowState(geo), T: T.slice(), time: 0, steps: 0 };
    for (let s = 0; s < 40; s++) stepCoupled(coef, flow, geo, st, dt, params);
    // GPU
    const hs = GpuHeatSolver.create(device, heat, { tRef: 293 });
    hs.setTemperature(T);
    const fs = GpuFlowSolver.create(device, flow);
    fs.setTimeControl({ cfl: 0.5, dtFixed: dt });
    fs.setPressureSolver({ tol: 1e-7, iterations: 30 });
    const conv = GpuConvection.create(device, hs, fs, params);
    conv.step(40);
    const Tg = await hs.readTemperature();
    const ug = await fs.readState();
    const clock = await fs.readClock();
    const span = 330 - 288;
    const umax = Math.max(maxAbs(st.flow.u), maxAbs(st.flow.v));
    const dT = maxAbsDiff(Tg, st.T) / span;
    const du = Math.max(maxAbsDiff(ug.u, st.flow.u), maxAbsDiff(ug.v, st.flow.v)) / umax;
    console.log(
      `GPU↔f64: T ${dT.toExponential(2)}·Spanne, u ${du.toExponential(2)}·U_max (U_max ${umax.toFixed(4)} m/s)`,
    );
    expect(clock.time).toBeCloseTo(40 * dt, 6);
    expect(umax).toBeGreaterThan(0.01);
    expect(dT).toBeLessThan(1e-4);
    expect(du).toBeLessThan(1e-4);
    conv.destroy();
    fs.destroy();
    hs.destroy();
  });

  for (const gravity of [
    { kind: "uniform" as const, x: 1, y: 0 },
    { kind: "radial" as const, x: 0.12, y: 0.3 },
  ])
    it(`Schwerkraft ${gravity.kind} (Task_32): GPU wie f64 (40 Teilschritte, Einlass/Auslass)`, async () => {
      const nx = 24;
      const ny = 16;
      const bc: Record<Side, FlowSideBc> = {
        west: { type: "inlet", velocity: 0.03 },
        east: { type: "outlet" },
        south: { type: "wall" },
        north: { type: "wall" },
      };
      const { heat, flow, T } = box(nx, ny, bc);
      const params = { cf: 1200, gBeta: GRAVITY / 293, tb: 288, gravity };
      const coef = buildCoefficients(heat);
      const dt = 0.5 * Math.min(0.8 * maxStableDt(coef), 0.05);
      const geo = buildFlowGeometry(flow);
      const st: CoupledState = { flow: createFlowState(geo), T: T.slice(), time: 0, steps: 0 };
      for (let s = 0; s < 40; s++) stepCoupled(coef, flow, geo, st, dt, params);
      const hs = GpuHeatSolver.create(device, heat, { tRef: 293 });
      hs.setTemperature(T);
      const fs = GpuFlowSolver.create(device, flow);
      fs.setTimeControl({ cfl: 0.5, dtFixed: dt });
      fs.setPressureSolver({ tol: 1e-7, iterations: 30 });
      const conv = GpuConvection.create(device, hs, fs, params);
      conv.step(40);
      const Tg = await hs.readTemperature();
      const ug = await fs.readState();
      const umax = Math.max(maxAbs(st.flow.u), maxAbs(st.flow.v));
      const dT = maxAbsDiff(Tg, st.T) / (330 - 288);
      const du = Math.max(maxAbsDiff(ug.u, st.flow.u), maxAbsDiff(ug.v, st.flow.v)) / umax;
      console.log(`Schwerkraft ${gravity.kind}: T ${dT.toExponential(2)}, u ${du.toExponential(2)}`);
      expect(umax).toBeGreaterThan(0.01);
      expect(dT).toBeLessThan(1e-4);
      expect(du).toBeLessThan(1e-4);
      conv.destroy();
      fs.destroy();
      hs.destroy();
    });

  it("schließt die Energiebilanz in der geschlossenen Box mit Konvektion (< 1e-5)", async () => {
    const nx = 48;
    const ny = 32;
    const { heat, flow, T } = box(nx, ny, WALLS);
    const params = { cf: 1200, gBeta: GRAVITY / 293, tb: 293 };
    const hs = GpuHeatSolver.create(device, heat, { tRef: 293 });
    hs.setTemperature(T);
    const fs = GpuFlowSolver.create(device, flow);
    fs.setTimeControl({ cfl: 0.5, dtMax: 0.8 * hs.dtPos });
    fs.setPressureSolver({ tol: 1e-5, iterations: 6 });
    const conv = GpuConvection.create(device, hs, fs, params);
    await hs.readEnergy(); // Bezug
    for (let k = 0; k < 20; k++) conv.step(50);
    const e = await hs.readEnergy();
    const turnover =
      Math.abs(e.supplied.west) +
      Math.abs(e.supplied.east) +
      Math.abs(e.supplied.south) +
      Math.abs(e.supplied.north) +
      Math.abs(e.supplied.fixed) +
      Math.abs(e.supplied.source);
    const rel = Math.abs(e.imbalance) / Math.max(turnover, Math.abs(e.storedChange));
    const st = await fs.readState();
    console.log(
      `Bilanz: ${rel.toExponential(2)}, t = ${e.time.toFixed(2)} s, |v|max ${maxAbs(st.v).toFixed(4)} m/s`,
    );
    expect(e.time).toBeGreaterThan(0);
    expect(maxAbs(st.v)).toBeGreaterThan(1e-3);
    expect(rel).toBeLessThan(1e-5);
    conv.destroy();
    fs.destroy();
    hs.destroy();
  });

  it("Ventilator: GPU wie f64, Geschwindigkeit im Ventilatorgebiet nähert sich der Vorgabe", async () => {
    const nx = 32;
    const ny = 20;
    const { heat, flow, T } = box(nx, ny, WALLS);
    const params = { cf: 1200, gBeta: 0, tb: 293 };
    const coef = buildCoefficients(heat);
    const dt = 0.01;
    const fans = fanNodes(flow.grid, [{ x: 0.2, y: 0.15, width: 0.04, length: 0.03, angle: 0, speed: 0.3 }]);
    if (!fans) throw new Error("kein Ventilator");
    const geo = buildFlowGeometry(flow);
    const st: CoupledState = { flow: createFlowState(geo), T: T.slice(), time: 0, steps: 0 };
    for (let s = 0; s < 60; s++) stepCoupled(coef, flow, geo, st, dt, params, { fans });
    const hs = GpuHeatSolver.create(device, heat, { tRef: 293 });
    hs.setTemperature(T);
    const fs = GpuFlowSolver.create(device, flow);
    fs.setTimeControl({ cfl: 0.5, dtFixed: dt });
    // Drucktoleranz 1e-6: 1e-7 liegt im geschlossenen Kasten unter der f32-Grenze des GPU-Drucklösers
    // (Befund Task_14, Roadmap/README „Auffälligkeiten“)
    fs.setPressureSolver({ tol: 1e-6, iterations: 30 });
    const conv = GpuConvection.create(device, hs, fs, params);
    conv.setFans(fans);
    conv.step(60);
    const ug = await fs.readState();
    const umax = Math.max(maxAbs(st.flow.u), maxAbs(st.flow.v));
    const du = Math.max(maxAbsDiff(ug.u, st.flow.u), maxAbsDiff(ug.v, st.flow.v)) / umax;
    // mittleres u in den voll überdeckten Ventilatorknoten
    let sum = 0;
    let n = 0;
    for (let k = 0; k < fans.uWeight.length; k++)
      if ((fans.uWeight[k] as number) === 1) {
        sum += st.flow.u[k] as number;
        n++;
      }
    const uFan = sum / n;
    console.log(
      `Ventilator: GPU↔f64 ${du.toExponential(2)}·U_max, ū im Gebiet ${uFan.toFixed(4)} m/s (Vorgabe 0,3)`,
    );
    expect(n).toBeGreaterThan(4);
    expect(du).toBeLessThan(1e-4);
    expect(uFan).toBeGreaterThan(0.15);
    expect(uFan).toBeLessThan(0.33);
    conv.destroy();
    fs.destroy();
    hs.destroy();
  });
});

describe("GPU-Konvektion: Anfahren aus der Ruhe (Befund Task_17)", () => {
  it("Luftraum mit kaltem Robin-Rand (−13 K), Δt nach CFL ½ und 0,8·Δt_pos: bleibt im Bereich [T∞, T₀]", async () => {
    const nx = 64;
    const ny = 32;
    const dx = 0.039;
    const T0 = 291.15;
    const Tinf = 278.15;
    const heat = createProblem({
      nx,
      ny,
      dx,
      dy: dx,
      k: 0.026,
      rhoCp: 1.2 * 1005,
      bc: { north: { type: "robin", h: 10, Tinf }, west: { type: "robin", h: 10, Tinf } },
    });
    const flow = openFlowProblem({ nx, ny, dx, dy: dx }, 1.2, 1.8e-5, WALLS);
    const hs = GpuHeatSolver.create(device, heat, { tRef: T0 });
    hs.setTemperature(new Float64Array(nx * ny).fill(T0));
    const fs = GpuFlowSolver.create(device, flow);
    fs.setTimeControl({ cfl: 0.5, dtMax: 0.8 * hs.dtPos });
    const conv = GpuConvection.create(device, hs, fs, { cf: 1.2 * 1005, gBeta: GRAVITY / T0, tb: T0 });
    conv.step(1500);
    const T = await hs.readTemperature();
    const clock = await fs.readClock();
    let lo = Number.POSITIVE_INFINITY;
    let hi = Number.NEGATIVE_INFINITY;
    for (const v of T) {
      lo = Math.min(lo, v);
      hi = Math.max(hi, v);
    }
    expect(clock.failed).toBe(false);
    expect(lo).toBeGreaterThan(Tinf - 1e-3);
    expect(hi).toBeLessThan(T0 + 1e-3);
    expect(clock.time).toBeGreaterThan(60);
    conv.destroy();
    fs.destroy();
    hs.destroy();
  });
});
