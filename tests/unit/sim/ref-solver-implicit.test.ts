import { describe, expect, it } from "vitest";
import { buildCoefficients } from "../../../src/sim/ref/coefficients";
import { SingularProblemError, solveSteady, stepImplicit } from "../../../src/sim/ref/implicit";
import { createProblem } from "../../../src/sim/ref/problem";
import { RefHeatSolver } from "../../../src/sim/ref-solver";
import { IMPLICIT_FROM, planTimeStep } from "../../../src/sim/solver";

// Task_11: Rückwärts-Euler und stationär lösen über die Löserschnittstelle (f64). Orakel: die
// Task_04-Funktionen stepImplicit/solveSteady (Jacobi-PCG, gegen analytische Lösungen geprüft) und
// die exakte implizite Bilanz E(Tⁿ⁺¹) − E(Tⁿ) = Δt·P(Tⁿ⁺¹).

function problem() {
  const nx = 12;
  const ny = 8;
  const fixed = new Uint8Array(nx * ny);
  fixed[3 * nx + 4] = 1;
  return createProblem({
    nx,
    ny,
    dx: 1e-3,
    dy: 1e-3,
    k: Float64Array.from({ length: nx * ny }, (_, p) => (p % nx < 6 ? 400 : 0.5)),
    rhoCp: Float64Array.from({ length: nx * ny }, (_, p) => (p % nx < 6 ? 3.4e6 : 1.5e6)),
    q: 1e4,
    fixed,
    fixedT: 350,
    bc: {
      west: { type: "dirichlet", T: 280 },
      east: { type: "robin", h: 25, Tinf: 300 },
      south: { type: "neumann", qIn: 500 },
    },
  });
}

describe("planTimeStep mit implizitem Verfahren", () => {
  it("erzwungen implizit bei jedem Δt; auto implizit erst ab IMPLICIT_FROM·Δt_pos", () => {
    expect(planTimeStep(0.5, 1, "implicit")).toEqual({ dt: 0.5, scheme: "implicit", stages: 1, dtPos: 1 });
    expect(planTimeStep(1e6, 1, "implicit").scheme).toBe("implicit");
    expect(IMPLICIT_FROM).toBeGreaterThan(100);
    expect(planTimeStep(IMPLICIT_FROM, 1).scheme).toBe("rkl2");
    expect(planTimeStep(IMPLICIT_FROM * 1.01, 1).scheme).toBe("implicit");
  });
});

describe("RefHeatSolver implizit und stationär", () => {
  it("implizite Schritte = stepImplicit (Task_04); Bilanz exakt", async () => {
    const pr = problem();
    const c = buildCoefficients(pr);
    const s = new RefHeatSolver(pr, { tRef: 300 });
    s.setLinearTolerance(1e-12);
    const T0 = Float64Array.from({ length: 96 }, (_, p) => 290 + (p % 5));
    s.setTemperature(T0);
    const plan = s.setTimeStep(50, "implicit");
    expect(plan.scheme).toBe("implicit");
    s.step(3);
    let ref = Float64Array.from(T0);
    ref[3 * 12 + 4] = 350;
    for (let n = 0; n < 3; n++) ref = stepImplicit(c, ref, 50, { tol: 1e-13 }).T;
    const T = await s.readTemperature();
    for (let p = 0; p < 96; p++) expect(Math.abs((T[p] as number) - (ref[p] as number))).toBeLessThan(1e-7);
    const e = await s.readEnergy();
    expect(e.time).toBeCloseTo(150, 12);
    const scale =
      Math.abs(e.supplied.west) + Math.abs(e.supplied.east) + Math.abs(e.supplied.south) + e.supplied.source;
    expect(Math.abs(e.imbalance) / scale).toBeLessThan(1e-9);
  });

  it("stationär lösen: Lösung von solveSteady, Zeit und Bilanz zurückgesetzt, Fortschritt gemeldet", async () => {
    const pr = problem();
    const c = buildCoefficients(pr);
    const s = new RefHeatSolver(pr, { tRef: 300 });
    s.setTimeStep(s.dtPos);
    s.step(5);
    const progress: number[] = [];
    const r = await s.solveSteady({ tol: 1e-12, onProgress: (f) => progress.push(f) });
    expect(r.converged).toBe(true);
    expect(r.cancelled).toBe(false);
    expect(r.eta).toBeLessThanOrEqual(1e-12);
    expect(progress.at(-1)).toBe(1);
    const ref = solveSteady(c, { tol: 1e-13 }).T;
    const T = await s.readTemperature();
    for (let p = 0; p < 96; p++) expect(Math.abs((T[p] as number) - (ref[p] as number))).toBeLessThan(1e-7);
    expect(s.time).toBe(0);
    expect(s.stepCount).toBe(0);
    expect((await s.readEnergy()).storedChange).toBe(0);
  });

  it("Abbruch über AbortSignal lässt das Feld unverändert", async () => {
    const pr = problem();
    const s = new RefHeatSolver(pr, { tRef: 300 });
    const before = await s.readTemperature();
    const ac = new AbortController();
    ac.abort();
    const r = await s.solveSteady({ signal: ac.signal });
    expect(r.cancelled).toBe(true);
    expect([...(await s.readTemperature())]).toEqual([...before]);
  });

  it("singuläres stationäres Problem (adiabate Box ohne feste Zellen): SingularProblemError", async () => {
    const s = new RefHeatSolver(createProblem({ nx: 6, ny: 4, dx: 1, dy: 1, k: 1, rhoCp: 1 }));
    await expect(s.solveSteady()).rejects.toThrow(SingularProblemError);
  });
});
