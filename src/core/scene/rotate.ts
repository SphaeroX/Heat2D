// Drehen um einen beliebigen Punkt und Spiegeln (Task_27). Reine Funktionen auf Formen; das Ergebnis
// (Geometrie und Lage) geht als ein Kommando ins Dokument.

import { localBox, localToWorld, type Point, shapeBounds } from "./geometry";
import { mapPath } from "./path";
import type { Geometry, Shape, Transform } from "./types";

export interface Placement {
  geometry: Geometry;
  transform: Transform;
  /** neue Rolle, falls die Platzierung sie mitändert (Spiegeln eines Ventilators mit `outlet`, Task_30) */
  role?: Shape["role"];
}

/** Winkel auf (−π, π]. */
export const normalizeAngle = (r: number): number => Math.atan2(Math.sin(r), Math.cos(r));

/** Winkel auf Vielfache von `step` (rad) runden; step ≤ 0: unverändert. */
export function snapAngle(r: number, step: number): number {
  return step > 0 ? Math.round(r / step) * step : r;
}

/** Dreht die Form um den Weltpunkt `pivot` um `angle` (rad, gegen den Uhrzeigersinn). */
export function rotateAbout(s: Shape, pivot: Point, angle: number): Placement {
  const c = Math.cos(angle);
  const sn = Math.sin(angle);
  const dx = s.transform.x - pivot[0];
  const dy = s.transform.y - pivot[1];
  // Drehpunkt = Position: Lage bitgenau unverändert
  const x = dx === 0 && dy === 0 ? s.transform.x : pivot[0] + c * dx - sn * dy;
  const y = dx === 0 && dy === 0 ? s.transform.y : pivot[1] + sn * dx + c * dy;
  return {
    geometry: s.geometry,
    transform: { x, y, rotation: normalizeAngle(s.transform.rotation + angle) },
  };
}

/** Lokale y-Achse spiegeln (v → −v); Rechteck und Ellipse sind symmetrisch. */
function mirrorLocalY(g: Geometry): Geometry {
  switch (g.kind) {
    case "rect":
    case "ellipse":
      return g;
    case "polygon":
      return { kind: "polygon", points: g.points.map(([u, v]) => [u, -v] as const) };
    case "path":
      return mapPath(g, (u, v) => [u, -v], 1, -1);
  }
}

/**
 * Spiegelt die Form an der senkrechten („h“, links ↔ rechts) bzw. waagerechten („v“) Achse durch `about`.
 * Mit M = Spiegelung gilt M·R(θ) = R(π − θ)·S bzw. R(−θ)·S mit S = diag(1, −1): die Form behält ihre lokale
 * +x-Achse als gespiegelte Richtung (Ventilator bläst gespiegelt).
 */
export function flipShape(s: Shape, axis: "h" | "v", about: Point): Placement {
  const t = s.transform;
  const rotation = normalizeAngle(axis === "h" ? Math.PI - t.rotation : -t.rotation);
  const x = axis === "h" ? 2 * about[0] - t.x : t.x;
  const y = axis === "v" ? 2 * about[1] - t.y : t.y;
  const role = mirroredRole(s);
  return { geometry: mirrorLocalY(s.geometry), transform: { x, y, rotation }, ...(role ? { role } : {}) };
}

/**
 * Austrittsfläche beim Spiegeln (lokal an der x-Achse): Winkel α → −α; Rechteckkante oben ↔ unten. Polygon-
 * und Pfadkanten behalten ihren Index (gespiegelte Punkte, äußere Normale über den Umlaufsinn).
 */
function mirroredRole(s: Shape): Shape["role"] | null {
  const r = s.role;
  if (r.kind !== "fan" || !r.outlet) return null;
  const o = r.outlet;
  if ("angle" in o) return { ...r, outlet: { angle: normalizeAngle(-o.angle) } };
  if (s.geometry.kind === "rect" && (o.edge === 1 || o.edge === 3))
    return { ...r, outlet: { edge: 4 - o.edge } };
  return null;
}

/** Drehpunkt einer Auswahl: eine Form → ihre Position, mehrere → Mitte der gemeinsamen Hülle. */
export function selectionPivot(shapes: readonly Shape[]): Point {
  if (shapes.length === 1) {
    const s = shapes[0] as Shape;
    return [s.transform.x, s.transform.y];
  }
  let x0 = Number.POSITIVE_INFINITY;
  let y0 = Number.POSITIVE_INFINITY;
  let x1 = Number.NEGATIVE_INFINITY;
  let y1 = Number.NEGATIVE_INFINITY;
  for (const s of shapes) {
    const b = shapeBounds(s);
    x0 = Math.min(x0, b.x0);
    y0 = Math.min(y0, b.y0);
    x1 = Math.max(x1, b.x1);
    y1 = Math.max(y1, b.y1);
  }
  return [(x0 + x1) / 2, (y0 + y1) / 2];
}

/** Rastpunkte für den Drehpunkt: Mitte, Ecken und Kantenmitten der lokalen Hülle (Welt). */
export function pivotSnapPoints(s: Shape): Point[] {
  const b = localBox(s.geometry);
  const um = (b.x0 + b.x1) / 2;
  const vm = (b.y0 + b.y1) / 2;
  const out: Point[] = [[s.transform.x, s.transform.y]];
  for (const u of [b.x0, um, b.x1])
    for (const v of [b.y0, vm, b.y1]) out.push(localToWorld(s.transform, [u, v]));
  return out;
}
