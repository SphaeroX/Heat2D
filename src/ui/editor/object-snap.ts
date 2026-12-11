// Objektfang (Task_49): Punkte und verschobene Formen rasten an anderen Formen und am Gebietsrand ein. Reine
// Funktionen ohne DOM (Welt in m, y nach oben); Toleranz in Bildschirm-px. Fangziele: Knoten der Kontur,
// gerade Kanten, Rahmenlinien (Hüllrechteck: links, Mitte, rechts bzw. unten, Mitte, oben).
//
// Exaktheit: Ein gefangener Punkt übernimmt die Zielkoordinate unverändert. Bei Formen (Verschieben,
// Aufziehen, Skalieren) korrigiert `placeSnapped` die Lage um wenige Gleitkomma-Schritte, bis die gefangene
// Kante (bzw. Mitte, bzw. der Knoten) denselben Zahlenwert hat wie das Ziel.

import { type Point, shapeBounds } from "../../core/scene/geometry";
import { segmentsOf, toPath } from "../../core/scene/path";
import type { SceneDocument, Shape } from "../../core/scene/types";
import type { Placement } from "./shape-ops";

export interface SnapBox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** Fangziel: eine Form (id) oder das Gebiet (id null). */
export interface SnapTarget {
  id: string | null;
  box: SnapBox;
  nodes: Point[];
  /** gerade Kanten (Welt) */
  edges: [Point, Point][];
}

/** Toleranz: Bildschirm-px und Maßstab (px/m). */
export interface SnapTolerance {
  px: number;
  scale: number;
}

/** Hilfslinie (Welt). */
export interface SnapGuide {
  a: Point;
  b: Point;
}

/** Merkmal, auf das eine Achse gefangen wurde: Rahmen (min/Mitte/max) oder Knoten k der Kontur. */
export type SnapFeature = "min" | "mid" | "max" | { node: number };
export interface SnapPin {
  feature: SnapFeature;
  value: number;
}

export interface PointSnap {
  point: Point;
  kind: "node" | "edge" | "axis" | null;
  /** Achse gefangen (sonst gilt dort das Fangraster) */
  x: boolean;
  y: boolean;
  guides: SnapGuide[];
  marker: Point | null;
}

export interface MoveSnap {
  dx: number;
  dy: number;
  x: SnapPin | null;
  y: SnapPin | null;
  guides: SnapGuide[];
  marker: Point | null;
}

const mid = (a: number, b: number) => (a + b) / 2;

/** Fangziel einer Form: Knoten der Weltkontur, gerade Kanten, Hüllrechteck. */
export function shapeTarget(s: Shape): SnapTarget {
  const nodes: Point[] = [];
  const edges: [Point, Point][] = [];
  const t = s.transform;
  for (const c of toPath(s.geometry).contours) {
    const w = (u: number, v: number): Point => worldPoint(t, u, v);
    for (const n of c) nodes.push(w(n[0], n[1]));
    for (const seg of segmentsOf(c)) {
      const straight = seg[2] === seg[0] && seg[3] === seg[1] && seg[4] === seg[6] && seg[5] === seg[7];
      if (straight) edges.push([w(seg[0], seg[1]), w(seg[6], seg[7])]);
    }
  }
  return { id: s.id, box: shapeBounds(s), nodes, edges };
}

/** Weltpunkt wie `shapeBounds`/`worldPath` gerechnet (gleiche Rundung → gleiche Zahlen). */
function worldPoint(t: Shape["transform"], u: number, v: number): Point {
  const c = Math.cos(t.rotation);
  const s = Math.sin(t.rotation);
  return [t.x + c * u - s * v, t.y + s * u + c * v];
}

/** Alle Fangziele des Dokuments: Gebiet und Formen außer `exclude`. */
export function snapTargets(doc: SceneDocument, exclude: readonly string[] = []): SnapTarget[] {
  const { width: W, height: H } = doc.domain;
  const corners: Point[] = [
    [0, 0],
    [W, 0],
    [W, H],
    [0, H],
  ];
  const out: SnapTarget[] = [
    {
      id: null,
      box: { x0: 0, y0: 0, x1: W, y1: H },
      nodes: corners,
      edges: corners.map((p, i) => [p, corners[(i + 1) % 4] as Point]),
    },
  ];
  for (const s of doc.shapes) if (!exclude.includes(s.id)) out.push(shapeTarget(s));
  return out;
}

const lines = (b: SnapBox, axis: 0 | 1): [SnapFeature, number][] =>
  axis === 0
    ? [
        ["min", b.x0],
        ["mid", mid(b.x0, b.x1)],
        ["max", b.x1],
      ]
    : [
        ["min", b.y0],
        ["mid", mid(b.y0, b.y1)],
        ["max", b.y1],
      ];

/** Hilfslinie bei `v` auf Achse `axis` über die Rahmen a und b. */
function guide(axis: 0 | 1, v: number, a: SnapBox, b: SnapBox): SnapGuide {
  if (axis === 0) {
    const y0 = Math.min(a.y0, b.y0);
    const y1 = Math.max(a.y1, b.y1);
    return { a: [v, y0], b: [v, y1] };
  }
  const x0 = Math.min(a.x0, b.x0);
  const x1 = Math.max(a.x1, b.x1);
  return { a: [x0, v], b: [x1, v] };
}

/**
 * Punkt rastet innerhalb der Toleranz auf einen Knoten, sonst auf eine gerade Kante (achsparallele Kante: nur
 * die Querachse), sonst achsweise auf Rahmenlinien (x und y unabhängig).
 */
export function snapPoint(p: Point, targets: readonly SnapTarget[], tol: SnapTolerance): PointSnap {
  const r = tol.px / tol.scale;
  let best: { q: Point; d: number } | null = null;
  for (const t of targets)
    for (const q of t.nodes) {
      const d = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (d <= r && (!best || d < best.d)) best = { q, d };
    }
  if (best)
    return { point: [best.q[0], best.q[1]], kind: "node", x: true, y: true, guides: [], marker: best.q };

  let edge: { q: Point; d: number; a: Point; b: Point } | null = null;
  for (const t of targets)
    for (const [a, b] of t.edges) {
      const q = closestOnSegment(p, a, b);
      const d = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (d <= r && (!edge || d < edge.d)) edge = { q, d, a, b };
    }
  let x: number | null = null;
  let y: number | null = null;
  const guides: SnapGuide[] = [];
  let marker: Point | null = null;
  if (edge) {
    const { a, b, q } = edge;
    if (a[1] === b[1]) y = a[1];
    else if (a[0] === b[0]) x = a[0];
    else return { point: q, kind: "edge", x: true, y: true, guides: [{ a, b }], marker: q };
    guides.push({ a, b });
  }
  const pb: SnapBox = { x0: p[0], y0: p[1], x1: p[0], y1: p[1] };
  for (const axis of [0, 1] as const) {
    if ((axis === 0 ? x : y) !== null) continue;
    let hit: { v: number; d: number; box: SnapBox } | null = null;
    for (const t of targets)
      for (const [, v] of lines(t.box, axis)) {
        const d = Math.abs(v - (p[axis] as number));
        if (d <= r && (!hit || d < hit.d)) hit = { v, d, box: t.box };
      }
    if (!hit) continue;
    if (axis === 0) x = hit.v;
    else y = hit.v;
    guides.push(guide(axis, hit.v, hit.box, pb));
  }
  const point: Point = [x ?? p[0], y ?? p[1]];
  if (edge) marker = point;
  return {
    point,
    kind: edge ? "edge" : x !== null || y !== null ? "axis" : null,
    x: x !== null,
    y: y !== null,
    guides: guides.map((g) => stretch(g, point)),
    marker,
  };
}

/** Hilfslinie bis zum Punkt verlängern (er liegt nach dem Fang auf ihrer Geraden). */
function stretch(g: SnapGuide, p: Point): SnapGuide {
  if (g.a[0] === g.b[0] && p[0] === g.a[0])
    return { a: [g.a[0], Math.min(g.a[1], g.b[1], p[1])], b: [g.a[0], Math.max(g.a[1], g.b[1], p[1])] };
  if (g.a[1] === g.b[1] && p[1] === g.a[1])
    return { a: [Math.min(g.a[0], g.b[0], p[0]), g.a[1]], b: [Math.max(g.a[0], g.b[0], p[0]), g.a[1]] };
  return g;
}

function closestOnSegment(p: Point, a: Point, b: Point): Point {
  const ex = b[0] - a[0];
  const ey = b[1] - a[1];
  const L2 = ex * ex + ey * ey;
  if (L2 === 0) return [a[0], a[1]];
  const t = Math.min(1, Math.max(0, ((p[0] - a[0]) * ex + (p[1] - a[1]) * ey) / L2));
  if (t === 0) return [a[0], a[1]];
  if (t === 1) return [b[0], b[1]];
  return [a[0] + t * ex, a[1] + t * ey];
}

/**
 * Verschieben um (dx, dy): Knoten der Form auf Knoten anderer Formen (beide Achsen), sonst achsweise Rahmen
 * (min/Mitte/max) auf Rahmen anderer Formen und des Gebiets – Kante an Kante = bündig, gleiche Kante =
 * fluchtend. `lockX`/`lockY`: Achse nicht fangen (Umschalt-Richtungssperre).
 */
export function snapMove(
  shape: Shape,
  dx: number,
  dy: number,
  targets: readonly SnapTarget[],
  tol: SnapTolerance,
  opts: { lockX?: boolean; lockY?: boolean } = {},
): MoveSnap {
  const r = tol.px / tol.scale;
  const own = shapeTarget(shape);
  if (!opts.lockX && !opts.lockY) {
    let best: { k: number; q: Point; d: number } | null = null;
    own.nodes.forEach((m, k) => {
      for (const t of targets)
        for (const q of t.nodes) {
          const d = Math.hypot(q[0] - (m[0] + dx), q[1] - (m[1] + dy));
          if (d <= r && (!best || d < best.d)) best = { k, q, d };
        }
    });
    if (best) {
      const { k, q } = best as { k: number; q: Point };
      const m = own.nodes[k] as Point;
      return {
        dx: q[0] - m[0],
        dy: q[1] - m[1],
        x: { feature: { node: k }, value: q[0] },
        y: { feature: { node: k }, value: q[1] },
        guides: [],
        marker: q,
      };
    }
  }
  const b = own.box;
  const res: MoveSnap = { dx, dy, x: null, y: null, guides: [], marker: null };
  for (const axis of [0, 1] as const) {
    if (axis === 0 ? opts.lockX : opts.lockY) continue;
    const d0 = axis === 0 ? dx : dy;
    let hit: { f: SnapFeature; m: number; v: number; d: number; box: SnapBox } | null = null;
    for (const [f, m] of lines(b, axis))
      for (const t of targets)
        for (const [, v] of lines(t.box, axis)) {
          const d = Math.abs(v - (m + d0));
          if (d <= r && (!hit || d < hit.d)) hit = { f, m, v, d, box: t.box };
        }
    if (!hit) continue;
    const pin = { feature: hit.f, value: hit.v };
    if (axis === 0) {
      res.dx = hit.v - hit.m;
      res.x = pin;
    } else {
      res.dy = hit.v - hit.m;
      res.y = pin;
    }
  }
  const mb: SnapBox = { x0: b.x0 + res.dx, x1: b.x1 + res.dx, y0: b.y0 + res.dy, y1: b.y1 + res.dy };
  for (const axis of [0, 1] as const) {
    const pin = axis === 0 ? res.x : res.y;
    if (!pin) continue;
    const tb = targets.find((t) => lines(t.box, axis).some(([, v]) => v === pin.value))?.box ?? mb;
    res.guides.push(guide(axis, pin.value, tb, mb));
  }
  return res;
}

/** Wert des Merkmals einer Lage auf einer Achse. */
function featureValue(pl: Placement, axis: 0 | 1, f: SnapFeature): number {
  if (typeof f === "object") {
    let k = 0;
    for (const c of toPath(pl.geometry).contours)
      for (const n of c) {
        if (k === f.node) return worldPoint(pl.transform, n[0], n[1])[axis] as number;
        k++;
      }
    return Number.NaN;
  }
  const b = shapeBounds({ geometry: pl.geometry, transform: pl.transform } as Shape);
  const [lo, hi] = axis === 0 ? [b.x0, b.x1] : [b.y0, b.y1];
  return f === "min" ? lo : f === "max" ? hi : mid(lo, hi);
}

const F64 = new Float64Array(1);
const I64 = new BigInt64Array(F64.buffer);
/** nächste darstellbare Zahl in Richtung `dir` */
function nextFloat(v: number, dir: 1 | -1): number {
  if (v === 0) return dir * Number.MIN_VALUE;
  F64[0] = v;
  I64[0] = (I64[0] as bigint) + (v > 0 === dir > 0 ? 1n : -1n);
  return F64[0] as number;
}

/**
 * Lage so um wenige Gleitkomma-Schritte nachführen, dass die gefangenen Merkmale exakt den Zielwert haben.
 * Reicht die Lage allein nicht (Schrittweite der Lage gröber als die des Ziels), wird bei Rechteck/Ellipse mit
 * `resize` (je Achse x, y) zusätzlich die Ausdehnung um wenige Schritte variiert. Liegt ein Merkmal weiter als ein Rundungsrest
 * vom Ziel (z. B. Seitenverhältnis erzwungen), bleibt die Achse unverändert.
 */
export function placeSnapped(
  pl: Placement,
  pins: { x: SnapPin | null; y: SnapPin | null },
  opts: { resize?: readonly [boolean, boolean] } = {},
): Placement {
  let cur: Placement = { ...pl, transform: { ...pl.transform } };
  for (const axis of [0, 1] as const) {
    const pin = axis === 0 ? pins.x : pins.y;
    if (!pin) continue;
    const f0 = featureValue(cur, axis, pin.feature);
    if (!(Math.abs(f0 - pin.value) <= 1e-9 * Math.max(1, Math.abs(pin.value)))) continue;
    let best = alongTransform(cur, axis, pin);
    const g = cur.geometry;
    if (
      best.e > 0 &&
      opts.resize?.[axis] &&
      (g.kind === "rect" || g.kind === "ellipse") &&
      cur.transform.rotation === 0
    ) {
      const dim = axis === 0 ? "width" : "height";
      search: for (let k = 1; k <= 16; k++)
        for (const dir of [1, -1] as const) {
          let d = g[dim];
          for (let i = 0; i < k; i++) d = nextFloat(d, dir);
          const r = alongTransform({ ...cur, geometry: { ...g, [dim]: d } }, axis, pin);
          if (r.e < best.e) best = r;
          if (r.e === 0) break search;
        }
    }
    cur = best.pl;
  }
  return cur;
}

/** Lage auf einer Achse schrittweise nachführen; bestes Ergebnis und Restfehler. */
function alongTransform(pl: Placement, axis: 0 | 1, pin: SnapPin): { pl: Placement; e: number } {
  const key = axis === 0 ? "x" : "y";
  const at = (v: number): Placement => ({ ...pl, transform: { ...pl.transform, [key]: v } });
  let v = pl.transform[key];
  let best = { pl, e: Math.abs(featureValue(pl, axis, pin.feature) - pin.value) };
  let dir: 1 | -1 | 0 = 0;
  for (let k = 0; k < 64 && best.e > 0; k++) {
    const q = at(v);
    const f = featureValue(q, axis, pin.feature);
    const e = Math.abs(f - pin.value);
    if (e < best.e) best = { pl: q, e };
    if (e === 0) break;
    const nd: 1 | -1 = f < pin.value ? 1 : -1;
    if (dir !== 0 && nd !== dir) break; // übersprungen: nächstgelegenen Wert behalten
    dir = nd;
    v = nextFloat(v, nd);
  }
  return best;
}
