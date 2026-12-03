// Bild des Temperaturfelds als PNG (Bildexport der Kommando-API, Task_19): gleiche Farbskala und gleicher
// Bereich wie die Anzeige, ein Pixel je Zelle, bei großen Gittern verkleinert. Browser (OffscreenCanvas).

import type { ApiImage } from "../api/host";
import { buildLut, COLORMAPS, type ColormapName } from "../render/colormap";
import { fieldToRgba } from "../render/field-2d";
import type { ColorRange } from "../render/scale";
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
