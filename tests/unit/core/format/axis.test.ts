// Task_83: Achsbeschriftungen der Sensorkurven (Vergleichsansicht) gerundet. Fund des Nutzers: „0,128455892205238“.
// Orakel: von Hand gezählte Nachkommastellen – drei signifikante Stellen des größeren Betrags, mindestens so viele,
// dass sich Anfang und Ende der Achse unterscheiden (eine signifikante Stelle der Spanne).
import { describe, expect, it } from "vitest";
import { axisDecimals, formatAxisRange } from "../../../../src/core/format/number";

describe("Achsenwerte runden", () => {
  it("reproduziert den Fund: 0,128455892205238 … 0,135 → 0,128 … 0,135", () => {
    expect(formatAxisRange(0.128455892205238, 0.1352, "de")).toEqual(["0,128", "0,135"]);
    expect(formatAxisRange(0.128455892205238, 0.1352, "en")).toEqual(["0.128", "0.135"]);
  });

  it("Nachkommastellen aus Betrag und Spanne", () => {
    expect(axisDecimals(0, 250)).toBe(0); // 3 signifikante Stellen von 250
    expect(axisDecimals(12.3456, 18.9)).toBe(1);
    expect(axisDecimals(1000.21, 1000.53)).toBe(1); // Spanne 0,32 → eine Nachkommastelle
    expect(axisDecimals(0.00012, 0.00087)).toBe(6);
    expect(axisDecimals(5, 5)).toBe(2); // ohne Spanne: drei signifikante Stellen
    expect(axisDecimals(0, 0)).toBe(0);
  });

  it("Text: Sprachformat, gleiche Nachkommastellen an beiden Enden, echtes Minus", () => {
    expect(formatAxisRange(-0.5, 2, "de")).toEqual(["−0,50", "2,00"]);
    expect(formatAxisRange(1000.21, 1000.53, "de")).toEqual(["1\u202f000,2", "1\u202f000,5"]);
    expect(formatAxisRange(0, 60, "de")).toEqual(["0,0", "60,0"]);
    expect(formatAxisRange(Number.NaN, 1, "de")[0]).toBe("–");
  });
});
