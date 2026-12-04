// Wärmeverlust in die Tiefe und Randprofile (Task_36). Kein DOM.
// Aufarbeitung: docs/research/Task_36-tiefenverlust-randprofile.md.

import { expandScene } from "./container";
import type { SceneDocument } from "./types";
import { sceneDepth } from "./types";

/** Grenze der Biot-Zahl in der Tiefe, ab der die Annahme „über die Dicke gleichmäßig“ fraglich wird. */
export const DEPTH_BIOT_LIMIT = 0.1;

/**
 * Wert eines Randprofils an der Stelle s (m entlang der Seite): linear zwischen den Stützstellen,
 * davor/danach der erste/letzte Wert. Stützstellen streng steigend (geprüft in validate.ts).
 */
export function profileValue(points: readonly (readonly [number, number])[], s: number): number {
  const first = points[0];
  if (!first) return Number.NaN;
  if (s <= first[0]) return first[1];
  for (let k = 1; k < points.length; k++) {
    const b = points[k] as readonly [number, number];
    if (s <= b[0]) {
      const a = points[k - 1] as readonly [number, number];
      const w = (s - a[0]) / (b[0] - a[0]);
      return a[1] + w * (b[1] - a[1]);
    }
  }
  return (points[points.length - 1] as readonly [number, number])[1];
}

/** Volumenbezogener Wärmeübergang h_V = 2 h_z / d in W/(m³·K) (Vorder- und Rückseite), 0 = aus. */
export function depthLossHv(doc: Pick<SceneDocument, "depth" | "depthLoss">): number {
  const dl = doc.depthLoss;
  return dl && dl.h > 0 ? (2 * dl.h) / sceneDepth(doc) : 0;
}

/**
 * Größte Biot-Zahl in der Tiefe Bi_z = h_z·d/(2k) über die festen Stoffe der Szene (Hintergrund und Formen);
 * null ohne Tiefenverlust oder ohne festen Stoff. Bi_z ≪ 1 (≤ 0,1) ist die Gültigkeitsbedingung.
 */
export function depthBiot(doc: SceneDocument): { value: number; material: string } | null {
  const dl = doc.depthLoss;
  if (!dl || !(dl.h > 0)) return null;
  const d = sceneDepth(doc);
  const ex = expandScene(doc);
  const used = new Set<string>([ex.background.material, ...ex.shapes.map((s) => s.material)]);
  let best: { value: number; material: string } | null = null;
  for (const key of used) {
    const m = ex.materials[key];
    if (!m || m.phase !== "solid") continue;
    const bi = (dl.h * d) / (2 * m.k);
    if (!best || bi > best.value) best = { value: bi, material: key };
  }
  return best;
}
