// Silhouette eines Dreiecksnetzes als Pixelmaske (Task_47, Nachtrag): Parallelprojektion auf die Achsen
// (h, v), Pixel gilt als bedeckt, wenn seine Mitte in einem projizierten Dreieck liegt (Kantenfunktionen,
// Grenze zählt). Ersetzt einen Canvas-Pfad mit einem Teilpfad je Dreieck, dessen Füllung in Chrome bei
// ~70 000 Dreiecken über 20 s dauerte; Aufwand hier ~ Dreiecke + bedeckte Pixel. Kein DOM.

import type { Mesh } from "./read";

/** Abbildung Modell → Pixel: x = ox + s·P[h], y = oy − s·P[v] (v zeigt nach oben). */
export interface MaskView {
  s: number;
  ox: number;
  oy: number;
}

/** Maske width × height, zeilenweise von oben; 1 = von mindestens einem Dreieck bedeckt. */
export function silhouetteMask(
  mesh: Mesh,
  h: number,
  v: number,
  view: MaskView,
  width: number,
  height: number,
): Uint8Array {
  const W = Math.max(0, Math.floor(width));
  const H = Math.max(0, Math.floor(height));
  const mask = new Uint8Array(W * H);
  const P = mesh.positions;
  const I = mesh.indices;
  const { s, ox, oy } = view;
  for (let t = 0; t < I.length; t += 3) {
    const a = 3 * (I[t] as number);
    const b = 3 * (I[t + 1] as number);
    const c = 3 * (I[t + 2] as number);
    const x0 = ox + s * (P[a + h] as number);
    const y0 = oy - s * (P[a + v] as number);
    let x1 = ox + s * (P[b + h] as number);
    let y1 = oy - s * (P[b + v] as number);
    let x2 = ox + s * (P[c + h] as number);
    let y2 = oy - s * (P[c + v] as number);
    const area = (x1 - x0) * (y2 - y0) - (y1 - y0) * (x2 - x0);
    if (area === 0 || !Number.isFinite(area)) continue; // von der Kante gesehen
    if (area < 0) {
      [x1, y1, x2, y2] = [x2, y2, x1, y1];
    }
    // Pixelmitten (i + ½, j + ½) innerhalb der Hülle, auf die Maske begrenzt
    const i0 = Math.max(0, Math.ceil(Math.min(x0, x1, x2) - 0.5));
    const i1 = Math.min(W - 1, Math.floor(Math.max(x0, x1, x2) - 0.5));
    const j0 = Math.max(0, Math.ceil(Math.min(y0, y1, y2) - 0.5));
    const j1 = Math.min(H - 1, Math.floor(Math.max(y0, y1, y2) - 0.5));
    if (i0 > i1 || j0 > j1) continue;
    // Kantenfunktionen e_k(x, y) = A_k·x + B_k·y + C_k ≥ 0 innen (bei positiver Fläche)
    const A0 = y1 - y2;
    const B0 = x2 - x1;
    const C0 = x1 * y2 - x2 * y1;
    const A1 = y2 - y0;
    const B1 = x0 - x2;
    const C1 = x2 * y0 - x0 * y2;
    const A2 = y0 - y1;
    const B2 = x1 - x0;
    const C2 = x0 * y1 - x1 * y0;
    for (let j = j0; j <= j1; j++) {
      const py = j + 0.5;
      const row = j * W;
      for (let i = i0; i <= i1; i++) {
        const px = i + 0.5;
        if (A0 * px + B0 * py + C0 >= 0 && A1 * px + B1 * py + C1 >= 0 && A2 * px + B2 * py + C2 >= 0)
          mask[row + i] = 1;
      }
    }
  }
  return mask;
}
