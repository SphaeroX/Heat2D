// Anteile der Wärmestromsensoren im Verlauf (Task_37): je Wärmestromsensor drei Zusatzspalten
// `<ID>.conduction`, `<ID>.advection`, `<ID>.radiation` (W/m) hinter den Sensorspalten. Kein DOM.

import type { SensorKind } from "../../core/scene/types";
import type { SensorValues } from "./program";

export const FLUX_PARTS = ["conduction", "advection", "radiation"] as const;
export type FluxPart = (typeof FLUX_PARTS)[number];

export const partColumn = (id: string, part: FluxPart) => `${id}.${part}`;

/** Spalten des Verlaufs: Sensor-IDs, danach die Anteile der Wärmestromsensoren. */
export function logColumns(sensors: readonly { id: string; kind: SensorKind }[]): string[] {
  const ids = sensors.map((s) => s.id);
  for (const s of sensors)
    if (s.kind === "heatFlux") for (const p of FLUX_PARTS) ids.push(partColumn(s.id, p));
  return ids;
}

/** Zeile des Verlaufs zu `logColumns`: die ersten n Werte, dann die Anteile (NaN ohne Anteile). */
export function logRow(
  sensors: readonly { id: string; kind: SensorKind }[],
  values: SensorValues,
): Float64Array {
  const n = sensors.length;
  const row: number[] = Array.from(values.subarray(0, n));
  const parts = values.parts;
  sensors.forEach((s, k) => {
    if (s.kind !== "heatFlux") return;
    for (let d = 0; d < 3; d++) row.push(parts ? (parts[3 * k + d] as number) : Number.NaN);
  });
  return Float64Array.from(row);
}

/** Anteile je Sensor-ID (nur Wärmestromsensoren mit Anteilen). */
export function partsById(
  ids: readonly string[],
  parts: ArrayLike<number> | undefined,
): Map<string, [number, number, number]> {
  const m = new Map<string, [number, number, number]>();
  if (!parts) return m;
  ids.forEach((id, k) => {
    const c = parts[3 * k] as number;
    if (Number.isFinite(c)) m.set(id, [c, parts[3 * k + 1] as number, parts[3 * k + 2] as number]);
  });
  return m;
}
