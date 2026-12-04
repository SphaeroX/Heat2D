// Kennzahlen und Regime-Anzeige (Task_14). Festlegung und Quellen: docs/research/Task_14-konvektion-kopplung.md,
// Abschnitt 5. Rein, ohne DOM/GPU.

import { GRAVITY } from "./ref/convection";

/** Übergang frei (senkrechte Platte, Lehrbuch) */
export const RA_TURBULENT = 1e9;
/** Orientierung erzwungene Strömung (eben, gerundet) */
export const RE_TURBULENT = 2000;
/** Mindestzellen je Grenzschicht */
export const MIN_LAYER_CELLS = 3;
/** Warnschwelle β·ΔT (Boussinesq) */
export const BOUSSINESQ_LIMIT = 0.1;

export interface FluidProps {
  rho: number;
  mu: number;
  cp: number;
  k: number;
  /** 1/K (0 = kein Auftrieb) */
  beta: number;
}

export type RegimeKind = "laminar" | "underresolved" | "turbulent";

export interface RegimeResult {
  pr: number;
  ra: number;
  re: number;
  gr: number;
  /** Grenzschichtdicke in Zellen (kleinere aus thermischer und viskoser), Infinity ohne Grenzschicht */
  layerCells: number;
  regime: RegimeKind;
  boussinesqWarning: boolean;
}

/**
 * Kennzahlen aus charakteristischer Länge L (m), Temperaturspanne ΔT (K), Geschwindigkeit U (m/s) und Zellweite h (m).
 */
export function classifyRegime(o: {
  fluid: FluidProps;
  L: number;
  dT: number;
  U: number;
  h: number;
  /** |g|, m/s² (Task_32; fehlt: Normfallbeschleunigung) */
  g?: number;
}): RegimeResult {
  const { fluid: f, L, h } = o;
  const dT = Math.max(0, o.dT);
  const U = Math.max(0, o.U);
  const nu = f.mu / f.rho;
  const alpha = f.k / (f.rho * f.cp);
  const pr = nu / alpha;
  const ra = ((o.g ?? GRAVITY) * f.beta * dT * L ** 3) / (nu * alpha);
  const re = (U * L) / nu;
  const gr = ra / pr;
  const dTh = ra > 0 ? L * ra ** -0.25 : Number.POSITIVE_INFINITY;
  const dV = re > 0 ? L * re ** -0.5 : Number.POSITIVE_INFINITY;
  const layerCells = Math.min(dTh, dV) / h;
  let regime: RegimeKind = "laminar";
  if (ra > RA_TURBULENT || re > RE_TURBULENT) regime = "turbulent";
  else if (layerCells < MIN_LAYER_CELLS) regime = "underresolved";
  return { pr, ra, re, gr, layerCells, regime, boussinesqWarning: f.beta * dT > BOUSSINESQ_LIMIT };
}

/** Nusselt-Zahl an einer Messlinie: Q (W/m) durch die Linie der Länge ℓ, Bezug L, k des Fluids, ΔT. */
export function nusselt(o: { q: number; length: number; L: number; k: number; dT: number }): number {
  if (!(o.dT > 0) || !(o.length > 0)) return Number.NaN;
  return ((o.q / o.length) * o.L) / (o.k * o.dT);
}
