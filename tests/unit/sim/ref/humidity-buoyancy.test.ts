// Task_61: Auftrieb durch Feuchte b = g·[β(T − T_b) + β_q(q − q_b)] (Aufarbeitung Task_59, 3.4 und 7.7). Orakel:
// analytisch b = g·β_q·Δq (Δq = 4,181 g/kg → 0,02492 m/s²); Gleichwertigkeit im Lock-Exchange (D = α, Pr = 1): nur ΔT,
// nur Δq mit β_q·Δq = β·ΔT und je zur Hälfte geben dieselbe Strömung (10⁻¹⁰); warm-trocken gegen kalt-feucht mit
// β·ΔT = −β_q·Δq bleibt in Ruhe (10⁻¹²).
import { describe, expect, it } from "vitest";
import { flowProblemFromScene } from "../../../../src/sim/flow-scene";
import { BETA_Q } from "../../../../src/sim/humidity";
import { assembleProblem } from "../../../../src/sim/raster/assemble";
import { rasterizeScene } from "../../../../src/sim/raster/raster-cpu";
import { buildCoefficients } from "../../../../src/sim/ref/coefficients";
import {
  addBuoyancyForces,
  buoyancyTemperature,
  COUPLED_DT_FACTOR,
  type ConvectionParams,
  type CoupledState,
  coupledTimeStep,
  GRAVITY,
  stepCoupled,
} from "../../../../src/sim/ref/convection";
import { maxStableDt } from "../../../../src/sim/ref/explicit";
import { buildFlowGeometry, createFlowState } from "../../../../src/sim/ref/flow";
import { LOCK_EXCHANGE, lockExchangeScene } from "../../../../src/validation/lock-exchange";

const c = LOCK_EXCHANGE;
const r = BETA_Q / c.beta; // K je kg/kg

/** Läuft mit CFL-Schritten (Δt-Folge aufgezeichnet) bzw. mit der übergebenen Folge `dts` (gleiche Schritte). */
function run(fT: number, fQ: number, steps: number, dts: number[] = []) {
  const nx = 60;
  const ny = 4;
  const doc = lockExchangeScene(nx, ny);
  const fields = rasterizeScene(doc);
  const asm = assembleProblem(doc, fields);
  const coef = buildCoefficients(asm.problem);
  const pr = flowProblemFromScene(doc, fields);
  if (!pr) throw new Error("keine Strömung");
  const geo = buildFlowGeometry(pr);
  // linke Hälfte: T − T_b = fT·ΔT, r·w = fQ·ΔT
  const left = Float64Array.from(asm.T0, (t) => (t > c.tCold + c.dT / 2 ? 1 : 0));
  const T = Float64Array.from(left, (l) => c.tCold + l * fT * c.dT);
  const w = Float64Array.from(left, (l) => (l * fQ * c.dT) / r);
  const st: CoupledState = {
    flow: createFlowState(geo),
    T,
    time: 0,
    steps: 0,
    scalars: [{ w, D: c.k / (c.rho * c.cp), win: 0, buoyancy: r }],
  };
  const params: ConvectionParams = { cf: c.rho * c.cp, gBeta: GRAVITY * c.beta, tb: c.tCold };
  const dtCond = COUPLED_DT_FACTOR * maxStableDt(coef);
  const replay = dts.length > 0;
  for (let k = 0; k < steps; k++) {
    const dt = replay ? (dts[k] as number) : coupledTimeStep(pr, geo, st, params, c.cfl, dtCond);
    if (!replay) dts.push(dt);
    stepCoupled(coef, pr, geo, st, dt, params);
  }
  return st;
}

describe("Auftrieb durch Feuchte", () => {
  it("analytisch: ΔT = 0, Δq = 4,181 g/kg → b = g·β_q·Δq an jedem freien v-Knoten", () => {
    const doc = lockExchangeScene(8, 4);
    const fields = rasterizeScene(doc);
    const pr = flowProblemFromScene(doc, fields);
    if (!pr) throw new Error("keine Strömung");
    const geo = buildFlowGeometry(pr);
    const n = 8 * 4;
    const T = new Float64Array(n).fill(c.tCold);
    const w = new Float64Array(n).fill(4.181e-3);
    const Tb = buoyancyTemperature(T, [{ w, D: 0, win: 0, buoyancy: r }]);
    const fu = new Float64Array((8 + 1) * 4);
    const fv = new Float64Array(8 * (4 + 1));
    addBuoyancyForces(geo, Tb, { cf: 1, gBeta: GRAVITY * c.beta, tb: c.tCold }, fu, fv);
    const inner = fv.filter((_, k) => k >= 8 && k < 8 * 4);
    for (const f of inner) expect(f).toBeCloseTo(GRAVITY * BETA_Q * 4.181e-3, 12);
    expect(GRAVITY * BETA_Q * 4.181e-3).toBeCloseTo(0.02492, 5);
    // ohne Auftriebsanteil der Skalare bleibt T unverändert (dasselbe Feld)
    expect(buoyancyTemperature(T, [{ w, D: 0, win: 0 }])).toBe(T);
    expect(buoyancyTemperature(T)).toBe(T);
  });

  it("Gleichwertigkeit: nur ΔT, nur Δq, je halb → gleiche Geschwindigkeit auf 10⁻¹⁰", () => {
    const steps = 300;
    const dts: number[] = [];
    const a = run(1, 0, steps, dts);
    const b = run(0, 1, steps, dts);
    const h = run(0.5, 0.5, steps, dts);
    let umax = 0;
    let d1 = 0;
    let d2 = 0;
    for (let k = 0; k < a.flow.u.length; k++) {
      umax = Math.max(umax, Math.abs(a.flow.u[k] as number));
      d1 = Math.max(d1, Math.abs((a.flow.u[k] as number) - (b.flow.u[k] as number)));
      d2 = Math.max(d2, Math.abs((a.flow.u[k] as number) - (h.flow.u[k] as number)));
    }
    for (let k = 0; k < a.flow.v.length; k++) {
      d1 = Math.max(d1, Math.abs((a.flow.v[k] as number) - (b.flow.v[k] as number)));
      d2 = Math.max(d2, Math.abs((a.flow.v[k] as number) - (h.flow.v[k] as number)));
    }
    expect(umax).toBeGreaterThan(1e-3);
    expect(d1).toBeLessThan(1e-10);
    expect(d2).toBeLessThan(1e-10);
  });

  it("warm-trocken gegen kalt-feucht mit β·ΔT = −β_q·Δq bleibt in Ruhe (10⁻¹²)", () => {
    const st = run(1, -1, 300);
    let m = 0;
    for (const u of st.flow.u) m = Math.max(m, Math.abs(u));
    for (const v of st.flow.v) m = Math.max(m, Math.abs(v));
    expect(m).toBeLessThan(1e-12);
  });
});
