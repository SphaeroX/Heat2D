// Neue Formen (Editor und Kommando-API, Task_18): freie IDs, Polygon-Lage aus Weltpunkten.
import type { Point } from "./geometry";
import type { Geometry, SceneDocument, Transform } from "./types";

/** Freie ID der Form „prefix-N“. */
export function nextShapeId(doc: SceneDocument, prefix: string): string {
  const used = new Set(doc.shapes.map((s) => s.id));
  let n = doc.shapes.length + 1;
  while (used.has(`${prefix}-${n}`)) n++;
  return `${prefix}-${n}`;
}

/** Polygon aus Weltpunkten; Ursprung (Position, Drehpunkt) in der Mitte der Hülle. */
export function polygonFromPoints(points: readonly Point[]): { geometry: Geometry; transform: Transform } {
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
  const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  return {
    geometry: { kind: "polygon", points: points.map(([x, y]) => [x - cx, y - cy] as const) },
    transform: { x: cx, y: cy, rotation: 0 },
  };
}
