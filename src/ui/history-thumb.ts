// Vorschaubild und Video aus dem Verlaufspuffer (Task_43), ohne DOM: Farben des Vorschaubilds über die Farbskala
// der Ansicht (Bereich des Bilds selbst), Auswahl der Positionen für das Video, Marken der Szenenstände.

import { type HistoryPosition, type HistoryThumb, historyPositions } from "../sim/history/journal";
import type { HistoryEntryInfo } from "../sim/history/ring";

/** RGBA-Pixel (w × h) des Vorschaubilds; Gitterzeile 0 (unten) ist die letzte Bildzeile */
export function thumbToRgba(th: HistoryThumb, lut: Uint8Array): Uint8ClampedArray<ArrayBuffer> {
  let lo = Number.POSITIVE_INFINITY;
  let hi = Number.NEGATIVE_INFINITY;
  for (const v of th.data) {
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  const n = lut.length / 4;
  const out = new Uint8ClampedArray(th.w * th.h * 4);
  for (let j = 0; j < th.h; j++)
    for (let i = 0; i < th.w; i++) {
      const v = th.data[j * th.w + i] as number;
      const t = hi > lo ? (v - lo) / (hi - lo) : 0.5;
      const k = Math.max(0, Math.min(n - 1, Math.round(t * (n - 1))));
      out.set(lut.subarray(4 * k, 4 * k + 4), 4 * ((th.h - 1 - j) * th.w + i));
    }
  return out;
}

/** Positionen für das Video: alle, höchstens `max`, sonst gleichmäßig verteilt mit erster und letzter */
export function videoPositions(list: readonly HistoryPosition[], max: number): HistoryPosition[] {
  if (list.length <= max) return [...list];
  const m = Math.max(2, max);
  return Array.from(
    { length: m },
    (_, i) => list[Math.round((i * (list.length - 1)) / (m - 1))] as HistoryPosition,
  );
}

/** Lage (0 … 1 auf der Zeitleiste) der Positionen, an denen ein neuer Szenenstand beginnt */
export function sceneMarks(entries: readonly HistoryEntryInfo[]): number[] {
  const list = historyPositions(entries);
  const scene = new Map(entries.map((e) => [e.id, e.scene]));
  const out: number[] = [];
  for (let i = 1; i < list.length; i++) {
    const a = scene.get((list[i - 1] as HistoryPosition).entry);
    const b = scene.get((list[i] as HistoryPosition).entry);
    if (a !== undefined && b !== undefined && a !== b) out.push(i / (list.length - 1));
  }
  return out;
}
