// Passiver Skalar im Fluid (Task_60: Markierung, Task_61: Feuchte) in f64 – Orakel für den GPU-Pass `scalar`.
// Aufarbeitung docs/research/Task_59-luftaustausch-feuchte.md, 5.1–5.3: Flussform auf den divergenzfreien
// Flächenflüssen nach der Projektion, MUSCL/van Leer stromauf (dieselbe Funktion wie für die Temperatur),
// Diffusion D·θ_f·A_f·Δw/d über offene Flächen, Heun mit demselben Δt. Zustand in Differenzform w = c − c_b.
// Kapazität ε_eff·V mit ε_eff = max(ε, θ_W, θ_E, θ_S, θ_N) (5.2): angeschnittene Zellen halten die CFL-Schranke.
// Gebietsränder: einströmend w_in, ausströmend w_P, keine Diffusion über den Rand.

import type { Inflow } from "../inflow";
import { advectiveFaceFlux } from "./convection";
import { type FlowGeometry, type FlowProblem, uIndex, vIndex } from "./flow";

/** Geometrie des Skalars: Gitter, offene Flächenanteile (wie Strömung) und Kapazitätsanteil ε_eff je Zelle. */
export interface ScalarGeometry {
  nx: number;
  ny: number;
  dx: number;
  dy: number;
  /** θ der u-Flächen, Länge (nx+1)·ny */
  tu: Float64Array;
  /** θ der v-Flächen, Länge nx·(ny+1) */
  tv: Float64Array;
  /** ε_eff je Zelle; 0 = kein Skalar (Festkörper, ohne offene Fläche) */
  eps: Float64Array;
}

/** ε_eff = max(ε, θ der vier Flächen) für Zellen mit Fluid, sonst 0 (Aufarbeitung 5.2). */
export function scalarGeometry(pr: FlowProblem, geo: FlowGeometry): ScalarGeometry {
  const { nx, ny, dx, dy, tu, tv } = geo;
  const eps = new Float64Array(nx * ny);
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const p = j * nx + i;
      const f = pr.fluid[p] as number;
      const open = Math.max(
        tu[uIndex(nx, i, j)] as number,
        tu[uIndex(nx, i + 1, j)] as number,
        tv[vIndex(nx, i, j)] as number,
        tv[vIndex(nx, i, j + 1)] as number,
      );
      eps[p] = f > 0 && open > 0 ? Math.max(f, open) : 0;
    }
  return { nx, ny, dx, dy, tu, tv, eps };
}

/** Explizite Diffusionsgrenze des Skalars mit Sicherheitsfaktor 0,8 (Aufarbeitung 5.3); D = 0: unbegrenzt. */
export function scalarDtLimit(D: number, dx: number, dy: number): number {
  if (!(D > 0)) return Infinity;
  return 0.8 / (2 * D * (1 / (dx * dx) + 1 / (dy * dy)));
}

/**
 * Netto-Zufuhr je Zelle d(ε_eff V w)/dt (Einheit von w · m²/s je m Tiefe): Advektion über (fu, fv) mit
 * MUSCL/van Leer, am Rand einströmend `win`, plus Diffusion über innere offene Flächen. Zellen mit ε_eff = 0
 * erhalten 0.
 */
export function scalarRate(
  sg: ScalarGeometry,
  w: Float64Array,
  fu: ArrayLike<number>,
  fv: ArrayLike<number>,
  D: number,
  win: Inflow,
  out: Float64Array = new Float64Array(w.length),
): Float64Array {
  const { nx, ny, dx, dy, tu, tv, eps } = sg;
  const { hx, hy } = advectiveFaceFlux(nx, ny, w, fu, fv, 1, win);
  const gx = (D * dy) / dx;
  const gy = (D * dx) / dy;
  const W = (i: number, j: number) => w[j * nx + i] as number;
  // Diffusionsfluss durch die x-Fläche (i, j) in +x, nur innere Flächen zwischen zwei Skalarzellen
  const dxf = (i: number, j: number) =>
    i === 0 || i === nx || eps[j * nx + i - 1] === 0 || eps[j * nx + i] === 0
      ? 0
      : gx * (tu[uIndex(nx, i, j)] as number) * (W(i - 1, j) - W(i, j));
  const dyf = (i: number, j: number) =>
    j === 0 || j === ny || eps[(j - 1) * nx + i] === 0 || eps[j * nx + i] === 0
      ? 0
      : gy * (tv[vIndex(nx, i, j)] as number) * (W(i, j - 1) - W(i, j));
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const p = j * nx + i;
      if (eps[p] === 0) {
        out[p] = 0;
        continue;
      }
      let r = hx(i, j) - hx(i + 1, j) + hy(i, j) - hy(i, j + 1);
      if (D > 0) r += dxf(i, j) - dxf(i + 1, j) + dyf(i, j) - dyf(i, j + 1);
      out[p] = r;
    }
  return out;
}

/** Ein Heun-Schritt (SSP-RK2) mit eingefrorenen Flächenflüssen; gibt das neue Feld zurück. */
export function stepScalar(
  sg: ScalarGeometry,
  w: Float64Array,
  fu: ArrayLike<number>,
  fv: ArrayLike<number>,
  dt: number,
  D: number,
  win: Inflow,
): Float64Array {
  const n = w.length;
  const vol = sg.dx * sg.dy;
  const r0 = scalarRate(sg, w, fu, fv, D, win);
  const w1 = new Float64Array(n);
  for (let p = 0; p < n; p++) {
    const e = sg.eps[p] as number;
    w1[p] = e === 0 ? (w[p] as number) : (w[p] as number) + (dt * (r0[p] as number)) / (e * vol);
  }
  const r1 = scalarRate(sg, w1, fu, fv, D, win);
  const w2 = new Float64Array(n);
  for (let p = 0; p < n; p++) {
    const e = sg.eps[p] as number;
    w2[p] =
      e === 0
        ? (w[p] as number)
        : (w[p] as number) + (0.5 * dt * ((r0[p] as number) + (r1[p] as number))) / (e * vol);
  }
  return w2;
}

/** Menge Σ ε_eff·V·w je Meter Tiefe (Einheit von w · m²). */
export function scalarMass(sg: ScalarGeometry, w: ArrayLike<number>): number {
  const vol = sg.dx * sg.dy;
  let m = 0;
  for (let p = 0; p < sg.eps.length; p++) m += (sg.eps[p] as number) * vol * (w[p] as number);
  return m;
}
