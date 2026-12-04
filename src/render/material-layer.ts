// Materialebene (Task_25, Zeichenweg R1): eigene Canvas-2D-Ebene über dem Feld, gleiche Funktion für GPU-
// Modus, CPU-Modus und Export. Zuordnung je Pixel aus den analytischen Konturen (nicht aus Rasteranteilen);
// Muster an lokale Formkoordinaten gebunden (drehen und wandern mit dem Körper). Neu gezeichnet wird nur bei
// Änderung von Dokument, Ansicht, Größe oder Modus.
//
// Modi: „blend“ (Mischung über dem Temperaturfeld): schmaler Saum in Materialfarbe innen an der Kontur und
// ein dünnes Doppelstrich-Muster – das Körperinnere zeigt sonst die exakte Skalenfarbe. „full“ (Ansicht
// „Material“): Flächen deckend in Materialfarbe mit Muster in schwarzer bzw. weißer Tinte.

import { contrastRatio, materialAppearance } from "../core/materials/appearance";
import { expandScene } from "../core/scene/container";
import { toPath } from "../core/scene/path";
import type { PathNode, SceneDocument, TextureId } from "../core/scene/types";
import { MATERIAL_STYLE, patternPeriod, patternPrimitives, tileAspect } from "./material-patterns";

export type MaterialLayerMode = "blend" | "full";

export interface LayerView {
  ox: number;
  oy: number;
  scale: number;
}

export interface MaterialDrawEntry {
  id: string;
  color: string;
  texture: TextureId;
  /** Canvas-Matrix lokal (m) → Gerätepixel: [a, b, c, d, e, f] */
  matrix: readonly [number, number, number, number, number, number];
  /** Konturen in lokalen Koordinaten (gerade-ungerade) */
  contours: readonly (readonly PathNode[])[];
  /** lokale Hülle */
  box: { u0: number; v0: number; u1: number; v1: number };
  /** Musterperiode, m */
  period: number;
}

/** Zeichenliste der Formen in Zeichenreihenfolge (unten → oben), ohne DOM. */
export function materialDrawList(doc: SceneDocument, view: LayerView, dpr: number): MaterialDrawEntry[] {
  const period = patternPeriod(doc.domain, view.scale);
  const k = view.scale * dpr;
  // Behälter (Task_31): Wand, Leerraum und Füllung als gestapelte Teile
  return expandScene(doc).shapes.map((s) => {
    const m = doc.materials[s.material];
    const ap = m
      ? materialAppearance(s.material, m, doc.materials)
      : { color: "#808080", texture: "plain" as TextureId };
    const co = Math.cos(s.transform.rotation);
    const si = Math.sin(s.transform.rotation);
    const contours = toPath(s.geometry).contours;
    let u0 = Number.POSITIVE_INFINITY;
    let v0 = Number.POSITIVE_INFINITY;
    let u1 = Number.NEGATIVE_INFINITY;
    let v1 = Number.NEGATIVE_INFINITY;
    for (const c of contours)
      for (const n of c)
        for (const [u, v] of [
          [n[0], n[1]],
          [n[0] + (n[2] ?? 0), n[1] + (n[3] ?? 0)],
          [n[0] + (n[4] ?? 0), n[1] + (n[5] ?? 0)],
        ] as const) {
          u0 = Math.min(u0, u);
          v0 = Math.min(v0, v);
          u1 = Math.max(u1, u);
          v1 = Math.max(v1, v);
        }
    return {
      id: s.id,
      color: ap.color,
      texture: ap.texture,
      matrix: [
        k * co,
        -k * si,
        -k * si,
        -k * co,
        dpr * (view.ox + s.transform.x * view.scale),
        dpr * (view.oy - s.transform.y * view.scale),
      ],
      contours,
      box: { u0, v0, u1, v1 },
      period,
    };
  });
}

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
type Tile = OffscreenCanvas | HTMLCanvasElement;

const tileCache = new Map<string, Tile>();

function makeCanvas(w: number, h: number): Tile {
  if (typeof OffscreenCanvas !== "undefined") return new OffscreenCanvas(w, h);
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

/** Kachel einer Textur mit `n` Gerätepixeln je Periode; `ink` null = Doppelstrich (Mischung). */
function patternTile(t: TextureId, n: number, dpr: number, ink: string | null): Tile {
  const key = `${t}|${n}|${dpr}|${ink ?? "blend"}`;
  const hit = tileCache.get(key);
  if (hit) return hit;
  const [aw, ah] = tileAspect(t);
  const tile = makeCanvas(aw * n, ah * n);
  const g = tile.getContext("2d") as Ctx;
  const prims = patternPrimitives(t);
  const pass = (color: string, alpha: number, width: number) => {
    g.globalAlpha = alpha;
    g.strokeStyle = color;
    g.fillStyle = color;
    g.lineWidth = width * dpr;
    g.lineCap = "butt";
    g.lineJoin = "round";
    // je Primitiv 3 × 3 Kopien: Linien am Kachelrand bleiben auf beiden Seiten vollständig
    for (const dx of [-aw, 0, aw])
      for (const dy of [-ah, 0, ah])
        for (const p of prims) {
          g.beginPath();
          if (p.kind === "line") {
            p.pts.forEach(([x, y], i) => {
              const X = (x + dx) * n;
              const Y = (y + dy) * n;
              if (i === 0) g.moveTo(X, Y);
              else g.lineTo(X, Y);
            });
            g.stroke();
          } else {
            g.arc((p.x + dx) * n, (p.y + dy) * n, Math.max(p.r * n, width * dpr * 0.6), 0, 2 * Math.PI);
            g.fill();
          }
        }
  };
  if (ink === null) {
    // Doppelstrich wie die Isothermen: schwarzer Halo, weißer Kern – über der ganzen Skala sichtbar
    pass("#000000", MATERIAL_STYLE.haloAlpha, MATERIAL_STYLE.haloWidth);
    // Kern deckt den Halo nur innen: ohne Halo-Abdunklung unter dem Kern bleibt der Kern hell
    g.globalCompositeOperation = "destination-out";
    pass("#000000", 1, MATERIAL_STYLE.coreWidth);
    g.globalCompositeOperation = "source-over";
    pass("#FFFFFF", MATERIAL_STYLE.coreAlpha, MATERIAL_STYLE.coreWidth);
  } else pass(ink, MATERIAL_STYLE.fullInkAlpha, MATERIAL_STYLE.fullInkWidth);
  tileCache.set(key, tile);
  return tile;
}

function shapePath(contours: readonly (readonly PathNode[])[]): Path2D {
  const p = new Path2D();
  for (const c of contours) {
    c.forEach((n, i) => {
      if (i === 0) p.moveTo(n[0], n[1]);
      const m = c[(i + 1) % c.length] as PathNode;
      const curved = (n[4] ?? 0) !== 0 || (n[5] ?? 0) !== 0 || (m[2] ?? 0) !== 0 || (m[3] ?? 0) !== 0;
      if (curved)
        p.bezierCurveTo(
          n[0] + (n[4] ?? 0),
          n[1] + (n[5] ?? 0),
          m[0] + (m[2] ?? 0),
          m[1] + (m[3] ?? 0),
          m[0],
          m[1],
        );
      else p.lineTo(m[0], m[1]);
    });
    p.closePath();
  }
  return p;
}

/** Tinte des Musters auf einer deckenden Fläche: Schwarz oder Weiß, je nach besserem Kontrast. */
const inkFor = (color: string) =>
  contrastRatio(color, "#000000") >= contrastRatio(color, "#FFFFFF") ? "#000000" : "#FFFFFF";

function fillPattern(
  ctx: Ctx,
  texture: TextureId,
  period: number,
  scalePx: number,
  dpr: number,
  ink: string | null,
  box: { u0: number; v0: number; u1: number; v1: number },
) {
  if (texture === "none" || texture === "plain") return;
  const n = Math.max(8, Math.round(period * scalePx * dpr));
  const tile = patternTile(texture, n, dpr, ink);
  const pat = ctx.createPattern(tile as CanvasImageSource, "repeat");
  if (!pat) return;
  // Kachelpixel → lokale Meter (Ursprung der Musterkacheln = Formursprung)
  pat.setTransform(new DOMMatrix([period / n, 0, 0, period / n, 0, 0]));
  ctx.fillStyle = pat;
  ctx.fillRect(box.u0, box.v0, box.u1 - box.u0, box.v1 - box.v0);
}

export interface MaterialLayerOptions {
  doc: SceneDocument;
  view: LayerView;
  dpr: number;
  /** Zeichenfläche in Gerätepixeln */
  width: number;
  height: number;
  mode: MaterialLayerMode;
}

/** Materialebene zeichnen (leert die Fläche zuerst). */
export function drawMaterialLayer(ctx: Ctx, o: MaterialLayerOptions): void {
  const { doc, view, dpr, mode } = o;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, o.width, o.height);
  const period = patternPeriod(doc.domain, view.scale);
  if (mode === "full") {
    // Hintergrund deckend in Farbe/Muster des Hintergrundmaterials
    const bm = doc.materials[doc.background.material];
    const ap = bm ? materialAppearance(doc.background.material, bm, doc.materials) : null;
    if (ap) {
      const k = view.scale * dpr;
      ctx.setTransform(k, 0, 0, -k, dpr * view.ox, dpr * view.oy);
      const box = { u0: 0, v0: 0, u1: doc.domain.width, v1: doc.domain.height };
      ctx.fillStyle = ap.color;
      ctx.fillRect(0, 0, doc.domain.width, doc.domain.height);
      fillPattern(ctx, ap.texture, period, view.scale, dpr, inkFor(ap.color), box);
    }
  }
  for (const e of materialDrawList(doc, view, dpr)) {
    ctx.save();
    ctx.setTransform(...e.matrix);
    const path = shapePath(e.contours);
    ctx.clip(path, "evenodd");
    const { u0, v0, u1, v1 } = e.box;
    // oberste Form gewinnt: darunterliegende Darstellung im Körper entfernen
    ctx.clearRect(u0, v0, u1 - u0, v1 - v0);
    const minExtentPx = Math.min(u1 - u0, v1 - v0) * view.scale;
    if (e.texture === "none") {
      if (mode === "full") {
        // Fluidkörper in der Ansicht „Material“: Farbe ohne Muster
        ctx.fillStyle = e.color;
        ctx.fillRect(u0, v0, u1 - u0, v1 - v0);
      }
      ctx.restore();
      continue;
    }
    if (mode === "full") {
      ctx.fillStyle = e.color;
      ctx.fillRect(u0, v0, u1 - u0, v1 - v0);
      if (minExtentPx >= period * view.scale)
        fillPattern(ctx, e.texture, period, view.scale, dpr, inkFor(e.color), e.box);
    } else {
      if (minExtentPx >= period * view.scale)
        fillPattern(ctx, e.texture, period, view.scale, dpr, null, e.box);
      // Saum in Materialfarbe innen an der Kontur (der Clip lässt die innere Hälfte stehen)
      const seamPx = Math.min(MATERIAL_STYLE.seamWidth, minExtentPx / 4);
      ctx.strokeStyle = e.color;
      ctx.globalAlpha = 1;
      ctx.lineWidth = (2 * seamPx) / view.scale;
      ctx.lineJoin = "round";
      ctx.stroke(path);
    }
    ctx.restore();
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}

const overCache = new Map<string, Tile>();

/**
 * Materialebene über vorhandenen Inhalt legen (Export, Task_25): Gebiet füllt die Fläche `width` × `height`
 * (y nach oben), gezeichnet in eine Zwischenfläche und darübergelegt.
 */
export function drawMaterialOver(
  ctx: Ctx,
  doc: SceneDocument,
  mode: MaterialLayerMode,
  width: number,
  height: number,
  x = 0,
  y = 0,
): void {
  const key = `${width}x${height}`;
  let layer = overCache.get(key);
  if (!layer) {
    layer = makeCanvas(width, height);
    overCache.clear();
    overCache.set(key, layer);
  }
  const g = layer.getContext("2d") as Ctx;
  drawMaterialLayer(g, {
    doc,
    view: { ox: 0, oy: height, scale: width / doc.domain.width },
    dpr: 1,
    width,
    height,
    mode,
  });
  ctx.drawImage(layer as CanvasImageSource, x, y);
}
