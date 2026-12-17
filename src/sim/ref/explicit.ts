// Expliziter Schritt (Euler vorwärts) mit zellweiser Positivitätsgrenze
// (Aufarbeitung Abschnitte 3.6 und 4.1).

import type { Coefficients } from "./coefficients";
import { forEachDiagonal, netHeatInflow } from "./operator";

export class StabilityError extends Error {
  constructor(
    readonly dt: number,
    readonly dtMax: number,
  ) {
    super(`Δt = ${dt} s überschreitet die explizite Grenze Δt_max = ${dtMax} s`);
    this.name = "StabilityError";
  }
}

/** Δt_max = min über freie Zellen von Cap_p / D_p in s (Infinity, wenn keine freie Zelle gekoppelt ist). */
export function maxStableDt(c: Coefficients): number {
  // Task_71: ohne Zwischenfeld (vorher `diagonal(c)` je Aufruf, also je RKL2-Schritt), Innenzellen ohne
  // Randverzweigung; D_p in derselben Reihenfolge, min ist exakt → bitgleich
  const { nx, ny } = c.grid;
  const { fixed, cap, gx, gy } = c;
  let dtMax = Number.POSITIVE_INFINITY;
  if (nx < 3 || ny < 3) {
    forEachDiagonal(c, (p, dp) => {
      if (fixed[p] !== 1 && dp > 0) dtMax = Math.min(dtMax, (cap[p] as number) / dp);
    });
    return dtMax;
  }
  dtMax = Math.min(rowStableDt(c, 0), rowStableDt(c, ny - 1));
  const dl = c.depth;
  const dlA = dl ? dl.A : 0;
  const nx1 = nx - 1;
  for (let j = 1; j < ny - 1; j++) {
    const row = j * nx;
    dtMax = Math.min(dtMax, cellStableDt(c, 0, j), cellStableDt(c, nx1, j));
    const end = row + nx1;
    for (let p = row + 1, g = j * nx1 + 1; p < end; p++, g++) {
      if (fixed[p] === 1) continue;
      let d = 0;
      d += gx[g - 1] as number;
      d += gx[g] as number;
      d += gy[p - nx] as number;
      d += gy[p] as number;
      if (dl) d += dlA;
      if (d > 0) dtMax = Math.min(dtMax, (cap[p] as number) / d);
    }
  }
  return dtMax;
}

/** Cap_p/D_p einer freien Zelle mit D_p > 0, sonst ∞ (allgemeine Randbehandlung wie `rowStableDt`). */
function cellStableDt(c: Coefficients, i: number, j: number): number {
  const { nx, ny } = c.grid;
  const { gx, gy, cap, fixed } = c;
  const { west, east, south, north } = c.sides;
  const p = j * nx + i;
  if (fixed[p] === 1) return Number.POSITIVE_INFINITY;
  let d = 0;
  d += i > 0 ? (gx[j * (nx - 1) + i - 1] ?? 0) : (west.A[j] ?? 0);
  d += i < nx - 1 ? (gx[j * (nx - 1) + i] ?? 0) : (east.A[j] ?? 0);
  d += j > 0 ? (gy[p - nx] ?? 0) : (south.A[i] ?? 0);
  d += j < ny - 1 ? (gy[p] ?? 0) : (north.A[i] ?? 0);
  if (c.depth) d += c.depth.A;
  return d > 0 ? (cap[p] ?? 0) / d : Number.POSITIVE_INFINITY;
}

/**
 * Explizite Grenze einer Gitterzeile j: min Cap_p/D_p über die freien Zellen der Zeile (∞ ohne solche).
 * min über alle Zeilen = `maxStableDt` (bitgleich; D_p in derselben Summationsreihenfolge wie `diagonal`).
 */
export function rowStableDt(c: Coefficients, j: number): number {
  const { nx, ny } = c.grid;
  const { gx, gy, cap, fixed } = c;
  const { west, east, south, north } = c.sides;
  let dtMax = Number.POSITIVE_INFINITY;
  for (let i = 0; i < nx; i++) {
    const p = j * nx + i;
    if (fixed[p] === 1) continue;
    let d = 0;
    d += i > 0 ? (gx[j * (nx - 1) + i - 1] ?? 0) : (west.A[j] ?? 0);
    d += i < nx - 1 ? (gx[j * (nx - 1) + i] ?? 0) : (east.A[j] ?? 0);
    d += j > 0 ? (gy[p - nx] ?? 0) : (south.A[i] ?? 0);
    d += j < ny - 1 ? (gy[p] ?? 0) : (north.A[i] ?? 0);
    if (c.depth) d += c.depth.A;
    if (d > 0) dtMax = Math.min(dtMax, (cap[p] ?? 0) / d);
  }
  return dtMax;
}

/** Relativer Spielraum gegen Rundung, wenn Δt genau aus maxStableDt berechnet wurde. */
const DT_SLACK = 1e-12;

/**
 * Ein expliziter Schritt: T_p ← T_p + Δt/Cap_p · R_p(T); feste Zellen erhalten T_fix.
 * Wirft StabilityError, wenn Δt die Positivitätsgrenze überschreitet. `out` darf nicht `T` sein.
 */
export function stepExplicit(
  c: Coefficients,
  T: Float64Array,
  dt: number,
  out: Float64Array<ArrayBuffer> = new Float64Array(T.length),
): Float64Array<ArrayBuffer> {
  if (!(dt > 0 && Number.isFinite(dt))) throw new RangeError(`Δt = ${dt} muss endlich und > 0 sein`);
  if (out === T) throw new RangeError("out darf nicht dasselbe Array wie T sein");
  const dtMax = maxStableDt(c);
  if (dt > dtMax * (1 + DT_SLACK)) throw new StabilityError(dt, dtMax);
  netHeatInflow(c, T, out);
  for (let p = 0; p < out.length; p++) {
    out[p] = c.fixed[p] === 1 ? (c.fixedT[p] ?? 0) : (T[p] ?? 0) + (dt / (c.cap[p] ?? 1)) * (out[p] ?? 0);
  }
  return out;
}
