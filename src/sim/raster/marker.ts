// Markierung (Task_60): Anfangsfeld des passiven Skalars. Wert je Zelle = Fluidvolumen markierter Formen /
// Fluidvolumen der Zelle (fluidvolumengewichtet, Aufarbeitung Task_59, 5 und 6). Ohne eigenen Rasterkanal:
// eine abgeleitete Szene, in der nur die markierten Formen Fluid sind, liefert über den Kanal SOLID den markierten
// Fluidanteil – dieselbe Abdeckung wie die Rasterung der Szene.

import type { Material, SceneDocument, Shape } from "../../core/scene/types";
import { F, FIELD_COUNT, type RasterFields } from "./fields";
import { rasterizeScene } from "./raster-cpu";

/** Standard-Diffusivität der Markierung, m²/s (Selbstdiffusion von Luft bei 20 °C, Größenordnung). */
export const TRACER_DIFFUSIVITY = 2e-5;

/** Einstellungen der Markierung, null ohne Strömung oder ohne markierte Form. */
export function markerSettings(doc: SceneDocument): { diffusivity: number } | null {
  if (!doc.flow || !doc.shapes.some((s) => s.marked)) return null;
  return { diffusivity: doc.flow.tracer?.diffusivity ?? TRACER_DIFFUSIVITY };
}

const ONLY = "__only__";

/** Szene, in der nur die Fluid-Formen mit `keep` Fluid sind (alle anderen Stoffe fest). */
export function onlyFluidScene(doc: SceneDocument, keep: (s: Shape) => boolean): SceneDocument {
  const materials: Record<string, Material> = {};
  for (const [k, m] of Object.entries(doc.materials))
    materials[k] = m.phase === "fluid" ? { ...m, phase: "solid" } : m;
  const shapes = doc.shapes.map((s) => {
    const m = doc.materials[s.material];
    if (!keep(s) || m?.phase !== "fluid") return s;
    const key = `${ONLY}${s.material}`;
    materials[key] = m;
    return { ...s, material: key };
  });
  return { ...doc, materials, shapes };
}

/** Szene, in der nur die markierten Formen Fluid sind (alle anderen Stoffe fest). */
export function markedOnlyScene(doc: SceneDocument): SceneDocument {
  return onlyFluidScene(doc, (s) => s.marked === true);
}

/**
 * Anteil des Fluidvolumens jeder Zelle, das zu den Formen mit `keep` gehört (0…1, Zellen ohne Fluid 0), gegen die
 * gerasterte Szene `fields`; die Zeichenreihenfolge gilt wie in der Szene (darüberliegende Formen verdrängen).
 */
export function fluidFraction(
  doc: SceneDocument,
  fields: RasterFields,
  keep: (s: Shape) => boolean,
): Float64Array {
  const part = rasterizeScene(onlyFluidScene(doc, keep));
  const n = fields.grid.nx * fields.grid.ny;
  const out = new Float64Array(n);
  for (let p = 0; p < n; p++) {
    const fl = 1 - (fields.data[p * FIELD_COUNT + F.SOLID] as number);
    if (!(fl > 1e-12)) continue;
    const fm = 1 - (part.data[p * FIELD_COUNT + F.SOLID] as number);
    out[p] = Math.min(1, Math.max(0, fm / fl));
  }
  return out;
}

/**
 * Anfangsfeld der Markierung (0…1 je Zelle) aus der gerasterten Szene `fields`; null ohne Strömung bzw. ohne
 * markierte Form. Zellen ohne Fluid erhalten 0.
 */
export function markerField(doc: SceneDocument, fields: RasterFields): Float64Array | null {
  if (!markerSettings(doc)) return null;
  return fluidFraction(doc, fields, (s) => s.marked === true);
}
