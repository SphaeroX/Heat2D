// Konvektion: Kopplung von Strömung und Temperatur in f64 (Orakel für die GPU, Task_14).
// Aufarbeitung: docs/research/Task_14-konvektion-kopplung.md – Advektion in Flussform (3.1), Heun über
// Advektion + Leitung (3.2), Auftrieb in beiden Strömungsstufen (3.3), Bilanz (3.4).
// Temperaturen in K (oder beliebig verschoben), Flüsse je Meter Tiefe.

import { type Inflow, type SideValues, sideValue } from "../inflow";
import type { Coefficients } from "./coefficients";
import {
  type FlowGeometry,
  type FlowProblem,
  type FlowState,
  flowTimeStep,
  muscl,
  stepFlow,
  uIndex,
  vIndex,
} from "./flow";
import { netHeatInflow } from "./operator";
import { SIDES, type Side } from "./problem";
import { type ScalarGeometry, scalarDtLimit, scalarGeometry, stepScalar } from "./scalar";

/** Normfallbeschleunigung, m/s² (wirkt in −y). */
export const GRAVITY = 9.80665;

/** Zeitschritt der Kopplung höchstens dieser Bruchteil der expliziten Leitungsgrenze (Aufarbeitung 3.2). */
export const COUPLED_DT_FACTOR = 0.8;

export interface ConvectionParams {
  /** volumetrische Wärmekapazität des Fluids ρ c_p, J/(m³·K) */
  cf: number;
  /** g·β, m/(s²·K) (0 = kein Auftrieb) */
  gBeta: number;
  /** Bezugstemperatur des Auftriebs und Temperatur einströmenden Fluids, K (bzw. gleich verschoben wie T) */
  tb: number;
  /** Temperatur einströmenden Fluids je Seite (Task_63), K; fehlt: `tb` an allen Seiten */
  tin?: SideValues;
  /**
   * Richtung der Schwerkraft (Task_32): gleichförmig als Einheitsvektor von g (fehlt: (0, −1), bisheriger
   * v-Pfad) oder radial zum Zentrum (x, y in m, Ursprung linke untere Gebietsecke). Betrag steckt in gBeta.
   */
  gravity?: BuoyancyGravity;
}

/** Richtung des Auftriebs im Löser: Einheitsvektor von g bzw. Zentrum der Zentralkraft (m). */
export type BuoyancyGravity =
  | { kind: "uniform"; x: number; y: number }
  | { kind: "radial"; x: number; y: number };

/** Bisheriger Pfad (nur v-Knoten, bitgleich)? */
export function isDefaultBuoyancy(g: BuoyancyGravity | undefined): boolean {
  return g === undefined || (g.kind === "uniform" && g.x === 0 && g.y === -1);
}

/** Volumenströme je MAC-Fläche (m²/s je m Tiefe): fu = θ_u u Δy, fv = θ_v v Δx. */
export function faceFluxes(
  geo: FlowGeometry,
  u: Float64Array,
  v: Float64Array,
  fu: Float64Array = new Float64Array(u.length),
  fv: Float64Array = new Float64Array(v.length),
): { fu: Float64Array; fv: Float64Array } {
  for (let k = 0; k < u.length; k++) fu[k] = (geo.tu[k] as number) * (u[k] as number) * geo.dy;
  for (let k = 0; k < v.length; k++) fv[k] = (geo.tv[k] as number) * (v[k] as number) * geo.dx;
  return { fu, fv };
}

/**
 * Auftrieb g β (T_v − T_b) an freien v-Knoten (T_v = Mittel der beiden Zellen), m/s². Andere Knoten 0.
 * Addiert in `out` (vorher füllen).
 */
export function addBuoyancy(
  geo: FlowGeometry,
  T: Float64Array,
  gBeta: number,
  tb: number,
  out: Float64Array,
): void {
  if (gBeta === 0) return;
  const { nx, ny } = geo;
  for (let j = 1; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const k = vIndex(nx, i, j);
      if (geo.vKind[k] !== 0) continue;
      const tv = 0.5 * ((T[(j - 1) * nx + i] as number) + (T[j * nx + i] as number));
      out[k] = (out[k] as number) + gBeta * (tv - tb);
    }
  }
}

/**
 * Auftrieb f = −β (T̄ − T_b) g an freien u- und v-Knoten (Task_32, Aufarbeitung 2), addiert in `outU`/`outV`.
 * Standardrichtung: exakt `addBuoyancy` (v-Knoten). Gleichförmig: b = −gβ·d. Radial: b aus dem diskreten
 * Gradienten von r (Abstände der Zellmitten) – well-balanced für T linear in r.
 */
export function addBuoyancyForces(
  geo: FlowGeometry,
  T: Float64Array,
  params: ConvectionParams,
  outU: Float64Array,
  outV: Float64Array,
): void {
  const { gBeta, tb, gravity } = params;
  if (gBeta === 0) return;
  if (gravity === undefined || isDefaultBuoyancy(gravity)) {
    addBuoyancy(geo, T, gBeta, tb, outV);
    return;
  }
  const { nx, ny, dx, dy } = geo;
  let r: Float64Array | undefined;
  if (gravity.kind === "radial") {
    r = new Float64Array(nx * ny);
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++)
        r[j * nx + i] = Math.hypot((i + 0.5) * dx - gravity.x, (j + 0.5) * dy - gravity.y);
  }
  const bu = -gBeta * gravity.x;
  const bv = -gBeta * gravity.y;
  for (let j = 0; j < ny; j++) {
    for (let i = 1; i < nx; i++) {
      const k = uIndex(nx, i, j);
      if (geo.uKind[k] !== 0) continue;
      const pW = j * nx + i - 1;
      const pE = pW + 1;
      const b = r ? (gBeta * ((r[pE] as number) - (r[pW] as number))) / dx : bu;
      if (b === 0) continue;
      const tu = 0.5 * ((T[pW] as number) + (T[pE] as number));
      outU[k] = (outU[k] as number) + b * (tu - tb);
    }
  }
  for (let j = 1; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const k = vIndex(nx, i, j);
      if (geo.vKind[k] !== 0) continue;
      const pS = (j - 1) * nx + i;
      const pN = j * nx + i;
      const b = r ? (gBeta * ((r[pN] as number) - (r[pS] as number))) / dy : bv;
      if (b === 0) continue;
      const tv = 0.5 * ((T[pS] as number) + (T[pN] as number));
      outV[k] = (outV[k] as number) + b * (tv - tb);
    }
  }
}

/**
 * Zeitschritt der Kopplung: CFL der Strömung (`flowTimeStep`) und zusätzlich das Beschleunigungskriterium
 * Δt ≤ √(CFL·h/|a|max) mit der Auftriebsbeschleunigung an allen freien u- und v-Knoten (Task_32) – sonst beschleunigt
 * der Auftrieb ruhende Luft in einem langen Schritt weit über die CFL-Grenze (Befund Task_17). Ventilatoren
 * zählen nicht (weiche Vorgabe κ = ½/Δt begrenzt sich selbst).
 */
export function coupledTimeStep(
  pr: FlowProblem,
  geo: FlowGeometry,
  st: { flow: FlowState; T: Float64Array; scalars?: readonly CoupledScalar[] },
  params: ConvectionParams,
  cfl: number,
  dtMax = Infinity,
): number {
  let dtLim = dtMax;
  // Diffusionsgrenze der Skalare (Task_60, Aufarbeitung Task_59 5.3)
  for (const sc of st.scalars ?? []) dtLim = Math.min(dtLim, scalarDtLimit(sc.D, geo.dx, geo.dy));
  const dt = flowTimeStep(pr, geo, st.flow, cfl, dtLim);
  if (params.gBeta === 0) return dt;
  const au = new Float64Array(st.flow.u.length);
  const a = new Float64Array(st.flow.v.length);
  addBuoyancyForces(geo, buoyancyTemperature(st.T, st.scalars), params, au, a);
  let amax = 0;
  for (const x of au) amax = Math.max(amax, Math.abs(x));
  for (const x of a) amax = Math.max(amax, Math.abs(x));
  return amax > 0 ? Math.min(dt, Math.sqrt((cfl * Math.min(geo.dx, geo.dy)) / amax)) : dt;
}

/**
 * Ventilatoren als weiche Geschwindigkeitsvorgabe: f = w κ (U_soll − u), κ = 1/(2Δt) (Aufarbeitung 2).
 * `target`/`weight` je Knoten (u-Knoten bzw. v-Knoten); addiert in `out` an freien Knoten.
 */
export function addFanForce(
  kind: Uint8Array,
  vel: Float64Array,
  target: Float64Array,
  weight: Float64Array,
  dt: number,
  out: Float64Array,
): void {
  if (!(dt > 0)) return;
  const kappa = 0.5 / dt;
  for (let k = 0; k < vel.length; k++) {
    const w = weight[k] as number;
    if (w === 0 || kind[k] !== 0) continue;
    out[k] = (out[k] as number) + w * kappa * ((target[k] as number) - (vel[k] as number));
  }
}

/** Advektive Zufuhr über die Ränder (Enthalpie, W/m) und aus festen Zellen in freie (W/m). */
export interface AdvectionPower extends Record<Side, number> {
  fixed: number;
}

export function emptyAdvectionPower(): AdvectionPower {
  return { west: 0, east: 0, south: 0, north: 0, fixed: 0 };
}

/**
 * Advektive Wärmeströme je MAC-Fläche (W/m, positiv in +x bzw. +y): ρc_p F T_Fläche mit MUSCL (van Leer),
 * am Gebietsrand einströmend `tin` (Zahl oder Wert je Seite, Task_63), ausströmend T_p. Gemeinsam für `advectionRate` und die
 * Wärmestromsensoren (Task_37) – dieselbe Funktion von beiden Seiten.
 */
export function advectiveFaceFlux(
  nx: number,
  ny: number,
  T: ArrayLike<number>,
  fu: ArrayLike<number>,
  fv: ArrayLike<number>,
  cf: number,
  tin: Inflow,
): { hx: (i: number, j: number) => number; hy: (i: number, j: number) => number } {
  const tw = sideValue(tin, "west");
  const te = sideValue(tin, "east");
  const ts = sideValue(tin, "south");
  const tn = sideValue(tin, "north");
  const t = (i: number, j: number) => T[j * nx + i] as number;
  const tOr = (i: number, j: number) => (i >= 0 && i < nx && j >= 0 && j < ny ? t(i, j) : Number.NaN);
  // Wärmestrom durch die x-Fläche (i, j) zwischen Zelle (i−1, j) und (i, j), positiv in +x
  const hx = (i: number, j: number): number => {
    const F = fu[uIndex(nx, i, j)] as number;
    if (F === 0) return 0;
    if (i === 0) return cf * F * (F > 0 ? tw : t(0, j));
    if (i === nx) return cf * F * (F > 0 ? t(nx - 1, j) : te);
    return cf * F * muscl(F, tOr(i - 2, j), t(i - 1, j), t(i, j), tOr(i + 1, j));
  };
  const hy = (i: number, j: number): number => {
    const F = fv[vIndex(nx, i, j)] as number;
    if (F === 0) return 0;
    if (j === 0) return cf * F * (F > 0 ? ts : t(i, 0));
    if (j === ny) return cf * F * (F > 0 ? t(i, ny - 1) : tn);
    return cf * F * muscl(F, tOr(i, j - 2), t(i, j - 1), t(i, j), tOr(i, j + 1));
  };
  return { hx, hy };
}

/**
 * Netto-Zufuhr durch Advektion je Zelle A_p (W/m) für das Temperaturfeld T bei den Flächenflüssen
 * (fu, fv). Gebietsrand: einströmend mit `tin`, ausströmend mit T_p. Jede Fläche wird von beiden Seiten
 * mit derselben Funktion berechnet → innere Flüsse heben sich exakt auf. Feste Zellen bekommen ihren
 * Wert ebenfalls (der Aufrufer ignoriert ihn); `power` erhält die Randterme freier Zellen und den
 * Fluss aus festen in freie Zellen.
 */
export function advectionRate(
  nx: number,
  ny: number,
  fixed: Uint8Array,
  T: Float64Array,
  fu: Float64Array,
  fv: Float64Array,
  cf: number,
  tin: Inflow,
  out: Float64Array = new Float64Array(T.length),
  power?: AdvectionPower,
): Float64Array {
  const { hx, hy } = advectiveFaceFlux(nx, ny, T, fu, fv, cf, tin);
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const p = j * nx + i;
      const w = hx(i, j);
      const e = hx(i + 1, j);
      const s = hy(i, j);
      const n = hy(i, j + 1);
      out[p] = w - e + s - n;
      if (!power) continue;
      if (fixed[p] === 1) {
        // nur innere Flächen; Fluss aus der festen Zelle in freie Nachbarn = −(Zufuhr in die feste Zelle)
        let a = 0;
        if (i > 0 && fixed[p - 1] !== 1) a += w;
        if (i < nx - 1 && fixed[p + 1] !== 1) a -= e;
        if (j > 0 && fixed[p - nx] !== 1) a += s;
        if (j < ny - 1 && fixed[p + nx] !== 1) a -= n;
        power.fixed -= a;
        continue;
      }
      if (i === 0) power.west += w;
      if (i === nx - 1) power.east -= e;
      if (j === 0) power.south += s;
      if (j === ny - 1) power.north -= n;
    }
  }
  return out;
}

/**
 * Passiver Skalar der gekoppelten Rechnung (Task_60): Feld in Differenzform w = c − c_b je Zelle, Diffusivität
 * D (m²/s) und Wert einströmenden Fluids w_in. Zellen ohne Fluid (ε_eff = 0) bleiben unverändert.
 */
export interface CoupledScalar {
  w: Float64Array;
  D: number;
  /** Wert einströmenden Fluids: Zahl oder je Seite (Task_63) */
  win: Inflow;
  /**
   * Auftriebsanteil (Task_61) r in K je Einheit von w: der Auftrieb rechnet mit T + r·w (Feuchte: r = β_q/β,
   * virtuelle Temperatur); fehlt bzw. 0: passiv
   */
  buoyancy?: number;
}

/**
 * Temperatur für den Auftrieb (Task_61): T + Σ r_k·w_k über die Skalare mit Auftriebsanteil; ohne solche Skalare
 * dasselbe Feld T (bitgleich).
 */
export function buoyancyTemperature(T: Float64Array, scalars?: readonly CoupledScalar[]): Float64Array {
  const act = scalars?.filter((s) => s.buoyancy !== undefined && s.buoyancy !== 0) ?? [];
  if (act.length === 0) return T;
  const out = Float64Array.from(T);
  for (const s of act) {
    const r = s.buoyancy as number;
    for (let p = 0; p < out.length; p++) out[p] = (out[p] as number) + r * (s.w[p] as number);
  }
  return out;
}

/** Zustand der gekoppelten f64-Rechnung. */
export interface CoupledState {
  flow: FlowState;
  /** Temperatur je Zelle, K */
  T: Float64Array;
  time: number;
  steps: number;
  /** Skalare (Task_60), mit denselben Flächenflüssen und demselben Δt wie T fortgeschrieben */
  scalars?: CoupledScalar[];
}

const SCALAR_GEO = new WeakMap<FlowGeometry, ScalarGeometry>();
function cachedScalarGeometry(pr: FlowProblem, geo: FlowGeometry): ScalarGeometry {
  let sg = SCALAR_GEO.get(geo);
  if (!sg) {
    sg = scalarGeometry(pr, geo);
    SCALAR_GEO.set(geo, sg);
  }
  return sg;
}

/** Ventilator-Vorgaben je Knoten (Zielgeschwindigkeit und Gewicht), optional. */
export interface FanNodes {
  uTarget: Float64Array;
  uWeight: Float64Array;
  vTarget: Float64Array;
  vWeight: Float64Array;
}

/** Bilanz eines gekoppelten Schritts (J/m): Zufuhr Leitung + Advektion, Quelle, ΔE der freien Zellen. */
export interface CoupledStepResult {
  /** Leitung über die Ränder je Seite + Advektion über die Ränder, J/m */
  boundary: Record<Side, number>;
  /** Wärmestrom aus festen Zellen (Leitung + Advektion), J/m */
  fixed: number;
  source: number;
  /** Wärmeverlust in die Tiefe (Task_36), J/m; fehlt ohne */
  depth?: number;
  supplied: number;
}

/**
 * Ein gekoppelter Teilschritt (Aufarbeitung 3.2/3.3): Kräfte (Auftrieb aus Tⁿ, Ventilatoren), Strömungsschritt,
 * Flächenflüsse aus uⁿ⁺¹, dann Heun für T mit Leitung + Advektion. Feste Zellen bleiben auf ihrem Wert.
 */
export function stepCoupled(
  coef: Coefficients,
  pr: FlowProblem,
  geo: FlowGeometry,
  st: CoupledState,
  dt: number,
  params: ConvectionParams,
  opts: {
    tol?: number;
    fans?: FanNodes;
    /** Partikelkraft je Masse an den Knoten (Task_39), m/s²; nur freie Knoten wirken (stepFlow) */
    particleForce?: { u: ArrayLike<number>; v: ArrayLike<number> } | null;
  } = {},
): CoupledStepResult {
  const { nx, ny } = coef.grid;
  const n = nx * ny;
  const fu0 = new Float64Array(st.flow.u.length);
  const fv0 = new Float64Array(st.flow.v.length);
  addBuoyancyForces(geo, buoyancyTemperature(st.T, st.scalars), params, fu0, fv0);
  if (opts.fans) {
    addFanForce(geo.uKind, st.flow.u, opts.fans.uTarget, opts.fans.uWeight, dt, fu0);
    addFanForce(geo.vKind, st.flow.v, opts.fans.vTarget, opts.fans.vWeight, dt, fv0);
  }
  const pf = opts.particleForce;
  if (pf) {
    for (let k = 0; k < fu0.length; k++) fu0[k] = (fu0[k] as number) + (pf.u[k] as number);
    for (let k = 0; k < fv0.length; k++) fv0[k] = (fv0[k] as number) + (pf.v[k] as number);
  }
  stepFlow(pr, geo, st.flow, dt, { tol: opts.tol, force: { u: fu0, v: fv0 } });
  const { fu, fv } = faceFluxes(geo, st.flow.u, st.flow.v);
  const fixed = coef.fixed;
  const rate = (T: Float64Array, w: number, acc: CoupledStepResult): Float64Array => {
    const r = netHeatInflow(coef, T);
    const pw = emptyAdvectionPower();
    const a = advectionRate(nx, ny, fixed, T, fu, fv, params.cf, params.tin ?? params.tb, undefined, pw);
    // Leitung über Ränder und aus festen Zellen (wie energy.ts powerTerms)
    for (const side of SIDES) {
      const { A, Tb, B } = coef.sides[side];
      let s = 0;
      for (let f = 0; f < A.length; f++) {
        const p =
          side === "west"
            ? f * nx
            : side === "east"
              ? f * nx + nx - 1
              : side === "south"
                ? f
                : (ny - 1) * nx + f;
        if (fixed[p] === 1) continue;
        s += (A[f] as number) * ((Tb[f] as number) - (T[p] as number)) + (B[f] as number);
      }
      acc.boundary[side] += w * dt * (s + pw[side]);
    }
    let fx = 0;
    const face = (pa: number, pb: number, g: number) => {
      const fa = fixed[pa] === 1;
      if (fa === (fixed[pb] === 1)) return;
      fx += fa ? g * ((T[pa] as number) - (T[pb] as number)) : g * ((T[pb] as number) - (T[pa] as number));
    };
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx - 1; i++) face(j * nx + i, j * nx + i + 1, coef.gx[j * (nx - 1) + i] as number);
    for (let j = 0; j < ny - 1; j++)
      for (let i = 0; i < nx; i++) face(j * nx + i, (j + 1) * nx + i, coef.gy[j * nx + i] as number);
    acc.fixed += w * dt * (fx + pw.fixed);
    const dl = coef.depth;
    if (dl) {
      let sd = 0;
      for (let p = 0; p < n; p++) if (fixed[p] !== 1) sd += dl.Tb - (T[p] as number);
      acc.depth = (acc.depth ?? 0) + w * dt * dl.A * sd;
    }
    for (let p = 0; p < n; p++) r[p] = (r[p] as number) + (a[p] as number);
    return r;
  };
  const acc: CoupledStepResult = {
    boundary: { west: 0, east: 0, south: 0, north: 0 },
    fixed: 0,
    source: 0,
    supplied: 0,
  };
  const T0 = st.T;
  const r0 = rate(T0, 0.5, acc);
  const T1 = new Float64Array(n);
  for (let p = 0; p < n; p++)
    T1[p] =
      fixed[p] === 1
        ? (T0[p] as number)
        : (T0[p] as number) + (dt * (r0[p] as number)) / (coef.cap[p] as number);
  const r1 = rate(T1, 0.5, acc);
  const T2 = new Float64Array(n);
  for (let p = 0; p < n; p++)
    T2[p] =
      fixed[p] === 1
        ? (T0[p] as number)
        : (T0[p] as number) + (0.5 * dt * ((r0[p] as number) + (r1[p] as number))) / (coef.cap[p] as number);
  let q = 0;
  for (let p = 0; p < n; p++) if (fixed[p] !== 1) q += coef.source[p] as number;
  acc.source = q * dt;
  acc.supplied =
    acc.boundary.west +
    acc.boundary.east +
    acc.boundary.south +
    acc.boundary.north +
    acc.fixed +
    acc.source +
    (acc.depth ?? 0);
  st.T = T2;
  if (st.scalars?.length) {
    const sg = cachedScalarGeometry(pr, geo);
    for (const sc of st.scalars) sc.w = stepScalar(sg, sc.w, fu, fv, dt, sc.D, sc.win);
  }
  st.time += dt;
  st.steps++;
  return acc;
}
