import { describe, expect, it } from "vitest";
import { erf, erfc } from "./helpers/oracles";

// Tabellenwerte (Abramowitz & Stegun, Tab. 7.1; auf 16 Stellen) prüfen die Test-Hilfe selbst.
describe("Orakel-Hilfe erf/erfc", () => {
  it.each([
    [0.5, 0.5204998778130465],
    [1, 0.8427007929497149],
    [2, 0.9953222650189527],
  ])("erf(%f)", (x, ref) => {
    expect(Math.abs(erf(x) - ref)).toBeLessThan(1e-15);
    expect(Math.abs(erf(-x) + ref)).toBeLessThan(1e-15);
  });

  it("erfc(3) und Stetigkeit bei x = 3", () => {
    expect(Math.abs(erfc(3) / 2.209049699858544e-5 - 1)).toBeLessThan(1e-12);
    expect(Math.abs(erf(3 - 1e-12) - erf(3 + 1e-12))).toBeLessThan(1e-12);
  });
});
