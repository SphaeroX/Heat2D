// Mittel- und Extremwerte eines Sensorverlaufs (Task_29, Bericht). Kein DOM.
// Mittel = zeitgewichtet über das Trapez ∫v dt / Dauer auf den vorhandenen Stützstellen: Der Verlauf ist
// nicht äquidistant und wird beim Überlauf halbiert – ein Mittel der Stichproben hinge davon ab.
// NaN-Werte unterbrechen das Integral (Abschnitte mit einem NaN-Ende zählen nicht zur Dauer).

import type { SensorLog } from "./log";

export interface SensorStatistics {
  mean: number;
  min: number;
  max: number;
  tMin: number;
  tMax: number;
  /** gültige Stichproben im Zeitraum */
  samples: number;
  /** ausgewerteter Zeitraum */
  t0: number;
  t1: number;
}

/** Statistik der Spalte `id` im Zeitraum `range` (Standard: ganzer Verlauf); null ohne gültige Werte. */
export function sensorStatistics(
  log: SensorLog,
  id: string,
  range?: readonly [number, number],
): SensorStatistics | null {
  const ts = log.times();
  const vs = log.column(id);
  if (!vs || ts.length === 0) return null;
  const lo = range ? range[0] : (ts[0] as number);
  const hi = range ? range[1] : (ts[ts.length - 1] as number);
  let area = 0;
  let dur = 0;
  let min = Number.POSITIVE_INFINITY;
  let max = Number.NEGATIVE_INFINITY;
  let tMin = Number.NaN;
  let tMax = Number.NaN;
  let samples = 0;
  let first = Number.NaN;
  for (let i = 0; i < ts.length; i++) {
    const t = ts[i] as number;
    const v = vs[i] as number;
    if (t >= lo && t <= hi && Number.isFinite(v)) {
      samples++;
      if (Number.isNaN(first)) first = v;
      if (v < min) [min, tMin] = [v, t];
      if (v > max) [max, tMax] = [v, t];
    }
    if (i === 0) continue;
    const ta = ts[i - 1] as number;
    const va = vs[i - 1] as number;
    if (!Number.isFinite(va) || !Number.isFinite(v)) continue;
    const a = Math.max(ta, lo);
    const b = Math.min(t, hi);
    if (b <= a) continue;
    const at = (x: number) => va + ((v - va) * (x - ta)) / (t - ta);
    area += ((at(a) + at(b)) / 2) * (b - a);
    dur += b - a;
  }
  if (samples === 0 && dur === 0) return null;
  const mean = dur > 0 ? area / dur : first;
  return { mean, min, max, tMin, tMax, samples, t0: lo, t1: hi };
}
