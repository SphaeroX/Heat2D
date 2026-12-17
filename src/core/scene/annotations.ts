// Beschriftungen, Bilder und Feldgraphen (Task_34): Hilfen rund um `SceneDocument.annotations`. Rein; die
// Objekte beeinflussen die Rechnung nicht (`physicsUnchanged` ignoriert sie).

import { isClipartName } from "./clipart";
import { sceneSensors } from "./sensors";
import type { Annotation, SceneDocument } from "./types";

export function sceneAnnotations(doc: Pick<SceneDocument, "annotations">): readonly Annotation[] {
  return doc.annotations ?? [];
}

/** Eingebettetes Bild (PNG, JPEG, SVG als Base64-Daten-URL). */
export const EMBEDDED_IMAGE = /^data:image\/(png|jpeg|svg\+xml);base64,[A-Za-z0-9+/=]*$/;
/** Größte eingebettete Bildquelle in Zeichen (≈ 6 MB Bild) */
export const MAX_IMAGE_CHARS = 8_000_000;

/** Bildquelle gültig: eingebettetes Bild oder mitgelieferte Clipart. */
export function validImageSource(src: string): boolean {
  if (src.startsWith("clipart:")) return isClipartName(src.slice(8));
  return src.length <= MAX_IMAGE_CHARS && EMBEDDED_IMAGE.test(src);
}

/** Nächste freie ID „N1“, „N2“, … (gemeinsamer ID-Raum mit Formen und Sensoren). */
export function nextAnnotationId(doc: SceneDocument): string {
  const used = new Set<string>([
    ...doc.shapes.map((s) => s.id),
    ...sceneSensors(doc).map((s) => s.id),
    ...sceneAnnotations(doc).map((a) => a.id),
  ]);
  for (let k = 1; ; k++) if (!used.has(`N${k}`)) return `N${k}`;
}

/**
 * Bezugspunkt im Feld (m): Text, Bild, Graph = (x, y); Beschriftung = Lage der Form + (dx, dy), null ohne Form.
 */
export function annotationAnchor(doc: SceneDocument, a: Annotation): [number, number] | null {
  if (a.kind !== "label") return [a.x, a.y];
  const s = doc.shapes.find((x) => x.id === a.shape);
  return s ? [s.transform.x + (a.dx ?? 0), s.transform.y + (a.dy ?? 0)] : null;
}

/**
 * Vorlage einer Beschriftung auflösen: `{name}`, `{T}` (K → Anzeige), `{P}` (W/m → Anzeige); fehlende Werte
 * als „–“, unbekannte Platzhalter bleiben stehen.
 */
export function resolveTemplate(
  template: string,
  values: { name?: string; T?: number; P?: number },
  fmt: { temperature: (k: number) => string; power: (w: number) => string },
): string {
  return template.replace(/\{(name|T|P)\}/g, (_, k: "name" | "T" | "P") => {
    if (k === "name") return values.name ?? "–";
    const v = values[k];
    if (v === undefined || !Number.isFinite(v)) return "–";
    return k === "T" ? fmt.temperature(v) : fmt.power(v);
  });
}

/**
 * Szene für den Teilen-Link (Entscheidung F8): eingebettete Bilder bleiben nur in der Datei; Clipart bleibt.
 */
export function shareableScene(doc: SceneDocument): { doc: SceneDocument; droppedImages: number } {
  const list = sceneAnnotations(doc);
  const keep = list.filter((a) => !(a.kind === "image" && !a.src.startsWith("clipart:")));
  if (keep.length === list.length) return { doc, droppedImages: 0 };
  return { doc: { ...doc, annotations: keep }, droppedImages: list.length - keep.length };
}

/** Geschätzte Zeichenbreite relativ zur Texthöhe (Trefferfläche; die Anzeige misst selbst). */
export const CHAR_WIDTH = 0.6;

/** Text einer Beschriftung bzw. eines Textfelds für die Schätzung der Breite. */
function shownText(a: Annotation): string {
  return a.kind === "text" ? a.text : a.kind === "label" ? a.template : "";
}

/**
 * Umriss im Feld (m, achsparallel): Text ab x je nach Ausrichtung, mittig in y, Breite geschätzt
 * (`CHAR_WIDTH` · Höhe je Zeichen); Beschriftung mittig am Bezugspunkt; Bild und Graph um den Mittelpunkt;
 * null für eine Beschriftung ohne Form.
 */
export function annotationBox(
  doc: SceneDocument,
  a: Annotation,
): { x0: number; y0: number; x1: number; y1: number } | null {
  const at = annotationAnchor(doc, a);
  if (!at) return null;
  if (a.kind === "image" || a.kind === "graph")
    return {
      x0: at[0] - a.width / 2,
      y0: at[1] - a.height / 2,
      x1: at[0] + a.width / 2,
      y1: at[1] + a.height / 2,
    };
  const w = Math.max(1, shownText(a).length) * CHAR_WIDTH * a.size;
  const align = a.kind === "label" ? "middle" : (a.align ?? "start");
  const x0 = align === "start" ? at[0] : align === "middle" ? at[0] - w / 2 : at[0] - w;
  return { x0, y0: at[1] - a.size / 2, x1: x0 + w, y1: at[1] + a.size / 2 };
}

/**
 * Maßstab über Bezugsmaß (Task_76): zwei Punkte a, b im Bild (Feldlage, m) sollen `length` (m) auseinander
 * liegen. Das Bild wird um den Mittelpunkt der beiden Punkte gestreckt (Seitenverhältnis bleibt, der Mittelpunkt
 * bleibt an Ort und Stelle und an derselben Bildstelle). Ergebnis: neue Lage und Größe; null bei gleichen Punkten
 * oder ungültiger Länge.
 */
export function scaleImageToReference(
  a: Pick<Annotation & { kind: "image" }, "x" | "y" | "width" | "height">,
  p: readonly [number, number],
  q: readonly [number, number],
  length: number,
): { x: number; y: number; width: number; height: number } | null {
  const d = Math.hypot(q[0] - p[0], q[1] - p[1]);
  if (!(d > 0) || !(length > 0) || !Number.isFinite(length)) return null;
  const s = length / d;
  const mx = (p[0] + q[0]) / 2;
  const my = (p[1] + q[1]) / 2;
  return { x: mx + (a.x - mx) * s, y: my + (a.y - my) * s, width: a.width * s, height: a.height * s };
}
