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

describe("Materialdarstellung (Task_25)", () => {
  it("Standard an; Speicherwert wird gelesen; unbekannte Werte fallen auf den Standard zurück", () => {
    expect(DEFAULT_VIEW_SETTINGS.materials).toBe(true);
    expect(parseViewSettings(JSON.stringify({ materials: false })).materials).toBe(false);
    expect(parseViewSettings(JSON.stringify({ materials: "ja" })).materials).toBe(true);
    expect(parseViewSettings(JSON.stringify({ field: "material" })).field).toBe("material");
  });

  it("Mischung bei eingeschaltetem Schalter, aus bei ausgeschaltetem; Ansicht „Material“ deckend über der Temperatur", () => {
    const v = (s: Partial<typeof DEFAULT_VIEW_SETTINGS>, flow: { maxSpeed: number } | null = null) =>
      resolveVisual({ ...DEFAULT_VIEW_SETTINGS, ...s }, "°C", null, null, 293.15, flow);
    expect(v({}).materialLayer).toBe("blend");
    expect(v({ materials: false }).materialLayer).toBe("off");
    expect(v({ field: "speed" }, { maxSpeed: 1 }).materialLayer).toBe("blend");
    const m = v({ field: "material", materials: false });
    expect(m.materialLayer).toBe("full");
    // darunter rechnet und zeichnet die Laufzeit weiter die Temperatur; Isothermen/Pfeile wie gewohnt
    expect(m.field).toBe("temperature");
    expect(m.isotherms).not.toBeNull();
  });
});

describe("Ansichten aus Task_33", () => {
  it("neue Schalter standardmäßig aus, Rundreise, Feld „Energie“ wird gelesen", () => {
    expect(DEFAULT_VIEW_SETTINGS).toMatchObject({
      fluxLines: false,
      velocityArrows: false,
      rulers: false,
      grid: false,
      viewFactors: false,
      sunRays: false,
    });
    const s = {
      ...DEFAULT_VIEW_SETTINGS,
      field: "energy" as const,
      fluxLines: true,
      velocityArrows: true,
      rulers: true,
      grid: true,
      viewFactors: true,
      sunRays: true,
    };
    expect(parseViewSettings(serializeViewSettings(s))).toEqual(s);
    expect(parseViewSettings(JSON.stringify({ fluxLines: 1, field: "energie" }))).toEqual(
      DEFAULT_VIEW_SETTINGS,
    );
  });

  it("Energie: Bereich aus der Messung (J/m³), ohne Isothermen und Pfeile; ohne Messung ±1", () => {
    const s = { ...DEFAULT_VIEW_SETTINGS, field: "energy" as const };
    const v = resolveVisual(s, "°C", null, null, 293.15, null, { min: -2e6, max: 5e6 });
    expect(v.field).toBe("energy");
    expect(v.speedRange).toEqual({ min: -2e6, max: 5e6 });
    expect(v.isotherms).toBeNull();
    expect(v.arrows).toBeNull();
    expect(v.extras.energy).toBe(true);
    expect(resolveVisual(s, "°C", null, null, 293.15).speedRange).toEqual({ min: -1, max: 1 });
  });

  it("Zusatzansichten: Wärmestromlinien nur bei Temperatur/Energie, Geschwindigkeitspfeile nur mit Strömung", () => {
    const s = { ...DEFAULT_VIEW_SETTINGS, fluxLines: true, velocityArrows: true, rulers: true };
    const flow = { maxSpeed: 0.1 };
    expect(resolveVisual(s, "°C", null, null, 293.15).extras).toMatchObject({
      fluxLines: true,
      velocityArrows: false,
      rulers: true,
    });
    expect(resolveVisual(s, "°C", null, null, 293.15, flow).extras.velocityArrows).toBe(true);
    expect(resolveVisual({ ...s, field: "speed" }, "°C", null, null, 293.15, flow).extras.fluxLines).toBe(
      false,
    );
  });
});
