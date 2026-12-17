// Vergleichsorakel Task_71: unveränderte Kopie von src/sim/ref/operator.ts vor dem Umbau (Stand 627041c). Nicht ändern.
// Netto-Wärmezufuhr je Zelle R_p(T) in W/m (Aufarbeitung Abschnitt 3.5), Summationsreihenfolge
// Quelle, dann West, Ost, Süd, Nord.

import type { Coefficients } from "../../../../../../src/sim/ref/coefficients";

/** Berechnet R_p(T) für alle Zellen (auch feste) in `out`. `out` darf nicht `T` sein. */
export function netHeatInflow(
  c: Coefficients,
  T: Float64Array,
  out: Float64Array<ArrayBuffer> = new Float64Array(T.length),
): Float64Array<ArrayBuffer> {
  const { nx, ny } = c.grid;
  const { gx, gy, source } = c;
  const { west, east, south, north } = c.sides;
  const rad = c.rad;
  const dl = c.depth;
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const p = j * nx + i;
      const tp = T[p] ?? 0;
      let r = source[p] ?? 0;
      // West
      if (i > 0) r += (gx[j * (nx - 1) + i - 1] ?? 0) * ((T[p - 1] ?? 0) - tp);
      else r += (west.A[j] ?? 0) * ((west.Tb[j] ?? 0) - tp) + (west.B[j] ?? 0);
      // Ost
      if (i < nx - 1) r += (gx[j * (nx - 1) + i] ?? 0) * ((T[p + 1] ?? 0) - tp);
      else r += (east.A[j] ?? 0) * ((east.Tb[j] ?? 0) - tp) + (east.B[j] ?? 0);
      // Süd
      if (j > 0) r += (gy[p - nx] ?? 0) * ((T[p - nx] ?? 0) - tp);
      else r += (south.A[i] ?? 0) * ((south.Tb[i] ?? 0) - tp) + (south.B[i] ?? 0);
      // Nord
      if (j < ny - 1) r += (gy[p] ?? 0) * ((T[p + nx] ?? 0) - tp);
      else r += (north.A[i] ?? 0) * ((north.Tb[i] ?? 0) - tp) + (north.B[i] ?? 0);
      // Strahlung (Task_16), nach den Flächen
      if (rad) r += (rad.A[p] as number) * ((rad.Tb[p] as number) - tp) + (rad.B[p] as number);
      // Wärmeverlust in die Tiefe (Task_36), zuletzt
      if (dl) r += dl.A * (dl.Tb - tp);
      out[p] = r;
    }
  }
  return out;
}

/** Diagonalsumme D_p = Σ Flächenleitwerte + Σ A_b (+ A des Tiefenverlusts, Task_36) einer Zelle, W/(m·K). */
export function diagonal(c: Coefficients, out = new Float64Array(c.cap.length)): Float64Array {
  const { nx, ny } = c.grid;
  const { gx, gy } = c;
  const { west, east, south, north } = c.sides;
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const p = j * nx + i;
      let d = 0;
      d += i > 0 ? (gx[j * (nx - 1) + i - 1] ?? 0) : (west.A[j] ?? 0);
      d += i < nx - 1 ? (gx[j * (nx - 1) + i] ?? 0) : (east.A[j] ?? 0);
      d += j > 0 ? (gy[p - nx] ?? 0) : (south.A[i] ?? 0);
      d += j < ny - 1 ? (gy[p] ?? 0) : (north.A[i] ?? 0);
      if (c.depth) d += c.depth.A;
      out[p] = d;
    }
  }
  return out;
}
