// Anzeigeeinheit der festen Skalengrenzen (Task_83): Umrechnung SI der Größe ↔ Eingabe im Legenden-Popover und
// in den Anzeigeoptionen. Einheiten wie die Legende (Temperatur in der gewählten Einheit, Anteile in %,
// Wasserbeladung g/kg, Energiedichte kJ/m³ bzw. MJ/m³). Kein DOM.
import type { ScaledField } from "../core/scene/color-scales";
import { formatNumberLocale, type NumberLocale, parseNumber, type TempUnit } from "../core/units/units";
import { type ColorRange, tempScale } from "../render/scale";
import { energyLegendUnit } from "./view-overlay";

export interface ScaleDisplay {
  unit: string;
  toDisplay: (si: number) => number;
  fromDisplay: (v: number) => number;
}

const linear = (unit: string, f: number): ScaleDisplay => ({
  unit,
  toDisplay: (si) => si * f,
  fromDisplay: (v) => v / f,
});

/** Einheit und Umrechnung je Größe; `range` (SI) wählt bei der Energie kJ/m³ oder MJ/m³ wie die Legende. */
export function scaleDisplay(field: ScaledField, temp: TempUnit, range: ColorRange): ScaleDisplay {
  switch (field) {
    case "temperature":
    case "dewPoint": {
      const s = tempScale(temp);
      return {
        unit: temp,
        toDisplay: (k) => (k - s.offsetK) * s.factor,
        fromDisplay: (v) => v / s.factor + s.offsetK,
      };
    }
    case "energy": {
      const e = energyLegendUnit(Math.max(Math.abs(range.min), Math.abs(range.max)));
      return linear(e.unit, e.factor);
    }
    case "speed":
      return linear("m/s", 1);
    case "vorticity":
      return linear("1/s", 1);
    case "marker":
    case "humidity":
      return linear("%", 100);
    case "mixingRatio":
      return linear("g/kg", 1000);
  }
}

/** Wert für das Eingabefeld: 6 signifikante Stellen im Sprachformat */
export function formatScaleInput(v: number, locale: NumberLocale): string {
  return formatNumberLocale(Number(v.toPrecision(6)), locale, "auto");
}

/** Eingabe lesen (Sprachformat, ersatzweise das andere); ungültig → null */
export function parseScaleInput(text: string, locale: NumberLocale): number | null {
  if (text.trim() === "") return null;
  return parseNumber(text, locale) ?? parseNumber(text, locale === "de" ? "en" : "de");
}
