// Zeitprofile und Thermistor-Kennlinie (Task_35). Rein, ohne Abhängigkeiten.
// Aufarbeitung: docs/research/Task_35-waermetropfer-thermistor.md, Abschnitte 1 und 4.

import type { Schedule, Thermistor } from "./types";

/** Wert des Profils zur Zeit t (s): exakt an Stützstellen, linear dazwischen, konstant davor/danach. */
export function scheduleValue(s: Schedule, t: number): number {
  const pts = s.points;
  const first = pts[0];
  const last = pts[pts.length - 1];
  if (!first || !last) return Number.NaN;
  let tau = t;
  if (s.periodic && last[0] > 0) {
    tau = t % last[0];
    if (tau < 0) tau += last[0];
    // genau auf einer Periodengrenze gilt der letzte Wert (t = k·Periode, k ≥ 1)
    if (tau === 0 && t > 0) return last[1];
  }
  if (tau <= first[0]) return first[1];
  if (tau >= last[0]) return last[1];
  // binäre Suche nach dem Intervall [t_i, t_{i+1}]
  let lo = 0;
  let hi = pts.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if ((pts[mid] as [number, number])[0] <= tau) lo = mid;
    else hi = mid;
  }
  const [t0, v0] = pts[lo] as [number, number];
  const [t1, v1] = pts[hi] as [number, number];
  if (tau === t0) return v0;
  return v0 + ((v1 - v0) * (tau - t0)) / (t1 - t0);
}

/** Faktor max(0, 1 + α (T − T₀)) der Heizleistung; ohne Thermistor 1. */
export function thermistorFactor(th: Thermistor | undefined, T: number): number {
  if (!th) return 1;
  return Math.max(0, 1 + th.alpha * (T - th.reference));
}
