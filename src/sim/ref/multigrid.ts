// Geometrisches Mehrgitter (Aggregation 2×2, Galerkin-Grobgitter) als Vorkonditionierer für CG, f64.
// Generisch für symmetrische 5-Punkt-Operatoren mit variablen Koeffizienten (Wärmeleitung, später
// Druck-Poisson mit Flächenanteilen, Task_13). Aufarbeitung:
// docs/research/Task_11-mehrgitter-stationaer.md, Abschnitte 3–5. Orakel für den WGSL-Löser.
//
// Operator einer Ebene (Zeilen freier Zellen):
//   (A x)_p = (cScale·cap_p + s0_p + Σ w_f) x_p − Σ w_f x_N
// mit Flächengewichten w ≥ 0 nur zwischen aktiven Zellen; inaktive Zellen (feste Temperatur,
// Festkörper im Druckproblem) haben Identitätszeilen und Lösung 0. cap wird mit cScale multipliziert,
// damit sich die groben Ebenen bei geändertem Δt nicht ändern (implizit cScale = 1/Δt, stationär 0).

import { boundaryCell, type Coefficients } from "./coefficients";
import { SIDES } from "./problem";

export interface MgLevel {
  nx: number;
  ny: number;
  /** Kapazitätsanteil der Diagonale (wird mit cScale multipliziert), ≥ 0 */
  cap: Float64Array;
  /** übrige Senke der Diagonale (Randleitwerte, Leitwerte zu inaktiven Nachbarn), ≥ 0 */
  s0: Float64Array;
  /** Gewicht der Ostfläche (i, j)–(i+1, j), Index j·nx + i; letzte Spalte 0 */
  wx: Float64Array;
  /** Gewicht der Nordfläche (i, j)–(i, j+1), Index j·nx + i; letzte Zeile 0 */
  wy: Float64Array;
  /** 1 = aktive Zelle (Unbekannte), 0 = inaktiv */
  active: Uint8Array;
}

/** Standard-Überkorrektur der groben Flächengewichte (Aufarbeitung Task_11, Abschnitt 3.2). */
export const COARSE_WEIGHT_SCALE = 0.5;
/** Standard-Glättungsdurchläufe vor und nach der Grobkorrektur. */
export const MG_SWEEPS = 3;

export interface MgOptions {
  /** Gauß-Seidel-Durchläufe (rot+schwarz) vor und nach der Grobkorrektur, Standard 2 */
  sweeps?: number;
  /** Faktor auf die Flächengewichte der groben Ebenen (Galerkin = 1), Standard ½ (Überkorrektur, Abschnitt 3.2) */
  coarseWeightScale?: number;
  /** gröbste Ebene: höchstens so viele Zellen je Richtung, Standard 1 */
  coarsest?: number;
}

/** Feinste Ebene aus den Koeffizienten des Leitungsschemas (Task_04, Abschnitt 3). */
export function fineLevel(c: Coefficients): MgLevel {
  const { nx, ny } = c.grid;
  const n = nx * ny;
  const cap = new Float64Array(n);
  const s0 = new Float64Array(n);
  const wx = new Float64Array(n);
  const wy = new Float64Array(n);
  const active = new Uint8Array(n);
  for (let p = 0; p < n; p++) active[p] = c.fixed[p] === 1 ? 0 : 1;
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const p = j * nx + i;
      if (!active[p]) continue;
      cap[p] = c.cap[p] as number;
      if (i < nx - 1) {
        const g = c.gx[j * (nx - 1) + i] as number;
        if (active[p + 1]) wx[p] = g;
        else s0[p] = (s0[p] as number) + g;
      }
      if (i > 0 && !active[p - 1]) s0[p] = (s0[p] as number) + (c.gx[j * (nx - 1) + i - 1] as number);
      if (j < ny - 1) {
        const g = c.gy[p] as number;
        if (active[p + nx]) wy[p] = g;
        else s0[p] = (s0[p] as number) + g;
      }
      if (j > 0 && !active[p - nx]) s0[p] = (s0[p] as number) + (c.gy[p - nx] as number);
    }
  }
  for (const side of SIDES) {
    const A = c.sides[side].A;
    for (let s = 0; s < A.length; s++) {
      const p = boundaryCell(c.grid, side, s);
      if (active[p]) s0[p] = (s0[p] as number) + (A[s] as number);
    }
  }
  // Tiefenverlust (Task_36): Kopplung jeder freien Zelle an T_∞ wie an eine feste Zelle
  if (c.depth) for (let p = 0; p < n; p++) if (active[p]) s0[p] = (s0[p] as number) + c.depth.A;
  return { nx, ny, cap, s0, wx, wy, active };
}

/**
 * Nächstgröbere Ebene: Aggregate aus 2×2 Zellen, stückweise konstante Prolongation P, Restriktion Pᵀ,
 * Galerkin-Operator PᵀAP (Abschnitt 3.2). cap und s0 werden summiert, innere Flächen fallen weg,
 * Flächen zwischen Aggregaten werden summiert (mal `weightScale`).
 */
export function coarsenLevel(f: MgLevel, weightScale = 1): MgLevel {
  const nx = Math.ceil(f.nx / 2);
  const ny = Math.ceil(f.ny / 2);
  const n = nx * ny;
  const cap = new Float64Array(n);
  const s0 = new Float64Array(n);
  const wx = new Float64Array(n);
  const wy = new Float64Array(n);
  const active = new Uint8Array(n);
  for (let J = 0; J < ny; J++) {
    for (let I = 0; I < nx; I++) {
      const P = J * nx + I;
      for (let b = 0; b < 2; b++) {
        const j = 2 * J + b;
        if (j >= f.ny) continue;
        for (let a = 0; a < 2; a++) {
          const i = 2 * I + a;
          if (i >= f.nx) continue;
          const p = j * f.nx + i;
          if (!f.active[p]) continue;
          active[P] = 1;
          cap[P] = (cap[P] as number) + (f.cap[p] as number);
          s0[P] = (s0[P] as number) + (f.s0[p] as number);
          if (a === 1 || i === f.nx - 1) wx[P] = (wx[P] as number) + (f.wx[p] as number);
          if (b === 1 || j === f.ny - 1) wy[P] = (wy[P] as number) + (f.wy[p] as number);
        }
      }
      wx[P] = (wx[P] as number) * weightScale;
      wy[P] = (wy[P] as number) * weightScale;
    }
  }
  return { nx, ny, cap, s0, wx, wy, active };
}

/** Hierarchie von fein nach grob bis höchstens `coarsest` Zellen je Richtung. */
export function buildHierarchy(fine: MgLevel, opts: MgOptions = {}): MgLevel[] {
  const coarsest = opts.coarsest ?? 1;
  const levels = [fine];
  let l = fine;
  while (l.nx > coarsest || l.ny > coarsest) {
    l = coarsenLevel(l, opts.coarseWeightScale ?? COARSE_WEIGHT_SCALE);
    levels.push(l);
  }
  return levels;
}

/** Diagonale der Zeile p (aktive Zelle). */
function diagAt(L: MgLevel, cScale: number, p: number, i: number, j: number): number {
  const { nx } = L;
  let d = cScale * (L.cap[p] as number) + (L.s0[p] as number) + (L.wx[p] as number) + (L.wy[p] as number);
  if (i > 0) d += L.wx[p - 1] as number;
  if (j > 0) d += L.wy[p - nx] as number;
  return d;
}

/** Σ w_f x_N über die vier Nachbarn. */
function offSum(L: MgLevel, x: Float64Array, p: number, i: number, j: number): number {
  const { nx, ny } = L;
  let s = 0;
  if (i < nx - 1) s += (L.wx[p] as number) * (x[p + 1] as number);
  if (i > 0) s += (L.wx[p - 1] as number) * (x[p - 1] as number);
  if (j < ny - 1) s += (L.wy[p] as number) * (x[p + nx] as number);
  if (j > 0) s += (L.wy[p - nx] as number) * (x[p - nx] as number);
  return s;
}

/** out = A x (inaktive Zeilen: Identität). */
export function applyLevel(L: MgLevel, cScale: number, x: Float64Array, out: Float64Array): void {
  const { nx, ny } = L;
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const p = j * nx + i;
      if (!L.active[p]) {
        out[p] = x[p] as number;
        continue;
      }
      out[p] = diagAt(L, cScale, p, i, j) * (x[p] as number) - offSum(L, x, p, i, j);
    }
  }
}

/** Diagonale aller Zeilen (inaktiv: 1). */
export function levelDiagonal(L: MgLevel, cScale: number): Float64Array {
  const d = new Float64Array(L.nx * L.ny);
  for (let j = 0; j < L.ny; j++) {
    for (let i = 0; i < L.nx; i++) {
      const p = j * L.nx + i;
      d[p] = L.active[p] ? diagAt(L, cScale, p, i, j) : 1;
    }
  }
  return d;
}

/**
 * Ein Halbdurchlauf Rot-Schwarz-Gauß-Seidel in place: Farbe 0 = (i + j) gerade.
 * Zeilen mit Diagonale 0 (singulär, z. B. reine Neumann-Aggregate ohne Senke) bleiben 0.
 */
export function smoothColor(
  L: MgLevel,
  cScale: number,
  b: Float64Array,
  x: Float64Array,
  color: 0 | 1,
): void {
  const { nx, ny } = L;
  for (let j = 0; j < ny; j++) {
    for (let i = (j + color) % 2; i < nx; i += 2) {
      const p = j * nx + i;
      if (!L.active[p]) {
        x[p] = 0;
        continue;
      }
      const d = diagAt(L, cScale, p, i, j);
      x[p] = d > 0 ? ((b[p] as number) + offSum(L, x, p, i, j)) / d : 0;
    }
  }
}

/** Restriktion des Residuums r = b − A x auf die gröbere Ebene (Summe über das Aggregat, Pᵀ). */
export function restrictResidual(
  f: MgLevel,
  cScale: number,
  b: Float64Array,
  x: Float64Array,
  coarse: MgLevel,
  bc: Float64Array,
): void {
  bc.fill(0);
  for (let j = 0; j < f.ny; j++) {
    for (let i = 0; i < f.nx; i++) {
      const p = j * f.nx + i;
      if (!f.active[p]) continue;
      const r = (b[p] as number) - (diagAt(f, cScale, p, i, j) * (x[p] as number) - offSum(f, x, p, i, j));
      const P = (j >> 1) * coarse.nx + (i >> 1);
      bc[P] = (bc[P] as number) + r;
    }
  }
}

/** Prolongation (stückweise konstant, P): x_f += x_c des Aggregats auf aktiven Zellen. */
export function prolongAdd(f: MgLevel, coarse: MgLevel, xc: Float64Array, x: Float64Array): void {
  for (let j = 0; j < f.ny; j++) {
    for (let i = 0; i < f.nx; i++) {
      const p = j * f.nx + i;
      if (f.active[p]) x[p] = (x[p] as number) + (xc[(j >> 1) * coarse.nx + (i >> 1)] as number);
    }
  }
}

/**
 * Vorkonditionierer z = B r: ein V-Zyklus mit Startwert 0, symmetrisch (vorher rot→schwarz, nachher
 * schwarz→rot), daher B symmetrisch positiv definit und als CG-Vorkonditionierer zulässig.
 */
export class MultigridPreconditioner {
  readonly levels: MgLevel[];
  readonly sweeps: number;
  private readonly bufB: Float64Array[];
  private readonly bufX: Float64Array[];

  constructor(
    fine: MgLevel,
    opts: MgOptions = {},
    public cScale = 0,
  ) {
    this.levels = buildHierarchy(fine, opts);
    this.sweeps = opts.sweeps ?? MG_SWEEPS;
    this.bufB = this.levels.map((l) => new Float64Array(l.nx * l.ny));
    this.bufX = this.levels.map((l) => new Float64Array(l.nx * l.ny));
  }

  apply(r: Float64Array, z: Float64Array): void {
    (this.bufB[0] as Float64Array).set(r);
    this.cycle(0);
    z.set(this.bufX[0] as Float64Array);
  }

  private cycle(l: number): void {
    const L = this.levels[l] as MgLevel;
    const b = this.bufB[l] as Float64Array;
    const x = this.bufX[l] as Float64Array;
    const cs = this.cScale;
    x.fill(0);
    for (let s = 0; s < this.sweeps; s++) {
      smoothColor(L, cs, b, x, 0);
      smoothColor(L, cs, b, x, 1);
    }
    const C = this.levels[l + 1];
    if (C) {
      restrictResidual(L, cs, b, x, C, this.bufB[l + 1] as Float64Array);
      this.cycle(l + 1);
      prolongAdd(L, C, this.bufX[l + 1] as Float64Array, x);
    }
    for (let s = 0; s < this.sweeps; s++) {
      smoothColor(L, cs, b, x, 1);
      smoothColor(L, cs, b, x, 0);
    }
  }
}
