// Energiebilanz (Aufarbeitung Abschnitt 6). Alle Größen pro Meter Tiefe.

import { boundaryCell, type Coefficients } from "./coefficients";
import { SIDES, type Side } from "./problem";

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
  return powerTermsPlan(c)(T);
}

/**
 * Leistungsterme für mehrere Felder bei unveränderten Koeffizienten (Task_71: RKL2-Bilanz je Stufe). Was nicht
 * von T abhängt, wird einmal vorbereitet: Σ Quellen der freien Zellen, die freien Randflächen je Seite und die
 * Flächen zwischen fester und freier Zelle (jeweils in der ursprünglichen Reihenfolge). Je Feld bleiben nur
 * diese Flächen sowie Strahlung und Tiefenverlust über alle Zellen. Gleiche Ausdrücke und Summationsreihenfolge
 * wie vorher → bitgleich. Gilt nur, solange `c` (außer `rad`-Werten) unverändert bleibt.
 */
export function powerTermsPlan(c: Coefficients): (T: Float64Array) => PowerTerms {
  const { sideFaces, source, fFrom, fTo, fG } = prepareTerms(c);
  const fixed = c.fixed;
  return (T) => {
    const terms: PowerTerms = {
      west: 0,
      east: 0,
      south: 0,
      north: 0,
      boundary: 0,
      source,
      fixed: 0,
      radiation: 0,
      depth: 0,
      total: 0,
    };
    for (let k = 0; k < 4; k++) {
      const sf = sideFaces[k] as (typeof sideFaces)[number];
      const { A, Tb, B, f, cell } = sf;
      let s = 0;
      for (let m = 0; m < f.length; m++) {
        const q = f[m] as number;
        s += (A[q] as number) * ((Tb[q] as number) - (T[cell[m] as number] as number)) + (B[q] as number);
      }
      terms[SIDES[k] as Side] = s;
    }
    terms.boundary = terms.west + terms.east + terms.south + terms.north;
    let fx = 0;
    for (let m = 0; m < fG.length; m++) {
      fx += (fG[m] as number) * ((T[fFrom[m] as number] as number) - (T[fTo[m] as number] as number));
    }
    terms.fixed = fx;
    const rad = c.rad;
    if (rad) {
      const { A, Tb, B } = rad;
      let s = 0;
      for (let p = 0; p < T.length; p++) {
        if (fixed[p] === 1) continue;
        s += (A[p] as number) * ((Tb[p] as number) - (T[p] as number)) + (B[p] as number);
      }
      terms.radiation = s;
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
  };
}

/** Freie Randflächen einer Seite: Flächenindex f und Randzelle (Reihenfolge der Seite). */
function freeSideFaces(c: Coefficients, side: Side) {
  const { A, Tb, B } = c.sides[side];
  const f: number[] = [];
  const cell: number[] = [];
  for (let k = 0; k < A.length; k++) {
    const p = boundaryCell(c.grid, side, k);
    if (c.fixed[p] === 1) continue;
    f.push(k);
    cell.push(p);
  }
  return { A, Tb, B, f: Int32Array.from(f), cell: Int32Array.from(cell) };
}

/** Vom Feld unabhängige Teile der Leistungsterme (eigene Funktion: keine vom Abschluss erfassten Zähler). */
function prepareTerms(c: Coefficients) {
  const { nx, ny } = c.grid;
  const { fixed, gx, gy } = c;
  const n = nx * ny;
  const sideFaces = SIDES.map((side) => freeSideFaces(c, side));
  const src = c.source;
  let source = 0;
  for (let p = 0; p < n; p++) if (fixed[p] !== 1) source += src[p] as number;
  // Flächen zwischen fester und freier Zelle: Beitrag g·(T_von − T_nach), von = feste Zelle; erst alle
  // x-Flächen, dann alle y-Flächen (Reihenfolge der Summe wie vorher)
  const from: number[] = [];
  const to: number[] = [];
  const g: number[] = [];
  for (let j = 0; j < ny; j++) {
    const row = j * nx;
    const grow = j * (nx - 1);
    for (let i = 0; i < nx - 1; i++) {
      const a = row + i;
      if (fixed[a] === fixed[a + 1]) continue;
      const fa = fixed[a] === 1;
      if (fa === (fixed[a + 1] === 1)) continue;
      from.push(fa ? a : a + 1);
      to.push(fa ? a + 1 : a);
      g.push(gx[grow + i] as number);
    }
  }
  for (let a = 0; a < nx * (ny - 1); a++) {
    if (fixed[a] === fixed[a + nx]) continue;
    const fa = fixed[a] === 1;
    if (fa === (fixed[a + nx] === 1)) continue;
    from.push(fa ? a : a + nx);
    to.push(fa ? a + nx : a);
    g.push(gy[a] as number);
  }
  return {
    sideFaces,
    source,
    fFrom: Int32Array.from(from),
    fTo: Int32Array.from(to),
    fG: Float64Array.from(g),
  };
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
