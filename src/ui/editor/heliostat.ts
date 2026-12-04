// Heliostat-Markierung im Feld (Task_40): aktuelle Spiegelebene (senkrecht zur Winkelhalbierenden von Sonne und
// Ziel, `heliostatNormal`) durch die Formmitte und Zielpunkt. Weltkoordinaten; die Ansicht rechnet um.

import { shapeBounds } from "../../core/scene/geometry";
import type { SceneDocument } from "../../core/scene/types";
import { heliostatNormal } from "../../sim/sun/beam";

export interface HeliostatMark {
  id: string;
  /** Formmitte, m */
  center: [number, number];
  /** Enden der Spiegelebene, m; null ohne Sonnenstand */
  a: [number, number] | null;
  b: [number, number] | null;
  target: [number, number];
}

export function heliostatMarks(doc: SceneDocument, beta: number | null): HeliostatMark[] {
  const out: HeliostatMark[] = [];
  for (const s of doc.shapes) {
    const h = s.heliostat;
    if (!h) continue;
    const cx = s.transform.x;
    const cy = s.transform.y;
    let a: [number, number] | null = null;
    let b: [number, number] | null = null;
    if (beta !== null && Number.isFinite(beta)) {
      const [nx, ny] = heliostatNormal(beta, cx, cy, h.x, h.y);
      const bb = shapeBounds(s);
      const half = Math.max(bb.x1 - bb.x0, bb.y1 - bb.y0) / 2;
      // Ebene: Richtung (ny, −nx)
      a = [cx - ny * half, cy + nx * half];
      b = [cx + ny * half, cy - nx * half];
    }
    out.push({ id: s.id, center: [cx, cy], a, b, target: [h.x, h.y] });
  }
  return out;
}
