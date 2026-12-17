// RKL2-Superzeitschritte (Runge-Kutta-Legendre, 2. Ordnung) für das Leitungsschema aus Task_04.
// Verfahren, Stabilitätsgrenze und Bilanzgewichte: docs/research/Task_05-gpu-waermeleitung-rkl2.md,
// Abschnitte 2 und 3.1. Die Stufen arbeiten in Zuwachsform d_j = Y_j − Y_0 (wie der GPU-Kernel).

import type { Coefficients } from "./coefficients";
import { powerTermsPlan } from "./energy";
import { maxStableDt, StabilityError, stepExplicit } from "./explicit";
import { scaledInflow } from "./operator";
import type { Side } from "./problem";

export interface Rkl2Coefficients {
  s: number;
  /** w_1 = 4/(s²+s−2) (für s = 1 nicht definiert: NaN) */
  w1: number;
  /** Index j = 0 … s; Einträge für j < 2 sind 0 */
  mu: number[];
  nu: number[];
  /** μ̃_j, j = 1 … s */
  muTilde: number[];
  /** γ̃_j, j = 2 … s */
  gammaTilde: number[];
  /** Bilanzgewichte β_k (k = 0 … s−1): E(Tⁿ⁺¹) − E(Tⁿ) = τ Σ β_k P(Y_k) */
  beta: number[];
}

const bj = (j: number): number => (j < 2 ? 1 / 3 : (j * j + j - 2) / (2 * j * (j + 1)));

/** Koeffizienten für s Stufen; s = 1 ist Euler vorwärts. */
export function rkl2Coefficients(s: number): Rkl2Coefficients {
  if (!Number.isInteger(s) || s < 1) throw new RangeError(`Stufenzahl s = ${s} ungültig`);
  if (s === 1)
    return { s, w1: Number.NaN, mu: [0, 0], nu: [0, 0], muTilde: [0, 1], gammaTilde: [0, 0], beta: [1] };
  const w1 = 4 / (s * s + s - 2);
  const mu = [0, 0];
  const nu = [0, 0];
  const muTilde = [0, bj(1) * w1];
  const gammaTilde = [0, 0];
  for (let j = 2; j <= s; j++) {
    const m = ((2 * j - 1) / j) * (bj(j) / bj(j - 1));
    mu.push(m);
    nu.push((-(j - 1) / j) * (bj(j) / bj(j - 2)));
    muTilde.push(m * w1);
    gammaTilde.push(-(1 - bj(j - 1)) * m * w1);
  }
  // Bilanzgewichte: e_j = μ_j e_{j−1} + ν_j e_{j−2} + μ̃_j τ P_{j−1} + γ̃_j τ P_0 (Vektor über P_0 … P_{s−1})
  let ePrev2 = new Array<number>(s).fill(0);
  let ePrev = new Array<number>(s).fill(0);
  ePrev[0] = muTilde[1] as number;
  for (let j = 2; j <= s; j++) {
    const e = ePrev.map((v, k) => (mu[j] as number) * v + (nu[j] as number) * (ePrev2[k] as number));
    e[j - 1] = (e[j - 1] as number) + (muTilde[j] as number);
    e[0] = (e[0] as number) + (gammaTilde[j] as number);
    ePrev2 = ePrev;
    ePrev = e;
  }
  return { s, w1, mu, nu, muTilde, gammaTilde, beta: ePrev };
}

/** Größter stabiler Superschritt für s Stufen: Δt_pos·(s²+s−2)/4 (s ≥ 2), Δt_pos für s = 1. */
export function rkl2MaxDt(s: number, dtPos: number): number {
  return s === 1 ? dtPos : (dtPos * (s * s + s - 2)) / 4;
}

/** Kleinste Stufenzahl s ≥ 2 mit rkl2MaxDt(s, dtPos) ≥ τ. */
export function rkl2Stages(tau: number, dtPos: number): number {
  const r = tau / dtPos;
  let s = Math.max(2, Math.ceil((-1 + Math.sqrt(9 + 16 * r)) / 2));
  // Rundung der Wurzel absichern
  while (rkl2MaxDt(s, dtPos) < tau) s++;
  while (s > 2 && rkl2MaxDt(s - 1, dtPos) >= tau) s--;
  return s;
}

/** Zugeführte Energie eines Schritts je Term, J/m (positiv = in die freien Zellen). */
export interface SuppliedEnergy extends Record<Side, number> {
  source: number;
  fixed: number;
  /** Strahlung (Task_16): Netto-Zufuhr der linearisierten Strahlungsquellen; fehlt ohne Strahlung */
  radiation?: number;
  /**
   * Wärmetropfer (Task_35): Σ P·Δt, als eigener Posten aus `radiation` herausgerechnet (der Tropfer läuft
   * rechnerisch über die Zellquellen); fehlt ohne Tropfer
   */
  brush?: number;
  /** Wärmeverlust in die Tiefe (Task_36); fehlt ohne */
  depth?: number;
  /** Wärmeaustausch mit Partikeln (Task_39), wie `brush` aus `radiation` herausgerechnet; fehlt ohne */
  particles?: number;
  /** Stoßwärme der Partikel, „mechanische Arbeit“ (Task_39), wie `brush`; fehlt ohne */
  mechanical?: number;
  total: number;
}

const DT_SLACK = 1e-12;

/**
 * Arbeitsfelder der Stufen (Task_71): einmal je Feldlänge angelegt und wiederverwendet statt je Schritt sieben
 * neue `Float64Array`. Der Kern ist nicht wiedereintrittsfähig (`onStage` rechnet nur Bilanzen); Worker und
 * Tests laufen einsträngig.
 */
interface Workspace {
  m0: Float64Array;
  dA: Float64Array;
  dB: Float64Array;
  dC: Float64Array;
  Y: Float64Array;
  mY: Float64Array;
}
let workspace: Workspace | null = null;

function getWorkspace(n: number): Workspace {
  if (workspace?.m0.length !== n) {
    workspace = {
      m0: new Float64Array(n),
      dA: new Float64Array(n),
      dB: new Float64Array(n),
      dC: new Float64Array(n),
      Y: new Float64Array(n),
      mY: new Float64Array(n),
    };
  }
  return workspace;
}

function rkl2Core(
  c: Coefficients,
  T: Float64Array,
  tau: number,
  s: number,
  onStage: ((Y: Float64Array, weight: number) => void) | null,
): Float64Array<ArrayBuffer> {
  if (!(tau > 0 && Number.isFinite(tau))) throw new RangeError(`τ = ${tau} muss endlich und > 0 sein`);
  const dtPos = maxStableDt(c);
  const tauMax = rkl2MaxDt(s, dtPos);
  if (tau > tauMax * (1 + DT_SLACK)) throw new StabilityError(tau, tauMax);
  const k = rkl2Coefficients(s);
  if (s === 1) {
    onStage?.(T, tau);
    return stepExplicit(c, T, tau);
  }
  const n = T.length;
  const { fixed } = c;
  const ws = getWorkspace(n);
  const { m0, Y, mY } = ws;
  // M·Y = R(Y)/Cap (fest: 0) in einem Durchlauf (vorher netHeatInflow + Division, gleiche Werte)
  scaledInflow(c, T, m0);
  onStage?.(T, (k.beta[0] as number) * tau);
  let dPrev2 = ws.dA;
  let dPrev = ws.dB;
  let d = ws.dC;
  dPrev2.fill(0); // d_0 = 0
  const mt1 = (k.muTilde[1] as number) * tau;
  // d_1 und gleich Y_1 = T + d_1 für die erste Stufe
  for (let p = 0; p < n; p++) {
    const v = mt1 * (m0[p] as number);
    dPrev[p] = v;
    Y[p] = (T[p] as number) + v;
  }
  for (let j = 2; j <= s; j++) {
    scaledInflow(c, Y, mY);
    onStage?.(Y, (k.beta[j - 1] as number) * tau);
    const mu = k.mu[j] as number;
    const nu = j === 2 ? 0 : (k.nu[j] as number); // d_0 = 0
    const mt = (k.muTilde[j] as number) * tau;
    const gt = (k.gammaTilde[j] as number) * tau;
    // d_j und gleich Y_{j} = T + d_j für die nächste Stufe (nach der letzten Stufe ungenutzt)
    for (let p = 0; p < n; p++) {
      const v =
        fixed[p] === 1
          ? 0
          : mu * (dPrev[p] as number) +
            nu * (dPrev2[p] as number) +
            mt * (mY[p] as number) +
            gt * (m0[p] as number);
      d[p] = v;
      Y[p] = (T[p] as number) + v;
    }
    [dPrev2, dPrev, d] = [dPrev, d, dPrev2];
  }
  // nach der letzten Stufe ist Y = T + d_s; feste Zellen erhalten T_fix
  const out = new Float64Array(n);
  const { fixedT } = c;
  for (let p = 0; p < n; p++) out[p] = fixed[p] === 1 ? (fixedT[p] as number) : (Y[p] as number);
  return out;
}

/**
 * Ein RKL2-Superschritt der Länge τ mit s Stufen (s = 1: Euler vorwärts = stepExplicit).
 * Wirft StabilityError für τ > Δt_pos·(s²+s−2)/4.
 */
export function stepRkl2(
  c: Coefficients,
  T: Float64Array,
  tau: number,
  s: number,
): Float64Array<ArrayBuffer> {
  return rkl2Core(c, T, tau, s, null);
}

/** Wie stepRkl2, zusätzlich die exakt zugeführte Energie je Term (Aufarbeitung 2.5). */
export function stepRkl2Balanced(
  c: Coefficients,
  T: Float64Array,
  tau: number,
  s: number,
): { T: Float64Array<ArrayBuffer>; supplied: SuppliedEnergy } {
  const sup: SuppliedEnergy = {
    west: 0,
    east: 0,
    south: 0,
    north: 0,
    source: 0,
    fixed: 0,
    radiation: 0,
    ...(c.depth ? { depth: 0 } : {}),
    total: 0,
  };
  // Teile der Leistungsterme, die nicht von Y abhängen, einmal je Schritt (Task_71, bitgleich)
  const terms = powerTermsPlan(c);
  const out = rkl2Core(c, T, tau, s, (Y, w) => {
    const p = terms(Y);
    sup.west += w * p.west;
    sup.east += w * p.east;
    sup.south += w * p.south;
    sup.north += w * p.north;
    sup.source += w * p.source;
    sup.fixed += w * p.fixed;
    sup.radiation = (sup.radiation ?? 0) + w * p.radiation;
    if (c.depth) sup.depth = (sup.depth ?? 0) + w * p.depth;
    sup.total += w * p.total;
  });
  return { T: out, supplied: sup };
}
