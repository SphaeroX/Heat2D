// Problemdefinition des f64-Referenzlösers Wärmeleitung.
// Schema und Indizes: docs/research/Task_04-referenzloeser-waermeleitung.md, Abschnitt 3.

/** Wert je Randseite: eine Zahl für die ganze Seite oder ein Array mit einem Wert je Randfläche. */
export type SideValue = number | Float64Array;

/** Randbedingung einer Gebietsseite (Aufarbeitung Abschnitt 2.1/2.3). */
export type BoundaryCondition =
  | { type: "adiabatic" }
  /** Wandtemperatur an der Randfläche, K. */
  | { type: "dirichlet"; T: SideValue }
  /** In das Gebiet eintretender Wärmestrom, W/m² (positiv = Heizen). */
  | { type: "neumann"; qIn: SideValue }
  /** Übergang: h in W/(m²·K) (≥ 0), Umgebungstemperatur Tinf in K. */
  | { type: "robin"; h: SideValue; Tinf: SideValue };

export type Side = "west" | "east" | "south" | "north";
export const SIDES: readonly Side[] = ["west", "east", "south", "north"];

export interface Grid {
  nx: number;
  ny: number;
  /** Zellweite in x, m. */
  dx: number;
  /** Zellweite in y, m. */
  dy: number;
}

/** Vollständig ausgefülltes Problem; Zellfelder zeilenweise, Index j·nx + i, j = 0 unten. */
export interface ConductionProblem {
  grid: Grid;
  /** W/(m·K), > 0 */
  k: Float64Array;
  /**
   * Optional (Task_06, Teilzellen-Mischung): effektive Leitfähigkeit der Halbzelle je Richtung, W/(m·K), > 0.
   * Fehlt das Feld, gilt `k` in allen vier Halbzellen. Flächenleitwerte und Randtripel verwenden die
   * Halbzelle, die an der jeweiligen Fläche liegt (Aufarbeitung Task_06, Abschnitt 3).
   */
  kHalf?: Record<Side, Float64Array>;
  /** ρ·c_p in J/(m³·K), > 0 */
  rhoCp: Float64Array;
  /** volumetrische Quelle, W/m³ */
  q: Float64Array;
  /** 1 = Zelle mit fester Temperatur (Körper fester Temperatur), sonst 0 */
  fixed: Uint8Array;
  /** feste Temperatur, K (nur wo fixed = 1) */
  fixedT: Float64Array;
  bc: Record<Side, BoundaryCondition>;
  /**
   * Wärmeverlust in die Tiefe (Task_36, optional): Quelle −h_V (T − T_∞) je Volumen in jeder freien Zelle,
   * h_V = 2 h_z / d in W/(m³·K) (Vorder- und Rückseite eines Schnitts der Dicke d).
   */
  depthLoss?: { hv: number; Tinf: number };
}

export interface ProblemInit {
  nx: number;
  ny: number;
  dx: number;
  dy: number;
  k: number | Float64Array;
  kHalf?: Record<Side, Float64Array>;
  rhoCp: number | Float64Array;
  q?: number | Float64Array;
  fixed?: Uint8Array;
  fixedT?: number | Float64Array;
  /** fehlende Seiten sind adiabat */
  bc?: Partial<Record<Side, BoundaryCondition>>;
  depthLoss?: { hv: number; Tinf: number };
}

/** Anzahl der Randflächen einer Seite. */
export function sideLength(grid: Grid, side: Side): number {
  return side === "west" || side === "east" ? grid.ny : grid.nx;
}

function cellField(
  name: string,
  v: number | Float64Array | undefined,
  n: number,
  dflt: number,
): Float64Array {
  if (v === undefined) return new Float64Array(n).fill(dflt);
  if (typeof v === "number") return new Float64Array(n).fill(v);
  if (v.length !== n) throw new RangeError(`${name}: Länge ${v.length}, erwartet ${n}`);
  return Float64Array.from(v);
}

function checkSideValue(name: string, v: SideValue, len: number, min = Number.NEGATIVE_INFINITY): void {
  const values = typeof v === "number" ? [v] : v;
  if (typeof v !== "number" && v.length !== len)
    throw new RangeError(`${name}: Länge ${v.length}, erwartet ${len}`);
  for (const x of values) {
    if (!Number.isFinite(x) || x < min) throw new RangeError(`${name}: ungültiger Wert ${x}`);
  }
}

/** Prüft ein Problem; wirft RangeError bei ungültigen Werten. */
export function validateProblem(pr: ConductionProblem): void {
  const { nx, ny, dx, dy } = pr.grid;
  if (!Number.isInteger(nx) || !Number.isInteger(ny) || nx < 1 || ny < 1) {
    throw new RangeError(`Gitter ${nx}×${ny} ungültig`);
  }
  if (!(dx > 0 && dy > 0 && Number.isFinite(dx) && Number.isFinite(dy))) {
    throw new RangeError(`Zellweiten dx=${dx}, dy=${dy} ungültig`);
  }
  const n = nx * ny;
  for (const [name, f] of [
    ["k", pr.k],
    ["rhoCp", pr.rhoCp],
    ["q", pr.q],
    ["fixedT", pr.fixedT],
  ] as const) {
    if (f.length !== n) throw new RangeError(`${name}: Länge ${f.length}, erwartet ${n}`);
  }
  if (pr.fixed.length !== n) throw new RangeError(`fixed: Länge ${pr.fixed.length}, erwartet ${n}`);
  for (let p = 0; p < n; p++) {
    const k = pr.k[p] ?? Number.NaN;
    const c = pr.rhoCp[p] ?? Number.NaN;
    if (!(k > 0 && Number.isFinite(k))) throw new RangeError(`k[${p}] = ${k} muss endlich und > 0 sein`);
    if (!(c > 0 && Number.isFinite(c))) throw new RangeError(`rhoCp[${p}] = ${c} muss endlich und > 0 sein`);
    if (!Number.isFinite(pr.q[p] ?? Number.NaN)) throw new RangeError(`q[${p}] ist nicht endlich`);
    if (pr.fixed[p] === 1 && !Number.isFinite(pr.fixedT[p] ?? Number.NaN)) {
      throw new RangeError(`fixedT[${p}] ist nicht endlich`);
    }
  }
  if (pr.kHalf) {
    for (const side of SIDES) {
      const f = pr.kHalf[side];
      if (!f || f.length !== n) throw new RangeError(`kHalf.${side}: Länge ${f?.length}, erwartet ${n}`);
      for (let p = 0; p < n; p++) {
        const v = f[p] ?? Number.NaN;
        if (!(v > 0 && Number.isFinite(v))) {
          throw new RangeError(`kHalf.${side}[${p}] = ${v} muss endlich und > 0 sein`);
        }
      }
    }
  }
  const dl = pr.depthLoss;
  if (dl && !(dl.hv >= 0 && Number.isFinite(dl.hv) && Number.isFinite(dl.Tinf)))
    throw new RangeError(`depthLoss: h_V = ${dl.hv}, T_∞ = ${dl.Tinf} ungültig`);
  for (const side of SIDES) {
    const b = pr.bc[side];
    const len = sideLength(pr.grid, side);
    switch (b.type) {
      case "adiabatic":
        break;
      case "dirichlet":
        checkSideValue(`${side}.T`, b.T, len);
        break;
      case "neumann":
        checkSideValue(`${side}.qIn`, b.qIn, len);
        break;
      case "robin":
        checkSideValue(`${side}.h`, b.h, len, 0);
        checkSideValue(`${side}.Tinf`, b.Tinf, len);
        break;
    }
  }
}

/** Baut ein geprüftes Problem; Zahlen werden auf alle Zellen verteilt, Arrays kopiert. */
export function createProblem(init: ProblemInit): ConductionProblem {
  const n = init.nx * init.ny;
  if (!Number.isInteger(n) || n < 1) throw new RangeError(`Gitter ${init.nx}×${init.ny} ungültig`);
  const fixed = init.fixed ? Uint8Array.from(init.fixed) : new Uint8Array(n);
  const adiabatic: BoundaryCondition = { type: "adiabatic" };
  const pr: ConductionProblem = {
    grid: { nx: init.nx, ny: init.ny, dx: init.dx, dy: init.dy },
    k: cellField("k", init.k, n, 0),
    ...(init.kHalf
      ? {
          kHalf: {
            west: Float64Array.from(init.kHalf.west ?? []),
            east: Float64Array.from(init.kHalf.east ?? []),
            south: Float64Array.from(init.kHalf.south ?? []),
            north: Float64Array.from(init.kHalf.north ?? []),
          },
        }
      : {}),
    rhoCp: cellField("rhoCp", init.rhoCp, n, 0),
    q: cellField("q", init.q, n, 0),
    fixed,
    fixedT: cellField("fixedT", init.fixedT, n, 0),
    bc: {
      west: init.bc?.west ?? adiabatic,
      east: init.bc?.east ?? adiabatic,
      south: init.bc?.south ?? adiabatic,
      north: init.bc?.north ?? adiabatic,
    },
    ...(init.depthLoss ? { depthLoss: { ...init.depthLoss } } : {}),
  };
  validateProblem(pr);
  return pr;
}
