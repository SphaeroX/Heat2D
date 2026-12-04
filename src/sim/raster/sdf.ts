// Vorzeichenbehaftete Abstandsfelder (negativ innen) mit äußerer Einheitsnormale, f64-Referenz.
// Identische Formeln in raster.wgsl. Rechteck, Polygon und Pfad (auf der Zerlegung) exakt, Ellipse in erster Ordnung (exakt auf
// dem Rand, Fehler O(d²·Krümmung) daneben) – Aufarbeitung Task_06, Abschnitt 2.

import { KIND, S, SHAPE_STRIDE } from "./shapes";

export interface SdfOut {
  d: number;
  nx: number;
  ny: number;
}

const sgn = (v: number) => (v < 0 ? -1 : 1);

function boxSdf(u: number, v: number, a: number, b: number, out: SdfOut): void {
  const qx = Math.abs(u) - a;
  const qy = Math.abs(v) - b;
  if (qx > 0 || qy > 0) {
    const mx = Math.max(qx, 0);
    const my = Math.max(qy, 0);
    const L = Math.hypot(mx, my);
    out.d = L;
    out.nx = (mx / L) * sgn(u);
    out.ny = (my / L) * sgn(v);
  } else if (qx > qy) {
    out.d = qx;
    out.nx = sgn(u);
    out.ny = 0;
  } else {
    out.d = qy;
    out.nx = 0;
    out.ny = sgn(v);
  }
}

function ellipseSdf(u: number, v: number, a: number, b: number, out: SdfOut): void {
  if (a === b) {
    const r = Math.hypot(u, v);
    out.d = r - a;
    if (r > 0) {
      out.nx = u / r;
      out.ny = v / r;
    } else {
      out.nx = 1;
      out.ny = 0;
    }
    return;
  }
  const gx = u / (a * a);
  const gy = v / (b * b);
  const k1 = Math.hypot(gx, gy);
  if (k1 === 0) {
    out.d = -Math.min(a, b);
    out.nx = 1;
    out.ny = 0;
    return;
  }
  const k0 = Math.hypot(u / a, v / b);
  out.d = (k0 * (k0 - 1)) / k1;
  out.nx = gx / k1;
  out.ny = gy / k1;
}

function polygonSdf(u: number, v: number, vt: Float64Array, off: number, cnt: number, out: SdfOut): void {
  let best = Number.POSITIVE_INFINITY;
  let bx = 0;
  let by = 0;
  let s = 1;
  for (let i = 0, j = cnt - 1; i < cnt; j = i++) {
    const xi = vt[2 * (off + i)] as number;
    const yi = vt[2 * (off + i) + 1] as number;
    const xj = vt[2 * (off + j)] as number;
    const yj = vt[2 * (off + j) + 1] as number;
    const ex = xj - xi;
    const ey = yj - yi;
    const wx = u - xi;
    const wy = v - yi;
    const t = Math.min(1, Math.max(0, (wx * ex + wy * ey) / (ex * ex + ey * ey)));
    const px = wx - ex * t;
    const py = wy - ey * t;
    const dd = px * px + py * py;
    if (dd < best) {
      best = dd;
      bx = px;
      by = py;
    }
    const c1 = v >= yi;
    const c2 = v < yj;
    const c3 = ex * wy > ey * wx;
    if ((c1 && c2 && c3) || (!c1 && !c2 && !c3)) s = -s;
  }
  const L = Math.sqrt(best);
  out.d = s * L;
  if (L > 0) {
    out.nx = (s * bx) / L;
    out.ny = (s * by) / L;
  } else {
    out.nx = 1;
    out.ny = 0;
  }
}

/** Pfad (Task_23): Kantenliste aus Punktpaaren (a = 2e, b = 2e + 1), sonst wie `polygonSdf`. */
function pathSdf(u: number, v: number, vt: Float64Array, off: number, cnt: number, out: SdfOut): void {
  let best = Number.POSITIVE_INFINITY;
  let bx = 0;
  let by = 0;
  let s = 1;
  for (let e = 0; e < cnt; e += 2) {
    const xi = vt[2 * (off + e)] as number;
    const yi = vt[2 * (off + e) + 1] as number;
    const xj = vt[2 * (off + e + 1)] as number;
    const yj = vt[2 * (off + e + 1) + 1] as number;
    const ex = xj - xi;
    const ey = yj - yi;
    const wx = u - xi;
    const wy = v - yi;
    const t = Math.min(1, Math.max(0, (wx * ex + wy * ey) / (ex * ex + ey * ey)));
    const px = wx - ex * t;
    const py = wy - ey * t;
    const dd = px * px + py * py;
    if (dd < best) {
      best = dd;
      bx = px;
      by = py;
    }
    const c1 = v >= yi;
    const c2 = v < yj;
    const c3 = ex * wy > ey * wx;
    if ((c1 && c2 && c3) || (!c1 && !c2 && !c3)) s = -s;
  }
  const L = Math.sqrt(best);
  out.d = s * L;
  if (L > 0) {
    out.nx = (s * bx) / L;
    out.ny = (s * by) / L;
  } else {
    out.nx = 1;
    out.ny = 0;
  }
}

/** Abstand und äußere Normale der Form `idx` am Punkt (x, y) in Gebietskoordinaten. */
export function shapeSdf(
  shapes: Float64Array,
  idx: number,
  vt: Float64Array,
  x: number,
  y: number,
  out: SdfOut,
) {
  const o = idx * SHAPE_STRIDE;
  const c = shapes[o + S.COS] as number;
  const s = shapes[o + S.SIN] as number;
  const rx = x - (shapes[o + S.CX] as number);
  const ry = y - (shapes[o + S.CY] as number);
  // in lokale Koordinaten drehen (R^T)
  const u = c * rx + s * ry;
  const v = -s * rx + c * ry;
  const kind = shapes[o + S.KIND];
  if (kind === KIND.rect) boxSdf(u, v, shapes[o + S.P0] as number, shapes[o + S.P1] as number, out);
  else if (kind === KIND.ellipse)
    ellipseSdf(u, v, shapes[o + S.P0] as number, shapes[o + S.P1] as number, out);
  else if (kind === KIND.polygon)
    polygonSdf(u, v, vt, shapes[o + S.V_OFF] as number, shapes[o + S.V_CNT] as number, out);
  else pathSdf(u, v, vt, shapes[o + S.V_OFF] as number, shapes[o + S.V_CNT] as number, out);
  // Normale zurück in Gebietskoordinaten (R)
  const nx = c * out.nx - s * out.ny;
  const ny = s * out.nx + c * out.ny;
  out.nx = nx;
  out.ny = ny;
}
