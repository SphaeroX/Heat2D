// Analytische Geometrie der Formen: Flächen, Transformation, Hüllrechteck, Polygonprüfung. Kein DOM.

import { pathArea, pathLocalBox, pathWorldBounds } from "./path";
import type { Geometry, Shape, Transform } from "./types";

export type Point = readonly [number, number];

export interface Bounds {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** Lokale Koordinaten → Gebietskoordinaten (Drehung gegen den Uhrzeigersinn um die Position). */
export function localToWorld(t: Transform, [u, v]: Point): [number, number] {
  const c = Math.cos(t.rotation);
  const s = Math.sin(t.rotation);
  return [t.x + c * u - s * v, t.y + s * u + c * v];
}

/** Vorzeichenbehaftete Fläche (Gaußsche Trapezformel), positiv bei Umlauf gegen den Uhrzeigersinn. */
export function polygonSignedArea(points: readonly Point[]): number {
  let a = 0;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [xi, yi] = points[i] as Point;
    const [xj, yj] = points[j] as Point;
    a += xj * yi - xi * yj;
  }
  return a / 2;
}

/** Analytische Fläche der Form, m² (je Meter Tiefe: m²). */
export function shapeArea(shape: Shape): number {
  const g = shape.geometry;
  switch (g.kind) {
    case "rect":
      return g.width * g.height;
    case "ellipse":
      return (Math.PI * g.width * g.height) / 4;
    case "polygon":
      return Math.abs(polygonSignedArea(g.points));
    case "path":
      return pathArea(g);
  }
}

/** Achsparalleles Hüllrechteck in lokalen Koordinaten (vor der Drehung), exakt für alle Arten. */
export function localBox(g: Geometry): Bounds {
  switch (g.kind) {
    case "rect":
    case "ellipse":
      return { x0: -g.width / 2, y0: -g.height / 2, x1: g.width / 2, y1: g.height / 2 };
    case "polygon": {
      const xs = g.points.map((p) => p[0]);
      const ys = g.points.map((p) => p[1]);
      return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
    }
    case "path":
      return pathLocalBox(g);
  }
}

/** Achsparalleles Hüllrechteck der Form im Gebiet (exakt für alle Arten). */
export function shapeBounds(shape: Shape): Bounds {
  const g = shape.geometry;
  const t = shape.transform;
  const c = Math.cos(t.rotation);
  const s = Math.sin(t.rotation);
  if (g.kind === "path") return pathWorldBounds(g, t);
  if (g.kind === "polygon") {
    let x0 = Number.POSITIVE_INFINITY;
    let y0 = Number.POSITIVE_INFINITY;
    let x1 = Number.NEGATIVE_INFINITY;
    let y1 = Number.NEGATIVE_INFINITY;
    for (const p of g.points) {
      const [x, y] = localToWorld(t, p);
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x);
      y1 = Math.max(y1, y);
    }
    return { x0, y0, x1, y1 };
  }
  const a = g.width / 2;
  const b = g.height / 2;
  // Rechteck: Ecken; Ellipse: Halbbreiten √(a²c² + b²s²) bzw. √(a²s² + b²c²)
  const hx = g.kind === "rect" ? Math.abs(a * c) + Math.abs(b * s) : Math.hypot(a * c, b * s);
  const hy = g.kind === "rect" ? Math.abs(a * s) + Math.abs(b * c) : Math.hypot(a * s, b * c);
  return { x0: t.x - hx, y0: t.y - hy, x1: t.x + hx, y1: t.y + hy };
}

function orient(a: Point, b: Point, c: Point): number {
  return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
}

function onSegment(a: Point, b: Point, p: Point): boolean {
  return (
    Math.min(a[0], b[0]) <= p[0] &&
    p[0] <= Math.max(a[0], b[0]) &&
    Math.min(a[1], b[1]) <= p[1] &&
    p[1] <= Math.max(a[1], b[1])
  );
}

function segmentsIntersect(a: Point, b: Point, c: Point, d: Point): boolean {
  const o1 = orient(a, b, c);
  const o2 = orient(a, b, d);
  const o3 = orient(c, d, a);
  const o4 = orient(c, d, b);
  if (((o1 > 0 && o2 < 0) || (o1 < 0 && o2 > 0)) && ((o3 > 0 && o4 < 0) || (o3 < 0 && o4 > 0))) return true;
  if (o1 === 0 && onSegment(a, b, c)) return true;
  if (o2 === 0 && onSegment(a, b, d)) return true;
  if (o3 === 0 && onSegment(c, d, a)) return true;
  if (o4 === 0 && onSegment(c, d, b)) return true;
  return false;
}

/** true, wenn das Polygon einfach ist: ≥ 3 verschiedene Punkte, keine Kante schneidet eine nicht benachbarte. */
export function isSimplePolygon(points: readonly Point[]): boolean {
  const n = points.length;
  if (n < 3) return false;
  for (let i = 0; i < n; i++) {
    const a = points[i] as Point;
    const b = points[(i + 1) % n] as Point;
    if (a[0] === b[0] && a[1] === b[1]) return false;
  }
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      // benachbarte Kanten teilen einen Punkt und dürfen sich dort berühren
      if (j === i + 1 || (i === 0 && j === n - 1)) continue;
      const a = points[i] as Point;
      const b = points[(i + 1) % n] as Point;
      const c = points[j] as Point;
      const d = points[(j + 1) % n] as Point;
      if (segmentsIntersect(a, b, c, d)) return false;
    }
  }
  // benachbarte Kanten, die zurücklaufen (kollinear überlappend), machen die Fläche entartet
  return polygonSignedArea(points) !== 0;
}
