// Task_83: resolveVisual nimmt die feste Skala der angezeigten Größe aus der Szene (SI der Größe), ohne Eintrag
// bleibt der automatische Bereich. Orakel: die eingestellten Grenzen selbst (Wasserbeladung kg/kg → g/kg der
// Ansicht), automatische Bereiche aus den bestehenden Regeln (Mindestspanne, 1-2-5-Obergrenze, ±|ω|max).
import { describe, expect, it } from "vitest";
import type { ColorScales } from "../../../src/core/scene/color-scales";
import {
  DEFAULT_VIEW_SETTINGS,
  resolveVisual,
  shownScale,
  type ViewField,
  type ViewSettings,
} from "../../../src/render/view-settings";

const C0 = 273.15;
const stats = { minK: 20.4 + C0, maxK: 68.2 + C0, qMax: 3200 };
const flow = {
  maxSpeed: 0.137,
  maxVorticity: 4.2,
  marker: true,
  humidity: { xMin: 3.484, xMax: 7.712, tdMin: 272.06, tdMax: 283.33 },
};
const energy = { min: -2e6, max: 5e6 };
const scales: ColorScales = {
  temperature: { min: 280, max: 360 },
  energy: { min: -1e5, max: 3e5 },
  speed: { min: 0.02, max: 0.5 },
  vorticity: { min: -3, max: 1 },
  marker: { min: 0.1, max: 0.6 },
  humidity: { min: 0.2, max: 0.9 },
  mixingRatio: { min: 0.004, max: 0.012 },
  dewPoint: { min: 270, max: 290 },
};
const view = (field: ViewField, s: Partial<ViewSettings> = {}, cs: ColorScales | null = scales) =>
  resolveVisual({ ...DEFAULT_VIEW_SETTINGS, ...s, field }, "°C", stats, null, 293.15, flow, energy, cs);

describe("feste Skala je Größe aus der Szene", () => {
  it("Temperatur (und Material darunter): feste Grenzen, Statistik nur für die Pfeile", () => {
    const v = view("temperature", { arrows: false });
    expect(v.range).toEqual({ min: 280, max: 360 });
    expect(v.stats).toBe(false);
    expect(view("material").range).toEqual({ min: 280, max: 360 });
    // Isothermen-Abstand folgt der festen Spanne (80 K → 10 K)
    expect(view("temperature").isotherms?.stepK).toBe(10);
  });

  it("Geschwindigkeit, Wirbelstärke (frei, nicht symmetrisch), Energie, Markierung, Feuchte", () => {
    expect(view("speed").speedRange).toEqual({ min: 0.02, max: 0.5 });
    expect(view("vorticity").speedRange).toEqual({ min: -3, max: 1 });
    expect(view("energy").speedRange).toEqual({ min: -1e5, max: 3e5 });
    expect(view("marker").speedRange).toEqual({ min: 0.1, max: 0.6 });
    expect(view("humidity").speedRange).toEqual({ min: 0.2, max: 0.9 });
    const x = view("mixingRatio").speedRange; // Ansicht in g/kg
    expect(x.min).toBeCloseTo(4, 12);
    expect(x.max).toBeCloseTo(12, 12);
    expect(view("dewPoint").speedRange).toEqual({ min: 270, max: 290 });
  });

  it("feste Skala einer anderen Größe ändert die angezeigte nicht", () => {
    const only = { speed: { min: 0, max: 9 } };
    const t = view("temperature", {}, only).range;
    expect(t.min - C0).toBeCloseTo(20, 9);
    expect(t.max - C0).toBeCloseTo(70, 9);
    expect(view("vorticity", {}, only).speedRange).toEqual({ min: -5, max: 5 });
  });

  it("ohne Eintrag automatisch wie bisher", () => {
    expect(view("speed", {}, null).speedRange).toEqual({ min: 0, max: 0.2 });
    expect(view("vorticity", {}, {}).speedRange).toEqual({ min: -5, max: 5 });
    expect(view("energy", {}, null).speedRange).toEqual(energy);
    expect(view("marker", {}, null).speedRange).toEqual({ min: 0, max: 1 });
    expect(view("humidity", {}, null).speedRange).toEqual({ min: 0, max: 1 });
    expect(view("temperature", {}, null).stats).toBe(true);
  });

  it("Szenenskala vor der alten Browser-Einstellung (rangeMode fixed)", () => {
    const legacy = { rangeMode: "fixed" as const, fixedMin: 300, fixedMax: 310 };
    expect(view("temperature", legacy).range).toEqual({ min: 280, max: 360 });
    expect(view("temperature", legacy, null).range).toEqual({ min: 300, max: 310 });
  });
});

describe("shownScale: angezeigte Größe und ihr Bereich in SI", () => {
  it("liefert Größe, Bereich (SI) und ob er fest ist", () => {
    expect(shownScale(view("temperature"), scales)).toEqual({
      field: "temperature",
      range: { min: 280, max: 360 },
      fixed: true,
    });
    const auto = shownScale(view("speed", {}, null), null);
    expect(auto).toEqual({ field: "speed", range: { min: 0, max: 0.2 }, fixed: false });
    const x = shownScale(view("mixingRatio", {}, null), null);
    expect(x?.field).toBe("mixingRatio");
    expect(x?.range.min).toBeCloseTo(0.003, 12); // 3…8 g/kg → kg/kg
    expect(x?.range.max).toBeCloseTo(0.008, 12);
    expect(shownScale(view("dewPoint", {}, null), null)?.field).toBe("dewPoint");
    expect(shownScale(view("material", {}, null), null)?.field).toBe("temperature");
  });
});
