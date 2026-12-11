// Optimierer (Task_55): Auflösungsraster je Stellgröße und Halton-Folge (Aufarbeitung, Abschnitte 3.1 und 3.5).
import { type ContinuousSpec, OptimizeError } from "./types";

/** größte Zahl von Rasterschritten je Stellgröße */
export const MAX_GRID_STEPS = 4096;

export interface Grid {
  lo: number;
  /** obere Grenze auf dem Raster (bei Schrittweite des Nutzers lo + N·s) */
  hi: number;
  /** Rasterschritte (Punkte 0…N) */
  N: number;
  /** Rasterweite r */
  r: number;
}

/** Raster einer stetigen Stellgröße; beide Grenzen liegen auf dem Raster. */
export function gridOf(s: ContinuousSpec): Grid {
  const { lo, hi } = s;
  if (!Number.isFinite(lo) || !Number.isFinite(hi) || !(hi > lo))
    throw new OptimizeError(`Bereich ${lo} … ${hi} ist leer oder ungültig (untere Grenze < obere Grenze)`);
  if (s.step !== undefined) {
    if (!(Number.isFinite(s.step) && s.step > 0)) throw new OptimizeError("Schrittweite muss > 0 sein");
    const N = Math.floor((hi - lo) / s.step + 1e-9);
    if (N < 1) throw new OptimizeError("Schrittweite ist größer als der Bereich");
    if (N > MAX_GRID_STEPS)
      throw new OptimizeError(`Schrittweite zu fein: ${N} Schritte (höchstens ${MAX_GRID_STEPS})`);
    return { lo, hi: lo + N * s.step, N, r: s.step };
  }
  if (!(Number.isFinite(s.resolution) && s.resolution > 0))
    throw new OptimizeError("Auflösung muss > 0 sein");
  const N = Math.min(MAX_GRID_STEPS, Math.max(1, Math.round((hi - lo) / s.resolution)));
  return { lo, hi, N, r: (hi - lo) / N };
}

/** Wert am Rasterindex k (obere Grenze exakt) */
export function gridValue(g: Grid, k: number): number {
  return k === g.N ? g.hi : g.lo + k * g.r;
}

/** nächster Rasterindex eines Werts (begrenzt auf 0…N) */
export function gridIndex(g: Grid, x: number): number {
  return Math.min(g.N, Math.max(0, Math.round((x - g.lo) / g.r)));
}

/** Halton-Folge: Radikalinverse von j zur Basis b (Halton 1960) */
export function halton(j: number, b: number): number {
  let f = 1;
  let s = 0;
  let i = j;
  while (i > 0) {
    f /= b;
    s += f * (i % b);
    i = Math.floor(i / b);
  }
  return s;
}

export const HALTON_PRIMES = [2, 3, 5, 7, 11, 13] as const;
