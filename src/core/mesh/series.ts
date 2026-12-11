// Mehrere Schnitte eines 3D-Modells (Task_53): je Ebene ein Schnitt (Task_47) als ImportSource mit gemeinsamem
// Bezugsrahmen – der Hülle des Modells in der Schnittebene. Die Übernahme-Pipeline passt dann alle Schnitte
// derselben Achse mit demselben Maßstab und derselben Lage ein, gleiche Modellpunkte landen an derselben Stelle.
// Kein DOM.

import type { ImportSource } from "../scene/import/types";
import type { Axis, Mesh } from "./read";
import { planeAxes, type Slice, sliceMesh, sliceToSource } from "./slice";

/** Schnittebene: Achse und Lage in Modelleinheiten */
export interface SlicePlane {
  axis: Axis;
  position: number;
}

/** Ränder einer gleichmäßigen Serie: mit a und b, ohne (innen gleichabständig) oder mittig in N Abschnitten */
export type SeriesEdges = "include" | "exclude" | "centered";

/** N gleichmäßig verteilte Lagen zwischen a und b (N = 1 mit Rändern: die Mitte). */
export function evenPositions(a: number, b: number, n: number, edges: SeriesEdges = "include"): number[] {
  const k = Math.max(0, Math.floor(n));
  const at = (t: number) => a + (b - a) * t;
  if (k === 0) return [];
  if (edges === "include") return k === 1 ? [at(0.5)] : Array.from({ length: k }, (_, i) => at(i / (k - 1)));
  if (edges === "exclude") return Array.from({ length: k }, (_, i) => at((i + 1) / (k + 1)));
  return Array.from({ length: k }, (_, i) => at((i + 0.5) / k));
}

/** Hülle des Modells in den Ebenenkoordinaten (u, v) der Achse (X → (y, z), Y → (x, z), Z → (x, y)). */
export function modelFrame(mesh: Mesh, axis: Axis): { x: number; y: number; width: number; height: number } {
  const [u, v] = planeAxes(axis);
  const { min, max } = mesh.bounds;
  const u0 = min[u] as number;
  const v0 = min[v] as number;
  return { x: u0, y: v0, width: (max[u] as number) - u0, height: (max[v] as number) - v0 };
}

export interface SeriesItem {
  /** Index der Ebene in der Eingabe */
  index: number;
  plane: SlicePlane;
  slice: Slice;
  /** Quelle für die Übernahme-Pipeline mit `frame` = Modellhülle der Achse */
  source: ImportSource;
}

export interface SeriesResult {
  items: SeriesItem[];
  /** leere Schnitte (Ebene außerhalb des Modells), übersprungen */
  empty: { index: number; plane: SlicePlane }[];
}

/**
 * Schnitte für mehrere Ebenen (gemischte Achsen erlaubt). `unit` = Meter je Modelleinheit, `tol` wie
 * `sliceToSource` (Standard je Schnitt 1e-4 · Diagonale seiner Hülle).
 */
export function sliceSeries(
  mesh: Mesh,
  planes: readonly SlicePlane[],
  options: { unit: number; tol?: number },
): SeriesResult {
  const items: SeriesItem[] = [];
  const empty: SeriesResult["empty"] = [];
  planes.forEach((plane, index) => {
    const slice = sliceMesh(mesh, plane.axis, plane.position);
    if (slice.loops.length === 0) {
      empty.push({ index, plane: { ...plane } });
      return;
    }
    const source = {
      ...sliceToSource(slice, options.unit, options.tol),
      frame: modelFrame(mesh, plane.axis),
    };
    items.push({ index, plane: { ...plane }, slice, source });
  });
  return { items, empty };
}
