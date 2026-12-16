// Ansicht „Markierung“ (Task_60): Anteil der markierten Luft 0…1, fester Bereich, eigene Farbskala, keine
// Wärme-Overlays; nur mit Strömung und markierter Luftmasse, sonst Temperatur.
import { describe, expect, it } from "vitest";
import {
  DEFAULT_VIEW_SETTINGS,
  MARKER_COLORMAP,
  parseViewSettings,
  resolveVisual,
  serializeViewSettings,
} from "../../../src/ui/view-settings";

describe("Feld „Markierung“", () => {
  it("Einstellung: Rundreise", () => {
    const s = { ...DEFAULT_VIEW_SETTINGS, field: "marker" as const };
    expect(parseViewSettings(serializeViewSettings(s)).field).toBe("marker");
  });

  it("Darstellung: Bereich 0 … 1, Farbskala Markierung, ohne Isothermen/Pfeile – nur mit Markierung", () => {
    const s = { ...DEFAULT_VIEW_SETTINGS, field: "marker" as const };
    const v = resolveVisual(s, "°C", null, null, 293.15, { maxSpeed: 0.1, marker: true });
    expect(v.field).toBe("marker");
    expect(v.speedRange).toEqual({ min: 0, max: 1 });
    expect(v.colormap).toBe(MARKER_COLORMAP);
    expect(v.isotherms).toBeNull();
    expect(v.arrows).toBeNull();
    expect(v.extras.fluxLines).toBe(false);
    expect(resolveVisual(s, "°C", null, null, 293.15, { maxSpeed: 0.1 }).field).toBe("temperature");
    expect(resolveVisual(s, "°C", null, null, 293.15, null).field).toBe("temperature");
  });
});
