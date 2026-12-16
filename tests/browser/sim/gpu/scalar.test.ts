// Task_60: GPU-Pass `scalar` gegen den f64-Referenzlöser (Aufarbeitung Task_59, 7.9): Lock-Exchange 240 × 16 mit
// T und zwei Skalaren (verschiedene Anfangsfelder, D ≠ α), festes Δt, 40 Teilschritte → w, T, u innerhalb 10⁻⁴
// der Spannen (Druck wie Modus „Genau“: f32-Mehrgitter mit tol 10⁻⁷ und 30+ Iterationen wird auf 240 × 16 instabil,
// Befund Task_60). Menge über viele Schritte < 10⁻⁴ relativ, w ≡ 0 bleibt bitgleich 0, Szene ohne Skalare unverändert.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { flowProblemFromScene } from "../../../../src/sim/flow-scene";
import { GpuConvection } from "../../../../src/sim/gpu/convection";
import { GpuFlowSolver } from "../../../../src/sim/gpu/flow";
import { GpuHeatSolver } from "../../../../src/sim/gpu/heat-solver";
import scalarCode from "../../../../src/sim/gpu/scalar.wgsl?raw";
import { MODES } from "../../../../src/sim/modes";
import { assembleProblem } from "../../../../src/sim/raster/assemble";
import { rasterizeScene } from "../../../../src/sim/raster/raster-cpu";
import { buildCoefficients } from "../../../../src/sim/ref/coefficients";
import { type CoupledState, GRAVITY, stepCoupled } from "../../../../src/sim/ref/convection";
import { buildFlowGeometry, createFlowState } from "../../../../src/sim/ref/flow";
import { LOCK_EXCHANGE, lockExchangeScene } from "../../../../src/validation/lock-exchange";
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

function setup(nx: number, ny: number) {
  const c = LOCK_EXCHANGE;
  const doc = lockExchangeScene(nx, ny);
  const fields = rasterizeScene(doc);
  const a = assembleProblem(doc, fields);
  const fp = flowProblemFromScene(doc, fields);
  if (!fp) throw new Error("keine Strömung");
  const params = { cf: c.rho * c.cp, gBeta: GRAVITY * c.beta, tb: c.tCold };
  // Skalar 1: Markierung der warmen Hälfte (D = 2·10⁻⁵), Skalar 2: glatte Welle (D = 5·10⁻⁵, w_in = 0)
  const n = nx * ny;
  const w1 = new Float64Array(n);
  const w2 = new Float64Array(n);
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      w1[j * nx + i] = i < nx / 2 ? 1 : 0;
      w2[j * nx + i] =
        0.004 * Math.sin((2 * Math.PI * (i + 0.5)) / nx) * Math.cos((Math.PI * (j + 0.5)) / ny);
    }
  return { doc, a, fp, params, w1, w2 };
}

async function gpuRun(
  s: ReturnType<typeof setup>,
  steps: number,
  dt: number,
  scalars: { w: Float64Array; D: number; win: number; buoyancy?: number }[],
  T0?: Float64Array,
) {
  const hs = GpuHeatSolver.create(device, s.a.problem, { tRef: s.a.tRef });
  hs.setTemperature(T0 ?? s.a.T0);
  const fs = GpuFlowSolver.create(device, s.fp);
  fs.setTimeControl({ cfl: 0.5, dtFixed: dt });
  fs.setPressureSolver({
    tol: MODES.accurate.flow.pressureTol,
    iterations: MODES.accurate.flow.pressureIterations,
  });
  const conv = GpuConvection.create(device, hs, fs, s.params);
  conv.setScalars(scalars);
  for (let done = 0; done < steps; done += 200) conv.step(Math.min(200, steps - done));
  const T = await hs.readTemperature();
  const st = await fs.readState();
  const sc = conv.scalars;
  const ws = sc ? await Promise.all(scalars.map((_, k) => sc.read(k))) : [];
  const mass = sc ? ws.map((w) => sc.mass(w)) : [];
  conv.destroy();
  fs.destroy();
  hs.destroy();
  return { T, u: st.u, ws, mass };
}

describe("GPU-Skalar (Task_60)", () => {
  it("Shader kompiliert ohne Fehler", async () => {
    const info = await device.createShaderModule({ code: scalarCode }).getCompilationInfo();
    expect(info.messages.filter((x) => x.type === "error").map((x) => x.message)).toEqual([]);
  });

  it("Lock-Exchange 240 × 16, 40 Teilschritte: w, T, u = f64 innerhalb 10⁻⁴ der Spannen", async () => {
    const s = setup(240, 16);
    const dt = 0.004;
    const coef = buildCoefficients(s.a.problem);
    const geo = buildFlowGeometry(s.fp);
    const st: CoupledState = {
      flow: createFlowState(geo),
      T: Float64Array.from(s.a.T0),
      time: 0,
      steps: 0,
      scalars: [
        { w: s.w1.slice(), D: 2e-5, win: 0 },
        { w: s.w2.slice(), D: 5e-5, win: 0 },
      ],
    };
    for (let k = 0; k < 40; k++) stepCoupled(coef, s.fp, geo, st, dt, s.params, { tol: 1e-10 });
    const g = await gpuRun(s, 40, dt, [
      { w: s.w1, D: 2e-5, win: 0 },
      { w: s.w2, D: 5e-5, win: 0 },
    ]);
    let umax = 0;
    for (const u of st.flow.u) umax = Math.max(umax, Math.abs(u));
    expect(umax).toBeGreaterThan(1e-3);
    const dT = maxAbsDiff(g.T, st.T) / LOCK_EXCHANGE.dT;
    const du = maxAbsDiff(g.u, st.flow.u) / umax;
    const d1 = maxAbsDiff(g.ws[0] as Float64Array, st.scalars?.[0]?.w as Float64Array);
    const d2 = maxAbsDiff(g.ws[1] as Float64Array, st.scalars?.[1]?.w as Float64Array) / 0.008;
    console.log(
      `GPU ↔ f64: T ${dT.toExponential(2)}, u ${du.toExponential(2)}, w₁ ${d1.toExponential(2)}, w₂ ${d2.toExponential(2)}`,
    );
    expect(dT).toBeLessThan(1e-4);
    expect(du).toBeLessThan(1e-4);
    expect(d1).toBeLessThan(1e-4);
    expect(d2).toBeLessThan(1e-4);
  });

  it("Menge über 10⁴ Teilschritte auf 10⁻⁴, w ≡ 0 bleibt bitgleich 0, keine neuen Extrema", async () => {
    const s = setup(240, 16);
    const zero = new Float64Array(240 * 16);
    const g = await gpuRun(s, 10_000, 0.004, [
      { w: s.w1, D: 2e-5, win: 0 },
      { w: zero, D: 2e-5, win: 0 },
    ]);
    let m0 = 0;
    for (const c of s.w1) m0 += c;
    m0 *= (LOCK_EXCHANGE.length / 240) * (LOCK_EXCHANGE.height / 16);
    console.log(`GPU-Menge nach 10⁴ Schritten: rel. ${((g.mass[0] as number) / m0 - 1).toExponential(2)}`);
    expect(Math.abs((g.mass[0] as number) / m0 - 1)).toBeLessThan(1e-4);
    expect((g.ws[1] as Float64Array).every((c) => c === 0)).toBe(true);
    let lo = 0;
    let hi = 0;
    for (const c of g.ws[0] as Float64Array) {
      lo = Math.min(lo, c);
      hi = Math.max(hi, c);
    }
    expect(lo).toBeGreaterThan(-1e-4);
    expect(hi).toBeLessThan(1 + 1e-4);
  }, 300_000);

  it("Skalar wirkt nicht auf T zurück: Temperatur bitgleich wie ohne Skalare", async () => {
    const s = setup(240, 16);
    const a = await gpuRun(s, 30, 0.004, [{ w: s.w1, D: 2e-5, win: 0 }]);
    const hs = GpuHeatSolver.create(device, s.a.problem, { tRef: s.a.tRef });
    hs.setTemperature(s.a.T0);
    const fs = GpuFlowSolver.create(device, s.fp);
    fs.setTimeControl({ cfl: 0.5, dtFixed: 0.004 });
    fs.setPressureSolver({
      tol: MODES.accurate.flow.pressureTol,
      iterations: MODES.accurate.flow.pressureIterations,
    });
    const conv = GpuConvection.create(device, hs, fs, s.params);
    conv.step(30);
    const T = await hs.readTemperature();
    conv.destroy();
    fs.destroy();
    hs.destroy();
    expect(maxAbsDiff(a.T, T)).toBe(0);
  });

  it("Feuchte-Auftrieb (Task_61): nur Δq treibt, GPU = f64 innerhalb 10⁻⁴ der Spannen", async () => {
    const s = setup(240, 16);
    const c = LOCK_EXCHANGE;
    const r = 0.6078 / c.beta; // β_q/β, K je kg/kg
    const T0 = new Float64Array(240 * 16).fill(c.tCold);
    const wq = Float64Array.from(s.w1, (v) => (v * c.dT) / r); // gleicher Antrieb wie ΔT
    const dt = 0.004;
    const coef = buildCoefficients(s.a.problem);
    const geo = buildFlowGeometry(s.fp);
    const st: CoupledState = {
      flow: createFlowState(geo),
      T: T0.slice(),
      time: 0,
      steps: 0,
      scalars: [{ w: wq.slice(), D: 2.4e-5, win: 0, buoyancy: r }],
    };
    for (let k = 0; k < 40; k++) stepCoupled(coef, s.fp, geo, st, dt, s.params, { tol: 1e-10 });
    const g = await gpuRun(s, 40, dt, [{ w: wq, D: 2.4e-5, win: 0, buoyancy: r }], T0);
    let umax = 0;
    for (const u of st.flow.u) umax = Math.max(umax, Math.abs(u));
    expect(umax).toBeGreaterThan(1e-3);
    const du = maxAbsDiff(g.u, st.flow.u) / umax;
    const dq = maxAbsDiff(g.ws[0] as Float64Array, st.scalars?.[0]?.w as Float64Array) / (c.dT / r);
    console.log(`Feuchte-Auftrieb GPU ↔ f64: u ${du.toExponential(2)}, q ${dq.toExponential(2)}`);
    expect(du).toBeLessThan(1e-4);
    expect(dq).toBeLessThan(1e-4);
  });
});
