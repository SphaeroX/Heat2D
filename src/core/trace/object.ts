// Objektmodus für Fotos (Task_46): Rahmen → Farbmodell Objekt/Umgebung (Oklab-Histogramme, iteriert, nach
// Boykov & Jolly 2001 / Rother et al. 2004 ohne Graphschnitt) → geglättetes Log-Verhältnis als Feld v ∈ [0, 1]
// → vorhandene Iso-Kontur-, Auswahl- und Anpassungsstufen. Saaten „Objekt“/„Hintergrund“ gehen gewichtet in das
// Modell ein und sind harte Vorgaben. Festlegungen: docs/research/Task_46-konturauswahl-fotos.md, Abschnitt 4.

import { oklabChannels, quantile, sobel } from "./color";
import {
  cropImage,
  DEFAULT_SELECTION,
  downscale,
  type Frame,
  framePixels,
  gaussBlur,
  type PreparedTrace,
  type RgbaImage,
  type TraceResult,
  type TraceSelection,
  traceParts,
  traceResult,
  type UV,
  upscale2,
} from "./trace";

export interface ObjectOptions {
  /** Rahmen um das Objekt; null = Bild mit 2 % Einzug */
  frame: Frame | null;
  /** Saaten in Bildanteilen */
  object: readonly UV[];
  background: readonly UV[];
  /** Helligkeit schwächer gewichten (Schatten und Glanz) */
  tolerateLightness: boolean;
  /** Glättung σ der Farbkanäle in Arbeitspixeln */
  blur: number;
  /** Abgrenzung 0…1 (Iso-Wert des Felds, 0,5 = neutral; größer = enger) */
  edge: number;
  minArea: number;
  /** Toleranz der Anpassung in Arbeitspixeln */
  detail: number;
  maxSide: number;
}

export const DEFAULT_OBJECT: ObjectOptions = {
  frame: null,
  object: [],
  background: [],
  tolerateLightness: false,
  blur: 1,
  edge: 0.5,
  minArea: 0.001,
  detail: 1,
  maxSide: 1024,
};

/** Standardauswahl im Objektmodus: größtes Teil, Löcher gefüllt */
export const OBJECT_SELECTION: TraceSelection = { ...DEFAULT_SELECTION, keep: "largest", fillHoles: true };

const INSET = 0.02;
const STRIPE = 0.04;
const BINS = 16;
const ITERATIONS = 4;
const SIGMA_L = 2;
const CLAMP = 3;
const SEED_WEIGHT = 50;
const SEED_MODEL_R = 6;
const SEED_HARD_R = 4;
/** Glättung der Histogramme (Gauß in Klassen, 3 × 3 × 3-Kern): verallgemeinert auf Nachbarfarben, ohne dunkles
 * Scheibenblau mit großem Straßengrau zu verschmelzen (Kasten statt Gauß: Szene C IoU 0,81 statt 0,98) */
const HIST_SIGMA = 0.7;
/** Gradientbetrag (Oklab je Arbeitspixel), ab dem ein Pixel als Mischpixel gilt (stabil 0,04…0,1 an Szenen A–C) */
const EDGE_GRAD = 0.06;
const EPS = 1e-4;
/** Bereich der Farbachsen a, b (Klassen um 0 zentriert; außerhalb in die Randklasse) */
const AB = 0.2;

/** Vorbereitete Farbkanäle (Rahmen samt Umgebungsstreifen, Arbeitsgröße, Glättung) */
export interface ObjectPrep {
  /** Oklab-Kanäle ungeglättet (Farbklassen) */
  L: Float32Array;
  A: Float32Array;
  B: Float32Array;
  /** Farbgradient der geglätteten Kanäle (Mischpixel an Kanten) */
  grad: Float32Array;
  w: number;
  h: number;
  imageWidth: number;
  imageHeight: number;
  ox: number;
  oy: number;
  sx: number;
  sy: number;
  /** Rahmen in Arbeitspixeln (halboffen) */
  inner: { x0: number; y0: number; x1: number; y1: number };
  /** 1 = sichere Umgebungsstichprobe zu Beginn (Streifen außen bzw. innen am Bildrand) */
  stripe: Uint8Array;
}

export function prepareObject(
  img: RgbaImage,
  options: Partial<Pick<ObjectOptions, "frame" | "blur" | "maxSide">> = {},
  /** Task_78: lange Seite des Ausschnitts darunter → Kanäle × 2 hochrechnen (0 = nie) */
  upscaleBelow = 0,
): ObjectPrep {
  const o = { ...DEFAULT_OBJECT, ...options };
  const f = framePixels(img, o.frame ?? [INSET, INSET, 1 - INSET, 1 - INSET]);
  const sw = Math.max(2, Math.round(STRIPE * Math.max(f.x1 - f.x0, f.y1 - f.y0)));
  const e = {
    x0: Math.max(0, f.x0 - sw),
    y0: Math.max(0, f.y0 - sw),
    x1: Math.min(img.width, f.x1 + sw),
    y1: Math.min(img.height, f.y1 + sw),
  };
  const sub = cropImage(img, e);
  const [L0, A0, B0] = oklabChannels(sub);
  const up = Math.max(sub.width, sub.height) < upscaleBelow;
  const toWork = (c: Float32Array) =>
    up ? upscale2(c, sub.width, sub.height) : downscale(c, sub.width, sub.height, o.maxSide);
  const dl = toWork(L0);
  const da = toWork(A0);
  const db = toWork(B0);
  const w = dl.w;
  const h = dl.h;
  const sx = sub.width / w;
  const sy = sub.height / h;
  const inner = {
    x0: Math.round((f.x0 - e.x0) / sx),
    y0: Math.round((f.y0 - e.y0) / sy),
    x1: Math.round((f.x1 - e.x0) / sx),
    y1: Math.round((f.y1 - e.y0) / sy),
  };
  // Umgebungsstichprobe: außerhalb des Rahmens; wo außen zu wenig Platz ist, ein Band innen am Rahmen
  const band = { x: Math.max(1, Math.round(sw / sx)), y: Math.max(1, Math.round(sw / sy)) };
  const room = { l: f.x0 - e.x0, t: f.y0 - e.y0, r: e.x1 - f.x1, b: e.y1 - f.y1 };
  const stripe = new Uint8Array(w * h);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const out = i < inner.x0 || i >= inner.x1 || j < inner.y0 || j >= inner.y1;
      const inBand =
        (room.l < sw / 2 && i < inner.x0 + band.x) ||
        (room.r < sw / 2 && i >= inner.x1 - band.x) ||
        (room.t < sw / 2 && j < inner.y0 + band.y) ||
        (room.b < sw / 2 && j >= inner.y1 - band.y);
      if (out || inBand) stripe[j * w + i] = 1;
    }
  return {
    L: dl.v,
    A: da.v,
    B: db.v,
    grad: sobel(
      [dl, da, db].map((c) => gaussBlur(c.v, w, h, o.blur)),
      w,
      h,
    ),
    w,
    h,
    imageWidth: img.width,
    imageHeight: img.height,
    ox: e.x0,
    oy: e.y0,
    sx,
    sy,
    inner,
    stripe,
  };
}

/** Scheibe um einen Saatpunkt (Bildanteile, Radius in Bildpixeln) → Arbeitspixel-Indizes */
function disc(op: ObjectPrep, p: UV, r: number): number[] {
  const cx = (p[0] * op.imageWidth - op.ox) / op.sx;
  const cy = (p[1] * op.imageHeight - op.oy) / op.sy;
  const rx = r / op.sx;
  const ry = r / op.sy;
  const out: number[] = [];
  for (let j = Math.max(0, Math.floor(cy - ry)); j <= Math.min(op.h - 1, Math.ceil(cy + ry)); j++)
    for (let i = Math.max(0, Math.floor(cx - rx)); i <= Math.min(op.w - 1, Math.ceil(cx + rx)); i++)
      if (((i + 0.5 - cx) / rx) ** 2 + ((j + 0.5 - cy) / ry) ** 2 <= 1) out.push(j * op.w + i);
  return out;
}

/** Histogramm mit Gauß-Gewichten (σ = HIST_SIGMA Klassen) über die 3 × 3 × 3-Nachbarschaft glätten */
function smooth3(hst: Float64Array, nL: number): Float64Array {
  const out = new Float64Array(hst.length);
  const idx = (l: number, a: number, b: number) => (l * BINS + a) * BINS + b;
  for (let l = 0; l < nL; l++)
    for (let a = 0; a < BINS; a++)
      for (let b = 0; b < BINS; b++) {
        let s = 0;
        let n = 0;
        for (let dl = -1; dl <= 1; dl++)
          for (let da = -1; da <= 1; da++)
            for (let db = -1; db <= 1; db++) {
              const L = l + dl;
              const A = a + da;
              const B = b + db;
              if (L < 0 || L >= nL || A < 0 || A >= BINS || B < 0 || B >= BINS) continue;
              const wgt = Math.exp(-(dl * dl + da * da + db * db) / (2 * HIST_SIGMA * HIST_SIGMA));
              s += wgt * (hst[idx(L, A, B)] as number);
              n += wgt;
            }
        out[idx(l, a, b)] = s / n;
      }
  return out;
}

/** Farbklasse je Arbeitspixel (Oklab, L in nL Klassen, a/b in BINS um 0 zentriert) */
export function colorBins(
  op: ObjectPrep,
  tolerateLightness: boolean,
  rect: { x0: number; y0: number; x1: number; y1: number } = { x0: 0, y0: 0, x1: op.w, y1: op.h },
): { bin: Int32Array; nL: number; size: number } {
  const n = op.w * op.h;
  const nL = tolerateLightness ? BINS / 2 : BINS;
  const bin = new Int32Array(n);
  const q = (v: number, lo: number, hi: number, k: number) =>
    Math.min(k - 1, Math.max(0, Math.floor(((v - lo) / (hi - lo)) * k)));
  const qc = (v: number) =>
    Math.min(BINS - 1, Math.max(0, Math.floor((v / (2 * AB)) * BINS + BINS / 2 + 0.5)));
  for (let y = rect.y0; y < rect.y1; y++)
    for (let x = rect.x0; x < rect.x1; x++) {
      const p = y * op.w + x;
      bin[p] = (q(op.L[p] as number, 0, 1, nL) * BINS + qc(op.A[p] as number)) * BINS + qc(op.B[p] as number);
    }
  return { bin, nL, size: nL * BINS * BINS };
}

/** Gradientgrenze für Mischpixel: bei texturreichen Fotos höchstens das obere Viertel ausnehmen */
export function mixedLimit(grad: Float32Array): number {
  return Math.max(EDGE_GRAD, quantile(grad, 0.75));
}

/** Histogramm normieren (in place) und glätten → Wahrscheinlichkeit je Farbklasse */
export function colorModel(hst: Float64Array, nL: number): Float64Array {
  let s = 0;
  for (const v of hst) s += v;
  if (s > 0) for (let k = 0; k < hst.length; k++) hst[k] = (hst[k] as number) / s;
  return smooth3(hst, nL);
}

/** Begrenztes Log-Verhältnis log((pO + ε)/(pU + ε)) ∈ [−CLAMP, CLAMP] je Pixel */
export function logRatio(bin: Int32Array, pO: Float64Array, pU: Float64Array): Float32Array {
  const l = new Float32Array(bin.length);
  for (let p = 0; p < bin.length; p++) {
    const b = bin[p] as number;
    const v = Math.log(((pO[b] as number) + EPS) / ((pU[b] as number) + EPS));
    l[p] = Math.max(-CLAMP, Math.min(CLAMP, v));
  }
  return l;
}

export const LOG_CLAMP = CLAMP;
export const LOG_EPS = EPS;
export const FIELD_SIGMA = SIGMA_L;

/** Entscheidungsfeld v ∈ [0, 1] (hoch = Objekt) als vorbereitetes Bild für die Kontur-Stufe */
export function objectField(
  op: ObjectPrep,
  options: Partial<Pick<ObjectOptions, "object" | "background" | "tolerateLightness">> = {},
): PreparedTrace {
  const o = { ...DEFAULT_OBJECT, ...options };
  const { w, h, inner, stripe } = op;
  const n = w * h;
  const { bin, nL } = colorBins(op, o.tolerateLightness);
  const objModel = o.object.flatMap((p) => disc(op, p, SEED_MODEL_R));
  const bgModel = o.background.flatMap((p) => disc(op, p, SEED_MODEL_R));
  const objHard = o.object.flatMap((p) => disc(op, p, SEED_HARD_R));
  const bgHard = o.background.flatMap((p) => disc(op, p, SEED_HARD_R));
  const inside = (p: number) => {
    const i = p % w;
    const j = (p - i) / w;
    return i >= inner.x0 && i < inner.x1 && j >= inner.y0 && j < inner.y1;
  };
  // Start: im Rahmen Objekt, Streifen Umgebung
  const isObj = new Uint8Array(n);
  for (let p = 0; p < n; p++) isObj[p] = inside(p) && !stripe[p] ? 1 : 0;
  // Mischpixel an Kanten (starker Farbgradient) bleiben aus dem Modell: ℓ ≈ 0, die Kante liegt dann bei halber
  // Abdeckung statt einen halben Pixel weit auf der Seite, der die Mischfarben anfangs zugeschlagen wurden
  const grad = op.grad;
  // bei texturreichen Fotos höchstens das obere Viertel der Gradienten ausnehmen (Modell nicht aushungern)
  const G = mixedLimit(grad);
  const size = nL * BINS * BINS;
  let ls: Float32Array = new Float32Array(n);
  for (let it = 0; it <= ITERATIONS; it++) {
    const hO = new Float64Array(size);
    const hU = new Float64Array(size);
    for (let p = 0; p < n; p++) {
      const b = bin[p] as number;
      if ((grad[p] as number) > G) continue;
      if (stripe[p]) hU[b] = (hU[b] as number) + 1;
      else if (inside(p)) {
        if (isObj[p]) hO[b] = (hO[b] as number) + 1;
        else hU[b] = (hU[b] as number) + 1;
      }
    }
    for (const p of objModel) hO[bin[p] as number] = (hO[bin[p] as number] as number) + SEED_WEIGHT;
    for (const p of bgModel) hU[bin[p] as number] = (hU[bin[p] as number] as number) + SEED_WEIGHT;
    const l = logRatio(bin, colorModel(hO, nL), colorModel(hU, nL));
    for (const p of objHard) l[p] = CLAMP;
    for (const p of bgHard) l[p] = -CLAMP;
    ls = gaussBlur(l, w, h, SIGMA_L);
    if (it < ITERATIONS) for (let p = 0; p < n; p++) isObj[p] = inside(p) && (ls[p] as number) > 0 ? 1 : 0;
  }
  const v: Float32Array<ArrayBuffer> = new Float32Array(n);
  for (let p = 0; p < n; p++) v[p] = inside(p) ? 1 / (1 + Math.exp(-(ls[p] as number))) : 0;
  for (const p of objHard) if (inside(p)) v[p] = 1;
  for (const p of bgHard) v[p] = 0;
  return {
    v,
    w,
    h,
    imageWidth: op.imageWidth,
    imageHeight: op.imageHeight,
    ox: op.ox,
    oy: op.oy,
    sx: op.sx,
    sy: op.sy,
  };
}

/** Gesamtablauf im Objektmodus (Standardauswahl: größtes Teil, Löcher gefüllt) */
export function objectTrace(
  img: RgbaImage,
  options: Partial<ObjectOptions & TraceSelection> = {},
): TraceResult {
  const o = { ...DEFAULT_OBJECT, ...OBJECT_SELECTION, ...options };
  const field = objectField(prepareObject(img, o), o);
  const seeds = [...o.object, ...o.background];
  return traceResult(traceParts(field, { threshold: o.edge, minArea: o.minArea }, seeds), o);
}
