// Task_61: Wasserbilanz neben der Energiebilanz. Ohne Feuchtequellen ändert sich die gespeicherte Dampfmasse
// M = ρ₀·Σ ε_eff·V·q nur über offene Ränder; Austausch = M − M₀. Orakel: Handrechnung.
import { describe, expect, it } from "vitest";
import { summarizeWater } from "../../../src/sim/balance";

describe("Wasserbilanz", () => {
  it("gespeicherte Dampfmasse, Austausch über offene Ränder, Mittel je Sekunde", () => {
    // 1,2 kg/m³ · 0,5 m²/m Luft · 7,653 g/kg = 4,592 g/m; später 3,9 g/kg
    const w = summarizeWater({ rho: 1.2, stored0: 0.5 * 7.653e-3, stored: 0.5 * 3.9e-3, time: 600 });
    expect(w.mass0).toBeCloseTo(1.2 * 0.5 * 7.653e-3, 15);
    expect(w.mass).toBeCloseTo(1.2 * 0.5 * 3.9e-3, 15);
    expect(w.exchanged).toBeCloseTo(1.2 * 0.5 * (3.9e-3 - 7.653e-3), 15);
    expect(w.rate).toBeCloseTo(w.exchanged / 600, 15);
    expect(summarizeWater({ rho: 1.2, stored0: 1, stored: 1, time: 0 }).rate).toBeNaN();
  });
});
