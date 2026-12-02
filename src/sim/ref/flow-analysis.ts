// Auswertung und Aufbau von Strömungsproblemen (Task_13): Problem aus Rasterfeldern, kinetische Energie,
// Divergenz, Stromfunktion, Kräfte über ein Kontrollvolumen.
// Formeln: docs/research/Task_13-stroemung-projektion.md, Abschnitte 3.3 und 5.

import { F, FIELD_COUNT, type RasterFields } from "../raster/fields";
import { cellDivergence, type FlowGeometry, type FlowProblem, type FlowSideBc, uIndex, vIndex } from "./flow";
import type { Grid, Side } from "./problem";

/** Strömungsproblem aus den Rasterfeldern (Task_06): θ aus OPEN_W/OPEN_S, Fluidanteil 1 − SOLID. */
export function flowProblemFromFields(
  fields: RasterFields,
  rho: number,
  mu: number,
  bc: Record<Side, FlowSideBc>,
): FlowProblem {
  const { nx, ny } = fields.grid;
  const d = fields.data;
  const fluid = new Float64Array(nx * ny);
  const thetaU = new Float64Array((nx + 1) * ny);
  const thetaV = new Float64Array(nx * (ny + 1));
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const p = j * nx + i;
      const o = p * FIELD_COUNT;
      const fl = Math.min(1, Math.max(0, 1 - (d[o + F.SOLID] as number)));
      fluid[p] = fl;
      thetaU[uIndex(nx, i, j)] = d[o + F.OPEN_W] as number;
      thetaV[vIndex(nx, i, j)] = d[o + F.OPEN_S] as number;
      // Ost-/Nordrand: Fluidanteil der angrenzenden Zelle (Aufarbeitung 3.1)
      if (i === nx - 1) thetaU[uIndex(nx, nx, j)] = fl;
      if (j === ny - 1) thetaV[vIndex(nx, i, ny)] = fl;
    }
  }
  return { grid: { ...fields.grid }, rho, mu, thetaU, thetaV, fluid, bc };
}

/** Problem ohne Hindernisse (alle Flächen offen). */
export function openFlowProblem(
  grid: Grid,
  rho: number,
  mu: number,
  bc: Record<Side, FlowSideBc>,
): FlowProblem {
  const { nx, ny } = grid;
  return {
    grid: { ...grid },
    rho,
    mu,
    thetaU: new Float64Array((nx + 1) * ny).fill(1),
    thetaV: new Float64Array(nx * (ny + 1)).fill(1),
    fluid: new Float64Array(nx * ny).fill(1),
    bc,
  };
}

/** Kinetische Energie je Meter Tiefe E = ½ρ Σ θ_f Δx Δy u_f², J/m (Projektionsnorm, Aufarbeitung 3.3). */
export function kineticEnergy(pr: FlowProblem, geo: FlowGeometry, u: Float64Array, v: Float64Array): number {
  const w = geo.dx * geo.dy;
  let s = 0;
  for (let k = 0; k < u.length; k++) s += (geo.tu[k] as number) * (u[k] as number) ** 2;
  for (let k = 0; k < v.length; k++) s += (geo.tv[k] as number) * (v[k] as number) ** 2;
  return 0.5 * pr.rho * w * s;
}

/**
 * Größte relative Divergenz über aktive Zellen: |Div_θ(u)_P| / Σ_f θ_f A_f |u_f| (0, wenn kein Fluss).
 * Zusätzlich der absolute Höchstwert (m²/s).
 */
export function divergenceStats(
  geo: FlowGeometry,
  u: Float64Array,
  v: Float64Array,
): { maxAbs: number; maxRel: number } {
  const { nx, ny, dx, dy, tu, tv } = geo;
  const div = new Float64Array(nx * ny);
  cellDivergence(geo, u, v, div);
  let maxAbs = 0;
  let maxRel = 0;
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const p = j * nx + i;
      if (!geo.level.active[p]) continue;
      const w = uIndex(nx, i, j);
      const s = vIndex(nx, i, j);
      const scale =
        ((tu[w] as number) * Math.abs(u[w] as number) +
          (tu[w + 1] as number) * Math.abs(u[w + 1] as number)) *
          dy +
        ((tv[s] as number) * Math.abs(v[s] as number) +
          (tv[s + nx] as number) * Math.abs(v[s + nx] as number)) *
          dx;
      const a = Math.abs(div[p] as number);
      maxAbs = Math.max(maxAbs, a);
      if (scale > 0) maxRel = Math.max(maxRel, a / scale);
    }
  }
  return { maxAbs, maxRel };
}

/**
 * Stromfunktion an den Zellecken (nx+1)·(ny+1), Index j·(nx+1) + i: ψ = 0 an der unteren Wand,
 * ψ(i, j+1) = ψ(i, j) + u(i, j)·Δy (Aufarbeitung 5.1).
 */
export function streamFunction(geo: FlowGeometry, u: Float64Array): Float64Array {
  const { nx, ny, dy } = geo;
  const psi = new Float64Array((nx + 1) * (ny + 1));
  for (let i = 0; i <= nx; i++) {
    let s = 0;
    for (let j = 0; j < ny; j++) {
      s += (u[uIndex(nx, i, j)] as number) * dy;
      psi[(j + 1) * (nx + 1) + i] = s;
    }
  }
  return psi;
}

/** Extremum der Stromfunktion mit Lage (Eckpunkt, m). */
export function streamExtremum(
  geo: FlowGeometry,
  psi: Float64Array,
  kind: "min" | "max",
): { value: number; x: number; y: number } {
  const { nx, dx, dy } = geo;
  let best = kind === "min" ? Infinity : -Infinity;
  let at = 0;
  for (let k = 0; k < psi.length; k++) {
    const v = psi[k] as number;
    if (kind === "min" ? v < best : v > best) {
      best = v;
      at = k;
    }
  }
  return { value: best, x: (at % (nx + 1)) * dx, y: Math.floor(at / (nx + 1)) * dy };
}

/** Zellbereich [i0, i1) × [j0, j1) für die Kontrollvolumen-Kraft. */
export interface ForceBox {
  i0: number;
  i1: number;
  j0: number;
  j1: number;
}

/**
 * Impuls im Kontrollvolumen (ρ∫u dV, ρ∫v dV) je Meter Tiefe, Trapezregel über die Knoten
 * (Aufarbeitung 5.2).
 */
export function boxMomentum(
  pr: FlowProblem,
  geo: FlowGeometry,
  u: Float64Array,
  v: Float64Array,
  b: ForceBox,
): [number, number] {
  const { nx, dx, dy } = geo;
  let mx = 0;
  let my = 0;
  for (let j = b.j0; j < b.j1; j++) {
    for (let i = b.i0; i <= b.i1; i++) {
      const w = i === b.i0 || i === b.i1 ? 0.5 : 1;
      mx += w * (u[uIndex(nx, i, j)] as number);
    }
  }
  for (let j = b.j0; j <= b.j1; j++) {
    for (let i = b.i0; i < b.i1; i++) {
      const w = j === b.j0 || j === b.j1 ? 0.5 : 1;
      my += w * (v[vIndex(nx, i, j)] as number);
    }
  }
  return [pr.rho * mx * dx * dy, pr.rho * my * dx * dy];
}

/**
 * Oberflächenterme der Kraft auf den Körper im Kontrollvolumen (ohne −dM/dt), N/m:
 * −∮ρu(u·n) dS + ∮(−p n + μ(∇u + ∇uᵀ)·n) dS (Aufarbeitung 5.2). Der Körper muss vollständig innerhalb
 * des Rechtecks liegen und das Rechteck einen Zellrand Abstand zum Gebietsrand haben.
 */
export function boxSurfaceForce(
  pr: FlowProblem,
  geo: FlowGeometry,
  u: Float64Array,
  v: Float64Array,
  p: Float64Array,
  b: ForceBox,
): [number, number] {
  const { nx, dx, dy } = geo;
  const { rho, mu } = pr;
  const U = (i: number, j: number) => u[uIndex(nx, i, j)] as number;
  const V = (i: number, j: number) => v[vIndex(nx, i, j)] as number;
  const P = (i: number, j: number) => p[j * nx + i] as number;
  let fx = 0;
  let fy = 0;
  // Ost- und Westseite (x = const, Normalen ±x): Knoten u(i, j), j in [j0, j1)
  for (const [i, s] of [
    [b.i1, 1],
    [b.i0, -1],
  ] as const) {
    for (let j = b.j0; j < b.j1; j++) {
      const un = U(i, j);
      const vn = 0.25 * (V(i - 1, j) + V(i, j) + V(i - 1, j + 1) + V(i, j + 1));
      const pf = 0.5 * (P(i - 1, j) + P(i, j));
      const dudx = (U(i + 1, j) - U(i - 1, j)) / (2 * dx);
      const dudy = (U(i, j + 1) - U(i, j - 1)) / (2 * dy);
      const dvdx = (0.5 * (V(i, j) + V(i, j + 1)) - 0.5 * (V(i - 1, j) + V(i - 1, j + 1))) / dx;
      // −ρ u (u·n) − p n + τ·n, n = (s, 0)
      fx += (-rho * un * un * s - pf * s + 2 * mu * dudx * s) * dy;
      fy += (-rho * vn * un * s + mu * (dudy + dvdx) * s) * dy;
    }
  }
  // Nord- und Südseite (y = const, Normalen ±y): Knoten v(i, j), i in [i0, i1)
  for (const [j, s] of [
    [b.j1, 1],
    [b.j0, -1],
  ] as const) {
    for (let i = b.i0; i < b.i1; i++) {
      const vn = V(i, j);
      const un = 0.25 * (U(i, j - 1) + U(i + 1, j - 1) + U(i, j) + U(i + 1, j));
      const pf = 0.5 * (P(i, j - 1) + P(i, j));
      const dvdy = (V(i, j + 1) - V(i, j - 1)) / (2 * dy);
      const dvdx = (V(i + 1, j) - V(i - 1, j)) / (2 * dx);
      const dudy = (0.5 * (U(i, j) + U(i + 1, j)) - 0.5 * (U(i, j - 1) + U(i + 1, j - 1))) / dy;
      fx += (-rho * un * vn * s + mu * (dudy + dvdx) * s) * dx;
      fy += (-rho * vn * vn * s - pf * s + 2 * mu * dvdy * s) * dx;
    }
  }
  return [fx, fy];
}

/** Zeitpunkte der Nulldurchgänge (aufsteigend, linear interpoliert) einer Abtastreihe. */
export function upCrossings(t: readonly number[], y: readonly number[]): number[] {
  const out: number[] = [];
  for (let k = 1; k < y.length; k++) {
    const a = y[k - 1] as number;
    const b = y[k] as number;
    if (a < 0 && b >= 0) {
      const ta = t[k - 1] as number;
      const tb = t[k] as number;
      out.push(ta + ((tb - ta) * -a) / (b - a));
    }
  }
  return out;
}
