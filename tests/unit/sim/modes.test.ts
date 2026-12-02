import { describe, expect, it } from "vitest";
import { ACCURACY_THRESHOLDS, accuracyVerdict, type BalanceSummary } from "../../../src/sim/balance";
import { MODES, modeConfig } from "../../../src/sim/modes";
import { planTimeStep } from "../../../src/sim/solver";

// Task_11: Genauigkeitsmodi (Aufarbeitung Abschnitt 7) und neue Ampelkriterien.

function balance(rel: number): BalanceSummary {
  return {
    window: 10,
    supplied: 1,
    removed: 0,
    storedChange: 1,
    imbalance: rel,
    suppliedPower: 0.1,
    removedPower: 0,
    storedPower: 0.1,
    errorPower: rel / 10,
    turnover: 1,
    relError: rel,
    floor: 0,
  };
}

describe("Modi Interaktiv/Genau", () => {
  it("Genau: kleinerer Zeitschritt, engere Toleranz, strengere Schwellen", () => {
    const i = modeConfig("interactive");
    const a = modeConfig("accurate");
    expect(i.stepFactor).toBe(27);
    expect(i.linearTol).toBe(1e-5);
    expect(i.thresholds).toEqual(ACCURACY_THRESHOLDS);
    expect(a.stepFactor).toBeLessThan(i.stepFactor);
    expect(a.linearTol).toBe(1e-6);
    expect(a.thresholds.balance.ok).toBeLessThan(i.thresholds.balance.ok);
    expect(a.thresholds.timeStep.ok).toBeLessThan(i.thresholds.timeStep.ok);
    expect(a.thresholds.resolution.ok).toBeGreaterThan(i.thresholds.resolution.ok);
    expect(Object.keys(MODES)).toEqual(["interactive", "accurate"]);
  });

  it("RKL2-Stufen je Modus: Interaktiv s = 10, Genau s = 4 (Zeitfehler ∝ τ²)", () => {
    expect(planTimeStep(MODES.interactive.stepFactor, 1).stages).toBe(10);
    expect(planTimeStep(MODES.accurate.stepFactor, 1).stages).toBe(4);
  });

  it("gleiche Eingaben: Genau bewertet strenger", () => {
    const inp = { balance: balance(5e-5), dtRatio: 27, minCells: 15 };
    expect(accuracyVerdict(inp).level).toBe("ok");
    expect(accuracyVerdict({ ...inp, thresholds: MODES.accurate.thresholds }).level).toBe("warn");
  });
});

describe("Ampel: Löser und implizite Zeitschritte", () => {
  it("nicht konvergierter Löser = unzuverlässig", () => {
    const v = accuracyVerdict({ balance: balance(1e-7), dtRatio: 27, minCells: 20, solverFailed: true });
    expect(v.level).toBe("error");
    expect(v.checks.find((c) => c.key === "solver")?.level).toBe("error");
  });

  it("implizit: Zeitschritt-Kriterium = relative Änderung je Schritt statt τ/Δt_pos", () => {
    const base = { balance: balance(1e-7), dtRatio: 1e6, minCells: 20 };
    const ok = accuracyVerdict({ ...base, implicitChange: 0.01 });
    expect(ok.level).toBe("ok");
    expect(ok.checks.find((c) => c.key === "timeStep")).toBeUndefined();
    expect(ok.checks.find((c) => c.key === "implicitStep")?.value).toBe(0.01);
    expect(accuracyVerdict({ ...base, implicitChange: 0.1 }).level).toBe("warn");
    expect(accuracyVerdict({ ...base, implicitChange: 0.5 }).level).toBe("error");
  });

  it("ohne neue Eingaben unverändert (Task_09-Verhalten)", () => {
    const v = accuracyVerdict({ balance: balance(1e-7), dtRatio: 27, minCells: 20 });
    expect(v.checks.map((c) => c.key)).toEqual(["balance", "timeStep", "resolution"]);
  });
});

describe("Strömung je Modus (Task_13)", () => {
  it("Genau: kleinere CFL-Zahl, engere Drucktoleranz, größeres Iterationsbudget", () => {
    const i = modeConfig("interactive").flow;
    const a = modeConfig("accurate").flow;
    // TVD-Grenze der MUSCL-Heun-Advektion: C ≤ ½ (Aufarbeitung Task_13, 3.4)
    expect(i.cfl).toBeLessThanOrEqual(0.5);
    expect(a.cfl).toBeLessThan(i.cfl);
    expect(i.pressureTol).toBe(1e-4);
    expect(a.pressureTol).toBe(1e-5);
    expect(a.pressureIterations).toBeGreaterThan(i.pressureIterations);
    expect(i.maxSubsteps).toBeGreaterThanOrEqual(8);
    expect(i.maxSubsteps).toBeLessThanOrEqual(16);
  });
});
