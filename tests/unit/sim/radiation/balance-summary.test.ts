// Task_16: Strahlungszufuhr zählt in der Energiebilanz-Anzeige zu „zugeführt“ bzw. „abgeführt“.
import { describe, expect, it } from "vitest";
import { summarizeBalance } from "../../../../src/sim/balance";

describe("Bilanz-Zusammenfassung mit Strahlung", () => {
  it("negative Strahlungszufuhr ist Abfuhr, positive Zufuhr", () => {
    const base = { time: 10, steps: 1, stored: 1000, imbalance: 0 };
    const sup = { west: 0, east: 0, south: 0, north: 0, source: 50, fixed: 0, total: 0 };
    const a = summarizeBalance({
      ...base,
      storedChange: 20,
      supplied: { ...sup, radiation: -30, total: 20 },
    });
    expect(a.supplied).toBe(50);
    expect(a.removed).toBe(30);
    const b = summarizeBalance({ ...base, storedChange: 80, supplied: { ...sup, radiation: 30, total: 80 } });
    expect(b.supplied).toBe(80);
  });
});
