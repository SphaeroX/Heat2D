// Kreisbogen (Task_73): Bogen über drei Punkte, tangentialer Bogen und Zerlegung in kubische Bézier-Stücke
// ≤ 90° mit Grifflänge k·r, k = 4/3·tan(θ/4) (Goldapp 1991; Radialfehler ≤ 2,73·10⁻⁴·r, nur nach außen –
// docs/research/Task_73-kreisbogen.md). Eigene Zerlegung mit bekanntem Mittelpunkt statt `arcToCubics` aus dem
// SVG-Import: dort wird der Mittelpunkt aus der Endpunkt-Parametrisierung neu gerechnet, was bei ≈ 180°
// schlecht konditioniert ist. Kein DOM.

import type { Cubic } from "./path";

type V = readonly [number, number];

/** Kreisbogen: Mittelpunkt, Radius (m), Startwinkel und vorzeichenbehafteter Öffnungswinkel (rad, + = gegen den Uhrzeigersinn). */
export interface CircleArc {
  c: [number, number];
  r: number;
  a0: number;
  sweep: number;
}

/** größter zulässiger Öffnungswinkel eines gezeichneten Bogens (359°) */
export const MAX_ARC_SWEEP = (359 * Math.PI) / 180;

const cross = (ax: number, ay: number, bx: number, by: number) => ax * by - ay * bx;

/** Winkel des Punkts p um c in (−π, π]. */
const angleAt = (c: V, p: V) => Math.atan2(p[1] - c[1], p[0] - c[0]);

/** Winkel auf (0, 2π) bzw. (−2π, 0) normieren, passend zum Drehsinn. */
function sweepOf(d: number, ccw: boolean): number {
  const tau = 2 * Math.PI;
  let s = d % tau;
  if (ccw && s <= 0) s += tau;
  if (!ccw && s >= 0) s -= tau;
  return s;
}

/**
 * Kreisbogen von a über m nach b (Umkreis, Drehsinn aus (m − a) × (b − m)). null, wenn die Punkte kollinear
 * sind oder zusammenfallen – dann ist der Abschnitt eine Strecke.
 */
export function arcThrough3(a: V, m: V, b: V): CircleArc | null {
  const ax = m[0] - a[0];
  const ay = m[1] - a[1];
  const bx = b[0] - a[0];
  const by = b[1] - a[1];
  const d = 2 * cross(ax, ay, bx, by);
  const scale = Math.max(ax * ax + ay * ay, bx * bx + by * by, (b[0] - m[0]) ** 2 + (b[1] - m[1]) ** 2);
  if (!(Math.abs(d) > 1e-12 * scale) || scale === 0) return null;
  // Umkreismittelpunkt relativ zu a
  const a2 = ax * ax + ay * ay;
  const b2 = bx * bx + by * by;
  const ux = (by * a2 - ay * b2) / d;
  const uy = (ax * b2 - bx * a2) / d;
  const c: [number, number] = [a[0] + ux, a[1] + uy];
  const ccw = d > 0;
  const a0 = angleAt(c, a);
  return { c, r: Math.hypot(ux, uy), a0, sweep: sweepOf(angleAt(c, b) - a0, ccw) };
}

/**
 * Bogen ab a mit Starttangente dir (beliebige Länge) bis b. Mittelpunkt auf der Normalen von a,
 * r = |s|² / (2 n·s) mit s = b − a, n = dir um +90° gedreht; Öffnungswinkel = 2·∠(dir, s). null, wenn b auf
 * der Tangentenlinie liegt (Strecke) oder dir bzw. s die Länge null haben.
 */
export function tangentArc(a: V, dir: V, b: V): CircleArc | null {
  const dl = Math.hypot(dir[0], dir[1]);
  const sx = b[0] - a[0];
  const sy = b[1] - a[1];
  const sl = Math.hypot(sx, sy);
  if (dl === 0 || sl === 0) return null;
  const tx = dir[0] / dl;
  const ty = dir[1] / dl;
  const ns = -ty * sx + tx * sy;
  if (!(Math.abs(ns) > 1e-12 * sl)) return null;
  const rs = (sl * sl) / (2 * ns);
  const c: [number, number] = [a[0] - ty * rs, a[1] + tx * rs];
  const sweep = 2 * Math.atan2(cross(tx, ty, sx, sy), tx * sx + ty * sy);
  return { c, r: Math.abs(rs), a0: angleAt(c, a), sweep };
}

/**
 * Kubische Stücke ≤ 90° des Bogens; Anfang und Ende sind exakt `from` bzw. `to` (gegen Rundungsdrift), die
 * Zwischenpunkte liegen auf dem Kreis.
 */
export function arcCubics(arc: CircleArc, from: V, to: V): Cubic[] {
  const { c, r, a0, sweep } = arc;
  const n = Math.max(1, Math.ceil(Math.abs(sweep) / (Math.PI / 2) - 1e-9));
  const step = sweep / n;
  const k = (4 / 3) * Math.tan(step / 4) * r;
  const out: Cubic[] = [];
  let p0: [number, number] = [from[0], from[1]];
  for (let i = 0; i < n; i++) {
    const a = a0 + i * step;
    const b = a0 + (i + 1) * step;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const cb = Math.cos(b);
    const sb = Math.sin(b);
    const p3: [number, number] = i === n - 1 ? [to[0], to[1]] : [c[0] + r * cb, c[1] + r * sb];
    out.push([p0[0], p0[1], p0[0] - k * sa, p0[1] + k * ca, p3[0] + k * sb, p3[1] - k * cb, p3[0], p3[1]]);
    p0 = p3;
  }
  return out;
}
