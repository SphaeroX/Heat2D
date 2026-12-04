// Bildquelle eines Feldobjekts in Pixel dekodieren (Task_45): <img> + Canvas getImageData (auch in WebView2).
// Große Bilder werden schon beim Dekodieren auf maxSide (lange Seite) verkleinert; die Erkennung arbeitet danach
// ohnehin auf ihrer Arbeitsgröße. Clipart hat keine eigenen Pixel und wird abgewiesen.

import type { RgbaImage } from "../core/trace/trace";

export function decodeImageSrc(src: string, maxSide = 2048): Promise<RgbaImage> {
  if (!src.startsWith("data:image/"))
    return Promise.reject(new Error("Nur eigene Bilder (PNG, JPEG) lassen sich nachzeichnen"));
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onerror = () => reject(new Error("Bild kann nicht gelesen werden"));
    img.onload = () => {
      const w0 = img.naturalWidth || 1;
      const h0 = img.naturalHeight || 1;
      const s = Math.min(1, maxSide / Math.max(w0, h0));
      const w = Math.max(1, Math.round(w0 * s));
      const h = Math.max(1, Math.round(h0 * s));
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) return reject(new Error("Canvas nicht verfügbar"));
      ctx.drawImage(img, 0, 0, w, h);
      resolve({ width: w, height: h, data: ctx.getImageData(0, 0, w, h).data });
    };
    img.src = src;
  });
}
