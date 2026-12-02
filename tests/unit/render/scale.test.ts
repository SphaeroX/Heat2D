import { describe, expect, it } from "vitest";
import { buildLut, COLORMAPS } from "../../../src/render/colormap";
import {
  ARROW_DECADES,
  arrowLength,
  arrowSpacingCells,
  autoIsoStep,
  autoRange,
  colorAt,
  formatFlux,
  isoLevels,
  legendModel,
  lutIndex,
  niceStep,
  niceTicks,
  niceUp,
} from "../../../src/render/scale";

const C0 = 273.15;

describe("Skalenlogik Wert → Farbe", () => {
  it("Min → erste, Max → letzte, Mitte → mittlere Farbe; außerhalb geklemmt", () => {
    const lo = 293.15;
    const hi = 343.15;
    expect(lutIndex(lo, lo, hi)).toBe(0);
    expect(lutIndex(hi, lo, hi)).toBe(255);
    expect(lutIndex((lo + hi) / 2, lo, hi)).toBe(128); // 127,5 → 128 (wie der Shader: round)
    expect(lutIndex(lo - 10, lo, hi)).toBe(0);
    expect(lutIndex(hi + 10, lo, hi)).toBe(255);
    const lut = buildLut(COLORMAPS.viridis);
    expect(colorAt("viridis", lo, lo, hi)).toEqual([0x44, 0x01, 0x54]);
    expect(colorAt("viridis", hi, lo, hi)).toEqual([0xfd, 0xe7, 0x25]);
    expect(colorAt("viridis", (lo + hi) / 2, lo, hi)).toEqual([...lut.slice(128 * 4, 128 * 4 + 3)]);
  });

  it("leerer Bereich (min = max) liefert keine NaN", () => {
    expect(lutIndex(300, 300, 300)).toBe(0);
  });
});

describe("Schöne Schritte und Ticks", () => {
  it("niceStep folgt der 1-2-5-Reihe (nächster schöner Wert, Heckbert)", () => {
    expect(niceStep(50, 5)).toBe(10);
    expect(niceStep(7, 5)).toBe(1);
    expect(niceStep(0.3, 6)).toBe(0.05);
    expect(niceStep(1000, 4)).toBe(200);
  });

  it("niceUp rundet auf 1-2-5 nach oben", () => {
    expect(niceUp(0.9)).toBe(1);
    expect(niceUp(1)).toBe(1);
    expect(niceUp(1.01)).toBe(2);
    expect(niceUp(3.2e3)).toBe(5e3);
    expect(niceUp(6e-2)).toBeCloseTo(0.1, 12);
  });

  it("niceTicks: Vielfache des Schritts innerhalb des Bereichs, ohne Rundungsreste", () => {
    expect(niceTicks(20, 70, 6)).toEqual([20, 30, 40, 50, 60, 70]);
    expect(niceTicks(19.5, 23.2, 5)).toEqual([20, 21, 22, 23]);
    expect(niceTicks(0.1, 0.3, 2)).toEqual([0.1, 0.2, 0.3]);
  });
});

describe("Automatische Skalengrenzen", () => {
  it("runden in der Anzeigeeinheit nach außen auf schöne Werte", () => {
    const r = autoRange(20.3 + C0, 68.7 + C0, "°C");
    expect((r?.min ?? Number.NaN) - C0).toBeCloseTo(20, 9);
    expect((r?.max ?? Number.NaN) - C0).toBeCloseTo(70, 9);
  });

  it("f32-Rauschen an schönen Werten rundet nicht eine Stufe weiter (Toleranz 1e-3 Schritt)", () => {
    const r = autoRange(293.15 - 2e-5, 343.15 + 2e-5, "°C");
    expect((r?.min ?? Number.NaN) - C0).toBeCloseTo(20, 9);
    expect((r?.max ?? Number.NaN) - C0).toBeCloseTo(70, 9);
  });

  it("in Kelvin auf Kelvin-Werte", () => {
    const r = autoRange(293.4, 341.1, "K");
    expect(r?.min ?? Number.NaN).toBeCloseTo(290, 9);
    expect(r?.max ?? Number.NaN).toBeCloseTo(350, 9);
  });

  it("gleichmäßiges Feld: Mindestspanne 10 K, Wert am unteren Ende (ruhiger Start)", () => {
    const r = autoRange(20 + C0, 20 + C0, "°C");
    expect((r?.min ?? Number.NaN) - C0).toBeCloseTo(20, 9);
    expect((r?.max ?? Number.NaN) - C0).toBeCloseTo(30, 9);
  });

  it("ohne Werte (NaN) null", () => {
    expect(autoRange(Number.NaN, 300, "°C")).toBeNull();
  });
});

describe("Isothermen", () => {
  it("automatischer Abstand ergibt 5…12 Linien im Bereich", () => {
    for (const span of [0.7, 3, 10, 50, 180, 900]) {
      const s = autoIsoStep(300, 300 + span);
      const n = span / s;
      expect(n).toBeGreaterThanOrEqual(4);
      expect(n).toBeLessThanOrEqual(12.5);
    }
  });

  it("Niveaus sind Vielfache des Abstands in der Anzeigeeinheit", () => {
    const lv = isoLevels(20 + C0, 40 + C0, 5, "°C");
    expect(lv.map((k) => Math.round((k - C0) * 1e9) / 1e9)).toEqual([20, 25, 30, 35, 40]);
    const lk = isoLevels(293.15, 313.15, 5, "K");
    expect(lk).toEqual([295, 300, 305, 310]);
  });
});

describe("Wärmestrompfeile", () => {
  it("Rasterabstand ist eine Zweierpotenz in Zellen mit ≈ 28 px am Schirm", () => {
    expect(arrowSpacingCells(1.875)).toBe(16); // 512 Zellen auf 960 px
    expect(arrowSpacingCells(0.47)).toBe(64);
    expect(arrowSpacingCells(40)).toBe(1);
    for (const px of [0.3, 0.9, 2.5, 7, 13]) {
      const s = arrowSpacingCells(px) * px;
      expect(s).toBeGreaterThan(28 / Math.SQRT2 - 1e-9);
      expect(s).toBeLessThan(28 * Math.SQRT2 + 1e-9);
    }
  });

  it("linear: Länge proportional zum Betrag, Referenz = volle Länge", () => {
    expect(arrowLength(1000, 1000, "linear", 24)).toBeCloseTo(24, 12);
    expect(arrowLength(250, 1000, "linear", 24)).toBeCloseTo(6, 12);
    expect(arrowLength(0, 1000, "linear", 24)).toBe(0);
    expect(arrowLength(5000, 1000, "linear", 24)).toBe(24);
  });

  it("logarithmisch: je Dekade gleicher Längenzuwachs über drei Dekaden", () => {
    expect(ARROW_DECADES).toBe(3);
    expect(arrowLength(1000, 1000, "log", 24)).toBeCloseTo(24, 12);
    expect(arrowLength(100, 1000, "log", 24)).toBeCloseTo(16, 12);
    expect(arrowLength(10, 1000, "log", 24)).toBeCloseTo(8, 12);
    expect(arrowLength(1, 1000, "log", 24)).toBeCloseTo(0, 12);
    expect(arrowLength(0.5, 1000, "log", 24)).toBe(0);
  });
});

describe("Legende", () => {
  it("zeigt Einheit, Ticks an der richtigen Stelle und Isothermen-Marken", () => {
    const m = legendModel({
      range: { min: 20 + C0, max: 70 + C0 },
      unit: "°C",
      locale: "de",
      isoStep: 10,
    });
    expect(m.unit).toBe("°C");
    expect(m.ticks.map((t) => t.text)).toEqual(["20", "30", "40", "50", "60", "70"]);
    expect(m.ticks[0]?.pos).toBeCloseTo(0, 9);
    expect(m.ticks[5]?.pos).toBeCloseTo(1, 9);
    expect(m.isoMarks.map((p) => Math.round(p * 1e9) / 1e9)).toEqual([0, 0.2, 0.4, 0.6, 0.8, 1]);
    expect(m.isoLabel).toBe("10 K");
  });

  it("Kelvin-Legende und Dezimalkomma", () => {
    const m = legendModel({ range: { min: 293.15, max: 295.65 }, unit: "K", locale: "de", isoStep: null });
    expect(m.unit).toBe("K");
    expect(m.ticks.map((t) => t.text)).toEqual(["293,5", "294,0", "294,5", "295,0", "295,5"]);
    expect(m.isoMarks).toEqual([]);
    expect(m.isoLabel).toBeNull();
  });
});

describe("Betrag des Referenzpfeils", () => {
  it("mit passendem Präfix und Tausendertrennung", () => {
    expect(formatFlux(20000, "de")).toBe("20 kW/m²");
    expect(formatFlux(500, "de")).toBe("500 W/m²");
    expect(formatFlux(0.5, "en")).toBe("0.5 W/m²");
    expect(formatFlux(2e6, "en")).toBe("2 MW/m²");
    expect(formatFlux(Number.NaN, "de")).toBe("–");
  });
});
