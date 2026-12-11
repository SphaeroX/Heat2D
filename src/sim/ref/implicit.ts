// Rückwärts-Euler-Schritt und stationärer Löser (Aufarbeitung Abschnitte 3.6 und 5).
// System über alle Zellen: freie Zeilen nach 3.6, feste Zeilen als Identität mit rechter Seite 0
// (die Kopplung G·T_fix steht auf der rechten Seite) → symmetrisch positiv definit.

import { boundaryCell, type Coefficients } from "./coefficients";
import { fineLevel, type MgOptions, MultigridPreconditioner } from "./multigrid";
import { diagonal, netHeatInflow } from "./operator";
import { type PcgOptions, type PcgResult, solvePcg } from "./pcg";
import { SIDES } from "./problem";

export class SingularProblemError extends Error {
  constructor() {
    super(
      "Stationäres Problem ist singulär: keine feste Temperatur, kein Dirichlet- oder Robin-Rand an freien Zellen (Lösung nur bis auf eine Konstante bestimmt)",
    );
    this.name = "SingularProblemError";
  }
}

/** Optionen der impliziten/stationären Löser. */
export interface ImplicitOptions extends PcgOptions {
  /**
   * Mehrgitter-V-Zyklus als Vorkonditionierer (MGPCG, Aufarbeitung Task_11) statt Jacobi.
   * `{}` = Standardeinstellungen.
   */
  multigrid?: MgOptions;
}

export interface SolveResult extends PcgResult {
  T: Float64Array<ArrayBuffer>;
}

/**
 * out = M·v; `mDiag` = c_p + D_p (freie Zeilen). Nebendiagonale −G nur zwischen freien Zellen
 * (feste Einträge von v zählen als 0); feste Zeilen sind Identität.
 */
function applySystem(c: Coefficients, cDiag: Float64Array, v: Float64Array, out: Float64Array): void {
  const { nx, ny } = c.grid;
  const { gx, gy, fixed } = c;
  const free = (p: number): number => (fixed[p] === 1 ? 0 : (v[p] ?? 0));
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const p = j * nx + i;
      if (fixed[p] === 1) {
        out[p] = v[p] ?? 0;
        continue;
      }
      let r = (cDiag[p] ?? 0) * (v[p] ?? 0);
      if (i > 0) r -= (gx[j * (nx - 1) + i - 1] ?? 0) * free(p - 1);
      if (i < nx - 1) r -= (gx[j * (nx - 1) + i] ?? 0) * free(p + 1);
      if (j > 0) r -= (gy[p - nx] ?? 0) * free(p - nx);
      if (j < ny - 1) r -= (gy[p] ?? 0) * free(p + nx);
      out[p] = r;
    }
  }
}

/**
 * Beträge der Flussanteile von M in Flussform (Task_58, `PcgOptions.fluxMagnitude`):
 * out_p = s_p·|v_p| + Σ_{N frei} G_pN·|v_p − v_N| mit s_p = mDiag_p − Σ_{N frei} G_pN (Kapazität/Δt, Rand,
 * Tiefe, Kopplung an feste Zellen); feste Zeilen |v_p|. Ein konstanter Anteil von v zählt nur über s_p.
 */
function fluxMagnitude(c: Coefficients, mDiag: Float64Array): (v: Float64Array, out: Float64Array) => void {
  const { nx, ny } = c.grid;
  const { gx, gy, fixed } = c;
  const n = nx * ny;
  const isFree = (p: number) => fixed[p] !== 1;
  const sink = new Float64Array(n);
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const p = j * nx + i;
      if (!isFree(p)) continue;
      let g = 0;
      if (i > 0 && isFree(p - 1)) g += gx[j * (nx - 1) + i - 1] as number;
      if (i < nx - 1 && isFree(p + 1)) g += gx[j * (nx - 1) + i] as number;
      if (j > 0 && isFree(p - nx)) g += gy[p - nx] as number;
      if (j < ny - 1 && isFree(p + nx)) g += gy[p] as number;
      sink[p] = Math.max(0, (mDiag[p] as number) - g);
    }
  return (v, out) => {
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const p = j * nx + i;
        const vp = v[p] as number;
        if (!isFree(p)) {
          out[p] = Math.abs(vp);
          continue;
        }
        let s = (sink[p] as number) * Math.abs(vp);
        if (i > 0 && isFree(p - 1))
          s += (gx[j * (nx - 1) + i - 1] as number) * Math.abs(vp - (v[p - 1] as number));
        if (i < nx - 1 && isFree(p + 1))
          s += (gx[j * (nx - 1) + i] as number) * Math.abs(vp - (v[p + 1] as number));
        if (j > 0 && isFree(p - nx)) s += (gy[p - nx] as number) * Math.abs(vp - (v[p - nx] as number));
        if (j < ny - 1 && isFree(p + nx)) s += (gy[p] as number) * Math.abs(vp - (v[p + nx] as number));
        out[p] = s;
      }
  };
}

/**
 * Gemeinsamer Kern in Zuwachsform: M·δ = R(T⁰) mit M = diag(c) + L, T = T⁰ + δ (Abschnitt 3.6/5).
 * c_p = Cap_p/Δt (implizit) bzw. 0 (stationär). Die Zuwachsform vermeidet die Auslöschung D·T − ΣG·T_N,
 * die bei großem Δt nahe dem Gleichgewicht sonst die Energiebilanz verrauscht.
 */
function solveSystem(
  c: Coefficients,
  capOverDt: Float64Array,
  invDt: number,
  t0: Float64Array,
  opts: ImplicitOptions,
): SolveResult {
  const n = c.cap.length;
  const d = diagonal(c);
  const mDiag = new Float64Array(n);
  for (let p = 0; p < n; p++) mDiag[p] = c.fixed[p] === 1 ? 1 : (capOverDt[p] ?? 0) + (d[p] ?? 0);
  // Thermistor mit α < 0 (Task_35): linearisierter Anteil in der Diagonale (Newton-Schritt der Kennlinie)
  const aimp = c.rad?.Aimp;
  if (aimp)
    for (let p = 0; p < n; p++) if (c.fixed[p] !== 1) mDiag[p] = (mDiag[p] as number) + (aimp[p] as number);

  // Ausgangsfeld mit festen Zellen auf T_fix; rechte Seite = Netto-Zufuhr R(T⁰), feste Zeilen 0.
  const base = new Float64Array(n);
  for (let p = 0; p < n; p++) base[p] = c.fixed[p] === 1 ? (c.fixedT[p] ?? 0) : (t0[p] ?? 0);
  const b = netHeatInflow(c, base);
  for (let p = 0; p < n; p++) if (c.fixed[p] === 1) b[p] = 0;

  // Deflation mit w = 1 auf freien Zellen: Summe der Residuen = 0 → Energiebilanz exakt (Abschnitt 5/6)
  const w = new Float64Array(n);
  for (let p = 0; p < n; p++) w[p] = c.fixed[p] === 1 ? 0 : 1;
  const delta = new Float64Array(n);
  const pcgOpts: PcgOptions = { deflation: w, fluxMagnitude: fluxMagnitude(c, mDiag), ...opts };
  if (opts.multigrid) {
    const mg = new MultigridPreconditioner(fineLevel(c), opts.multigrid, invDt);
    pcgOpts.precondition = (r, z) => mg.apply(r, z);
  }
  const res = solvePcg((v, out) => applySystem(c, mDiag, v, out), mDiag, b, delta, pcgOpts);
  for (let p = 0; p < n; p++) base[p] = (base[p] ?? 0) + (c.fixed[p] === 1 ? 0 : (delta[p] ?? 0));
  return { T: base, ...res };
}

/** Ein Rückwärts-Euler-Schritt. */
export function stepImplicit(
  c: Coefficients,
  T: Float64Array,
  dt: number,
  opts: ImplicitOptions = {},
): SolveResult {
  if (!(dt > 0 && Number.isFinite(dt))) throw new RangeError(`Δt = ${dt} muss endlich und > 0 sein`);
  const capOverDt = c.cap.map((v) => v / dt);
  return solveSystem(c, capOverDt, 1 / dt, T, opts);
}

/** true, wenn mindestens eine freie Zelle an eine feste Zelle grenzt oder einen Rand mit A > 0 hat. */
export function isAnchored(c: Coefficients): boolean {
  let anyFree = false;
  let anyFixed = false;
  for (const f of c.fixed) {
    if (f === 1) anyFixed = true;
    else anyFree = true;
  }
  if (!anyFree) return true;
  if (c.depth && c.depth.A > 0) return true;
  // k > 0 überall → jede Zusammenhangskomponente freier Zellen grenzt an eine feste Zelle, sobald es eine gibt.
  if (anyFixed) return true;
  for (const side of SIDES) {
    const A = c.sides[side].A;
    for (let s = 0; s < A.length; s++) {
      if ((A[s] ?? 0) > 0 && c.fixed[boundaryCell(c.grid, side, s)] !== 1) return true;
    }
  }
  return false;
}

export interface SteadyOptions extends ImplicitOptions {
  /** Ausgangsfeld, von dem aus der Zuwachs gelöst wird (Standard: 0) */
  initial?: Float64Array;
}

/** Stationäre Lösung 0 = R_p(T); wirft SingularProblemError bzw. ConvergenceError. */
export function solveSteady(c: Coefficients, opts: SteadyOptions = {}): SolveResult {
  if (!isAnchored(c)) throw new SingularProblemError();
  const n = c.cap.length;
  return solveSystem(c, new Float64Array(n), 0, opts.initial ?? new Float64Array(n), opts);
}
