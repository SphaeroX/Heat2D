// Geometrische Editier-Operationen auf Formen (Welt in m, y nach oben; lokale Koordinaten u, v vor der
// Drehung). Reine Funktionen ohne DOM; Änderungen am Dokument laufen trotzdem über Kommandos.

import { localToWorld, type Point } from "../../core/scene/geometry";
import type { Geometry, SceneDocument, Shape, Transform } from "../../core/scene/types";

export type ShapeKind = Geometry["kind"];
export type Handle = "tl" | "t" | "tr" | "r" | "br" | "b" | "bl" | "l";
export const HANDLES: readonly Handle[] = ["tl", "t", "tr", "r", "br", "b", "bl", "l"];

/** Lokale Hülle (u nach rechts, v nach oben vor der Drehung). */
export interface LocalBox {
  u0: number;
  v0: number;
  u1: number;
  v1: number;
}

/** Ergebnis einer Geometrie-Operation: neue Geometrie und Lage. */
export interface Placement {
  geometry: Geometry;
  transform: Transform;
}

export function worldToLocal(t: Transform, [x, y]: Point): [number, number] {
  const c = Math.cos(t.rotation);
  const s = Math.sin(t.rotation);
  const dx = x - t.x;
  const dy = y - t.y;
  return [c * dx + s * dy, -s * dx + c * dy];
}

export function localBox(shape: Shape): LocalBox {
  const g = shape.geometry;
  if (g.kind === "polygon") {
    let u0 = Number.POSITIVE_INFINITY;
    let v0 = Number.POSITIVE_INFINITY;
    let u1 = Number.NEGATIVE_INFINITY;
    let v1 = Number.NEGATIVE_INFINITY;
    for (const [u, v] of g.points) {
      u0 = Math.min(u0, u);
      v0 = Math.min(v0, v);
      u1 = Math.max(u1, u);
      v1 = Math.max(v1, v);
    }
    return { u0, v0, u1, v1 };
  }
  return { u0: -g.width / 2, v0: -g.height / 2, u1: g.width / 2, v1: g.height / 2 };
}

function distToSegment([px, py]: Point, [ax, ay]: Point, [bx, by]: Point): number {
  const dx = bx - ax;
  const dy = by - ay;
  const l2 = dx * dx + dy * dy;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)) : 0;
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

/** Liegt der Weltpunkt in der Form (oder höchstens `tol` m außerhalb)? */
export function containsPoint(shape: Shape, p: Point, tol = 0): boolean {
  const [u, v] = worldToLocal(shape.transform, p);
  const g = shape.geometry;
  switch (g.kind) {
    case "rect":
      return Math.abs(u) <= g.width / 2 + tol && Math.abs(v) <= g.height / 2 + tol;
    case "ellipse": {
      const a = g.width / 2 + tol;
      const b = g.height / 2 + tol;
      return (u / a) ** 2 + (v / b) ** 2 <= 1;
    }
    case "polygon": {
      const pts = g.points;
      let inside = false;
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        const [xi, yi] = pts[i] as Point;
        const [xj, yj] = pts[j] as Point;
        if (yi > v !== yj > v && u < ((xj - xi) * (v - yi)) / (yj - yi) + xi) inside = !inside;
      }
      if (inside || tol <= 0) return inside;
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        if (distToSegment([u, v], pts[j] as Point, pts[i] as Point) <= tol) return true;
      }
      return false;
    }
  }
}

/** ID der obersten Form unter dem Punkt (später gezeichnete liegen oben), sonst null. */
export function hitShape(doc: SceneDocument, p: Point, tol = 0): string | null {
  for (let k = doc.shapes.length - 1; k >= 0; k--) {
    const s = doc.shapes[k] as Shape;
    if (containsPoint(s, p, tol)) return s.id;
  }
  return null;
}

/** Weltlage der acht Griffe (Ecken und Kantenmitten der lokalen Hülle, „t“ = größtes v). */
export function handlePoints(shape: Shape): Record<Handle, [number, number]> {
  const { u0, v0, u1, v1 } = localBox(shape);
  const um = (u0 + u1) / 2;
  const vm = (v0 + v1) / 2;
  const w = (u: number, v: number) => localToWorld(shape.transform, [u, v]);
  return {
    tl: w(u0, v1),
    t: w(um, v1),
    tr: w(u1, v1),
    r: w(u1, vm),
    br: w(u1, v0),
    b: w(um, v0),
    bl: w(u0, v0),
    l: w(u0, vm),
  };
}

/** Rechteck oder Ellipse aus zwei gegenüberliegenden Ecken (Umschalt: Quadrat/Kreis). */
export function shapeFromDrag(
  kind: "rect" | "ellipse",
  a: Point,
  b: Point,
  opts: { square?: boolean; minSize?: number } = {},
): Placement {
  const min = opts.minSize ?? 0;
  // auf 12 signifikante Stellen: Differenzen eingerasteter Punkte ohne Gleitkomma-Rest
  const r12 = (v: number) => Number(v.toPrecision(12));
  let w = r12(Math.abs(b[0] - a[0]));
  let h = r12(Math.abs(b[1] - a[1]));
  if (opts.square) w = h = Math.max(w, h);
  w = Math.max(w, min);
  h = Math.max(h, min);
  const sx = b[0] >= a[0] ? 1 : -1;
  const sy = b[1] >= a[1] ? 1 : -1;
  return {
    geometry: { kind, width: w, height: h },
    transform: { x: a[0] + (sx * w) / 2, y: a[1] + (sy * h) / 2, rotation: 0 },
  };
}

/** Polygon aus Weltpunkten; Ursprung (Position, Drehpunkt) in der Mitte der Hülle. */
export function polygonFromPoints(points: readonly Point[]): Placement {
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
  const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  return {
    geometry: { kind: "polygon", points: points.map(([x, y]) => [x - cx, y - cy] as const) },
    transform: { x: cx, y: cy, rotation: 0 },
  };
}

export function moveShape(shape: Shape, dx: number, dy: number): Placement {
  const t = shape.transform;
  return { geometry: shape.geometry, transform: { ...t, x: t.x + dx, y: t.y + dy } };
}

const MOVES: Record<Handle, [-1 | 0 | 1, -1 | 0 | 1]> = {
  tl: [-1, 1],
  t: [0, 1],
  tr: [1, 1],
  r: [1, 0],
  br: [1, -1],
  b: [0, -1],
  bl: [-1, -1],
  l: [-1, 0],
};

/**
 * Skaliert die Form, indem der Griff `handle` zum Weltpunkt `p` gezogen wird; die gegenüberliegende
 * Kante bleibt fest (im lokalen, mitgedrehten System). `keepAspect` (Eckgriffe): Seitenverhältnis bleibt.
 * `minSize` verhindert Umklappen.
 */
export function resizeShape(
  shape: Shape,
  handle: Handle,
  p: Point,
  opts: { keepAspect?: boolean; minSize?: number } = {},
): Placement {
  const min = opts.minSize ?? 1e-6;
  const box = localBox(shape);
  const [pu, pv] = worldToLocal(shape.transform, p);
  const [mu, mv] = MOVES[handle];
  let su = 1;
  let sv = 1;
  const w0 = box.u1 - box.u0;
  const h0 = box.v1 - box.v0;
  if (mu === 1) su = Math.max(min, pu - box.u0) / w0;
  if (mu === -1) su = Math.max(min, box.u1 - pu) / w0;
  if (mv === 1) sv = Math.max(min, pv - box.v0) / h0;
  if (mv === -1) sv = Math.max(min, box.v1 - pv) / h0;
  if (opts.keepAspect && mu !== 0 && mv !== 0) su = sv = Math.max(su, sv);
  // feste Kante bzw. Mitte je Achse
  const au = mu === 1 ? box.u0 : mu === -1 ? box.u1 : (box.u0 + box.u1) / 2;
  const av = mv === 1 ? box.v0 : mv === -1 ? box.v1 : (box.v0 + box.v1) / 2;
  const g = shape.geometry;
  if (g.kind === "polygon") {
    return {
      geometry: {
        kind: "polygon",
        points: g.points.map(([u, v]) => [au + (u - au) * su, av + (v - av) * sv] as const),
      },
      transform: shape.transform,
    };
  }
  const nu0 = au + (box.u0 - au) * su;
  const nu1 = au + (box.u1 - au) * su;
  const nv0 = av + (box.v0 - av) * sv;
  const nv1 = av + (box.v1 - av) * sv;
  const [x, y] = localToWorld(shape.transform, [(nu0 + nu1) / 2, (nv0 + nv1) / 2]);
  return {
    geometry: { kind: g.kind, width: nu1 - nu0, height: nv1 - nv0 },
    transform: { x, y, rotation: shape.transform.rotation },
  };
}

/**
 * Dreht die Form um ihre Position um den Winkel, den der Zeiger von `from` nach `to` überstreicht.
 * `step` (rad) rastet die resultierende Drehung auf Vielfache ein.
 */
export function rotateShape(shape: Shape, from: Point, to: Point, opts: { step?: number } = {}): Placement {
  const t = shape.transform;
  const a0 = Math.atan2(from[1] - t.y, from[0] - t.x);
  const a1 = Math.atan2(to[1] - t.y, to[0] - t.x);
  let r = t.rotation + (a1 - a0);
  if (opts.step) r = Math.round(r / opts.step) * opts.step;
  // auf (−π, π] normieren
  r = Math.atan2(Math.sin(r), Math.cos(r));
  return { geometry: shape.geometry, transform: { ...t, rotation: r } };
}

/** Freie ID der Form „prefix-N“. */
export function nextShapeId(doc: SceneDocument, prefix: string): string {
  const used = new Set(doc.shapes.map((s) => s.id));
  let n = doc.shapes.length + 1;
  while (used.has(`${prefix}-${n}`)) n++;
  return `${prefix}-${n}`;
}
