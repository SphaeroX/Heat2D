// Wärmeverlust in die Tiefe (Task_36): Quellterm −h_V (T − T_∞,z) mit h_V = 2 h_z / d je Volumen.
// Orakel (Aufarbeitung docs/research/Task_36-tiefenverlust-randprofile.md):
// - gerade Rippe mit adiabater Spitze: θ/θ_b = cosh(m (L − x)) / cosh(m L), m² = h_V / k (Incropera, Tab. 3.4 B)
// - Abkühlung einer Platte ohne Randverluste: T = T_∞ + (T₀ − T_∞) e^(−h_V t / ρc)
import { describe, expect, it } from "vitest";
import { buildCoefficients } from "../../../../src/sim/ref/coefficients";
import { powerTerms, storedEnergy } from "../../../../src/sim/ref/energy";
import { maxStableDt } from "../../../../src/sim/ref/explicit";
import { isAnchored, solveSteady, stepImplicit } from "../../../../src/sim/ref/implicit";
import { createProblem } from "../../../../src/sim/ref/problem";
import { stepRkl2Balanced } from "../../../../src/sim/ref/rkl2";
import { RefHeatSolver } from "../../../../src/sim/ref-solver";

const K = 200; // W/(m·K)
const L = 0.1; // m
const HV = (2 * 25) / 0.002; // h = 25 W/(m²K), d = 2 mm → 25 000 W/(m³K)
const TB = 100;
const TINF = 20;

function fin(nx: number) {
  return createProblem({
    nx,
    ny: 2,
    dx: L / nx,
    dy: 0.01,
    k: K,
    rhoCp: 2.4e6,
    depthLoss: { hv: HV, Tinf: TINF },
    bc: { west: { type: "dirichlet", T: TB } },
  });
}

function finError(nx: number): number {
  const c = buildCoefficients(fin(nx));
  const { T } = solveSteady(c, { tol: 1e-14 });
  const m = Math.sqrt(HV / K);
  let err = 0;
  for (let i = 0; i < nx; i++) {
    const x = (i + 0.5) * (L / nx);
    const exact = TINF + (TB - TINF) * (Math.cosh(m * (L - x)) / Math.cosh(m * L));
    err = Math.max(err, Math.abs((T[i] as number) - exact));
  }
  return err;
}

describe("Wärmeverlust in die Tiefe – f64", () => {
  it("gerade Rippe stationär gegen cosh-Lösung, Konvergenz 2. Ordnung", () => {
    const e = [20, 40, 80].map(finError);
    expect(e[2]).toBeLessThan(0.05);
    const order1 = Math.log2((e[0] as number) / (e[1] as number));
    const order2 = Math.log2((e[1] as number) / (e[2] as number));
    expect(order1).toBeGreaterThan(1.8);
    expect(order2).toBeGreaterThan(1.8);
  });

  it("Platte kühlt exponentiell ab (RKL2), eigener Bilanzposten, Bilanz < 1e-9", () => {
    const rc = 2.4e6;
    const pr = createProblem({
      nx: 6,
      ny: 5,
      dx: 0.01,
      dy: 0.01,
      k: K,
      rhoCp: rc,
      depthLoss: { hv: HV, Tinf: TINF },
    });
    const c = buildCoefficients(pr);
    let T: Float64Array = new Float64Array(30).fill(80);
    const e0 = storedEnergy(c, T);
    const tau = maxStableDt(c) * 15;
    let t = 0;
    let depth = 0;
    let total = 0;
    for (let n = 0; n < 200; n++) {
      const r = stepRkl2Balanced(c, T, tau, 8);
      T = r.T;
      depth += r.supplied.depth ?? 0;
      total += r.supplied.total;
      t += tau;
    }
    const exact = TINF + (80 - TINF) * Math.exp((-HV * t) / rc);
    for (const v of T) expect(Math.abs(v - exact)).toBeLessThan(1e-4 * (80 - TINF));
    const dE = storedEnergy(c, T) - e0;
    expect(depth).toBeLessThan(0);
    expect(Math.abs(depth - total)).toBeLessThan(1e-12 * Math.abs(depth));
    expect(Math.abs(dE - depth)).toBeLessThan(1e-9 * Math.abs(depth));
  });

  it("implizit für jedes Δt stabil, Tiefenverlust in der Diagonale; Grenze Δt_pos enthält h_V·V", () => {
    const pr = createProblem({
      nx: 4,
      ny: 4,
      dx: 0.01,
      dy: 0.01,
      k: K,
      rhoCp: 1200,
      depthLoss: { hv: HV, Tinf: TINF },
    });
    const c = buildCoefficients(pr);
    expect(c.depth?.A).toBeCloseTo(HV * 1e-4, 12);
    const plain = buildCoefficients(createProblem({ nx: 4, ny: 4, dx: 0.01, dy: 0.01, k: K, rhoCp: 1200 }));
    expect(maxStableDt(c)).toBeLessThan(maxStableDt(plain));
    expect(maxStableDt(c)).toBeLessThanOrEqual(1200 / HV);
    // Rückwärts-Euler mit großem Schritt: monoton gegen T_∞
    let T: Float64Array = new Float64Array(16).fill(80);
    for (let n = 0; n < 3; n++) {
      T = stepImplicit(c, T, 1000, { tol: 1e-13 }).T;
      for (const v of T) {
        expect(v).toBeGreaterThan(TINF);
        expect(v).toBeLessThan(80);
      }
    }
    // Ein Schritt: (C/Δt + h_V V)(T₁ − T₀) = h_V V (T_∞ − T₀)
    const one = stepImplicit(c, new Float64Array(16).fill(80), 1000, { tol: 1e-14 }).T;
    const a = HV * 1e-4;
    const cap = 1200 * 1e-4;
    const want = 80 + (a * (TINF - 80)) / (cap / 1000 + a);
    for (const v of one) expect(v).toBeCloseTo(want, 9);
    // Tiefenverlust verankert das stationäre Problem auch ohne Ränder
    expect(isAnchored(c)).toBe(true);
    const s = solveSteady(c, { tol: 1e-13 }).T;
    for (const v of s) expect(v).toBeCloseTo(TINF, 8);
    expect(powerTerms(c, s).depth).toBeCloseTo(0, 6);
  });

  it("RefHeatSolver meldet den Posten `depth`; ohne Tiefenverlust fehlt er (bitgleich)", async () => {
    const pr = createProblem({
      nx: 5,
      ny: 3,
      dx: 0.01,
      dy: 0.01,
      k: K,
      rhoCp: 2.4e6,
      depthLoss: { hv: HV, Tinf: TINF },
    });
    const s = new RefHeatSolver(pr, { tRef: 20 });
    s.setTemperature(new Float64Array(15).fill(60));
    s.setTimeStep(s.dtPos * 10);
    s.step(5);
    const e = await s.readEnergy();
    expect(e.supplied.depth).toBeLessThan(0);
    expect(Math.abs(e.imbalance)).toBeLessThan(1e-9 * Math.abs(e.supplied.depth as number));
    const plain = new RefHeatSolver(createProblem({ nx: 5, ny: 3, dx: 0.01, dy: 0.01, k: K, rhoCp: 2.4e6 }), {
      tRef: 20,
    });
    plain.setTemperature(new Float64Array(15).fill(60));
    plain.setTimeStep(plain.dtPos * 10);
    plain.step(5);
    expect((await plain.readEnergy()).supplied.depth).toBeUndefined();
  });

  it("Prüfung: h_V ≥ 0 und endlich, T_∞ endlich", () => {
    expect(() =>
      createProblem({ nx: 2, ny: 2, dx: 1, dy: 1, k: 1, rhoCp: 1, depthLoss: { hv: -1, Tinf: 300 } }),
    ).toThrow(/depthLoss/);
    expect(() =>
      createProblem({ nx: 2, ny: 2, dx: 1, dy: 1, k: 1, rhoCp: 1, depthLoss: { hv: 1, Tinf: Number.NaN } }),
    ).toThrow(/depthLoss/);
  });
});

describe("Wärmeverlust in die Tiefe – gekoppelter Schritt (Konvektion, f64)", () => {
  it("eigener Posten `depth`, Bilanz exakt in der geschlossenen Box mit Auftrieb", async () => {
    const { stepCoupled, createFlowStateFor, flowTimeStep } = await coupledHelpers();
    const nx = 12;
    const ny = 10;
    const dx = 0.01;
    const pr = createProblem({
      nx,
      ny,
      dx,
      dy: dx,
      k: 0.026,
      rhoCp: 1200,
      q: Float64Array.from({ length: nx * ny }, (_, p) => (p === 3 * nx + 4 ? 2e4 : 0)),
      depthLoss: { hv: (2 * 5) / 0.05, Tinf: 290 },
    });
    const coef = buildCoefficients(pr);
    const { flowPr, geo, st } = createFlowStateFor(nx, ny, dx, 293);
    const params = { cf: 1200, gBeta: 9.80665 / 293, tb: 293 };
    let worst = 0;
    let depth = 0;
    for (let s = 0; s < 30; s++) {
      const dt = Math.min(flowTimeStep(flowPr, geo, st.flow, 0.5), 0.8 * maxStableDt(coef));
      const e0 = storedEnergy(coef, st.T);
      const r = stepCoupled(coef, flowPr, geo, st, dt, params);
      depth += r.depth ?? 0;
      const dE = storedEnergy(coef, st.T) - e0;
      worst = Math.max(worst, Math.abs(dE - r.supplied) / (Math.abs(r.supplied) + Math.abs(dE)));
    }
    expect(depth).toBeLessThan(0);
    expect(worst).toBeLessThan(1e-10);
  });
});

async function coupledHelpers() {
  const conv = await import("../../../../src/sim/ref/convection");
  const flow = await import("../../../../src/sim/ref/flow");
  const fa = await import("../../../../src/sim/ref/flow-analysis");
  const wall = { type: "wall" as const };
  return {
    stepCoupled: conv.stepCoupled,
    flowTimeStep: flow.flowTimeStep,
    createFlowStateFor(nx: number, ny: number, dx: number, T0: number) {
      const flowPr = fa.openFlowProblem({ nx, ny, dx, dy: dx }, 1.2, 1.8e-5, {
        west: wall,
        east: wall,
        south: wall,
        north: wall,
      });
      const geo = flow.buildFlowGeometry(flowPr);
      const st = {
        flow: flow.createFlowState(geo),
        T: new Float64Array(nx * ny).fill(T0),
        time: 0,
        steps: 0,
      };
      return { flowPr, geo, st };
    },
  };
}
