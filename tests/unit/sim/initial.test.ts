import { describe, expect, it } from "vitest";
import { hotSpotField } from "../../../src/sim/initial";

describe("Anfangsbedingung heißer Fleck", () => {
  it("Feld hat nx·ny Zellen, Hintergrund 0, Fleck mit Übertemperatur", () => {
    const f = hotSpotField(8, 8, { radiusCells: 1, deltaT: 50 });
    expect(f.length).toBe(64);
    expect(f[0]).toBe(0);
    // Mittelpunkt zwischen den Zellen 3 und 4 → 2×2-Kern ist heiß
    expect(f[3 * 8 + 3]).toBe(50);
    expect(f[4 * 8 + 4]).toBe(50);
  });

  it("ist spiegelsymmetrisch in x, y und diagonal", () => {
    const n = 32;
    const f = hotSpotField(n, n, { radiusCells: 5, deltaT: 1 });
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const v = f[j * n + i];
        expect(f[j * n + (n - 1 - i)]).toBe(v);
        expect(f[(n - 1 - j) * n + i]).toBe(v);
        expect(f[i * n + j]).toBe(v);
      }
    }
  });
});
