// f64-Referenzlöser der inkompressiblen Strömung (Task_13): MAC-Gitter mit offenen Flächenanteilen,
// Impuls in Flussform (MUSCL + van-Leer-Begrenzer, Heun), explizite Viskosität mit Wand-Geisterwerten,
// inkrementelle Druckprojektion mit gewichteter Poisson-Gleichung (Mehrgitter-PCG aus Task_11).
// Schema, Indizes und Randbedingungen: docs/research/Task_13-stroemung-projektion.md, Abschnitt 3.
// Orakel für den WGSL-Löser (src/sim/gpu/flow.ts); `buildFlowGeometry` liefert beiden dieselben Koeffizienten.

import type { FlowBoundary } from "../../core/scene/types";
import { applyLevel, levelDiagonal, type MgLevel, MultigridPreconditioner } from "./multigrid";
import { solvePcg } from "./pcg";
import type { Grid, Side } from "./problem";

/**
 * Strömungs-Randbedingung einer Gebietsseite (= `FlowBoundary` des Szenenmodells). Tangentialgeschwindigkeiten
 * zeigen bei Süd/Nord in +x, bei West/Ost in +y; Einlassgeschwindigkeiten sind mittlere Normalgeschwindigkeiten
 * **in das Gebiet hinein**; Auslass: p = 0, konvektiv, Rückströmungsbehandlung.
 */
export type FlowSideBc = FlowBoundary;

export interface FlowProblem {
  grid: Grid;
  /** Dichte, kg/m³ */
  rho: number;
  /** dynamische Viskosität, Pa·s */
  mu: number;
  /** offener Anteil der u-Flächen, Länge (nx+1)·ny, Index j·(nx+1) + i (Fläche x = i·Δx) */
  thetaU: Float64Array;
  /** offener Anteil der v-Flächen, Länge nx·(ny+1), Index j·nx + i (Fläche y = j·Δy) */
  thetaV: Float64Array;
  /** Fluid-Volumenanteil der Zellen, Länge nx·ny */
  fluid: Float64Array;
  bc: Record<Side, FlowSideBc>;
}

export interface FlowState {
  u: Float64Array;
  v: Float64Array;
  /** Druck in Zellmitten, Pa (inaktive Zellen 0) */
  p: Float64Array;
  /** Druck an den Randflächen (nur Auslass): [West j][Ost j][Süd i][Nord i] */
  pb: Float64Array;
  time: number;
  steps: number;
}

/** Knotenart: frei (fortgeschrieben), fest (Randwert), Auslass (konvektiv), Festkörper (0). */
export const NODE = { free: 0, fixed: 1, outlet: 2, solid: 3 } as const;
/** Geisterkoeffizient: Nachbar ist ein Fluidknoten (Wert verwenden). */
export const GHOST_FLUID = 9;
/** Geisterkoeffizient: Tangentialkomponente am Auslass (Ausströmen: u_P, Rückströmung: −u_P). */
export const GHOST_OUTLET = 5;
/** Kleinster Wandabstand für Geisterwerte, Anteil von h (Aufarbeitung 3.5) */
export const MIN_WALL_DISTANCE = 0.25;
/** Stabilitätsfaktor der expliziten Viskosität: Δt ≤ C_ν h²/ν (Aufarbeitung 3.4) */
export const VISCOUS_DT_FACTOR = 0.2;
/**
 * Kleinste offene Flächen- bzw. Fluidanteile; kleinere gelten als geschlossen (Task_14). Die Rasterung liefert
 * an Kanten auf Zellgrenzen Splitter von ≈ 10⁻¹⁵, die im f32-Drucklöser Koeffizientensprünge von 10¹⁵ erzeugen
 * und ihn divergieren lassen. 10⁻³ einer Zellfläche ist physikalisch vernachlässigbar.
 */
export const MIN_OPEN_FRACTION = 1e-3;

export interface FlowGeometry {
  nx: number;
  ny: number;
  dx: number;
  dy: number;
  /** θ der u-/v-Flächen (0 = geschlossen) */
  tu: Float64Array;
  tv: Float64Array;
  uKind: Uint8Array;
  vKind: Uint8Array;
  /** Randwerte fester Knoten (Einlassprofil, sonst 0) */
  uFix: Float64Array;
  vFix: Float64Array;
  /** Geisterkoeffizienten je Knoten und Richtung [W, E, S, N]: Geist = c·u_P + e (Sonderwerte GHOST_*) */
  guC: Float64Array;
  guE: Float64Array;
  gvC: Float64Array;
  gvE: Float64Array;
  /** Druck-Poisson (Aufarbeitung 3.3): feinste Mehrgitter-Ebene, cap = 0 */
  level: MgLevel;
  /** kein Auslass: Druck nur bis auf eine Konstante bestimmt */
  singular: boolean;
  /** Seiten mit Auslass */
  outlet: Record<Side, boolean>;
}

export const uIndex = (nx: number, i: number, j: number): number => j * (nx + 1) + i;
export const vIndex = (nx: number, i: number, j: number): number => j * nx + i;
/** Offset der Randdruck-Einträge einer Seite in `FlowState.pb` */
export function pbOffset(nx: number, ny: number, side: Side): number {
  return side === "west" ? 0 : side === "east" ? ny : side === "south" ? 2 * ny : 2 * ny + nx;
}

/** Mittlere Einlassgeschwindigkeit über eine Randfläche [s0, s1] einer Seite der Länge L. */
export function inletValue(bc: FlowSideBc & { type: "inlet" }, s0: number, s1: number, L: number): number {
  if (bc.profile !== "parabolic") return bc.velocity;
  // Zellmittel von 6 U (s/L)(1 − s/L): exakter Volumenstrom (Aufarbeitung 3.6)
  const F = (s: number) => (s * s) / (2 * L) - (s * s * s) / (3 * L * L);
  return (6 * bc.velocity * (F(s1) - F(s0))) / (s1 - s0);
}

function tangentialGhost(bc: FlowSideBc): [number, number] {
  switch (bc.type) {
    case "wall":
      return [-1, 2 * (bc.velocity ?? 0)];
    case "slip":
      return [1, 0];
    case "inlet":
      return [-1, 0];
    default:
      return [GHOST_OUTLET, 0];
  }
}

/** Geisterkoeffizient zu einem Festkörper im Abstand d·h (Aufarbeitung 3.5): u_g = −r u_P, r = (1 − d)/d. */
function solidGhost(d: number): number {
  const dd = Math.min(1, Math.max(MIN_WALL_DISTANCE, d));
  return -(1 - dd) / dd;
}

/**
 * Bereitet Flächenanteile, Knotenarten, Geisterkoeffizienten und den Druckoperator vor (bei jeder
 * Geometrie- oder Randänderung neu). Eine innere Fläche ist nur offen, wenn beide Nachbarzellen Fluid
 * enthalten (Fallstrick zellbündige Kanten, Task_06 Abschnitt 7).
 */
export function buildFlowGeometry(pr: FlowProblem): FlowGeometry {
  const { nx, ny, dx, dy } = pr.grid;
  const nU = (nx + 1) * ny;
  const nV = nx * (ny + 1);
  // Splitter unter MIN_OPEN_FRACTION gelten als geschlossen (Rundungsrauschen der Rasterung, Task_14)
  const fl = (i: number, j: number) => (pr.fluid[j * nx + i] as number) >= MIN_OPEN_FRACTION;
  const snap = (t: number) => (t >= MIN_OPEN_FRACTION ? Math.min(1, t) : 0);
  const tu = new Float64Array(nU);
  const tv = new Float64Array(nV);
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i <= nx; i++) {
      const L = i > 0 && fl(i - 1, j);
      const R = i < nx && fl(i, j);
      const ok = i === 0 ? R : i === nx ? L : L && R;
      const k = uIndex(nx, i, j);
      tu[k] = ok ? snap(pr.thetaU[k] as number) : 0;
    }
  }
  for (let j = 0; j <= ny; j++) {
    for (let i = 0; i < nx; i++) {
      const S = j > 0 && fl(i, j - 1);
      const N = j < ny && fl(i, j);
      const ok = j === 0 ? N : j === ny ? S : S && N;
      const k = vIndex(nx, i, j);
      tv[k] = ok ? snap(pr.thetaV[k] as number) : 0;
    }
  }
  const outlet = {
    west: pr.bc.west.type === "outlet",
    east: pr.bc.east.type === "outlet",
    south: pr.bc.south.type === "outlet",
    north: pr.bc.north.type === "outlet",
  };

  // Knotenarten und Randwerte
  const uKind = new Uint8Array(nU);
  const vKind = new Uint8Array(nV);
  const uFix = new Float64Array(nU);
  const vFix = new Float64Array(nV);
  const H = ny * dy;
  const W = nx * dx;
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i <= nx; i++) {
      const k = uIndex(nx, i, j);
      if ((tu[k] as number) <= 0) {
        uKind[k] = NODE.solid;
        continue;
      }
      if (i > 0 && i < nx) continue;
      const side: Side = i === 0 ? "west" : "east";
      const bc = pr.bc[side];
      if (bc.type === "outlet") uKind[k] = NODE.outlet;
      else {
        uKind[k] = NODE.fixed;
        if (bc.type === "inlet") {
          const val = inletValue(bc, j * dy, (j + 1) * dy, H);
          uFix[k] = side === "west" ? val : -val;
        }
      }
    }
  }
  for (let j = 0; j <= ny; j++) {
    for (let i = 0; i < nx; i++) {
      const k = vIndex(nx, i, j);
      if ((tv[k] as number) <= 0) {
        vKind[k] = NODE.solid;
        continue;
      }
      if (j > 0 && j < ny) continue;
      const side: Side = j === 0 ? "south" : "north";
      const bc = pr.bc[side];
      if (bc.type === "outlet") vKind[k] = NODE.outlet;
      else {
        vKind[k] = NODE.fixed;
        if (bc.type === "inlet") {
          const val = inletValue(bc, i * dx, (i + 1) * dx, W);
          vFix[k] = side === "south" ? val : -val;
        }
      }
    }
  }

  const cellFluid = (i: number, j: number) => pr.fluid[j * nx + i] as number;
  // Geisterkoeffizienten u-Knoten [W, E, S, N]
  const guC = new Float64Array(4 * nU).fill(GHOST_FLUID);
  const guE = new Float64Array(4 * nU);
  for (let j = 0; j < ny; j++) {
    for (let i = 1; i < nx; i++) {
      const k = uIndex(nx, i, j);
      if (uKind[k] !== NODE.free) continue;
      const th = tu[k] as number;
      if (uKind[k - 1] === NODE.solid) guC[4 * k] = solidGhost(cellFluid(i - 1, j));
      if (uKind[k + 1] === NODE.solid) guC[4 * k + 1] = solidGhost(cellFluid(i, j));
      const along = th < 1 ? th - 0.5 : 0.5;
      for (const [dir, jj, side] of [
        [2, j - 1, "south"],
        [3, j + 1, "north"],
      ] as const) {
        if (jj < 0 || jj >= ny) {
          const [c, e] = tangentialGhost(pr.bc[side]);
          guC[4 * k + dir] = c;
          guE[4 * k + dir] = e;
        } else if (uKind[uIndex(nx, i, jj)] === NODE.solid) {
          guC[4 * k + dir] = solidGhost(along);
        }
      }
    }
  }
  const gvC = new Float64Array(4 * nV).fill(GHOST_FLUID);
  const gvE = new Float64Array(4 * nV);
  for (let j = 1; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const k = vIndex(nx, i, j);
      if (vKind[k] !== NODE.free) continue;
      const th = tv[k] as number;
      if (vKind[k - nx] === NODE.solid) gvC[4 * k + 2] = solidGhost(cellFluid(i, j - 1));
      if (vKind[k + nx] === NODE.solid) gvC[4 * k + 3] = solidGhost(cellFluid(i, j));
      const along = th < 1 ? th - 0.5 : 0.5;
      for (const [dir, ii, side] of [
        [0, i - 1, "west"],
        [1, i + 1, "east"],
      ] as const) {
        if (ii < 0 || ii >= nx) {
          const [c, e] = tangentialGhost(pr.bc[side]);
          gvC[4 * k + dir] = c;
          gvE[4 * k + dir] = e;
        } else if (vKind[vIndex(nx, ii, j)] === NODE.solid) {
          gvC[4 * k + dir] = solidGhost(along);
        }
      }
    }
  }

  // Druckoperator (Aufarbeitung 3.3)
  const n = nx * ny;
  const active = new Uint8Array(n);
  const wx = new Float64Array(n);
  const wy = new Float64Array(n);
  const s0 = new Float64Array(n);
  const cap = new Float64Array(n);
  let singular = true;
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const p = j * nx + i;
      if (i < nx - 1) {
        const t = tu[uIndex(nx, i + 1, j)] as number;
        if (t > 0) {
          wx[p] = (t * dy) / dx;
          active[p] = 1;
          active[p + 1] = 1;
        }
      }
      if (j < ny - 1) {
        const t = tv[vIndex(nx, i, j + 1)] as number;
        if (t > 0) {
          wy[p] = (t * dx) / dy;
          active[p] = 1;
          active[p + nx] = 1;
        }
      }
      const add = (t: number, w: number) => {
        if (t > 0) {
          s0[p] = (s0[p] as number) + w;
          active[p] = 1;
          singular = false;
        }
      };
      if (i === 0 && outlet.west)
        add(tu[uIndex(nx, 0, j)] as number, ((tu[uIndex(nx, 0, j)] as number) * dy) / (dx / 2));
      if (i === nx - 1 && outlet.east)
        add(tu[uIndex(nx, nx, j)] as number, ((tu[uIndex(nx, nx, j)] as number) * dy) / (dx / 2));
      if (j === 0 && outlet.south)
        add(tv[vIndex(nx, i, 0)] as number, ((tv[vIndex(nx, i, 0)] as number) * dx) / (dy / 2));
      if (j === ny - 1 && outlet.north)
        add(tv[vIndex(nx, i, ny)] as number, ((tv[vIndex(nx, i, ny)] as number) * dx) / (dy / 2));
    }
  }
  singular = anchorClosedPockets(nx, ny, active, wx, wy, s0, singular);
  return {
    nx,
    ny,
    dx,
    dy,
    tu,
    tv,
    uKind,
    vKind,
    uFix,
    vFix,
    guC,
    guE,
    gvC,
    gvE,
    level: { nx, ny, cap, s0, wx, wy, active },
    singular,
    outlet,
  };
}

/**
 * Abgeschlossene Fluidtaschen verankern (Task_14): Jedes zusammenhängende Teilgebiet ohne Auslass macht den
 * Druckoperator für sich singulär (Konstante je Teilgebiet). Die globale Mittelwertkorrektur (Task_13) deckt
 * nur ein einziges solches Gebiet ab; weitere – typisch winzige Taschen zwischen anstoßenden Formen in
 * Teilzellen – würden in f32 auseinanderlaufen. Jedes geschlossene Teilgebiet bekommt an seiner am stärksten
 * verbundenen Zelle einen Diagonalanteil s0 = max(w) (wie eine Druckvorgabe φ = 0); ausgenommen bleibt das
 * größte geschlossene Gebiet, wenn das ganze Problem keinen Auslass hat (dann gilt weiter die
 * Mittelwertkorrektur). @returns ob das Problem singulär bleibt
 */
export function anchorClosedPockets(
  nx: number,
  ny: number,
  active: Uint8Array,
  wx: Float64Array,
  wy: Float64Array,
  s0: Float64Array,
  singular: boolean,
): boolean {
  const n = nx * ny;
  const comp = new Int32Array(n).fill(-1);
  const comps: { cells: number[]; outlet: boolean }[] = [];
  const stack: number[] = [];
  for (let start = 0; start < n; start++) {
    if (!active[start] || comp[start] !== -1) continue;
    const id = comps.length;
    const c = { cells: [] as number[], outlet: false };
    comps.push(c);
    comp[start] = id;
    stack.push(start);
    while (stack.length > 0) {
      const p = stack.pop() as number;
      c.cells.push(p);
      if ((s0[p] as number) > 0) c.outlet = true;
      const i = p % nx;
      const visit = (q: number, w: number) => {
        if (w > 0 && comp[q] === -1) {
          comp[q] = id;
          stack.push(q);
        }
      };
      if (i < nx - 1) visit(p + 1, wx[p] as number);
      if (i > 0) visit(p - 1, wx[p - 1] as number);
      if (p + nx < n) visit(p + nx, wy[p] as number);
      if (p - nx >= 0) visit(p - nx, wy[p - nx] as number);
    }
  }
  const closed = comps.filter((c) => !c.outlet);
  if (closed.length === 0) return false;
  let keep: (typeof closed)[number] | null = null;
  if (singular) keep = closed.reduce((a, b) => (b.cells.length > a.cells.length ? b : a));
  for (const c of closed) {
    if (c === keep) continue;
    let best = -1;
    let bestW = -1;
    for (const p of c.cells) {
      const i = p % nx;
      const w = Math.max(
        i < nx - 1 ? (wx[p] as number) : 0,
        i > 0 ? (wx[p - 1] as number) : 0,
        p + nx < n ? (wy[p] as number) : 0,
        p - nx >= 0 ? (wy[p - nx] as number) : 0,
      );
      if (w > bestW) {
        bestW = w;
        best = p;
      }
    }
    if (best >= 0) s0[best] = (s0[best] as number) + Math.max(bestW, 1e-300);
  }
  return keep !== null;
}

/** Ruhezustand mit gesetzten Randwerten. */
export function createFlowState(geo: FlowGeometry): FlowState {
  const st: FlowState = {
    u: new Float64Array((geo.nx + 1) * geo.ny),
    v: new Float64Array(geo.nx * (geo.ny + 1)),
    p: new Float64Array(geo.nx * geo.ny),
    pb: new Float64Array(2 * geo.nx + 2 * geo.ny),
    time: 0,
    steps: 0,
  };
  applyBoundaryValues(geo, st.u, st.v);
  return st;
}

/** Feste Randwerte setzen, Festkörperknoten 0. */
export function applyBoundaryValues(geo: FlowGeometry, u: Float64Array, v: Float64Array): void {
  for (let k = 0; k < u.length; k++) {
    const kind = geo.uKind[k];
    if (kind === NODE.fixed) u[k] = geo.uFix[k] as number;
    else if (kind === NODE.solid) u[k] = 0;
  }
  for (let k = 0; k < v.length; k++) {
    const kind = geo.vKind[k];
    if (kind === NODE.fixed) v[k] = geo.vFix[k] as number;
    else if (kind === NODE.solid) v[k] = 0;
  }
}

/** Begrenzte Steigung (van Leer, harmonisches Mittel): a·b/(a+b) für a·b > 0, sonst 0 (halbe Steigung). */
export function vanLeerHalf(a: number, b: number): number {
  const ab = a * b;
  return ab > 0 ? ab / (a + b) : 0;
}

/**
 * Aufwind-MUSCL-Wert an einer Fläche zwischen L und R mit transportierender Geschwindigkeit U.
 * `ll`/`rr` = weiterer Nachbar links/rechts (NaN = fehlt → Steigung 0).
 */
export function muscl(U: number, ll: number, L: number, R: number, rr: number): number {
  if (U >= 0) return Number.isNaN(ll) ? L : L + vanLeerHalf(L - ll, R - L);
  return Number.isNaN(rr) ? R : R + vanLeerHalf(R - rr, L - R);
}

function ghost(c: number, e: number, uP: number, nb: number, outflow: boolean): number {
  if (c === GHOST_FLUID) return nb;
  if (c === GHOST_OUTLET) return outflow ? uP : -uP;
  return c * uP + e;
}

/**
 * Zeitableitung ohne Druck: ru = −A(u) + ν D(u) für freie Knoten, Auslassknoten konvektiv
 * (Aufarbeitung 3.4–3.6). Feste und Festkörperknoten erhalten 0.
 */
export function flowRates(
  pr: FlowProblem,
  geo: FlowGeometry,
  u: Float64Array,
  v: Float64Array,
  ru: Float64Array,
  rv: Float64Array,
): void {
  const { nx, ny, dx, dy, tu, tv } = geo;
  const nu = pr.mu / pr.rho;
  const U = (i: number, j: number) => u[uIndex(nx, i, j)] as number;
  const V = (i: number, j: number) => v[vIndex(nx, i, j)] as number;
  const TU = (i: number, j: number) => tu[uIndex(nx, i, j)] as number;
  const TV = (i: number, j: number) => tv[vIndex(nx, i, j)] as number;
  const uOr = (i: number, j: number) => (i >= 0 && i <= nx && j >= 0 && j < ny ? U(i, j) : Number.NaN);
  const vOr = (i: number, j: number) => (i >= 0 && i < nx && j >= 0 && j <= ny ? V(i, j) : Number.NaN);
  ru.fill(0);
  rv.fill(0);
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i <= nx; i++) {
      const k = uIndex(nx, i, j);
      const kind = geo.uKind[k];
      const uP = u[k] as number;
      if (kind === NODE.outlet) {
        const out = i === nx ? 1 : -1;
        const c = Math.max(uP * out, 0);
        ru[k] = (-c * (uP - U(i === nx ? nx - 1 : 1, j))) / dx;
        continue;
      }
      if (kind !== NODE.free) continue;
      // Advektion (Flussform)
      const Ue = 0.5 * (TU(i, j) * uP + TU(i + 1, j) * U(i + 1, j));
      const Uw = 0.5 * (TU(i - 1, j) * U(i - 1, j) + TU(i, j) * uP);
      const qe = muscl(Ue, uOr(i - 1, j), uP, U(i + 1, j), uOr(i + 2, j));
      const qw = muscl(Uw, uOr(i - 2, j), U(i - 1, j), uP, uOr(i + 1, j));
      const Vn = 0.5 * (TV(i - 1, j + 1) * V(i - 1, j + 1) + TV(i, j + 1) * V(i, j + 1));
      const Vs = 0.5 * (TV(i - 1, j) * V(i - 1, j) + TV(i, j) * V(i, j));
      const qn = j + 1 < ny ? muscl(Vn, uOr(i, j - 1), uP, U(i, j + 1), uOr(i, j + 2)) : Vn > 0 ? uP : 0;
      const qs = j > 0 ? muscl(Vs, uOr(i, j - 2), U(i, j - 1), uP, uOr(i, j + 1)) : Vs < 0 ? uP : 0;
      const adv = (Ue * qe - Uw * qw) / dx + (Vn * qn - Vs * qs) / dy;
      // Viskosität mit Geisterwerten
      const g = 4 * k;
      const outS = j === 0 && Vs < 0;
      const outN = j === ny - 1 && Vn > 0;
      const nW = ghost(geo.guC[g] as number, geo.guE[g] as number, uP, U(i - 1, j), false);
      const nE = ghost(geo.guC[g + 1] as number, geo.guE[g + 1] as number, uP, U(i + 1, j), false);
      const nS = ghost(geo.guC[g + 2] as number, geo.guE[g + 2] as number, uP, j > 0 ? U(i, j - 1) : 0, outS);
      const nN = ghost(
        geo.guC[g + 3] as number,
        geo.guE[g + 3] as number,
        uP,
        j < ny - 1 ? U(i, j + 1) : 0,
        outN,
      );
      const lap = (nE - 2 * uP + nW) / (dx * dx) + (nN - 2 * uP + nS) / (dy * dy);
      ru[k] = -adv + nu * lap;
    }
  }
  for (let j = 0; j <= ny; j++) {
    for (let i = 0; i < nx; i++) {
      const k = vIndex(nx, i, j);
      const kind = geo.vKind[k];
      const vP = v[k] as number;
      if (kind === NODE.outlet) {
        const out = j === ny ? 1 : -1;
        const c = Math.max(vP * out, 0);
        rv[k] = (-c * (vP - V(i, j === ny ? ny - 1 : 1))) / dy;
        continue;
      }
      if (kind !== NODE.free) continue;
      const Vn = 0.5 * (TV(i, j) * vP + TV(i, j + 1) * V(i, j + 1));
      const Vs = 0.5 * (TV(i, j - 1) * V(i, j - 1) + TV(i, j) * vP);
      const qn = muscl(Vn, vOr(i, j - 1), vP, V(i, j + 1), vOr(i, j + 2));
      const qs = muscl(Vs, vOr(i, j - 2), V(i, j - 1), vP, vOr(i, j + 1));
      const Ue = 0.5 * (TU(i + 1, j - 1) * U(i + 1, j - 1) + TU(i + 1, j) * U(i + 1, j));
      const Uw = 0.5 * (TU(i, j - 1) * U(i, j - 1) + TU(i, j) * U(i, j));
      const qe = i + 1 < nx ? muscl(Ue, vOr(i - 1, j), vP, V(i + 1, j), vOr(i + 2, j)) : Ue > 0 ? vP : 0;
      const qw = i > 0 ? muscl(Uw, vOr(i - 2, j), V(i - 1, j), vP, vOr(i + 1, j)) : Uw < 0 ? vP : 0;
      const adv = (Ue * qe - Uw * qw) / dx + (Vn * qn - Vs * qs) / dy;
      const g = 4 * k;
      const outW = i === 0 && Uw < 0;
      const outE = i === nx - 1 && Ue > 0;
      const nW = ghost(geo.gvC[g] as number, geo.gvE[g] as number, vP, i > 0 ? V(i - 1, j) : 0, outW);
      const nE = ghost(
        geo.gvC[g + 1] as number,
        geo.gvE[g + 1] as number,
        vP,
        i < nx - 1 ? V(i + 1, j) : 0,
        outE,
      );
      const nS = ghost(geo.gvC[g + 2] as number, geo.gvE[g + 2] as number, vP, V(i, j - 1), false);
      const nN = ghost(geo.gvC[g + 3] as number, geo.gvE[g + 3] as number, vP, V(i, j + 1), false);
      const lap = (nE - 2 * vP + nW) / (dx * dx) + (nN - 2 * vP + nS) / (dy * dy);
      rv[k] = -adv + nu * lap;
    }
  }
}

/** Druckgradient (∂p/∂n in Flächenrichtung) auf freien und Auslassknoten, sonst 0. */
export function pressureGradient(geo: FlowGeometry, st: FlowState, gu: Float64Array, gv: Float64Array): void {
  const { nx, ny, dx, dy, level } = geo;
  const p = st.p;
  const act = level.active;
  gu.fill(0);
  gv.fill(0);
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i <= nx; i++) {
      const k = uIndex(nx, i, j);
      const kind = geo.uKind[k];
      if (kind === NODE.free) {
        const L = j * nx + i - 1;
        if (act[L] && act[L + 1]) gu[k] = ((p[L + 1] as number) - (p[L] as number)) / dx;
      } else if (kind === NODE.outlet) {
        const P = j * nx + (i === nx ? nx - 1 : 0);
        const b = st.pb[pbOffset(nx, ny, i === nx ? "east" : "west") + j] as number;
        gu[k] = i === nx ? (b - (p[P] as number)) / (dx / 2) : ((p[P] as number) - b) / (dx / 2);
      }
    }
  }
  for (let j = 0; j <= ny; j++) {
    for (let i = 0; i < nx; i++) {
      const k = vIndex(nx, i, j);
      const kind = geo.vKind[k];
      if (kind === NODE.free) {
        const S = (j - 1) * nx + i;
        if (act[S] && act[S + nx]) gv[k] = ((p[S + nx] as number) - (p[S] as number)) / dy;
      } else if (kind === NODE.outlet) {
        const P = (j === ny ? ny - 1 : 0) * nx + i;
        const b = st.pb[pbOffset(nx, ny, j === ny ? "north" : "south") + i] as number;
        gv[k] = j === ny ? (b - (p[P] as number)) / (dy / 2) : ((p[P] as number) - b) / (dy / 2);
      }
    }
  }
}

/** Netto-Volumenstrom aus jeder Zelle Div_θ(u)_P, m²/s (Aufarbeitung 3.3). */
export function cellDivergence(geo: FlowGeometry, u: Float64Array, v: Float64Array, out: Float64Array): void {
  const { nx, ny, dx, dy, tu, tv } = geo;
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const w = uIndex(nx, i, j);
      const s = vIndex(nx, i, j);
      out[j * nx + i] =
        ((tu[w + 1] as number) * (u[w + 1] as number) - (tu[w] as number) * (u[w] as number)) * dy +
        ((tv[s + nx] as number) * (v[s + nx] as number) - (tv[s] as number) * (v[s] as number)) * dx;
    }
  }
}

export interface ProjectionResult {
  iterations: number;
  relativeResidual: number;
}

/** Outflow-Normalgeschwindigkeit eines Auslassknotens (> 0 = ausströmend). */
function outward(side: Side, val: number): number {
  return side === "east" || side === "north" ? val : -val;
}

/**
 * Inkrementelle Projektion (Aufarbeitung 3.3): löst A_θ φ = −Div_θ(u*) (+ Auslass-Dirichlet), korrigiert
 * u, v und p an Ort und Stelle. Randdruck am Auslass: 0, bei Rückströmung −½ρu_n².
 */
export function project(
  pr: FlowProblem,
  geo: FlowGeometry,
  st: FlowState,
  dt: number,
  tol = 1e-12,
): ProjectionResult {
  const { nx, ny, dx, dy, level } = geo;
  const n = nx * ny;
  const act = level.active;
  const b = new Float64Array(n);
  cellDivergence(geo, st.u, st.v, b);
  for (let p = 0; p < n; p++) b[p] = act[p] ? -(b[p] as number) : 0;
  // Auslass: neuer Randdruck und Dirichlet-Anteil der rechten Seite
  const phiB = new Float64Array(st.pb.length);
  const newPb = new Float64Array(st.pb.length);
  const sides: Side[] = ["west", "east", "south", "north"];
  for (const side of sides) {
    if (!geo.outlet[side]) continue;
    const off = pbOffset(nx, ny, side);
    const m = side === "west" || side === "east" ? ny : nx;
    for (let s = 0; s < m; s++) {
      let k: number;
      let t: number;
      let val: number;
      let P: number;
      let wgt: number;
      if (side === "west" || side === "east") {
        const i = side === "west" ? 0 : nx;
        k = uIndex(nx, i, s);
        t = geo.tu[k] as number;
        val = st.u[k] as number;
        P = s * nx + (side === "west" ? 0 : nx - 1);
        wgt = (t * dy) / (dx / 2);
      } else {
        const j = side === "south" ? 0 : ny;
        k = vIndex(nx, s, j);
        t = geo.tv[k] as number;
        val = st.v[k] as number;
        P = (side === "south" ? 0 : ny - 1) * nx + s;
        wgt = (t * dx) / (dy / 2);
      }
      if (!(t > 0)) continue;
      const un = outward(side, val);
      const pbNew = un < 0 ? -0.5 * pr.rho * un * un : 0;
      newPb[off + s] = pbNew;
      const ph = ((pbNew - (st.pb[off + s] as number)) * dt) / pr.rho;
      phiB[off + s] = ph;
      b[P] = (b[P] as number) + wgt * ph;
    }
  }
  if (geo.singular) {
    let s = 0;
    let c = 0;
    for (let p = 0; p < n; p++)
      if (act[p]) {
        s += b[p] as number;
        c++;
      }
    const mean = c > 0 ? s / c : 0;
    for (let p = 0; p < n; p++) if (act[p]) b[p] = (b[p] as number) - mean;
  }
  const phi = new Float64Array(n);
  const mg = new MultigridPreconditioner(level, {}, 0);
  const diag = levelDiagonal(level, 0);
  for (let p = 0; p < n; p++) if (!((diag[p] as number) > 0)) diag[p] = 1;
  let res: ProjectionResult = { iterations: 0, relativeResidual: 0 };
  let bb = 0;
  for (let p = 0; p < n; p++) bb += (b[p] as number) ** 2;
  if (bb > 0) {
    const r = solvePcg((x, out) => applyLevel(level, 0, x, out), diag, b, phi, {
      tol,
      precondition: (rr, z) => mg.apply(rr, z),
    });
    res = { iterations: r.iterations, relativeResidual: r.relativeResidual };
  }
  if (geo.singular) {
    let s = 0;
    let c = 0;
    for (let p = 0; p < n; p++)
      if (act[p]) {
        s += phi[p] as number;
        c++;
      }
    const mean = c > 0 ? s / c : 0;
    for (let p = 0; p < n; p++) if (act[p]) phi[p] = (phi[p] as number) - mean;
  }
  // Korrektur
  for (let j = 0; j < ny; j++) {
    for (let i = 1; i < nx; i++) {
      const k = uIndex(nx, i, j);
      if (geo.uKind[k] !== NODE.free) continue;
      const L = j * nx + i - 1;
      if (act[L] && act[L + 1])
        st.u[k] = (st.u[k] as number) - ((phi[L + 1] as number) - (phi[L] as number)) / dx;
    }
  }
  for (let j = 1; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const k = vIndex(nx, i, j);
      if (geo.vKind[k] !== NODE.free) continue;
      const S = (j - 1) * nx + i;
      if (act[S] && act[S + nx])
        st.v[k] = (st.v[k] as number) - ((phi[S + nx] as number) - (phi[S] as number)) / dy;
    }
  }
  for (const side of sides) {
    if (!geo.outlet[side]) continue;
    const off = pbOffset(nx, ny, side);
    const m = side === "west" || side === "east" ? ny : nx;
    for (let s = 0; s < m; s++) {
      if (side === "west" || side === "east") {
        const k = uIndex(nx, side === "west" ? 0 : nx, s);
        if (geo.uKind[k] !== NODE.outlet) continue;
        const P = s * nx + (side === "west" ? 0 : nx - 1);
        const g =
          side === "east"
            ? ((phiB[off + s] as number) - (phi[P] as number)) / (dx / 2)
            : ((phi[P] as number) - (phiB[off + s] as number)) / (dx / 2);
        st.u[k] = (st.u[k] as number) - g;
      } else {
        const k = vIndex(nx, s, side === "south" ? 0 : ny);
        if (geo.vKind[k] !== NODE.outlet) continue;
        const P = (side === "south" ? 0 : ny - 1) * nx + s;
        const g =
          side === "north"
            ? ((phiB[off + s] as number) - (phi[P] as number)) / (dy / 2)
            : ((phi[P] as number) - (phiB[off + s] as number)) / (dy / 2);
        st.v[k] = (st.v[k] as number) - g;
      }
      st.pb[off + s] = newPb[off + s] as number;
    }
  }
  const f = pr.rho / dt;
  for (let p = 0; p < n; p++) st.p[p] = act[p] ? (st.p[p] as number) + f * (phi[p] as number) : 0;
  return res;
}

export interface FlowStepOptions {
  /** Toleranz des Druckzuwachses (Rückwärtsfehler des f64-PCG), Standard 1e-12 */
  tol?: number;
  /**
   * Volumenkraft je Masse (m/s²) an freien Knoten, konstant über den Schritt und in beiden Heun-Stufen
   * (Auftrieb, Ventilatoren – Task_14, Aufarbeitung 3.3).
   */
  force?: { u: Float64Array; v: Float64Array };
}

/** Ein Zeitschritt (Aufarbeitung 3.2): Heun für Advektion/Viskosität, inkrementelle Projektion. */
export function stepFlow(
  pr: FlowProblem,
  geo: FlowGeometry,
  st: FlowState,
  dt: number,
  opts: FlowStepOptions = {},
): ProjectionResult {
  const nU = st.u.length;
  const nV = st.v.length;
  const r0u = new Float64Array(nU);
  const r0v = new Float64Array(nV);
  const r1u = new Float64Array(nU);
  const r1v = new Float64Array(nV);
  const gu = new Float64Array(nU);
  const gv = new Float64Array(nV);
  pressureGradient(geo, st, gu, gv);
  const ir = 1 / pr.rho;
  // Kraft wie ein konstanter Zusatz zu den Raten freier Knoten: G·p/ρ − f in einem Term
  if (opts.force) {
    const { u: fu, v: fv } = opts.force;
    for (let k = 0; k < nU; k++)
      if (geo.uKind[k] === NODE.free) gu[k] = (gu[k] as number) - pr.rho * (fu[k] as number);
    for (let k = 0; k < nV; k++)
      if (geo.vKind[k] === NODE.free) gv[k] = (gv[k] as number) - pr.rho * (fv[k] as number);
  }
  flowRates(pr, geo, st.u, st.v, r0u, r0v);
  const u1 = new Float64Array(nU);
  const v1 = new Float64Array(nV);
  for (let k = 0; k < nU; k++)
    u1[k] = (st.u[k] as number) + dt * ((r0u[k] as number) - ir * (gu[k] as number));
  for (let k = 0; k < nV; k++)
    v1[k] = (st.v[k] as number) + dt * ((r0v[k] as number) - ir * (gv[k] as number));
  applyBoundaryValues(geo, u1, v1);
  flowRates(pr, geo, u1, v1, r1u, r1v);
  for (let k = 0; k < nU; k++)
    st.u[k] =
      (st.u[k] as number) +
      0.5 * dt * ((r0u[k] as number) + (r1u[k] as number)) -
      dt * ir * (gu[k] as number);
  for (let k = 0; k < nV; k++)
    st.v[k] =
      (st.v[k] as number) +
      0.5 * dt * ((r0v[k] as number) + (r1v[k] as number)) -
      dt * ir * (gv[k] as number);
  applyBoundaryValues(geo, st.u, st.v);
  const res = project(pr, geo, st, dt, opts.tol);
  st.time += dt;
  st.steps++;
  return res;
}

/** Größtes |u|/Δx + |v|/Δy über alle Zellen (Flächenmaxima je Zelle), 1/s. */
export function maxConvectiveRate(geo: FlowGeometry, u: Float64Array, v: Float64Array): number {
  const { nx, ny, dx, dy } = geo;
  let m = 0;
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const w = uIndex(nx, i, j);
      const s = vIndex(nx, i, j);
      const a = Math.max(Math.abs(u[w] as number), Math.abs(u[w + 1] as number)) / dx;
      const b = Math.max(Math.abs(v[s] as number), Math.abs(v[s + nx] as number)) / dy;
      m = Math.max(m, a + b);
    }
  }
  return m;
}

/** Stabiler Zeitschritt (Aufarbeitung 3.7): min(C/max(|u|/Δx+|v|/Δy), C_ν h²/ν, dtMax). */
export function flowTimeStep(
  pr: FlowProblem,
  geo: FlowGeometry,
  st: FlowState,
  cfl: number,
  dtMax = Infinity,
): number {
  const nu = pr.mu / pr.rho;
  const h = Math.min(geo.dx, geo.dy);
  const rate = maxConvectiveRate(geo, st.u, st.v);
  const dtc = rate > 0 ? cfl / rate : Infinity;
  const dtv = nu > 0 ? (VISCOUS_DT_FACTOR * h * h) / nu : Infinity;
  return Math.min(dtc, dtv, dtMax);
}
