// Feldobjekte im Export (Task_34): Texte, Beschriftungen und Bilder auf einen 2D-Canvas zeichnen (PNG- und
// Videoexport) und die Uhr der simulierten Zeit. Feldgraphen fehlen im Export (Grenze, docs/user-guide.md).
// Hintergrundbilder: in der Anzeige liegt das Feld mit Deckkraft 0,6 über dem Bild; im Export wird das Bild mit
// Deckkraft 0,4 · opacity über das (deckende) Feld gelegt – bei opacity = 1 dasselbe Mischungsverhältnis.

import { annotationAnchor, annotationBox, sceneAnnotations } from "../core/scene/annotations";
import { CLIPART, isClipartName } from "../core/scene/clipart";
import type { SceneDocument } from "../core/scene/types";

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

export interface AnnotationDrawStyle {
  ink: string;
  halo: string;
  /** Schriftfamilie (CSS) */
  family: string;
}

/** Deckkraft des Felds über einem Hintergrundbild (Anzeige) */
export const FIELD_OVER_BACKGROUND = 0.6;

export interface AnnotationDrawOptions {
  /** Maßstab px/m */
  scale: number;
  /** oberer Rand und Höhe des Felds im Bild (px) */
  oy: number;
  fh: number;
  layer: "back" | "front";
  labelText: ReadonlyMap<string, string>;
  /** geladene eigene Bilder je Quelle (fehlende werden übersprungen) */
  images: ReadonlyMap<string, CanvasImageSource>;
  style: AnnotationDrawStyle;
}

export function drawAnnotations(ctx: Ctx, doc: SceneDocument, o: AnnotationDrawOptions): void {
  const s = o.scale;
  for (const a of sceneAnnotations(doc)) {
    if (a.kind === "graph") continue;
    const back = a.kind === "image" && a.layer === "back";
    if (back !== (o.layer === "back")) continue;
    const b = annotationBox(doc, a);
    const at = annotationAnchor(doc, a);
    if (!b || !at) continue;
    const left = b.x0 * s;
    const top = o.oy + o.fh - b.y1 * s;
    const w = (b.x1 - b.x0) * s;
    const h = (b.y1 - b.y0) * s;
    ctx.save();
    if (a.kind === "image") {
      ctx.globalAlpha = (a.opacity ?? 1) * (back ? 1 - FIELD_OVER_BACKGROUND : 1);
      const name = a.src.startsWith("clipart:") ? a.src.slice(8) : "";
      if (isClipartName(name)) {
        const k = Math.min(w, h) / 24;
        ctx.translate(left + (w - 24 * k) / 2, top + (h - 24 * k) / 2);
        ctx.scale(k, k);
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        const paths = CLIPART[name].paths.map((p) => new Path2D(p));
        ctx.strokeStyle = o.style.halo;
        ctx.lineWidth = 3.5 / k;
        for (const p of paths) ctx.stroke(p);
        ctx.strokeStyle = o.style.ink;
        ctx.lineWidth = 1.5 / k;
        for (const p of paths) ctx.stroke(p);
      } else {
        const img = o.images.get(a.src);
        if (img) ctx.drawImage(img, left, top, w, h);
      }
    } else {
      const text = a.kind === "text" ? a.text : (o.labelText.get(a.id) ?? a.template);
      const align = a.kind === "label" ? "middle" : (a.align ?? "start");
      ctx.font = `${a.size * s}px ${o.style.family}`;
      ctx.textAlign = align === "start" ? "left" : align === "middle" ? "center" : "right";
      ctx.textBaseline = "middle";
      const x = at[0] * s;
      const y = o.oy + o.fh - at[1] * s;
      ctx.lineJoin = "round";
      ctx.lineWidth = 3;
      ctx.strokeStyle = o.style.halo;
      ctx.strokeText(text, x, y);
      ctx.fillStyle = o.style.ink;
      ctx.fillText(text, x, y);
    }
    ctx.restore();
  }
}

/** Uhr (simulierte Zeit) oben links im Feld, mit Halo. */
export function drawClock(ctx: Ctx, text: string, oy: number, style: AnnotationDrawStyle, px = 14): void {
  ctx.save();
  ctx.font = `${px}px ${style.family}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.lineJoin = "round";
  ctx.lineWidth = 3;
  ctx.strokeStyle = style.halo;
  ctx.strokeText(text, 8, oy + 8);
  ctx.fillStyle = style.ink;
  ctx.fillText(text, 8, oy + 8);
  ctx.restore();
}
