// Task_61: Feldansichten rel. Feuchte (fester Bereich 0…1 = 0…100 %), Wasserbeladung (g/kg) und Taupunkt (K), Bereich
// aus den Anfangswerten (beschränktes Schema: keine neuen Extrema). Nur mit Feuchte und gekoppelter Strömung.
import { describe, expect, it } from "vitest";
import {
  DEFAULT_VIEW_SETTINGS,
  HUMIDITY_COLORMAP,
  parseViewSettings,
  resolveVisual,
  serializeViewSettings,
} from "../../../src/ui/view-settings";

const flow = { maxSpeed: 0.1, humidity: { xMin: 3.484, xMax: 7.712, tdMin: 272.06, tdMax: 283.33 } };

describe("Feuchte-Ansichten: Einstellungen und Darstellung", () => {
  it("Rundreise der drei Felder", () => {
    for (const field of ["humidity", "mixingRatio", "dewPoint"] as const)
      expect(parseViewSettings(serializeViewSettings({ ...DEFAULT_VIEW_SETTINGS, field })).field).toBe(field);
  });

  it("rel. Feuchte 0…1, Wasserbeladung und Taupunkt auf runde Grenzen um die Anfangswerte", () => {
    const v = (field: "humidity" | "mixingRatio" | "dewPoint") =>
      resolveVisual({ ...DEFAULT_VIEW_SETTINGS, field }, "°C", null, null, 293.15, flow);
    const rh = v("humidity");
    expect(rh.field).toBe("humidity");
    expect(rh.speedRange).toEqual({ min: 0, max: 1 });
    expect(rh.colormap).toBe(HUMIDITY_COLORMAP);
    expect(rh.isotherms).toBeNull();
    expect(rh.extras.fluxLines).toBe(false);
    const x = v("mixingRatio");
    expect(x.field).toBe("mixingRatio");
    expect(x.speedRange.min).toBeLessThanOrEqual(3.484);
    expect(x.speedRange.max).toBeGreaterThanOrEqual(7.712);
    expect(x.speedRange.max).toBeLessThanOrEqual(10);
    const td = v("dewPoint");
    expect(td.field).toBe("dewPoint");
    expect(td.speedRange.min).toBeLessThanOrEqual(272.06);
    expect(td.speedRange.max).toBeGreaterThanOrEqual(283.33);
    expect(td.speedRange.max - td.speedRange.min).toBeLessThan(20);
  });

  it("ohne Feuchte: Temperatur", () => {
    const s = { ...DEFAULT_VIEW_SETTINGS, field: "humidity" as const };
    expect(resolveVisual(s, "°C", null, null, 293.15, { maxSpeed: 0.1 }).field).toBe("temperature");
    expect(resolveVisual(s, "°C", null, null, 293.15, null).field).toBe("temperature");
  });
});
