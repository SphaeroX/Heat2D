// Netto-Wärmezufuhr je Zelle R_p(T) in W/m (Aufarbeitung Abschnitt 3.5), Summationsreihenfolge
// Quelle, dann West, Ost, Süd, Nord (danach Strahlung und Tiefenverlust).
// Task_71: Innenzellen in einer eigenen Schleife ohne Randverzweigungen, Zeilenoffsets herausgezogen. Jede Zelle
// rechnet dieselben Ausdrücke in derselben Reihenfolge wie vorher → bitgleich (Orakel: alte Kopie in
// `tests/unit/sim/ref/helpers/legacy`, `kernels-bitgleich.test.ts`).

import type { Coefficients } from "./coefficients";

/**
 * R_p einer Zelle mit allgemeiner Randbehandlung (Randzellen und kleine Gitter). Gleiche Ausdrücke wie die
 * Innenschleife; Strahlung und Tiefenverlust fügt der Aufrufer an.
 */
function edgeInflow(c: Coefficients, T: Float64Array, i: number, j: number): number {
  const { nx, ny } = c.grid;
  const { gx, gy } = c;
  const { west, east, south, north } = c.sides;
  const p = j * nx + i;
  const tp = T[p] as number;
  let r = c.source[p] as number;
  if (i > 0) r += (gx[j * (nx - 1) + i - 1] as number) * ((T[p - 1] as number) - tp);
  else r += (west.A[j] as number) * ((west.Tb[j] as number) - tp) + (west.B[j] as number);
  if (i < nx - 1) r += (gx[j * (nx - 1) + i] as number) * ((T[p + 1] as number) - tp);
  else r += (east.A[j] as number) * ((east.Tb[j] as number) - tp) + (east.B[j] as number);
  if (j > 0) r += (gy[p - nx] as number) * ((T[p - nx] as number) - tp);
  else r += (south.A[i] as number) * ((south.Tb[i] as number) - tp) + (south.B[i] as number);
  if (j < ny - 1) r += (gy[p] as number) * ((T[p + nx] as number) - tp);
  else r += (north.A[i] as number) * ((north.Tb[i] as number) - tp) + (north.B[i] as number);
  return r;
}

/**
 * Gemeinsamer Kern: R_p für alle Zellen. `scaled` = false → out_p = R_p; `scaled` = true → out_p = R_p/Cap_p
 * für freie Zellen, 0 für feste (Operator M der RKL2-Stufen).
 */
function inflowKernel(c: Coefficients, T: Float64Array, out: Float64Array, scaled: boolean): void {
  const { nx, ny } = c.grid;
  const { gx, gy, source, cap, fixed } = c;
  const rad = c.rad;
  const dl = c.depth;
  const radA = rad?.A;
  const radTb = rad?.Tb;
  const radB = rad?.B;
  const dlA = dl ? dl.A : 0;
  const dlTb = dl ? dl.Tb : 0;
  const nx1 = nx - 1;
  const store = (p: number, r0: number, tp: number): void => {
    let r = r0;
    if (radA)
      r +=
        (radA[p] as number) * (((radTb as Float64Array)[p] as number) - tp) +
        ((radB as Float64Array)[p] as number);
    if (dl) r += dlA * (dlTb - tp);
    out[p] = scaled ? (fixed[p] === 1 ? 0 : r / (cap[p] as number)) : r;
  };
  for (let j = 0; j < ny; j++) {
    const row = j * nx;
    if (j === 0 || j === ny - 1 || nx < 3) {
      for (let i = 0; i < nx; i++) store(row + i, edgeInflow(c, T, i, j), T[row + i] as number);
      continue;
    }
    store(row, edgeInflow(c, T, 0, j), T[row] as number);
    const end = row + nx1;
    // Innenzellen: Nachbarwerte und Flächenleitwert West aus dem Schritt davor weitergereicht (gleiche Zahlen)
    let g = j * nx1 + 1;
    let tw = T[row] as number;
    let tp = T[row + 1] as number;
    let gw = gx[g - 1] as number;
    if (!radA && !dl && scaled) {
      for (let p = row + 1; p < end; p++, g++) {
        const te = T[p + 1] as number;
        const ge = gx[g] as number;
        let r = source[p] as number;
        r += gw * (tw - tp);
        r += ge * (te - tp);
        r += (gy[p - nx] as number) * ((T[p - nx] as number) - tp);
        r += (gy[p] as number) * ((T[p + nx] as number) - tp);
        out[p] = fixed[p] === 1 ? 0 : r / (cap[p] as number);
        tw = tp;
        tp = te;
        gw = ge;
      }
    } else {
      for (let p = row + 1; p < end; p++, g++) {
        const te = T[p + 1] as number;
        const ge = gx[g] as number;
        let r = source[p] as number;
        r += gw * (tw - tp);
        r += ge * (te - tp);
        r += (gy[p - nx] as number) * ((T[p - nx] as number) - tp);
        r += (gy[p] as number) * ((T[p + nx] as number) - tp);
        if (radA)
          r +=
            (radA[p] as number) * (((radTb as Float64Array)[p] as number) - tp) +
            ((radB as Float64Array)[p] as number);
        if (dl) r += dlA * (dlTb - tp);
        out[p] = scaled ? (fixed[p] === 1 ? 0 : r / (cap[p] as number)) : r;
        tw = tp;
        tp = te;
        gw = ge;
      }
    }
    store(end, edgeInflow(c, T, nx1, j), T[end] as number);
  }
}

/** Berechnet R_p(T) für alle Zellen (auch feste) in `out`. `out` darf nicht `T` sein. */
export function netHeatInflow(
  c: Coefficients,
  T: Float64Array,
  out: Float64Array<ArrayBuffer> = new Float64Array(T.length),
): Float64Array<ArrayBuffer> {
  inflowKernel(c, T, out, false);
  return out;
}

/**
 * Operator der RKL2-Stufen (Task_71, fusioniert): out_p = R_p(T)/Cap_p für freie Zellen, 0 für feste.
 * Bitgleich zu `netHeatInflow` mit anschließender Division. `out` darf nicht `T` sein.
 */
export function scaledInflow(c: Coefficients, T: Float64Array, out: Float64Array): void {
  inflowKernel(c, T, out, true);
}

/** D_p einer Zelle mit allgemeiner Randbehandlung (gleiche Reihenfolge wie die Innenschleife). */
function edgeDiagonal(c: Coefficients, i: number, j: number): number {
  const { nx, ny } = c.grid;
  const { gx, gy } = c;
  const { west, east, south, north } = c.sides;
  const p = j * nx + i;
  let d = 0;
  d += i > 0 ? (gx[j * (nx - 1) + i - 1] as number) : (west.A[j] as number);
  d += i < nx - 1 ? (gx[j * (nx - 1) + i] as number) : (east.A[j] as number);
  d += j > 0 ? (gy[p - nx] as number) : (south.A[i] as number);
  d += j < ny - 1 ? (gy[p] as number) : (north.A[i] as number);
  if (c.depth) d += c.depth.A;
  return d;
}

/**
 * Durchläuft D_p aller Zellen (Diagonalsumme, Reihenfolge West, Ost, Süd, Nord, Tiefe) und ruft `visit(p, D_p)`
 * zeilenweise in aufsteigender Zellreihenfolge auf.
 */
export function forEachDiagonal(c: Coefficients, visit: (p: number, d: number) => void): void {
  const { nx, ny } = c.grid;
  const { gx, gy } = c;
  const dl = c.depth;
  const dlA = dl ? dl.A : 0;
  const nx1 = nx - 1;
  for (let j = 0; j < ny; j++) {
    const row = j * nx;
    if (j === 0 || j === ny - 1 || nx < 3) {
      for (let i = 0; i < nx; i++) visit(row + i, edgeDiagonal(c, i, j));
      continue;
    }
    visit(row, edgeDiagonal(c, 0, j));
    const end = row + nx1;
    for (let p = row + 1, g = j * nx1 + 1; p < end; p++, g++) {
      let d = 0;
      d += gx[g - 1] as number;
      d += gx[g] as number;
      d += gy[p - nx] as number;
      d += gy[p] as number;
      if (dl) d += dlA;
      visit(p, d);
    }
    visit(end, edgeDiagonal(c, nx1, j));
  }
}

/** Diagonalsumme D_p = Σ Flächenleitwerte + Σ A_b (+ A des Tiefenverlusts, Task_36) einer Zelle, W/(m·K). */
export function diagonal(c: Coefficients, out = new Float64Array(c.cap.length)): Float64Array {
  forEachDiagonal(c, (p, d) => {
    out[p] = d;
  });
  return out;
}
