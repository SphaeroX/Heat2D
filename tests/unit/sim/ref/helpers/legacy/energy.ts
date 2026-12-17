// Vergleichsorakel Task_71: unveränderte Kopie von src/sim/ref/energy.ts vor dem Umbau (Stand 627041c). Nicht ändern.
// Energiebilanz (Aufarbeitung Abschnitt 6). Alle Größen pro Meter Tiefe.

import { boundaryCell, type Coefficients } from "../../../../../../src/sim/ref/coefficients";
import { SIDES, type Side } from "../../../../../../src/sim/ref/problem";

/** Gespeicherte Energie der freien Zellen Σ Cap_p (T_p − T_ref), J/m. */
export function storedEnergy(c: Coefficients, T: Float64Array, tRef = 0): number {
  let e = 0;
  for (let p = 0; p < T.length; p++) {
    if (c.fixed[p] !== 1) e += (c.cap[p] ?? 0) * ((T[p] ?? 0) - tRef);
  }
  return e;
}

/** Leistungsterme in W/m, positiv = in das System der freien Zellen. */
export interface PowerTerms extends Record<Side, number> {
  /** Summe der vier Seiten */
  boundary: number;
  /** Σ q·V der freien Zellen */
  source: number;
  /** Wärmestrom aus festen Zellen in freie Zellen */
  fixed: number;
  /** linearisierte Strahlungsquellen der freien Zellen (Task_16) */
  radiation: number;
  /** Wärmeverlust in die Tiefe (Task_36), 0 ohne */
  depth: number;
  total: number;
}

export function powerTerms(c: Coefficients, T: Float64Array): PowerTerms {
  const { nx, ny } = c.grid;
  const { fixed, gx, gy } = c;
  const terms: PowerTerms = {
    west: 0,
    east: 0,
    south: 0,
    north: 0,
    boundary: 0,
    source: 0,
    fixed: 0,
    radiation: 0,
    depth: 0,
    total: 0,
  };
  for (const side of SIDES) {
    const { A, Tb, B } = c.sides[side];
    let s = 0;
    for (let f = 0; f < A.length; f++) {
      const p = boundaryCell(c.grid, side, f);
      if (fixed[p] === 1) continue;
      s += (A[f] ?? 0) * ((Tb[f] ?? 0) - (T[p] ?? 0)) + (B[f] ?? 0);
    }
    terms[side] = s;
  }
  terms.boundary = terms.west + terms.east + terms.south + terms.north;
  for (let p = 0; p < T.length; p++) if (fixed[p] !== 1) terms.source += c.source[p] ?? 0;
  // Flächen zwischen fester und freier Zelle: Fluss von fest nach frei
  const face = (a: number, b: number, g: number): void => {
    const fa = fixed[a] === 1;
    const fb = fixed[b] === 1;
    if (fa === fb) return;
    terms.fixed += fa ? g * ((T[a] ?? 0) - (T[b] ?? 0)) : g * ((T[b] ?? 0) - (T[a] ?? 0));
  };
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx - 1; i++) face(j * nx + i, j * nx + i + 1, gx[j * (nx - 1) + i] ?? 0);
  }
  for (let j = 0; j < ny - 1; j++) {
    for (let i = 0; i < nx; i++) face(j * nx + i, (j + 1) * nx + i, gy[j * nx + i] ?? 0);
  }
  const rad = c.rad;
  if (rad) {
    for (let p = 0; p < T.length; p++) {
      if (fixed[p] === 1) continue;
      terms.radiation +=
        (rad.A[p] as number) * ((rad.Tb[p] as number) - (T[p] as number)) + (rad.B[p] as number);
    }
  }
  const dl = c.depth;
  if (dl) {
    let s = 0;
    for (let p = 0; p < T.length; p++) if (fixed[p] !== 1) s += dl.Tb - (T[p] as number);
    terms.depth = dl.A * s;
  }
  terms.total = terms.boundary + terms.source + terms.fixed + terms.radiation;
  if (dl) terms.total += terms.depth;
  return terms;
}

/** Bilanz eines Schritts: Energien in J/m; imbalance = ΔE − Δt·ΣP (ideal 0). */
export interface EnergyBalance extends Record<Side, number> {
  storedChange: number;
  boundary: number;
  source: number;
  fixed: number;
  supplied: number;
  imbalance: number;
}

/**
 * Bilanz von tOld nach tNew über Δt. Die Leistungen werden auf dem Zeitniveau des Verfahrens
 * ausgewertet: explizit bei tOld, implizit bei tNew – dann ist die Bilanz exakt (Abschnitt 6).
 */
export function energyBalance(
  c: Coefficients,
  tOld: Float64Array,
  tNew: Float64Array,
  dt: number,
  scheme: "explicit" | "implicit",
): EnergyBalance {
  const p = powerTerms(c, scheme === "explicit" ? tOld : tNew);
  const storedChange = storedEnergy(c, tNew) - storedEnergy(c, tOld);
  const supplied = dt * p.total;
  return {
    west: dt * p.west,
    east: dt * p.east,
    south: dt * p.south,
    north: dt * p.north,
    boundary: dt * p.boundary,
    source: dt * p.source,
    fixed: dt * p.fixed,
    storedChange,
    supplied,
    imbalance: storedChange - supplied,
  };
}
