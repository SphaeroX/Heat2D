// Task_39: Bilanzposten „Partikel“ und „mechanische Arbeit“ in der Zusammenfassung. Orakel: Summen von Hand.
import { describe, expect, it } from "vitest";
import { summarizeBalance } from "../../../src/sim/balance";
import type { EnergyReport } from "../../../src/sim/solver";

describe("Bilanzposten der Partikel", () => {
  it("gehen in Zufuhr und Abfuhr ein und stehen als eigene Felder bereit", () => {
    const r: EnergyReport = {
      time: 2,
      steps: 10,
      stored: 106,
      storedChange: 6,
      supplied: {
        west: 0,
        east: 0,
        south: 0,
        north: 0,
        source: 0,
        fixed: 0,
        radiation: 0,
        particles: 5,
        mechanical: 1,
        total: 6,
      },
      imbalance: 0,
    };
    const b = summarizeBalance(r);
    expect(b.supplied).toBe(6);
    expect(b.particles).toBe(5);
    expect(b.mechanical).toBe(1);
    expect(b.suppliedPower).toBe(3);
  });
});
