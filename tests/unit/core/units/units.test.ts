import { describe, expect, it } from "vitest";
import {
  DEFAULT_UNIT,
  formatQuantityValue,
  fromUnit,
  parseNumber,
  parseQuantity,
  type QuantityKind,
  toUnit,
  UNITS,
} from "../../../../src/core/units/units";

// Zentrales Einheitenmodul (Task_08): intern SI, Ein-/Ausgabe in Anzeigeeinheiten mit Sprachformat.

const rng = (seed: number) => () => {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
};

describe("Einheiten-Parser", () => {
  it("akzeptiert die Beispiele der Aufgabe in DE- und EN-Schreibweise", () => {
    expect(parseQuantity("0,04 W/(m·K)", "conductivity", "de")).toBeCloseTo(0.04, 15);
    expect(parseQuantity("0.04 W/(m·K)", "conductivity", "en")).toBeCloseTo(0.04, 15);
    expect(parseQuantity("20 °C", "temperature", "de")).toBeCloseTo(293.15, 12);
    expect(parseQuantity("20 °C", "temperature", "en")).toBeCloseTo(293.15, 12);
    expect(parseQuantity("293,15 K", "temperature", "de")).toBe(293.15);
    expect(parseQuantity("293.15 K", "temperature", "en")).toBe(293.15);
    expect(parseQuantity("5 mm", "length", "de")).toBe(0.005);
    expect(parseQuantity("5 mm", "length", "en")).toBe(0.005);
  });

  it("kennt gängige Schreibweisen der Einheiten", () => {
    for (const s of ["0,04 W/(m·K)", "0,04 W/(m*K)", "0,04 W/mK", "0,04 W/(mK)", "0,04 W/m·K", "0,04W/(m K)"])
      expect(parseQuantity(s, "conductivity", "de"), s).toBeCloseTo(0.04, 15);
    expect(parseQuantity("40 mW/(m·K)", "conductivity", "de")).toBeCloseTo(0.04, 15);
    expect(parseQuantity("2 700 kg/m³", "density", "de")).toBe(2700);
    expect(parseQuantity("2,7 g/cm³", "density", "de")).toBeCloseTo(2700, 9);
    expect(parseQuantity("2700 kg/m3", "density", "en")).toBe(2700);
    expect(parseQuantity("0,9 kJ/(kg·K)", "specificHeat", "de")).toBeCloseTo(900, 9);
    expect(parseQuantity("900 J/kgK", "specificHeat", "en")).toBe(900);
    expect(parseQuantity("25 W/(m²·K)", "heatTransferCoefficient", "de")).toBe(25);
    expect(parseQuantity("25 W/m2K", "heatTransferCoefficient", "en")).toBe(25);
    expect(parseQuantity("100 W/m²", "heatFlux", "de")).toBe(100);
    expect(parseQuantity("20 ℃", "temperature", "de")).toBeCloseTo(293.15, 12);
    expect(parseQuantity("1,5 m", "length", "de")).toBe(1.5);
  });

  it("ohne Einheit gilt die gewählte Anzeigeeinheit", () => {
    expect(parseQuantity("20", "temperature", "de")).toBeCloseTo(293.15, 12);
    expect(parseQuantity("300", "temperature", "de", { unit: "K" })).toBe(300);
    expect(parseQuantity("5", "length", "de")).toBe(0.005);
    expect(parseQuantity("2", "length", "de", { unit: "m" })).toBe(2);
  });

  it("lehnt Ungültiges ab: falsche Einheit, Müll, unter 0 K", () => {
    for (const s of ["", "abc", "0,04 kg", "1e", "2,5,5", "W/(m·K)", "0.04 W/(m·K)"])
      expect(parseQuantity(s, "conductivity", "de"), s).toBeNull();
    expect(parseQuantity("−300 °C", "temperature", "de")).toBeNull();
    expect(parseQuantity("0 K", "temperature", "de")).toBeNull();
  });

  it("Zahlen im Sprachformat: Tausendertrenner, echtes Minus", () => {
    expect(parseNumber("1 234,5", "de")).toBe(1234.5);
    expect(parseNumber("1.234,5", "de")).toBe(1234.5);
    expect(parseNumber("1,234.5", "en")).toBe(1234.5);
    expect(parseNumber("−3,5", "de")).toBe(-3.5);
    expect(parseNumber("1,5e-3", "de")).toBe(0.0015);
    expect(parseNumber("12,5", "en")).toBeNull();
  });
});

describe("Leistung und Tiefe (2D-Annahme)", () => {
  it("Leistung in W bei Tiefe 0,5 m entspricht 2·W pro Meter intern", () => {
    expect(parseQuantity("10 W", "power", "de", { depth: 0.5 })).toBe(20);
    expect(parseQuantity("10", "power", "de", { unit: "W", depth: 0.5 })).toBe(20);
    expect(fromUnit(10, "power", "W", { depth: 0.5 })).toBe(20);
    expect(toUnit(20, "power", "W", { depth: 0.5 })).toBe(10);
    // W/m ist unabhängig von der Tiefe
    expect(parseQuantity("10 W/m", "power", "de", { depth: 0.5 })).toBe(10);
  });

  it("Standardtiefe ist 1 m", () => {
    expect(parseQuantity("10 W", "power", "de")).toBe(10);
    expect(toUnit(7, "power", "W")).toBe(7);
  });
});

describe("Rundreise Formatieren → Parsen", () => {
  it("ist verlustfrei für alle Größen, Einheiten und Sprachen (volle Genauigkeit)", () => {
    const r = rng(7);
    for (const kind of Object.keys(UNITS) as QuantityKind[]) {
      for (const unit of Object.keys(UNITS[kind])) {
        for (const locale of ["de", "en"] as const) {
          for (let i = 0; i < 40; i++) {
            const mag = 10 ** (Math.floor(r() * 10) - 4);
            let si = r() * mag;
            if (kind === "temperature") si = 1 + r() * 2000;
            else if (kind !== "length" && kind !== "angle" && r() < 0.2) si = -si;
            const text = formatQuantityValue(si, kind, locale, { unit, depth: 0.37, withUnit: true });
            const back = parseQuantity(text, kind, locale, { unit, depth: 0.37 });
            expect(back, `${kind} ${unit} ${locale} ${text}`).not.toBeNull();
            expect(Math.abs((back as number) - si) / Math.abs(si), text).toBeLessThan(1e-12);
          }
        }
      }
    }
  });

  it("gerundete Anzeige bleibt nach erneutem Lesen gleich (stabil)", () => {
    for (const [si, kind, unit] of [
      [0.04, "conductivity", "W/(m·K)"],
      [293.15, "temperature", "°C"],
      [293.15, "temperature", "K"],
      [0.005, "length", "mm"],
      [2700, "density", "kg/m³"],
      [12.5, "power", "W"],
    ] as const) {
      for (const locale of ["de", "en"] as const) {
        const a = formatQuantityValue(si, kind, locale, { unit, digits: 2, withUnit: true });
        const v = parseQuantity(a, kind, locale, { unit }) as number;
        expect(formatQuantityValue(v, kind, locale, { unit, digits: 2, withUnit: true })).toBe(a);
      }
    }
  });

  it("Darstellung: DE mit Komma und U+202F, EN mit Punkt, Einheit mit U+00A0", () => {
    expect(formatQuantityValue(0.04, "conductivity", "de", { withUnit: true })).toBe("0,04 W/(m·K)");
    expect(formatQuantityValue(293.15, "temperature", "en", { digits: 1, withUnit: true })).toBe("20.0 °C");
    expect(formatQuantityValue(2700, "density", "de", { digits: 0, withUnit: true })).toBe("2 700 kg/m³");
    expect(formatQuantityValue(-5, "heatFlux", "de", { digits: 0 })).toBe("−5");
    expect(DEFAULT_UNIT.temperature).toBe("°C");
    expect(DEFAULT_UNIT.length).toBe("mm");
  });
});

describe("Zeit (Task_18, Kommando-API)", () => {
  it("s, min, h, d → Sekunden", () => {
    expect(parseQuantity("60 s", "time", "en")).toBe(60);
    expect(parseQuantity("1,5 min", "time", "de")).toBe(90);
    expect(parseQuantity("2 h", "time", "en")).toBe(7200);
    expect(parseQuantity("1 d", "time", "en")).toBe(86400);
    expect(parseQuantity("30", "time", "en")).toBe(30);
    expect(parseQuantity("5 kg", "time", "en")).toBeNull();
  });
});
