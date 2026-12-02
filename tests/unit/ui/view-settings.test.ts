import { describe, expect, it } from "vitest";
import {
  DEFAULT_VIEW_SETTINGS,
  ISO_STEP_OPTIONS,
  parseViewSettings,
  resolveVisual,
  serializeViewSettings,
} from "../../../src/ui/view-settings";

const C0 = 273.15;

describe("Ansichtseinstellungen (Browser-Einstellung)", () => {
  it("Standard: Inferno, Isothermen und Pfeile an, Skala automatisch, Pfeile logarithmisch", () => {
    expect(DEFAULT_VIEW_SETTINGS).toMatchObject({
      colormap: "inferno",
      isotherms: true,
      arrows: true,
      rangeMode: "auto",
      isoStep: "auto",
      arrowMode: "log",
    });
  });

  it("Rundreise und robuste Prüfung ungültiger Werte", () => {
    const s = {
      ...DEFAULT_VIEW_SETTINGS,
      colormap: "cividis" as const,
      rangeMode: "fixed" as const,
      fixedMin: 280,
      fixedMax: 350,
      isoStep: 2,
    };
    expect(parseViewSettings(serializeViewSettings(s))).toEqual(s);
    expect(parseViewSettings(null)).toEqual(DEFAULT_VIEW_SETTINGS);
    expect(parseViewSettings("{kaputt")).toEqual(DEFAULT_VIEW_SETTINGS);
    const bad = parseViewSettings(
      JSON.stringify({ colormap: "jet", isoStep: 3, fixedMin: 400, fixedMax: 300, arrowMode: "x" }),
    );
    expect(bad.colormap).toBe("inferno");
    expect(bad.isoStep).toBe("auto");
    expect(bad.arrowMode).toBe("log");
    expect(bad.fixedMin).toBeLessThan(bad.fixedMax);
  });

  it("Isothermen-Abstände als 1-2-5-Reihe 0,1…50 K", () => {
    expect([...ISO_STEP_OPTIONS]).toEqual([0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50]);
  });
});

describe("Ansicht → Darstellung (Bereich, Isothermen, Pfeilreferenz)", () => {
  const stats = { minK: 20.4 + C0, maxK: 68.2 + C0, qMax: 3200 };

  it("automatisch: Grenzen aus der Feldstatistik, Isothermen ≈ 8 Linien in °C-Niveaus", () => {
    const v = resolveVisual(DEFAULT_VIEW_SETTINGS, "°C", stats, null, 293.15);
    expect(v.range.min - C0).toBeCloseTo(20, 9);
    expect(v.range.max - C0).toBeCloseTo(70, 9);
    expect(v.isotherms).toEqual({ stepK: 5, offsetK: C0 });
    expect(v.arrows).toEqual({ mode: "log", qRef: 5000 });
    expect(v.stats).toBe(true);
  });

  it("Kelvin: Isothermen-Niveaus in K (offset 0)", () => {
    const v = resolveVisual({ ...DEFAULT_VIEW_SETTINGS, isoStep: 10 }, "K", stats, null, 293.15);
    expect(v.isotherms).toEqual({ stepK: 10, offsetK: 0 });
  });

  it("ohne Statistik: letzter Bereich, sonst Mindestspanne ab der Bezugstemperatur", () => {
    const prev = { min: 300, max: 350 };
    expect(resolveVisual(DEFAULT_VIEW_SETTINGS, "°C", null, prev, 293.15).range).toEqual(prev);
    const r = resolveVisual(DEFAULT_VIEW_SETTINGS, "°C", null, null, 293.15).range;
    expect(r.min - C0).toBeCloseTo(20, 9);
    expect(r.max - C0).toBeCloseTo(30, 9);
  });

  it("fest: eingestellte Grenzen; Statistik nur noch für die Pfeile", () => {
    const s = {
      ...DEFAULT_VIEW_SETTINGS,
      rangeMode: "fixed" as const,
      fixedMin: 290,
      fixedMax: 390,
      arrows: false,
    };
    const v = resolveVisual(s, "°C", stats, null, 293.15);
    expect(v.range).toEqual({ min: 290, max: 390 });
    expect(v.arrows).toBeNull();
    expect(v.stats).toBe(false);
  });

  it("Pfeile ohne Messung: Referenz NaN (Kernel rechnet, gezeichnet wird erst mit Referenz)", () => {
    const v = resolveVisual(DEFAULT_VIEW_SETTINGS, "°C", { ...stats, qMax: Number.NaN }, null, 293.15);
    expect(v.arrows?.mode).toBe("log");
    expect(v.arrows?.qRef).toBeNaN();
    expect(v.stats).toBe(true);
  });
});
