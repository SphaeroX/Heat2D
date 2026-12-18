// Task_83: Anzeigeeinheit der Skalengrenzen im Legenden-Popover. Orakel: Umrechnungen von Hand
// (°C = K − 273,15; °F = (K − 255,372…) · 1,8; % = Anteil · 100; g/kg = kg/kg · 1000; kJ/m³ bzw. MJ/m³ wie die
// Legende), Rundreise Anzeige → SI exakt bis auf Rundung, Eingabe im Sprachformat.
import { describe, expect, it } from "vitest";
import { formatScaleInput, parseScaleInput, scaleDisplay } from "../../../src/ui/scale-display";

describe("Anzeigeeinheit der Skalengrenzen", () => {
  it("Einheit und Umrechnung je Größe", () => {
    const c = scaleDisplay("temperature", "°C", { min: 290, max: 350 });
    expect(c.unit).toBe("°C");
    expect(c.toDisplay(373.15)).toBeCloseTo(100, 12);
    expect(c.fromDisplay(20)).toBeCloseTo(293.15, 12);
    const f = scaleDisplay("dewPoint", "°F", { min: 270, max: 290 });
    expect(f.unit).toBe("°F");
    expect(f.toDisplay(273.15)).toBeCloseTo(32, 9);
    expect(scaleDisplay("temperature", "K", { min: 0, max: 1 }).toDisplay(300)).toBe(300);
    expect(scaleDisplay("speed", "°C", { min: 0, max: 1 }).unit).toBe("m/s");
    expect(scaleDisplay("vorticity", "°C", { min: -1, max: 1 }).unit).toBe("1/s");
    const h = scaleDisplay("humidity", "°C", { min: 0, max: 1 });
    expect([h.unit, h.toDisplay(0.25), h.fromDisplay(80)]).toEqual(["%", 25, 0.8]);
    expect(scaleDisplay("marker", "°C", { min: 0, max: 1 }).unit).toBe("%");
    const x = scaleDisplay("mixingRatio", "°C", { min: 0.003, max: 0.008 });
    expect(x.unit).toBe("g/kg");
    expect(x.toDisplay(0.0075)).toBeCloseTo(7.5, 12);
    expect(x.fromDisplay(12)).toBeCloseTo(0.012, 12);
    const e = scaleDisplay("energy", "°C", { min: -2e5, max: 5e5 });
    expect(e.unit).toBe("kJ/m³");
    expect(e.toDisplay(5e5)).toBeCloseTo(500, 9);
    expect(scaleDisplay("energy", "°C", { min: -2e6, max: 5e6 }).unit).toBe("MJ/m³");
  });

  it("Eingabetext: gerundet auf 6 signifikante Stellen, Sprachformat; Lesen mit Komma oder Punkt", () => {
    expect(formatScaleInput(0.128455892205238, "de")).toBe("0,128456");
    expect(formatScaleInput(-3, "en")).toBe("−3");
    expect(parseScaleInput("0,25", "de")).toBe(0.25);
    expect(parseScaleInput(" 1.5 ", "en")).toBe(1.5);
    expect(parseScaleInput("−2", "de")).toBe(-2);
    expect(parseScaleInput("abc", "de")).toBeNull();
    expect(parseScaleInput("", "de")).toBeNull();
  });
});
