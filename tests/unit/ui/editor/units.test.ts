import { describe, expect, it } from "vitest";
import { formatInput, parseQuantity, snap, snapStep } from "../../../../src/ui/editor/units";

// Eingaben im Inspector sind Anzeigeeinheiten (mm, °, °C, W/m); intern gilt SI (m, rad, K, W/m).

describe("Einheiten-Eingabe", () => {
  it("„25 mm“ setzt intern 0,025 m", () => {
    expect(parseQuantity("25 mm", "length", "de")).toBeCloseTo(0.025, 15);
    expect(parseQuantity("25 mm", "length", "en")).toBeCloseTo(0.025, 15);
  });

  it("ohne Einheit gilt die Anzeigeeinheit (mm), andere Einheiten werden umgerechnet", () => {
    expect(parseQuantity("25", "length", "de")).toBeCloseTo(0.025, 15);
    expect(parseQuantity("2,5 cm", "length", "de")).toBeCloseTo(0.025, 15);
    expect(parseQuantity("0.025 m", "length", "en")).toBeCloseTo(0.025, 15);
    expect(parseQuantity("−3,5", "length", "de")).toBeCloseTo(-0.0035, 15);
    expect(parseQuantity("1 234,5 mm", "length", "de")).toBeCloseTo(1.2345, 15);
    expect(parseQuantity("1,234.5", "length", "en")).toBeCloseTo(1.2345, 15);
  });

  it("Winkel in Grad (Anzeige) → rad, Temperatur in °C → K, Leistung in W/m", () => {
    expect(parseQuantity("90", "angle", "de")).toBeCloseTo(Math.PI / 2, 15);
    expect(parseQuantity("90 °", "angle", "de")).toBeCloseTo(Math.PI / 2, 15);
    expect(parseQuantity("1 rad", "angle", "en")).toBeCloseTo(1, 15);
    expect(parseQuantity("70", "temperature", "de")).toBeCloseTo(343.15, 12);
    expect(parseQuantity("70 °C", "temperature", "de")).toBeCloseTo(343.15, 12);
    expect(parseQuantity("300 K", "temperature", "de")).toBeCloseTo(300, 12);
    expect(parseQuantity("15,5 W/m", "power", "de")).toBeCloseTo(15.5, 12);
  });

  it("ungültige Eingaben liefern null (Fehlerzustand im Feld)", () => {
    for (const s of ["", "abc", "25 kg", "1e", "2,5,5", "mm"])
      expect(parseQuantity(s, "length", "de"), s).toBeNull();
    expect(parseQuantity("-300 °C", "temperature", "de")).toBeNull(); // unter dem absoluten Nullpunkt
  });

  it("Anzeige: SI → Anzeigeeinheit mit Sprachformat (ohne Einheit, die steht daneben)", () => {
    expect(formatInput(0.025, "length", "de")).toBe("25,0");
    expect(formatInput(0.0125, "length", "en")).toBe("12.5");
    expect(formatInput(Math.PI / 4, "angle", "de")).toBe("45,0");
    expect(formatInput(343.15, "temperature", "de")).toBe("70,0");
    expect(formatInput(15, "power", "en")).toBe("15.0");
  });
});

describe("Fangraster", () => {
  it("Rasterweite 1-2-5 · 10^k, mindestens 8 px auf dem Bildschirm", () => {
    expect(snapStep(2000)).toBeCloseTo(0.005, 15); // 2000 px/m: 5 mm = 10 px
    expect(snapStep(20000)).toBeCloseTo(0.0005, 15); // 0,5 mm = 10 px
    expect(snapStep(1000)).toBeCloseTo(0.01, 15);
    for (const s of [37, 512, 1920, 77777]) {
      const st = snapStep(s);
      expect(st * s).toBeGreaterThanOrEqual(8);
      expect(st * s).toBeLessThan(20.01);
    }
  });

  it("rundet auf das nächste Vielfache ohne Gleitkomma-Rest", () => {
    expect(snap(0.0123, 0.005)).toBe(0.01);
    expect(snap(0.0126, 0.005)).toBe(0.015);
    expect(snap(0.3, 0.1)).toBe(0.3);
    expect(snap(-0.0126, 0.005)).toBe(-0.015);
  });
});
