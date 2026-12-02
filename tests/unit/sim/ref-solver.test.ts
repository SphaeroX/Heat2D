import { describe, expect, it } from "vitest";
import { buildCoefficients } from "../../../src/sim/ref/coefficients";
import { maxStableDt, StabilityError, stepExplicit } from "../../../src/sim/ref/explicit";
import { createProblem } from "../../../src/sim/ref/problem";
import { rkl2MaxDt, stepRkl2 } from "../../../src/sim/ref/rkl2";
import { RefHeatSolver } from "../../../src/sim/ref-solver";
import { planTimeStep } from "../../../src/sim/solver";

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

describe("planTimeStep", () => {
  it("auto: explizit bis Δt_pos, darüber RKL2 mit kleinster stabiler Stufenzahl", () => {
    expect(planTimeStep(0.5, 1)).toEqual({ dt: 0.5, scheme: "explicit", stages: 1, dtPos: 1 });
    expect(planTimeStep(1, 1).scheme).toBe("explicit");
    const p = planTimeStep(27, 1);
    expect(p).toEqual({ dt: 27, scheme: "rkl2", stages: 10, dtPos: 1 });
    expect(planTimeStep(27.01, 1).stages).toBe(11);
  });

  it("erzwungenes Verfahren: explizit über Δt_pos ist ein Fehler, RKL2 auch unter Δt_pos (s ≥ 2)", () => {
    expect(() => planTimeStep(1.5, 1, "explicit")).toThrow(StabilityError);
    expect(planTimeStep(0.5, 1, "rkl2")).toEqual({ dt: 0.5, scheme: "rkl2", stages: 2, dtPos: 1 });
    expect(() => planTimeStep(0, 1)).toThrow(RangeError);
    expect(() => planTimeStep(Number.NaN, 1)).toThrow(RangeError);
  });
});

describe("RefHeatSolver (f64-Implementierung der Löserschnittstelle)", () => {
  it("explizite Schritte = stepExplicit, Zeit und Schrittzahl laufen mit", async () => {
    const pr = problem();
    const c = buildCoefficients(pr);
    const solver = new RefHeatSolver(pr, { tRef: 300 });
    expect(solver.backend).toBe("cpu");
    expect(solver.dtPos).toBe(maxStableDt(c));
    const T0 = Float64Array.from({ length: 96 }, (_, p) => 290 + (p % 7));
    solver.setTemperature(T0);
    const dt = solver.dtPos * 0.9;
    expect(solver.setTimeStep(dt).scheme).toBe("explicit");
    solver.step(5);
    let ref = Float64Array.from(T0);
    ref[3 * 12 + 4] = 350; // feste Zelle wird beim Setzen erzwungen
    for (let n = 0; n < 5; n++) ref = stepExplicit(c, ref, dt);
    expect([...(await solver.readTemperature())]).toEqual([...ref]);
    expect(solver.time).toBeCloseTo(5 * dt, 15);
    expect(solver.stepCount).toBe(5);
  });

  it("RKL2-Schritte = stepRkl2; Energiebericht schließt exakt", async () => {
    const pr = problem();
    const c = buildCoefficients(pr);
    const solver = new RefHeatSolver(pr, { tRef: 300 });
    const T0 = new Float64Array(96).fill(300);
    T0[3 * 12 + 4] = 350;
    solver.setTemperature(T0);
    const plan = solver.setTimeStep(rkl2MaxDt(7, solver.dtPos));
    expect(plan).toMatchObject({ scheme: "rkl2", stages: 7 });
    solver.step(4);
    let ref = Float64Array.from(T0);
    for (let n = 0; n < 4; n++) ref = stepRkl2(c, ref, plan.dt, 7);
    expect([...(await solver.readTemperature())]).toEqual([...ref]);
    const e = await solver.readEnergy();
    expect(e.time).toBeCloseTo(4 * plan.dt, 14);
    const scale = Math.abs(e.supplied.west) + Math.abs(e.supplied.east) + Math.abs(e.supplied.south);
    expect(Math.abs(e.imbalance) / scale).toBeLessThan(1e-12);
    expect(e.supplied.source).toBeGreaterThan(0);
    expect(e.supplied.fixed).toBeGreaterThan(0);
  });

  it("setProblem behält das Feld bei gleichem Gitter, setzt feste Zellen und die Bilanz zurück", async () => {
    const pr = problem();
    const solver = new RefHeatSolver(pr);
    expect(solver.tRef).toBeCloseTo(293.15, 12);
    solver.setTemperature(new Float64Array(96).fill(310));
    const pr2 = problem();
    pr2.fixed[0] = 1;
    pr2.fixedT[0] = 250;
    solver.setProblem(pr2);
    const T = await solver.readTemperature();
    expect(T[0]).toBe(250);
    expect(T[1]).toBe(310);
    expect((await solver.readEnergy()).supplied.total).toBe(0);
    expect(solver.time).toBe(0);
  });

  it("step ohne Zeitschritt ist ein Fehler; falsche Feldlänge auch", () => {
    const solver = new RefHeatSolver(problem());
    expect(() => solver.step(1)).toThrow(/Zeitschritt/);
    expect(() => solver.setTemperature(new Float64Array(3))).toThrow(RangeError);
  });
});
