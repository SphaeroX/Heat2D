// Prompt-Segmentierer (Task_78): Vor- und Nachverarbeitung für SlimSAM-77 und EdgeTAM als ONNX-Modelle, ohne das
// Laufzeitsystem (das läuft im Worker, `src/ui/sam/`). Eingabe 1024 × 1024 (SlimSAM: Längsseite 1024, unten/rechts
// mit 0 aufgefüllt; EdgeTAM: gestaucht), Reskalierung 1/255, ImageNet-Mittel/-Streuung, Kanäle zuerst. Ausgabe:
// drei Logit-Masken 256 × 256 im Eingaberaum samt Bewertung; die beste wird auf Bildgröße gebracht (Sigmoid).
// Quelle der Festlegungen: preprocessor_config.json der Herausgeber (Hugging Face), docs/research/Task_78-….md.

import type { ObjectMask } from "./mask";
import type { RgbaImage } from "./trace";

export interface SamModelSpec {
  id: "slimsam" | "edgetam";
  /** longest = Längsseite auf `size`, Rest 0; squash = auf size × size gestaucht */
  resize: "longest" | "squash";
  size: number;
  maskSize: number;
  /** Rahmen als Eckpunkte (Labels 2/3) oder eigener Eingang `input_boxes` */
  boxInput: "points" | "boxes";
  mean: readonly [number, number, number];
  std: readonly [number, number, number];
}

const IMAGENET_MEAN = [0.485, 0.456, 0.406] as const;
const IMAGENET_STD = [0.229, 0.224, 0.225] as const;

export const SLIMSAM: SamModelSpec = {
  id: "slimsam",
  resize: "longest",
  size: 1024,
  maskSize: 256,
  boxInput: "points",
  mean: IMAGENET_MEAN,
  std: IMAGENET_STD,
};

export const EDGETAM: SamModelSpec = {
  id: "edgetam",
  resize: "squash",
  size: 1024,
  maskSize: 256,
  boxInput: "boxes",
  mean: IMAGENET_MEAN,
  std: IMAGENET_STD,
};

/** Größe des Bildes im Eingaberaum */
function inputSize(spec: SamModelSpec, w: number, h: number): { newW: number; newH: number } {
  if (spec.resize === "squash") return { newW: spec.size, newH: spec.size };
  const s = spec.size / Math.max(w, h);
  return { newW: Math.round(w * s), newH: Math.round(h * s) };
}

/**
 * Gewichte einer Achse für Neuabtastung n → m (Dreieckskern, beim Verkleinern auf 1/Maßstab verbreitert wie PIL
 * „bilinear“), Pixelmitten bei i + ½.
 */
function axisWeights(
  n: number,
  m: number,
): { start: Int32Array; len: Int32Array; wts: Float32Array; k: number } {
  const scale = m / n;
  const support = scale < 1 ? 1 / scale : 1;
  const k = Math.ceil(support) * 2 + 1;
  const start = new Int32Array(m);
  const len = new Int32Array(m);
  const wts = new Float32Array(m * k);
  for (let o = 0; o < m; o++) {
    const c = (o + 0.5) / scale;
    const a = Math.max(0, Math.floor(c - support));
    const b = Math.min(n, Math.ceil(c + support));
    let sum = 0;
    let l = 0;
    for (let i = a; i < b && l < k; i++, l++) {
      const v = Math.max(0, 1 - Math.abs(i + 0.5 - c) / support);
      wts[o * k + l] = v;
      sum += v;
    }
    if (sum === 0) {
      // Rand: nächstes Pixel
      wts[o * k] = 1;
      sum = 1;
      l = Math.max(l, 1);
    }
    for (let q = 0; q < l; q++) wts[o * k + q] = (wts[o * k + q] as number) / sum;
    start[o] = a;
    len[o] = l;
  }
  return { start, len, wts, k };
}

/** Bild → Eingabetensor [3, size, size] (Float32, Kanäle zuerst) */
export function samPreprocess(
  img: RgbaImage,
  spec: SamModelSpec,
): { pixels: Float32Array; newW: number; newH: number } {
  const { width: w, height: h, data } = img;
  const { newW, newH } = inputSize(spec, w, h);
  const S = spec.size;
  const pixels = new Float32Array(3 * S * S);
  const ax = axisWeights(w, newW);
  const ay = axisWeights(h, newH);
  // waagrecht: h × newW je Kanal
  const tmp = new Float32Array(3 * h * newW);
  for (let j = 0; j < h; j++)
    for (let o = 0; o < newW; o++) {
      let r = 0;
      let g = 0;
      let b = 0;
      const a = ax.start[o] as number;
      for (let q = 0; q < (ax.len[o] as number); q++) {
        const wt = ax.wts[o * ax.k + q] as number;
        const p = 4 * (j * w + a + q);
        r += wt * (data[p] as number);
        g += wt * (data[p + 1] as number);
        b += wt * (data[p + 2] as number);
      }
      const t = j * newW + o;
      tmp[t] = r;
      tmp[h * newW + t] = g;
      tmp[2 * h * newW + t] = b;
    }
  for (let c = 0; c < 3; c++) {
    const m = spec.mean[c] as number;
    const sd = spec.std[c] as number;
    for (let o = 0; o < newH; o++) {
      const a = ay.start[o] as number;
      for (let i = 0; i < newW; i++) {
        let v = 0;
        for (let q = 0; q < (ay.len[o] as number); q++)
          v += (ay.wts[o * ay.k + q] as number) * (tmp[c * h * newW + (a + q) * newW + i] as number);
        pixels[c * S * S + o * S + i] = (v / 255 - m) / sd;
      }
    }
  }
  return { pixels, newW, newH };
}

export interface SamPrompt {
  /** Klicks in Bildpixeln; label 1 = Objekt, 0 = Hintergrund */
  points: readonly { x: number; y: number; label: 0 | 1 }[];
  /** Rahmen [x0, y0, x1, y1] in Bildpixeln */
  box?: readonly [number, number, number, number];
}

/** Prompt → Eingänge `input_points` [1, 1, n, 2], `input_labels` [1, 1, n] (int64), ggf. `input_boxes` [1, 1, 4] */
export function samPrompt(
  spec: SamModelSpec,
  w: number,
  h: number,
  prompt: SamPrompt,
): { points: Float32Array; labels: BigInt64Array; boxes: Float32Array | null } {
  if (prompt.points.length === 0 && !prompt.box) throw new Error("sam: Klick oder Rahmen nötig");
  const { newW, newH } = inputSize(spec, w, h);
  const fx = newW / w;
  const fy = newH / h;
  const pts: number[] = [];
  const lab: number[] = [];
  for (const p of prompt.points) {
    pts.push(p.x * fx, p.y * fy);
    lab.push(p.label);
  }
  let boxes: Float32Array | null = null;
  if (prompt.box) {
    const [x0, y0, x1, y1] = prompt.box;
    if (spec.boxInput === "points") {
      pts.push(x0 * fx, y0 * fy, x1 * fx, y1 * fy);
      lab.push(2, 3);
    } else boxes = new Float32Array([x0 * fx, y0 * fy, x1 * fx, y1 * fy]);
  }
  if (pts.length === 0) {
    // nur Rahmen als eigener Eingang: Füllpunkt („kein Punkt“)
    pts.push(0, 0);
    lab.push(-1);
  }
  return {
    points: new Float32Array(pts),
    labels: BigInt64Array.from(lab, (v) => BigInt(v)),
    boxes,
  };
}

/**
 * Beste der Logit-Masken [n, maskSize, maskSize] (nach Bewertung) → Wahrscheinlichkeit je Bildpixel (bilinear in
 * Logits, dann Sigmoid). Bei SlimSAM zählt nur der Bildanteil des Maskenraums (ohne Auffüllung).
 */
export function samMask(
  spec: SamModelSpec,
  w: number,
  h: number,
  logits: Float32Array,
  scores: Float32Array,
): ObjectMask & { data: Float32Array; score: number } {
  const M = spec.maskSize;
  let best = 0;
  for (let k = 1; k < scores.length; k++) if ((scores[k] as number) > (scores[best] as number)) best = k;
  const { newW, newH } = inputSize(spec, w, h);
  const vw = (newW * M) / spec.size;
  const vh = (newH * M) / spec.size;
  const base = best * M * M;
  const data = new Float32Array(w * h);
  for (let j = 0; j < h; j++) {
    const y = Math.min(M - 1, Math.max(0, ((j + 0.5) * vh) / h - 0.5));
    const j0 = Math.min(M - 2, Math.floor(y));
    const ty = y - j0;
    for (let i = 0; i < w; i++) {
      const x = Math.min(M - 1, Math.max(0, ((i + 0.5) * vw) / w - 0.5));
      const i0 = Math.min(M - 2, Math.floor(x));
      const tx = x - i0;
      const at = (a: number, b: number) => logits[base + b * M + a] as number;
      const v =
        (1 - ty) * ((1 - tx) * at(i0, j0) + tx * at(i0 + 1, j0)) +
        ty * ((1 - tx) * at(i0, j0 + 1) + tx * at(i0 + 1, j0 + 1));
      data[j * w + i] = 1 / (1 + Math.exp(-v));
    }
  }
  return { data, width: w, height: h, score: scores[best] as number };
}
