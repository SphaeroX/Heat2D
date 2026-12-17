// Vergleichsorakel Task_71: unveränderte Kopie von src/sim/ref/explicit.ts vor dem Umbau (Stand 627041c). Nicht ändern.
// Expliziter Schritt (Euler vorwärts) mit zellweiser Positivitätsgrenze
// (Aufarbeitung Abschnitte 3.6 und 4.1).

import type { Coefficients } from "../../../../../../src/sim/ref/coefficients";
import { diagonal, netHeatInflow } from "./operator";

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
  const d = diagonal(c);
  let dtMax = Number.POSITIVE_INFINITY;
  for (let p = 0; p < d.length; p++) {
    if (c.fixed[p] === 1) continue;
    const dp = d[p] ?? 0;
    if (dp > 0) dtMax = Math.min(dtMax, (c.cap[p] ?? 0) / dp);
  }
  return dtMax;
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
