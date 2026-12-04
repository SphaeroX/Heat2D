// Knotenbearbeitung von Pfadformen (Task_23): reine Funktionen auf der Pfadgeometrie in lokalen Koordinaten.
// Knotentyp wird nicht gespeichert, sondern aus den Griffen abgeleitet (Aufarbeitung Abschnitt 5.4).

import { type Cubic, type PathGeometry, segmentsOf, splitCubic } from "../../core/scene/path";
import type { PathNode } from "../../core/scene/types";

type P = readonly [number, number];
export type NodeType = "corner" | "symmetric" | "smooth" | "cusp";

const handles = (n: PathNode): [number, number, number, number] =>
  n.length === 6 ? [n[2], n[3], n[4], n[5]] : [0, 0, 0, 0];

/** Knoten aus Lage und Griffen; beide Griffe null → Eckknoten ohne Griffe. */
function node(x: number, y: number, ix: number, iy: number, ox: number, oy: number): PathNode {
  return ix === 0 && iy === 0 && ox === 0 && oy === 0 ? [x, y] : [x, y, ix, iy, ox, oy];
}

export function nodeType(n: PathNode): NodeType {
  const [ix, iy, ox, oy] = handles(n);
  const li = Math.hypot(ix, iy);
  const lo = Math.hypot(ox, oy);
  if (li === 0 && lo === 0) return "corner";
  if (li === 0 || lo === 0) return "cusp";
  const crs = ix * oy - iy * ox;
  const dot = ix * ox + iy * oy;
  if (Math.abs(crs) > 1e-9 * li * lo || dot >= 0) return "cusp";
  return Math.abs(li - lo) <= 1e-9 * Math.max(li, lo) ? "symmetric" : "smooth";
}

function replaceContour(g: PathGeometry, ci: number, c: PathNode[]): PathGeometry {
  return { kind: "path", contours: g.contours.map((k, i) => (i === ci ? c : k)) };
}

/** Knoten an lokalen Punkt verschieben (Griffe wandern mit). */
export function moveNode(g: PathGeometry, ci: number, ni: number, p: P): PathGeometry {
  const c = (g.contours[ci] as readonly PathNode[]).slice();
  const [ix, iy, ox, oy] = handles(c[ni] as PathNode);
  c[ni] = node(p[0], p[1], ix, iy, ox, oy);
  return replaceContour(g, ci, c);
}

/**
 * Griff `which` des Knotens an den lokalen Punkt `p` ziehen. Symmetrisch: Gegengriff gespiegelt; glatt:
 * Gegengriff folgt der Richtung mit eigener Länge; `free` (Alt) bricht die Kopplung.
 */
export function moveHandle(
  g: PathGeometry,
  ci: number,
  ni: number,
  which: "in" | "out",
  p: P,
  opts: { free?: boolean } = {},
): PathGeometry {
  const c = (g.contours[ci] as readonly PathNode[]).slice();
  const n = c[ni] as PathNode;
  const type = nodeType(n);
  let [ix, iy, ox, oy] = handles(n);
  const hx = p[0] - n[0];
  const hy = p[1] - n[1];
  const len = Math.hypot(hx, hy);
  if (which === "out") {
    ox = hx;
    oy = hy;
    if (!opts.free && type === "symmetric") [ix, iy] = [-hx, -hy];
    else if (!opts.free && type === "smooth" && len > 0) {
      const l = Math.hypot(ix, iy);
      [ix, iy] = [(-hx / len) * l, (-hy / len) * l];
    }
  } else {
    ix = hx;
    iy = hy;
    if (!opts.free && type === "symmetric") [ox, oy] = [-hx, -hy];
    else if (!opts.free && type === "smooth" && len > 0) {
      const l = Math.hypot(ox, oy);
      [ox, oy] = [(-hx / len) * l, (-hy / len) * l];
    }
  }
  c[ni] = node(n[0], n[1], ix, iy, ox, oy);
  return replaceContour(g, ci, c);
}

/** Neuer Knoten bei t im Segment `si` (Knoten si → si+1), de Casteljau: die Form ändert sich nicht. */
export function insertNode(g: PathGeometry, ci: number, si: number, t: number): PathGeometry {
  const c = (g.contours[ci] as readonly PathNode[]).slice();
  const m = c.length;
  const seg = segmentsOf(c)[si] as Cubic;
  const a = c[si] as PathNode;
  const bi = (si + 1) % m;
  const b = c[bi] as PathNode;
  const [ai0, ai1] = handles(a);
  const [, , bo0, bo1] = handles(b);
  const line = seg[2] === seg[0] && seg[3] === seg[1] && seg[4] === seg[6] && seg[5] === seg[7];
  if (line) {
    const x = seg[0] + (seg[6] - seg[0]) * t;
    const y = seg[1] + (seg[7] - seg[1]) * t;
    c.splice(si + 1, 0, [x, y]);
    return replaceContour(g, ci, c);
  }
  const [l, r] = splitCubic(seg, t);
  c[si] = node(a[0], a[1], ai0, ai1, l[2] - l[0], l[3] - l[1]);
  const mid = node(l[6], l[7], l[4] - l[6], l[5] - l[7], r[2] - r[0], r[3] - r[1]);
  c[bi] = node(b[0], b[1], r[4] - r[6], r[5] - r[7], bo0, bo1);
  c.splice(si + 1, 0, mid);
  return replaceContour(g, ci, c);
}

/** Knoten löschen (Griffe der Nachbarn bleiben); null, wenn die Kontur zu klein würde. */
export function deleteNode(g: PathGeometry, ci: number, ni: number): PathGeometry | null {
  const c = (g.contours[ci] as readonly PathNode[]).slice();
  if (c.length <= 3) return null;
  c.splice(ni, 1);
  return replaceContour(g, ci, c);
}

/**
 * Segment `si` umschalten: Strecke → Kurve mit Griffen auf den Drittelpunkten (Form unverändert);
 * Kurve → Strecke (auslaufender Griff von si und einlaufender von si+1 werden null).
 */
export function toggleSegment(g: PathGeometry, ci: number, si: number): PathGeometry {
  const c = (g.contours[ci] as readonly PathNode[]).slice();
  const bi = (si + 1) % c.length;
  const a = c[si] as PathNode;
  const b = c[bi] as PathNode;
  const [ai0, ai1, ao0, ao1] = handles(a);
  const [bi0, bi1, bo0, bo1] = handles(b);
  const curved = ao0 !== 0 || ao1 !== 0 || bi0 !== 0 || bi1 !== 0;
  if (curved) {
    c[si] = node(a[0], a[1], ai0, ai1, 0, 0);
    c[bi] = node(b[0], b[1], 0, 0, bo0, bo1);
  } else {
    const dx = (b[0] - a[0]) / 3;
    const dy = (b[1] - a[1]) / 3;
    c[si] = node(a[0], a[1], ai0, ai1, dx, dy);
    c[bi] = node(b[0], b[1], -dx, -dy, bo0, bo1);
  }
  return replaceContour(g, ci, c);
}

/** Alle Knoten der Kontur glätten (uniforme Catmull-Rom-Kurve als Bézier: out = (p₊ − p₋)/6). */
export function autoSmooth(g: PathGeometry, ci: number): PathGeometry {
  const c = g.contours[ci] as readonly PathNode[];
  const m = c.length;
  const out = c.map((n, i) => {
    const prev = c[(i - 1 + m) % m] as PathNode;
    const next = c[(i + 1) % m] as PathNode;
    const ox = (next[0] - prev[0]) / 6;
    const oy = (next[1] - prev[1]) / 6;
    return node(n[0], n[1], -ox, -oy, ox, oy);
  });
  return replaceContour(g, ci, out);
}
