// Abgeleitete Koeffizienten des FV-Schemas (Flächenleitwerte, Randtripel, Zellkapazitäten).
// Verbindliche Formeln: docs/research/Task_04-referenzloeser-waermeleitung.md, Abschnitte 3.3 und 3.4.
// Die flachen Arrays sind so angelegt, dass Task_05 sie 1:1 als Storage-Buffer hochladen kann.

import { type ConductionProblem, type Grid, SIDES, type Side, type SideValue, sideLength } from "./problem";

/** Randtripel einer Seite: eintretende Leistung Q_b = A·(Tb − T_P) + B je Randfläche. */
export interface SideCoefficients {
  /** W/(m·K) */
  A: Float64Array;
  /** K */
  Tb: Float64Array;
  /** W/m */
  B: Float64Array;
}

export interface Coefficients {
  grid: Grid;
  /** Zellvolumen dx·dy, m² (pro m Tiefe) */
  V: number;
  /** Wärmekapazität je Zelle ρc_p·V, J/(m·K) */
  cap: Float64Array;
  /** Flächenleitwerte x-Flächen, W/(m·K), Index j·(nx−1) + i (zwischen (i,j) und (i+1,j)) */
  gx: Float64Array;
  /** Flächenleitwerte y-Flächen, W/(m·K), Index j·nx + i (zwischen (i,j) und (i,j+1)) */
  gy: Float64Array;
  /** Quellleistung je Zelle q·V, W/m */
  source: Float64Array;
  fixed: Uint8Array;
  fixedT: Float64Array;
  sides: Record<Side, SideCoefficients>;
  /**
   * Linearisierte Strahlungsquelle je Zelle (Task_16, optional): Q_p = A_p (Tb_p − T_p) + B_p in W/m,
   * A in W/(m·K). Gilt nur für freie Zellen; wird je Bild aus dem Strahlungsmodell neu gesetzt.
   */
  rad?: { A: Float64Array; Tb: Float64Array; B: Float64Array; Aimp?: Float64Array };
  /**
   * Wärmeverlust in die Tiefe (Task_36, optional): Q_p = A (Tb − T_p) je freier Zelle, A = h_V·V in
   * W/(m·K), Tb = T_∞ in K; voll implizit (Diagonale), eigener Bilanzposten `depth`.
   */
  depth?: { A: number; Tb: number };
}

/** Harmonischer Flächenleitwert nach Abschnitt 3.3: (2·kP·kE/(kP+kE))·(Länge/Abstand). */
export function harmonicConductance(kP: number, kE: number, ratio: number): number {
  return ((2 * kP * kE) / (kP + kE)) * ratio;
}

/** Zellindex der Randzelle zur Randfläche s einer Seite. */
export function boundaryCell(grid: Grid, side: Side, s: number): number {
  const { nx, ny } = grid;
  switch (side) {
    case "west":
      return s * nx;
    case "east":
      return s * nx + nx - 1;
    case "south":
      return s;
    case "north":
      return (ny - 1) * nx + s;
  }
}

function at(v: SideValue, s: number): number {
  return typeof v === "number" ? v : (v[s] ?? Number.NaN);
}

function sideCoefficients(pr: ConductionProblem, side: Side): SideCoefficients {
  const { dx, dy } = pr.grid;
  const len = sideLength(pr.grid, side);
  const ell = side === "west" || side === "east" ? dy : dx; // Flächenlänge
  const delta = side === "west" || side === "east" ? dx : dy; // Zellweite normal zum Rand
  const A = new Float64Array(len);
  const Tb = new Float64Array(len);
  const B = new Float64Array(len);
  const bc = pr.bc[side];
  for (let s = 0; s < len; s++) {
    const kP = (pr.kHalf ? pr.kHalf[side] : pr.k)[boundaryCell(pr.grid, side, s)] ?? Number.NaN;
    switch (bc.type) {
      case "adiabatic":
        break;
      case "dirichlet":
        A[s] = (2 * kP * ell) / delta;
        Tb[s] = at(bc.T, s);
        break;
      case "robin": {
        const h = at(bc.h, s);
        A[s] = h > 0 ? ell / (delta / (2 * kP) + 1 / h) : 0;
        Tb[s] = at(bc.Tinf, s);
        break;
      }
      case "neumann":
        B[s] = at(bc.qIn, s) * ell;
        break;
    }
  }
  return { A, Tb, B };
}

/** Baut alle Koeffizienten aus einem (geprüften) Problem. */
export function buildCoefficients(pr: ConductionProblem): Coefficients {
  const { nx, ny, dx, dy } = pr.grid;
  const V = dx * dy;
  const n = nx * ny;
  const cap = new Float64Array(n);
  const source = new Float64Array(n);
  for (let p = 0; p < n; p++) {
    cap[p] = (pr.rhoCp[p] ?? 0) * V;
    source[p] = (pr.q[p] ?? 0) * V;
  }
  // Halbzellen je Richtung (Task_06); ohne kHalf ist es überall k (Task_04-Schema unverändert)
  const kh = pr.kHalf ?? { west: pr.k, east: pr.k, south: pr.k, north: pr.k };
  const rx = dy / dx;
  const ry = dx / dy;
  const gx = new Float64Array((nx - 1) * ny);
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx - 1; i++) {
      const p = j * nx + i;
      gx[j * (nx - 1) + i] = harmonicConductance(kh.east[p] ?? 0, kh.west[p + 1] ?? 0, rx);
    }
  }
  const gy = new Float64Array(nx * (ny - 1));
  for (let j = 0; j < ny - 1; j++) {
    for (let i = 0; i < nx; i++) {
      const p = j * nx + i;
      gy[p] = harmonicConductance(kh.north[p] ?? 0, kh.south[p + nx] ?? 0, ry);
    }
  }
  const sides = {} as Record<Side, SideCoefficients>;
  for (const side of SIDES) sides[side] = sideCoefficients(pr, side);
  return {
    grid: { ...pr.grid },
    V,
    cap,
    gx,
    gy,
    source,
    fixed: Uint8Array.from(pr.fixed),
    fixedT: Float64Array.from(pr.fixedT),
    sides,
    ...depthCoefficients(pr, V),
  };
}

function depthCoefficients(pr: ConductionProblem, V: number): Pick<Coefficients, "depth"> {
  const dl = pr.depthLoss;
  return dl && dl.hv > 0 ? { depth: { A: dl.hv * V, Tb: dl.Tinf } } : {};
}

/** Halboffener Zellbereich [i0, i1) × [j0, j1) (gleich `CellRegion` der Rasterung). */
export interface CoefRegion {
  i0: number;
  j0: number;
  i1: number;
  j1: number;
}

/**
 * Aktualisiert `c` an Ort und Stelle, nachdem sich `pr` nur in den Zellen von `r` geändert hat (gleiches
 * Gitter, gleiche Randbedingungen): Kapazität, Quelle und feste Zellen in `r`, Flächenleitwerte aller
 * Flächen mit einer Zelle in `r`, Randtripel vollständig (O(nx + ny)). Bitgleich zu `buildCoefficients`.
 */
export function updateCoefficientsRegion(c: Coefficients, pr: ConductionProblem, r: CoefRegion): void {
  const { nx, ny, dx, dy } = pr.grid;
  const V = c.V;
  for (let j = r.j0; j < r.j1; j++) {
    for (let i = r.i0; i < r.i1; i++) {
      const p = j * nx + i;
      c.cap[p] = (pr.rhoCp[p] ?? 0) * V;
      c.source[p] = (pr.q[p] ?? 0) * V;
      c.fixed[p] = pr.fixed[p] ?? 0;
      c.fixedT[p] = pr.fixedT[p] ?? 0;
    }
  }
  const kh = pr.kHalf ?? { west: pr.k, east: pr.k, south: pr.k, north: pr.k };
  const rx = dy / dx;
  const ry = dx / dy;
  for (let j = r.j0; j < r.j1; j++) {
    for (let i = Math.max(0, r.i0 - 1); i < Math.min(nx - 1, r.i1); i++) {
      const p = j * nx + i;
      c.gx[j * (nx - 1) + i] = harmonicConductance(kh.east[p] ?? 0, kh.west[p + 1] ?? 0, rx);
    }
  }
  for (let j = Math.max(0, r.j0 - 1); j < Math.min(ny - 1, r.j1); j++) {
    for (let i = r.i0; i < r.i1; i++) {
      const p = j * nx + i;
      c.gy[p] = harmonicConductance(kh.north[p] ?? 0, kh.south[p + nx] ?? 0, ry);
    }
  }
  for (const side of SIDES) c.sides[side] = sideCoefficients(pr, side);
  const d = depthCoefficients(pr, V);
  if (d.depth) c.depth = d.depth;
  else delete c.depth;
}
