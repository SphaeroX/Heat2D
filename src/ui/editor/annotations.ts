// Neue Feldobjekte aus dem Editor (Task_34): Bild, Clipart, Graph, Beschriftung mit Vorgabegrößen aus dem
// Gebiet, Einpassen als Hintergrund und Einlesen eigener Bilder. Rein bis auf `readImageFile` (Browser).

import { MAX_IMAGE_CHARS, nextAnnotationId } from "../../core/scene/annotations";
import type { ClipartName } from "../../core/scene/clipart";
import type { AnnotationChanges } from "../../core/scene/commands";
import type { Annotation, SceneDocument } from "../../core/scene/types";

/** Vorgabehöhe neuer Bilder: Anteil der kürzeren Gebietsseite */
const IMAGE_FRACTION = 0.25;

const center = (d: SceneDocument): [number, number] => [d.domain.width / 2, d.domain.height / 2];

export function imageAnnotation(d: SceneDocument, src: string, aspect: number): Annotation {
  const h = Math.min(d.domain.width, d.domain.height) * IMAGE_FRACTION;
  const [x, y] = center(d);
  const a = Number.isFinite(aspect) && aspect > 0 ? aspect : 1;
  return { id: nextAnnotationId(d), kind: "image", src, x, y, width: h * a, height: h };
}

/** Vorlage zum Nachzeichnen (Task_45): größtmöglich in 90 % des Gebiets, Seitenverhältnis erhalten, hinten. */
export function traceTemplate(d: SceneDocument, src: string, aspect: number): Annotation {
  const a = Number.isFinite(aspect) && aspect > 0 ? aspect : 1;
  const height = Math.min(0.9 * d.domain.height, (0.9 * d.domain.width) / a);
  const [x, y] = center(d);
  return { id: nextAnnotationId(d), kind: "image", src, x, y, width: height * a, height, layer: "back" };
}

/** Clipart quadratisch oben rechts (Mitte bei 85 % der Breite und Höhe). */
export function clipartAnnotation(d: SceneDocument, name: ClipartName): Annotation {
  const h = Math.min(d.domain.width, d.domain.height) * IMAGE_FRACTION;
  return {
    id: nextAnnotationId(d),
    kind: "image",
    src: `clipart:${name}`,
    x: d.domain.width * 0.85,
    y: d.domain.height * 0.85,
    width: h,
    height: h,
  };
}

/** Feldgraph 40 % × 20 % des Gebiets unten rechts, Rand 3 % der kürzeren Seite. */
export function graphAnnotation(d: SceneDocument): Annotation {
  const width = d.domain.width * 0.4;
  const height = d.domain.height * 0.2;
  const m = Math.min(d.domain.width, d.domain.height) * 0.03;
  return {
    id: nextAnnotationId(d),
    kind: "graph",
    x: d.domain.width - width / 2 - m,
    y: height / 2 + m,
    width,
    height,
  };
}

/** Beschriftung „{name}“ mittig auf der Form; `size` = Texthöhe in m. */
export function labelAnnotation(d: SceneDocument, shape: string, size: number): Annotation {
  return { id: nextAnnotationId(d), kind: "label", shape, template: "{name}", size, dx: 0, dy: 0 };
}

/** Bild über das ganze Gebiet hinter das Feld legen (Vergleich mit Wärmebildern). */
export function backgroundChanges(d: SceneDocument): AnnotationChanges {
  const [x, y] = center(d);
  return { x, y, width: d.domain.width, height: d.domain.height, layer: "back" };
}

export const imageMime = (type: string): boolean => /^image\/(png|jpeg|svg\+xml)$/.test(type);

/** Eigenes Bild einlesen: Daten-URL und Seitenverhältnis; Fehler „type“, „size“ oder „read“. */
export function readImageFile(file: File): Promise<{ src: string; aspect: number }> {
  if (!imageMime(file.type)) return Promise.reject(new Error("type"));
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onerror = () => reject(new Error("read"));
    r.onload = () => {
      const src = String(r.result);
      if (src.length > MAX_IMAGE_CHARS) return reject(new Error("size"));
      const img = new Image();
      img.onload = () => resolve({ src, aspect: img.naturalWidth / Math.max(1, img.naturalHeight) || 1 });
      img.onerror = () => reject(new Error("read"));
      img.src = src;
    };
    r.readAsDataURL(file);
  });
}
