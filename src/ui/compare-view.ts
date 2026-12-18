// Modell der Vergleichsansicht (Task_52): die reinen Bild- und Kurvenfunktionen liegen seit Task_54 in
// src/report/compare/view.ts (gemeinsam mit dem Vergleichsbericht) und werden hier weitergereicht.
// Darstellung in CompareDialog.svelte. Gestaltung: docs/design.md, „Ergebnisse und Vergleich“.

import type { Direction } from "../core/project/compare";

export {
  type CompareScale,
  CURVE_DASH,
  type CurveCase,
  commonRange,
  compareColormap,
  compareScale,
  diffPixels,
  fieldPixels,
  type SensorCurves,
  sensorCurves,
} from "../report/compare/view";

/** Richtung einer Zeile weiterschalten (Knopf in der Tabelle) */
export function nextDirection(d: Direction): Direction {
  return d === "neutral" ? "min" : d === "min" ? "max" : "neutral";
}
