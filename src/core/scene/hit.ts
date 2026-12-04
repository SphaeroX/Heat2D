// Treffertest Punkt in Form (aus dem Editor nach core verschoben, Task_35: auch für Zeitprofile fester Körper).

import { localBox as geometryBox, type Point } from "./geometry";
import { flattenPath } from "./path";
import type { Shape, Transform } from "./types";

export function worldToLocal(t: Transform, [x, y]: Point): [number, number] {
  const c = Math.cos(t.rotation);
  const s = Math.sin(t.rotation);
  const dx = x - t.x;
  const dy = y - t.y;
  return [c * dx + s * dy, -s * dx + c * dy];
}

export function distToSegment([px, py]: Point, [ax, ay]: Point, [bx, by]: Point): number {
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
    case "path": {
      // Treffertest auf der Zerlegung (Toleranz 1/512 der Hülle, weit unter einem Bildschirmpixel)
      const b = geometryBox(g);
      const loops = flattenPath(g, Math.hypot(b.x1 - b.x0, b.y1 - b.y0) / 512);
      let inside = false;
      for (const l of loops) {
        const n = l.length / 2;
        for (let i = 0, j = n - 1; i < n; j = i++) {
          const xi = l[2 * i] as number;
          const yi = l[2 * i + 1] as number;
          const xj = l[2 * j] as number;
          const yj = l[2 * j + 1] as number;
          if (yi > v !== yj > v && u < ((xj - xi) * (v - yi)) / (yj - yi) + xi) inside = !inside;
        }
      }
      if (inside || tol <= 0) return inside;
      for (const l of loops) {
        const n = l.length / 2;
        for (let i = 0, j = n - 1; i < n; j = i++) {
          const a: Point = [l[2 * j] as number, l[2 * j + 1] as number];
          const c: Point = [l[2 * i] as number, l[2 * i + 1] as number];
          if (distToSegment([u, v], a, c) <= tol) return true;
        }
      }
      return false;
    }
  }
}
