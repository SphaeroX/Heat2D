// Task_42: Anzeigeeinheit °F. Orakel: Definition T_F = T_K · 9/5 − 459,67 (NIST SP 811, B.9), Fixpunkte
// 0 °C = 32 °F, 100 °C = 212 °F, −40 °C = −40 °F; Isothermen auf ganzzahligen °F-Vielfachen.
import { describe, expect, it } from "vitest";
import { formatSensorValue } from "../../../../src/core/format/measure";
import { fromUnit, parseQuantity, toUnit } from "../../../../src/core/units/units";
import { autoRange, isoLevels, legendModel } from "../../../../src/render/scale";
import { parseDisplayUnits } from "../../../../src/ui/display-units";
import { DEFAULT_VIEW_SETTINGS, resolveVisual } from "../../../../src/ui/view-settings";

const F = (k: number) => (k * 9) / 5 - 459.67;

describe("°F als Temperatureinheit", () => {
  it("Fixpunkte und Umkehrung", () => {
    expect(toUnit(273.15, "temperature", "°F")).toBeCloseTo(32, 10);
    expect(toUnit(373.15, "temperature", "°F")).toBeCloseTo(212, 10);
    expect(toUnit(233.15, "temperature", "°F")).toBeCloseTo(-40, 10);
    expect(fromUnit(68, "temperature", "°F")).toBeCloseTo(293.15, 10);
    for (const k of [1, 250, 293.15, 1000])
      expect(fromUnit(toUnit(k, "temperature", "°F"), "temperature", "°F")).toBeCloseTo(k, 10);
  });

  it("Eingabe „68 °F“, „68 degF“, „68 ℉“", () => {
    for (const s of ["68 °F", "68 degF", "68 ℉", "68°F"])
      expect(parseQuantity(s, "temperature", "de")).toBeCloseTo(293.15, 10);
    expect(parseQuantity("-500 °F", "temperature", "de")).toBeNull();
  });

  it("Anzeigeeinheiten-Einstellung nimmt °F an", () => {
    expect(parseDisplayUnits(JSON.stringify({ temperature: "°F", power: "W" }))).toEqual({
      temperature: "°F",
      power: "W",
    });
  });

  it("Sensorwert in °F", () => {
    expect(
      formatSensorValue("thermometer", 293.15, { temperature: "°F", power: "W/m", depth: 1 }, "en"),
    ).toBe("68.0 °F");
  });

  it("automatischer Bereich und Legende in °F (schöne °F-Werte)", () => {
    const r = autoRange(293.15, 353.15, "°F");
    if (!r) throw new Error("kein Bereich");
    expect(F(r.min)).toBeCloseTo(60, 8);
    expect(F(r.max)).toBeCloseTo(180, 8);
    const lm = legendModel({ range: r, unit: "°F", locale: "en", isoStep: null });
    expect(lm.ticks[0]?.text).toBe("60");
    expect(lm.ticks.at(-1)?.text).toBe("180");
  });

  it("Isothermen-Niveaus liegen auf Vielfachen des °F-Abstands", () => {
    const lv = isoLevels(273.15, 313.15, 10 / 1.8, "°F");
    expect(lv.length).toBeGreaterThan(3);
    for (const k of lv) expect(F(k) / 10).toBeCloseTo(Math.round(F(k) / 10), 8);
    const lm = legendModel({
      range: { min: 273.15, max: 313.15 },
      unit: "°F",
      locale: "de",
      isoStep: 10 / 1.8,
    });
    expect(lm.isoLabel).toBe("10 °F");
  });

  it("Shader-Isothermen: Versatz und Abstand in K ergeben dieselben °F-Niveaus", () => {
    const v = resolveVisual(
      { ...DEFAULT_VIEW_SETTINGS, isoStep: 5 },
      "°F",
      { minK: 280, maxK: 320, qMax: 1 },
      null,
      293.15,
    );
    const iso = v.isotherms;
    if (!iso) throw new Error("keine Isothermen");
    // Niveau n: T = offsetK + n·stepK ⇒ T_F = 5 n
    for (const n of [-3, 0, 7, 20]) expect(F(iso.offsetK + n * iso.stepK)).toBeCloseTo(5 * n, 8);
  });

  it("°C und K bleiben unverändert (Isothermen-Beschriftung in K)", () => {
    const lm = legendModel({ range: { min: 273.15, max: 313.15 }, unit: "°C", locale: "de", isoStep: 5 });
    expect(lm.isoLabel).toBe("5 K");
    const v = resolveVisual(
      { ...DEFAULT_VIEW_SETTINGS, isoStep: 5 },
      "°C",
      { minK: 280, maxK: 320, qMax: 1 },
      null,
      293.15,
    );
    expect(v.isotherms).toEqual({ stepK: 5, offsetK: 273.15 });
  });
});
