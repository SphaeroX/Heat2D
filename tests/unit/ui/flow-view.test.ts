// Anzeige des Geschwindigkeitsbetrags (Task_13): Feldwahl als Browser-Einstellung, Bereich 0 … schöne
// Obergrenze, Farbskala viridis (docs/design.md: Geschwindigkeit = viridis), keine Wärme-Overlays.
import { describe, expect, it } from "vitest";
import { speedLegendModel } from "../../../src/render/scale";
import {
  DEFAULT_VIEW_SETTINGS,
  parseViewSettings,
  resolveVisual,
  serializeViewSettings,
} from "../../../src/ui/view-settings";

describe("Feld „Geschwindigkeit“", () => {
  it("Einstellung: Standard Temperatur, Rundreise, ungültige Werte → Temperatur", () => {
    expect(DEFAULT_VIEW_SETTINGS.field).toBe("temperature");
    const s = { ...DEFAULT_VIEW_SETTINGS, field: "speed" as const };
    expect(parseViewSettings(serializeViewSettings(s)).field).toBe("speed");
    expect(parseViewSettings(JSON.stringify({ field: "druck" })).field).toBe("temperature");
  });

  it("Darstellung: viridis, Bereich 0 … nice(max |u|), ohne Isothermen und Pfeile – nur mit Strömung", () => {
    const s = { ...DEFAULT_VIEW_SETTINGS, field: "speed" as const };
    const v = resolveVisual(s, "°C", null, null, 293.15, { maxSpeed: 0.137 });
    expect(v.field).toBe("speed");
    expect(v.colormap).toBe("viridis");
    expect(v.speedRange).toEqual({ min: 0, max: 0.2 });
    expect(v.isotherms).toBeNull();
    expect(v.arrows).toBeNull();
    // Szene ohne Strömung: Temperatur bleibt
    expect(resolveVisual(s, "°C", null, null, 293.15, null).field).toBe("temperature");
    // noch keine Messung: Bereich 0 … 1 m/s
    expect(resolveVisual(s, "°C", null, null, 293.15, { maxSpeed: Number.NaN }).speedRange).toEqual({
      min: 0,
      max: 1,
    });
  });

  it("Legende: Ticks in m/s mit Sprachformat", () => {
    const m = speedLegendModel({ min: 0, max: 0.2 }, "de");
    expect(m.ticks[0]).toEqual({ pos: 0, text: "0,00" });
    expect(m.ticks.at(-1)).toEqual({ pos: 1, text: "0,20" });
    expect(speedLegendModel({ min: 0, max: 20 }, "en").ticks.at(-1)?.text).toBe("20");
  });
});
