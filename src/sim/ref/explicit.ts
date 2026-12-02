// Expliziter Schritt (Euler vorwärts) mit zellweiser Positivitätsgrenze
// (Aufarbeitung Abschnitte 3.6 und 4.1).

import type { Coefficients } from "./coefficients";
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
