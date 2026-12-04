// Farbe für die Konturauswahl (Task_46): Oklab (B. Ottosson 2020, https://bottosson.github.io/posts/oklab/,
// Formeln gemeinfrei) aus sRGB, Alpha über Weiß zusammengesetzt; Sobel-Gradientenbetrag über mehrere Kanäle.

import type { RgbaImage } from "./trace";

/** sRGB 8 bit → linear (Tabelle) */
const LIN = new Float64Array(256).map((_, i) => {
  const c = i / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
});

function labOfLinear(r: number, g: number, b: number): [number, number, number] {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

/** sRGB (0…255) → Oklab (L 0…1, a, b ≈ −0,4…0,4) */
export function oklab(r: number, g: number, b: number): [number, number, number] {
  return labOfLinear(linear(r), linear(g), linear(b));
}

function linear(v: number): number {
  const c = Math.min(1, Math.max(0, v / 255));
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

/** Oklab-Kanäle eines Bilds in voller Größe (Alpha über Weiß) */
export function oklabChannels(img: RgbaImage): [Float32Array, Float32Array, Float32Array] {
  const n = img.width * img.height;
  const L = new Float32Array(n);
  const A = new Float32Array(n);
  const B = new Float32Array(n);
  const d = img.data;
  const cache = new Map<number, [number, number, number]>();
  for (let p = 0; p < n; p++) {
    const a = (d[4 * p + 3] as number) / 255;
    const r = Math.round(a * (d[4 * p] as number) + (1 - a) * 255);
    const g = Math.round(a * (d[4 * p + 1] as number) + (1 - a) * 255);
    const b = Math.round(a * (d[4 * p + 2] as number) + (1 - a) * 255);
    const key = (r << 16) | (g << 8) | b;
    let lab = cache.get(key);
    if (!lab) {
      lab = labOfLinear(LIN[r] as number, LIN[g] as number, LIN[b] as number);
      if (cache.size < 200_000) cache.set(key, lab);
    }
    L[p] = lab[0];
    A[p] = lab[1];
    B[p] = lab[2];
  }
  return [L, A, B];
}

/** Gradientenbetrag √Σ(gx² + gy²) über die Kanäle, Sobel / 8 (Rampe mit Steigung 1 → 1), Rand geklemmt */
export function sobel(chs: readonly Float32Array[], w: number, h: number): Float32Array {
  const out = new Float32Array(w * h);
  for (let j = 0; j < h; j++) {
    const jm = Math.max(0, j - 1) * w;
    const j0 = j * w;
    const jp = Math.min(h - 1, j + 1) * w;
    for (let i = 0; i < w; i++) {
      const im = Math.max(0, i - 1);
      const ip = Math.min(w - 1, i + 1);
      let s = 0;
      for (const c of chs) {
        const gx =
          ((c[jm + ip] as number) -
            (c[jm + im] as number) +
            2 * ((c[j0 + ip] as number) - (c[j0 + im] as number)) +
            (c[jp + ip] as number) -
            (c[jp + im] as number)) /
          8;
        const gy =
          ((c[jp + im] as number) -
            (c[jm + im] as number) +
            2 * ((c[jp + i] as number) - (c[jm + i] as number)) +
            (c[jp + ip] as number) -
            (c[jm + ip] as number)) /
          8;
        s += gx * gx + gy * gy;
      }
      out[j0 + i] = Math.sqrt(s);
    }
  }
  return out;
}

/** q-Quantil (Sortierung einer Kopie; deterministisch) */
export function quantile(v: Float32Array, q: number): number {
  const s = Float32Array.from(v).sort();
  return s[Math.min(s.length - 1, Math.floor(q * s.length))] ?? 0;
}
