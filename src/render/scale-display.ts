// Anzeigeeinheit je Größe (Task_83, seit Task_85 hier statt in src/ui/scale-display.ts, damit auch der
// Vergleichsbericht die Legenden mit denselben Einheiten beschriftet): Temperatur in der gewählten Einheit,
// Anteile in %, Wasserbeladung g/kg, Energiedichte kJ/m³ bzw. MJ/m³. Kein DOM.
import type { ScaledField } from "../core/scene/color-scales";
import type { TempUnit } from "../core/units/units";
import { type ColorRange, tempScale } from "./scale";

/** Anzeigeeinheit der Energiedichte: kJ/m³ bis 1 MJ/m³, darüber MJ/m³. */
export function energyLegendUnit(max: number): { factor: number; unit: string } {
  return Math.abs(max) > 1e6 ? { factor: 1e-6, unit: "MJ/m³" } : { factor: 1e-3, unit: "kJ/m³" };
}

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
