// Bild des Temperaturfelds als PNG (Bildexport der Kommando-API, Task_19): gleiche Farbskala und gleicher
// Bereich wie die Anzeige, ein Pixel je Zelle, bei großen Gittern verkleinert. Browser (OffscreenCanvas).

import type { ApiImage } from "../api/host";
import type { SceneDocument } from "../core/scene/types";
import { buildLut, COLORMAPS, type ColormapName } from "../render/colormap";
import { fieldToRgba } from "../render/field-2d";
import { drawMaterialOver, type MaterialLayerMode } from "../render/material-layer";
import type { ColorRange, LegendModel } from "../render/scale";
import type { FieldSnapshot } from "./runtime";

function base64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

export async function fieldPng(
  f: FieldSnapshot,
  vis: { colormap: ColormapName; range: ColorRange },
  maxSize: number,
): Promise<ApiImage> {
  const full = new OffscreenCanvas(f.nx, f.ny);
  const ctx = full.getContext("2d") as OffscreenCanvasRenderingContext2D;
  const img = ctx.createImageData(f.nx, f.ny);
  fieldToRgba(f.theta, f.nx, f.ny, f.tRef, vis.range, buildLut(COLORMAPS[vis.colormap]), img.data);
  ctx.putImageData(img, 0, 0);
  const s = Math.min(1, maxSize / Math.max(f.nx, f.ny));
  const w = Math.max(1, Math.round(f.nx * s));
  const h = Math.max(1, Math.round(f.ny * s));
  let out = full;
  if (w !== f.nx || h !== f.ny) {
    out = new OffscreenCanvas(w, h);
    const c2 = out.getContext("2d") as OffscreenCanvasRenderingContext2D;
    c2.imageSmoothingQuality = "high";
    c2.drawImage(full, 0, 0, w, h);
  }
  const blob = await out.convertToBlob({ type: "image/png" });
  return {
    mimeType: "image/png",
    data: base64(new Uint8Array(await blob.arrayBuffer())),
    width: w,
    height: h,
    colormap: vis.colormap,
    range: { minK: vis.range.min, maxK: vis.range.max },
  };
}

export interface LegendStyle {
  /** Hintergrund und Schrift (aus den Tokens der aktuellen Ansicht) */
  background: string;
  text: string;
  muted: string;
  font: string;
}

/** Breite des Legendenstreifens im Export, px */
export const LEGEND_WIDTH = 132;

/**
 * PNG des Felds mit Legende rechts (Task_20): Feld auf `fieldSize` px (längere Seite) skaliert, Farbskala mit
 * Ticks in der Anzeigeeinheit, Einheit oben, Isothermen-Abstand unten. Mit `materials` liegt die
 * Materialebene (Task_25) wie in der Anzeige über dem Feld.
 */
export async function fieldPngWithLegend(
  f: FieldSnapshot,
  vis: { colormap: ColormapName; range: ColorRange },
  legend: LegendModel,
  style: LegendStyle,
  fieldSize = 1024,
  materials: { doc: SceneDocument; mode: MaterialLayerMode } | null = null,
  /**
   * Zusatzansichten (Task_33): Titel der Skala statt „T K/°C“ (z. B. Energiedichte) und Zeichnung über dem Feld;
   * `draw` erhält Feldbreite, -höhe und den oberen Rand des Felds im Bild (px).
   */
  extra: {
    title?: string;
    draw?: (ctx: OffscreenCanvasRenderingContext2D, fw: number, fh: number, oy: number) => void;
  } | null = null,
): Promise<{ blob: Blob; width: number; height: number; field: { width: number; height: number } }> {
  const s = fieldSize / Math.max(f.nx, f.ny);
  const fw = Math.max(1, Math.round(f.nx * s));
  const fh = Math.max(1, Math.round(f.ny * s));
  const H = Math.max(fh, 320);
  const W = fw + LEGEND_WIDTH;
  const src = new OffscreenCanvas(f.nx, f.ny);
  const sctx = src.getContext("2d") as OffscreenCanvasRenderingContext2D;
  const img = sctx.createImageData(f.nx, f.ny);
  const lut = buildLut(COLORMAPS[vis.colormap]);
  fieldToRgba(f.theta, f.nx, f.ny, f.tRef, vis.range, lut, img.data);
  sctx.putImageData(img, 0, 0);
  const out = new OffscreenCanvas(W, H);
  const c = out.getContext("2d") as OffscreenCanvasRenderingContext2D;
  c.fillStyle = style.background;
  c.fillRect(0, 0, W, H);
  c.imageSmoothingQuality = "high";
  c.drawImage(src, 0, (H - fh) / 2, fw, fh);
  if (materials) drawMaterialOver(c, materials.doc, materials.mode, fw, fh, 0, (H - fh) / 2);
  extra?.draw?.(c, fw, fh, (H - fh) / 2);
  // Farbskala: Maximum oben
  const top = 36;
  const bottom = H - 36;
  const x0 = fw + 16;
  const bw = 18;
  for (let y = top; y < bottom; y++) {
    const t = 1 - (y - top) / Math.max(1, bottom - top - 1);
    const k = Math.round(t * 255) * 4;
    c.fillStyle = `rgb(${lut[k]},${lut[k + 1]},${lut[k + 2]})`;
    c.fillRect(x0, y, bw, 1);
  }
  c.strokeStyle = style.muted;
  c.strokeRect(x0 + 0.5, top + 0.5, bw - 1, bottom - top - 1);
  c.font = style.font;
  c.textBaseline = "middle";
  c.fillStyle = style.text;
  c.fillText(extra?.title ?? `T ${legend.unit}`, x0, top - 16);
  for (const tk of legend.ticks) {
    const y = bottom - tk.pos * (bottom - top);
    c.fillStyle = style.muted;
    c.fillRect(x0 + bw, Math.round(y), 5, 1);
    c.fillStyle = style.text;
    c.fillText(tk.text, x0 + bw + 8, y);
  }
  if (legend.isoLabel) {
    c.fillStyle = style.muted;
    c.fillText(legend.isoLabel, x0, H - 16);
  }
  const blob = await out.convertToBlob({ type: "image/png" });
  return { blob, width: W, height: H, field: { width: fw, height: fh } };
}
