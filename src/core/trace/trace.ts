// Konturerkennung aus Pixelbildern (Task_45): RGBA → Kanal → Arbeitsgröße → Glättung → Schwelle (fest/Otsu) →
// Iso-Konturen (Marching Squares, Teilpixel) → Mindestfläche, Hierarchie → Ecken, Strecken, Kurvenanpassung
// (Schneider, fit.ts) → ImportSource für die Übernahme-Pipeline aus Task_44. Kein DOM, deterministisch.
// Verfahren, Standardwerte und Orakel: docs/research/Task_45-konturerkennung.md.

import { fitCubics } from "../scene/fit";
import type { ImportOutline, ImportSource } from "../scene/import/types";
import { type Cubic, cubicArea } from "../scene/path";
import { hierarchy, type Part, type Poly, pointInPolygon, polyOf, signedArea } from "./geom";
import { smoothContour } from "./smooth";

type Pt = readonly [number, number];

export interface RgbaImage {
  width: number;
  height: number;
  /** RGBA, 8 bit je Kanal, Zeilen von oben */
  data: ArrayLike<number>;
}

export type TraceChannel = "luma" | "alpha" | "color";
/** Punkt in Bildanteilen (u nach rechts, v nach unten, 0…1) */
export type UV = readonly [number, number];
/** Rahmen in Bildanteilen [u0, v0, u1, v1] */
export type Frame = readonly [number, number, number, number];

export interface TraceOptions {
  /** luma: dunkel = Vordergrund; alpha: deckend = Vordergrund; color: weit weg von `color` = Vordergrund */
  channel: TraceChannel;
  /** Bezugsfarbe für channel color (Hintergrund), 0…255 */
  color: readonly [number, number, number];
  /** Schwelle 0…1 auf dem Kanal (hoch = Vordergrund) oder Otsu */
  threshold: number | "otsu";
  invert: boolean;
  /** Gauß-Glättung σ in Arbeitspixeln (0 = aus) */
  blur: number;
  /** Mindestfläche je Kontur als Anteil der Bildfläche */
  minArea: number;
  /** Toleranz der Vereinfachung/Kurvenanpassung in Arbeitspixeln */
  detail: number;
  /** lange Seite der Arbeitsgröße in px */
  maxSide: number;
  /** Ausschnitt (Task_46); null = ganzes Bild */
  frame: Frame | null;
}

/** Auswahl und Aufbereitung des Ergebnisses (Task_46) */
export interface TraceSelection {
  /** nur Teile, die einen der Punkte enthalten (leer = Standardauswahl `keep`) */
  select: readonly UV[];
  keep: "all" | "largest";
  /** Löcher weglassen; Punkte in `holes` kehren das je Loch um */
  fillHoles: boolean;
  holes: readonly UV[];
  /** Knotenobergrenze über alle gewählten Teile (null = aus) */
  maxNodes: number | null;
  /** längste untere Hüllkante waagerecht drehen (0,2° < |α| ≤ 15°) */
  levelGround: boolean;
  /** Konturen glätten (Task_80): Geraden, G1-Kurven, Bögen, Ecken; Toleranz = Detailgrad. false = Vektorisierung aus Task_45 */
  smooth: boolean;
}

export const DEFAULT_SELECTION: TraceSelection = {
  select: [],
  keep: "all",
  fillHoles: false,
  holes: [],
  maxNodes: null,
  levelGround: false,
  smooth: false,
};

export const DEFAULT_TRACE: TraceOptions = {
  channel: "luma",
  color: [255, 255, 255],
  threshold: 0.5,
  invert: false,
  blur: 0.7,
  minArea: 0.001,
  detail: 1,
  maxSide: 1024,
  frame: null,
};

/** Grenzen der Regler (Oberfläche und API) */
export const TRACE_LIMITS = {
  blur: [0, 4],
  detail: [0.25, 8],
  minArea: [0, 0.2],
  maxSide: [64, 4096],
} as const;

export interface TraceResult {
  source: ImportSource;
  /** verwendete Schwelle 0…1 */
  threshold: number;
  /** Arbeitsgröße */
  width: number;
  height: number;
  stats: { parts: number; holes: number; nodes: number };
  /** erkannte Teile (vor der Auswahl), gewählte Teile, Auswahlpunkte ohne Treffer */
  detected: number;
  selected: number;
  unmatched: number;
  /** Drehung für „Boden waagerecht“ in Grad (0 = keine) */
  angle: number;
  /** verwendete Toleranz (Detailgrad bzw. aus der Knotenobergrenze) */
  detail: number;
  /** "maxNodes": Knotenobergrenze auch bei größter Toleranz nicht erreichbar */
  warnings: string[];
}

// ------------------------------------------------------------------ Kanal, Größe, Glättung, Schwelle

/** Kanalwerte v ∈ [0, 1] (hoch = Vordergrund) in voller Bildgröße */
export function channelValues(
  img: RgbaImage,
  o: Pick<TraceOptions, "channel" | "color" | "invert">,
): Float32Array {
  const { width: w, height: h, data } = img;
  const v = new Float32Array(w * h);
  const [cr, cg, cb] = o.color;
  const norm = 255 * Math.sqrt(3);
  for (let p = 0; p < w * h; p++) {
    const r = data[4 * p] as number;
    const g = data[4 * p + 1] as number;
    const b = data[4 * p + 2] as number;
    const a = (data[4 * p + 3] as number) / 255;
    let x: number;
    if (o.channel === "alpha") x = a;
    else {
      // über Weiß zusammengesetzt (sRGB-Werte, BT.709-Luma)
      const R = a * r + (1 - a) * 255;
      const G = a * g + (1 - a) * 255;
      const B = a * b + (1 - a) * 255;
      x =
        o.channel === "luma"
          ? 1 - (0.2126 * R + 0.7152 * G + 0.0722 * B) / 255
          : Math.hypot(R - cr, G - cg, B - cb) / norm;
    }
    v[p] = o.invert ? 1 - x : x;
  }
  return v;
}

/** Gewichte des Flächenmittels für eine Achse: Ausgabepixel k deckt [k·f, (k+1)·f) der Eingabe */
function boxWeights(n: number, m: number): { start: Int32Array; weights: Float64Array[] } {
  const f = n / m;
  const start = new Int32Array(m);
  const weights: Float64Array[] = [];
  for (let k = 0; k < m; k++) {
    const a = k * f;
    const b = (k + 1) * f;
    const i0 = Math.floor(a);
    const i1 = Math.min(n, Math.ceil(b));
    const w = new Float64Array(i1 - i0);
    for (let i = i0; i < i1; i++) w[i - i0] = (Math.min(b, i + 1) - Math.max(a, i)) / f;
    start[k] = i0;
    weights.push(w);
  }
  return { start, weights };
}

/** Verkleinern per Flächenmittel auf lange Seite ≤ maxSide */
export function downscale(
  v: Float32Array,
  w: number,
  h: number,
  maxSide: number,
): { v: Float32Array; w: number; h: number } {
  if (Math.max(w, h) <= maxSide) return { v, w, h };
  const s = maxSide / Math.max(w, h);
  const W = Math.max(1, Math.round(w * s));
  const H = Math.max(1, Math.round(h * s));
  const bx = boxWeights(w, W);
  const by = boxWeights(h, H);
  const tmp = new Float32Array(W * h);
  for (let j = 0; j < h; j++)
    for (let k = 0; k < W; k++) {
      const wk = bx.weights[k] as Float64Array;
      const i0 = bx.start[k] as number;
      let sum = 0;
      for (let q = 0; q < wk.length; q++) sum += (wk[q] as number) * (v[j * w + i0 + q] as number);
      tmp[j * W + k] = sum;
    }
  const out = new Float32Array(W * H);
  for (let k = 0; k < H; k++) {
    const wk = by.weights[k] as Float64Array;
    const j0 = by.start[k] as number;
    for (let i = 0; i < W; i++) {
      let sum = 0;
      for (let q = 0; q < wk.length; q++) sum += (wk[q] as number) * (tmp[(j0 + q) * W + i] as number);
      out[k * W + i] = sum;
    }
  }
  return { v: out, w: W, h: H };
}

/** Kleine Bilder (Task_78): lange Seite unter dieser Größe wird vor Gradient und Kontur × 2 hochgerechnet */
export const UPSCALE_BELOW = 640;

/** Kubischer Faltungskern nach Keys (1981), a = −½ */
function keys(t: number): number {
  const x = Math.abs(t);
  if (x < 1) return 1.5 * x * x * x - 2.5 * x * x + 1;
  if (x < 2) return -0.5 * x * x * x + 2.5 * x * x - 4 * x + 2;
  return 0;
}

/** × 2 bikubisch hochrechnen (Keys, separabel, Rand geklemmt); Pixel i der Ausgabe deckt [i/2, (i + 1)/2) */
export function upscale2(v: Float32Array, w: number, h: number): { v: Float32Array; w: number; h: number } {
  const W = 2 * w;
  const H = 2 * h;
  // Lage der Ausgabe-Pixelmitte im Eingabegitter: (i + ½)/2 − ½ → Gewichte je Ausgabe-Phase (gerade/ungerade)
  const taps = [0, 1].map((ph) => {
    const x = (ph + 0.5) / 2 - 0.5; // −¼ bzw. +¼
    const i0 = Math.floor(x) - 1;
    return { i0, w: [0, 1, 2, 3].map((k) => keys(x - (i0 + k))) };
  });
  const tmp = new Float32Array(W * h);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < W; i++) {
      const t = taps[i & 1] as { i0: number; w: number[] };
      const base = (i >> 1) + t.i0;
      let s = 0;
      for (let k = 0; k < 4; k++)
        s += (t.w[k] as number) * (v[j * w + Math.min(w - 1, Math.max(0, base + k))] as number);
      tmp[j * W + i] = s;
    }
  const out = new Float32Array(W * H);
  for (let j = 0; j < H; j++) {
    const t = taps[j & 1] as { i0: number; w: number[] };
    const base = (j >> 1) + t.i0;
    for (let i = 0; i < W; i++) {
      let s = 0;
      for (let k = 0; k < 4; k++)
        s += (t.w[k] as number) * (tmp[Math.min(h - 1, Math.max(0, base + k)) * W + i] as number);
      out[j * W + i] = s;
    }
  }
  return { v: out, w: W, h: H };
}

/** Separable Gauß-Glättung (Kern bis 3σ, Rand geklemmt) */
export function gaussBlur(v: Float32Array, w: number, h: number, sigma: number): Float32Array {
  if (!(sigma > 0)) return v.slice();
  const r = Math.max(1, Math.ceil(3 * sigma));
  const k = new Float64Array(2 * r + 1);
  let sum = 0;
  for (let i = -r; i <= r; i++) sum += k[i + r] = Math.exp(-(i * i) / (2 * sigma * sigma));
  for (let i = 0; i < k.length; i++) k[i] = (k[i] as number) / sum;
  const tmp = new Float32Array(w * h);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      let s = 0;
      for (let q = -r; q <= r; q++) {
        const x = Math.min(w - 1, Math.max(0, i + q));
        s += (k[q + r] as number) * (v[j * w + x] as number);
      }
      tmp[j * w + i] = s;
    }
  const out = new Float32Array(w * h);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      let s = 0;
      for (let q = -r; q <= r; q++) {
        const y = Math.min(h - 1, Math.max(0, j + q));
        s += (k[q + r] as number) * (tmp[y * w + i] as number);
      }
      out[j * w + i] = s;
    }
  return out;
}

/**
 * Schwelle nach Otsu (1979): 256 Klassen, maximale Zwischenklassenvarianz; bei einem Plateau (gleich gute
 * Schwellen) die Mitte. Rückgabe als Klassengrenze in (0, 1).
 */
export function otsu(v: ArrayLike<number>): number {
  const hist = new Float64Array(256);
  for (let p = 0; p < v.length; p++) {
    const k = Math.min(255, Math.max(0, Math.floor((v[p] as number) * 256)));
    hist[k] = (hist[k] as number) + 1;
  }
  const total = v.length;
  let muT = 0;
  for (let k = 0; k < 256; k++) muT += k * (hist[k] as number);
  muT /= total;
  let w0 = 0;
  let mu = 0;
  let best = -1;
  let a = -1;
  let b = -1;
  for (let k = 0; k < 255; k++) {
    w0 += (hist[k] as number) / total;
    mu += (k * (hist[k] as number)) / total;
    if (w0 <= 0 || w0 >= 1) continue;
    const s = (muT * w0 - mu) ** 2 / (w0 * (1 - w0));
    if (s > best * (1 + 1e-12)) {
      best = s;
      a = b = k;
    } else if (s >= best * (1 - 1e-12) && b === k - 1) b = k;
  }
  if (a < 0) return 0.5;
  return ((a + b) / 2 + 1) / 256;
}

// ------------------------------------------------------------------ Iso-Konturen

/**
 * Iso-Konturen v = t (Marching Squares, lineare Interpolation, Sattel nach dem Zellmittel) in Pixelkoordinaten
 * (Pixel i deckt [i, i + 1), Stützstelle in der Mitte). Ein Hintergrundrand (v = 0) schließt alle Konturen.
 * Rückgabe: geschlossene Polygone als [x0, y0, x1, y1, …].
 */
export function isoContours(v: Float32Array, w: number, h: number, t: number): Float64Array[] {
  const PW = w + 2;
  const PH = h + 2;
  const val = (I: number, J: number) =>
    I <= 0 || J <= 0 || I > w || J > h ? 0 : (v[(J - 1) * w + (I - 1)] as number);
  const inside = (I: number, J: number) => val(I, J) > t;
  const next = new Int32Array(2 * PW * PH).fill(-1);
  const hId = (I: number, J: number) => 2 * (J * PW + I);
  const vId = (I: number, J: number) => 2 * (J * PW + I) + 1;
  const ex: number[] = [];
  for (let J = 0; J < PH - 1; J++)
    for (let I = 0; I < PW - 1; I++) {
      const ia = inside(I, J);
      const ib = inside(I + 1, J);
      const ic = inside(I + 1, J + 1);
      const id = inside(I, J + 1);
      if (ia === ib && ib === ic && ic === id) continue;
      // Kanten im Uhrzeigersinn (Bild, y nach unten): oben a→b, rechts b→c, unten c→d, links d→a
      const edges = [hId(I, J), vId(I + 1, J), hId(I, J + 1), vId(I, J)];
      const from = [ia, ib, ic, id];
      ex.length = 0; // abwechselnd: Kanten-ID, 1 = Austritt / 0 = Eintritt
      for (let e = 0; e < 4; e++) {
        const p = from[e] as boolean;
        const q = from[(e + 1) % 4] as boolean;
        if (p !== q) ex.push(edges[e] as number, p ? 1 : 0);
      }
      if (ex.length === 4) {
        const [e0, t0, e1] = ex as [number, number, number, number];
        if (t0 === 1) next[e0] = e1;
        else next[e1] = e0;
        continue;
      }
      // Sattel: Mittel > t → Vordergrund verbunden (Austritt → nächster Eintritt im Uhrzeigersinn)
      const center = (val(I, J) + val(I + 1, J) + val(I + 1, J + 1) + val(I, J + 1)) / 4 > t;
      for (let k = 0; k < 4; k++) {
        if (ex[2 * k + 1] !== 1) continue;
        const partner = center ? (k + 1) % 4 : (k + 3) % 4;
        next[ex[2 * k] as number] = ex[2 * partner] as number;
      }
    }
  // Lage eines Kreuzungspunkts aus der Kanten-ID
  const pos = (e: number, out: number[]) => {
    const cell = e >> 1;
    const I = cell % PW;
    const J = (cell - I) / PW;
    const vertical = (e & 1) === 1;
    const I2 = vertical ? I : I + 1;
    const J2 = vertical ? J + 1 : J;
    const a = val(I, J);
    const b = val(I2, J2);
    const s = b === a ? 0.5 : (t - a) / (b - a);
    out.push(I - 0.5 + s * (I2 - I), J - 0.5 + s * (J2 - J));
  };
  const out: Float64Array[] = [];
  const seen = new Uint8Array(next.length);
  const pts: number[] = [];
  for (let e0 = 0; e0 < next.length; e0++) {
    if (next[e0] === -1 || seen[e0]) continue;
    pts.length = 0;
    let e = e0;
    while (!seen[e] && e !== -1) {
      seen[e] = 1;
      const n0 = pts.length;
      pos(e, pts);
      // doppelte Punkte (Kreuzung genau auf einer Stützstelle) weglassen
      if (n0 >= 2 && pts[n0] === pts[n0 - 2] && pts[n0 + 1] === pts[n0 - 1]) pts.length = n0;
      e = next[e] as number;
    }
    if (pts.length >= 6) out.push(Float64Array.from(pts));
  }
  return out;
}

// ------------------------------------------------------------------ Hierarchie

// ------------------------------------------------------------------ Vektorisieren

const CORNER_ANGLE = (55 * Math.PI) / 180;

function lineCubic(a: Pt, b: Pt): Cubic {
  return [a[0], a[1], a[0], a[1], b[0], b[1], b[0], b[1]];
}

function chordDistance(pts: readonly Pt[], a: Pt, b: Pt): number {
  const ex = b[0] - a[0];
  const ey = b[1] - a[1];
  const l = Math.hypot(ex, ey);
  let max = 0;
  for (const p of pts) {
    const d =
      l > 0 ? Math.abs((p[0] - a[0]) * ey - (p[1] - a[1]) * ex) / l : Math.hypot(p[0] - a[0], p[1] - a[1]);
    if (d > max) max = d;
  }
  return max;
}

/** Ausgleichsgerade (Schwerpunkt, Richtung) durch Punkte */
function fitLine(pts: readonly Pt[]): { c: Pt; d: Pt } | null {
  if (pts.length < 2) return null;
  let mx = 0;
  let my = 0;
  for (const p of pts) {
    mx += p[0];
    my += p[1];
  }
  mx /= pts.length;
  my /= pts.length;
  let sxx = 0;
  let sxy = 0;
  let syy = 0;
  for (const p of pts) {
    const dx = p[0] - mx;
    const dy = p[1] - my;
    sxx += dx * dx;
    sxy += dx * dy;
    syy += dy * dy;
  }
  const th = 0.5 * Math.atan2(2 * sxy, sxx - syy);
  return { c: [mx, my], d: [Math.cos(th), Math.sin(th)] };
}

function intersect(l1: { c: Pt; d: Pt }, l2: { c: Pt; d: Pt }): Pt | null {
  const det = l1.d[0] * l2.d[1] - l1.d[1] * l2.d[0];
  if (Math.abs(det) < 1e-9) return null;
  const s = ((l2.c[0] - l1.c[0]) * l2.d[1] - (l2.c[1] - l1.c[1]) * l2.d[0]) / det;
  return [l1.c[0] + s * l1.d[0], l1.c[1] + s * l1.d[1]];
}

/** Abschnitt i → j (einschließlich, zyklisch) */
function section(pts: readonly Pt[], i: number, j: number): Pt[] {
  const n = pts.length;
  const out: Pt[] = [];
  for (let k = i; ; k = (k + 1) % n) {
    out.push(pts[k] as Pt);
    if (k === j) break;
  }
  return out;
}

/** Ecken: Richtungsänderung über die Bogenlänge `span` vor und hinter einem Punkt, lokale Maxima */
function corners(pts: readonly Pt[], span: number): number[] {
  const n = pts.length;
  const cum = new Float64Array(n + 1);
  for (let k = 0; k < n; k++) {
    const a = pts[k] as Pt;
    const b = pts[(k + 1) % n] as Pt;
    cum[k + 1] = (cum[k] as number) + Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  const L = cum[n] as number;
  if (L < 4 * span) return [];
  const angle = new Float64Array(n);
  for (let k = 0; k < n; k++) {
    let f = k;
    let df = 0;
    while (df < span) {
      const g = (f + 1) % n;
      df += Math.hypot((pts[g] as Pt)[0] - (pts[f] as Pt)[0], (pts[g] as Pt)[1] - (pts[f] as Pt)[1]);
      f = g;
    }
    let b = k;
    let db = 0;
    while (db < span) {
      const g = (b - 1 + n) % n;
      db += Math.hypot((pts[g] as Pt)[0] - (pts[b] as Pt)[0], (pts[g] as Pt)[1] - (pts[b] as Pt)[1]);
      b = g;
    }
    const p = pts[k] as Pt;
    const d1x = p[0] - (pts[b] as Pt)[0];
    const d1y = p[1] - (pts[b] as Pt)[1];
    const d2x = (pts[f] as Pt)[0] - p[0];
    const d2y = (pts[f] as Pt)[1] - p[1];
    const c = (d1x * d2x + d1y * d2y) / (Math.hypot(d1x, d1y) * Math.hypot(d2x, d2y) || 1);
    angle[k] = Math.acos(Math.max(-1, Math.min(1, c)));
  }
  const out: number[] = [];
  for (let k = 0; k < n; k++) {
    const a = angle[k] as number;
    if (a < CORNER_ANGLE) continue;
    // lokales Maximum im Fenster ±span (bei Gleichstand der erste in Laufrichtung, auch über den Indexumbruch)
    let ok = true;
    for (const dir of [1, -1]) {
      let m = k;
      let d = 0;
      while (ok) {
        const g = (m + dir + n) % n;
        d += Math.hypot((pts[g] as Pt)[0] - (pts[m] as Pt)[0], (pts[g] as Pt)[1] - (pts[m] as Pt)[1]);
        m = g;
        if (d > span || m === k) break;
        const am = angle[m] as number;
        if (am > a || (am === a && dir === -1)) ok = false;
      }
    }
    if (ok) out.push(k);
  }
  return out;
}

function cubicsArea(cs: readonly Cubic[]): number {
  let a = 0;
  for (const c of cs) a += cubicArea(c);
  return Math.abs(a);
}

/** Geschlossenes Polygon → Kubiken (Strecken zwischen Ecken, sonst Schneider), Fläche gesichert */
export function vectorizeContour(c: Float64Array, tol: number): Cubic[] {
  const pts: Pt[] = [];
  for (let k = 0; k < c.length; k += 2) pts.push([c[k] as number, c[k + 1] as number]);
  const target = Math.abs(signedArea(c));
  let t = tol;
  let best: Cubic[] = [];
  for (let attempt = 0; attempt < 4; attempt++) {
    best = fitContour(pts, t);
    if (Math.abs(cubicsArea(best) - target) <= Math.max(0.005 * target, 0.5)) break;
    t /= 2;
  }
  return best;
}

/**
 * Geschlossenes Polygon → geglättete Kubiken (Task_80, `smoothContour`). Flächensicherung: weicht die Fläche um mehr
 * als ½·tol·Umfang + ½ px² ab, gilt die Vektorisierung aus Task_45 (`vectorizeContour`).
 */
export function smoothVectorize(c: Float64Array, tol: number): Cubic[] {
  const r = smoothContour(c, { tolerance: tol });
  const target = Math.abs(signedArea(c));
  let perim = 0;
  for (let k = 0; k < c.length; k += 2) {
    const j = (k + 2) % c.length;
    perim += Math.hypot((c[j] as number) - (c[k] as number), (c[j + 1] as number) - (c[k + 1] as number));
  }
  if (r.cubics.length < 2 || Math.abs(cubicsArea(r.cubics) - target) > 0.5 * tol * perim + 0.5)
    return vectorizeContour(c, tol);
  return r.cubics;
}

function fitContour(pts: readonly Pt[], tol: number): Cubic[] {
  const n = pts.length;
  const span = Math.max(2, 2 * tol);
  const cs = corners(pts, span);
  if (cs.length === 0) {
    // ohne Ecke: geschlossene Anpassung ab dem Punkt mit kleinstem (y, x)
    let s = 0;
    for (let k = 1; k < n; k++) {
      const p = pts[k] as Pt;
      const q = pts[s] as Pt;
      if (p[1] < q[1] || (p[1] === q[1] && p[0] < q[0])) s = k;
    }
    const ring = section(pts, s, (s - 1 + n) % n);
    ring.push(pts[s] as Pt);
    return fitCubics(ring, tol, { closed: true });
  }
  const m = cs.length;
  // eine einzige Ecke: der Abschnitt ist der ganze Umlauf (zurück zur Ecke), nicht nur der Eckpunkt
  const secs = cs.map((i, k) =>
    m === 1
      ? [...section(pts, i, (i - 1 + n) % n), pts[i] as Pt]
      : section(pts, i, cs[(k + 1) % m] as number),
  );
  const straight = secs.map((s) => chordDistance(s, s[0] as Pt, s[s.length - 1] as Pt) <= tol);
  // Eckrekonstruktion: zwei angrenzende Strecken → Schnittpunkt der Ausgleichsgeraden (≤ 2 px entfernt)
  const corner: Pt[] = cs.map((i) => pts[i] as Pt);
  const inner = (s: Pt[]) => {
    const cum: number[] = [0];
    for (let k = 1; k < s.length; k++)
      cum.push(
        (cum[k - 1] as number) +
          Math.hypot((s[k] as Pt)[0] - (s[k - 1] as Pt)[0], (s[k] as Pt)[1] - (s[k - 1] as Pt)[1]),
      );
    const L = cum[cum.length - 1] as number;
    return s.filter((_, k) => (cum[k] as number) >= 1.5 && L - (cum[k] as number) >= 1.5);
  };
  for (let k = 0; k < m; k++) {
    const before = (k - 1 + m) % m;
    if (!straight[k] || !straight[before] || m < 2) continue;
    const l1 = fitLine(inner(secs[before] as Pt[]));
    const l2 = fitLine(inner(secs[k] as Pt[]));
    if (!l1 || !l2) continue;
    const x = intersect(l1, l2);
    const p = corner[k] as Pt;
    if (x && Math.hypot(x[0] - p[0], x[1] - p[1]) <= 2) corner[k] = x;
  }
  const out: Cubic[] = [];
  for (let k = 0; k < m; k++) {
    const a = corner[k] as Pt;
    const b = corner[(k + 1) % m] as Pt;
    if (straight[k]) {
      if (a[0] !== b[0] || a[1] !== b[1]) out.push(lineCubic(a, b));
      continue;
    }
    const s = (secs[k] as Pt[]).slice();
    s[0] = a;
    s[s.length - 1] = b;
    out.push(...fitCubics(s, tol));
  }
  return out;
}

// ------------------------------------------------------------------ Gesamtablauf (Stufen: Bild → Teile → Ergebnis)

/** Vorbereitetes Bild: Ausschnitt, Kanal, Arbeitsgröße und Glättung (teuer; für Regler zwischenspeichern).
 * Arbeitspixel (x, y) → Bildpixel (ox + x·sx, oy + y·sy). */
export interface PreparedTrace {
  v: Float32Array;
  w: number;
  h: number;
  imageWidth: number;
  imageHeight: number;
  ox: number;
  oy: number;
  sx: number;
  sy: number;
}

/** Pixelrechteck eines Rahmens in Bildanteilen (ganze Pixel, mindestens 2 × 2) */
export function framePixels(img: { width: number; height: number }, frame: Frame | null | undefined) {
  if (!frame) return { x0: 0, y0: 0, x1: img.width, y1: img.height };
  const snap = (u: number, n: number, up: boolean) => {
    const x = Math.min(1, Math.max(0, u)) * n;
    const r = Math.round(x);
    if (Math.abs(x - r) < 1e-6) return r;
    return up ? Math.ceil(x) : Math.floor(x);
  };
  let x0 = snap(Math.min(frame[0], frame[2]), img.width, false);
  let y0 = snap(Math.min(frame[1], frame[3]), img.height, false);
  let x1 = snap(Math.max(frame[0], frame[2]), img.width, true);
  let y1 = snap(Math.max(frame[1], frame[3]), img.height, true);
  if (x1 - x0 < 2)
    [x0, x1] = [Math.max(0, Math.min(x0, img.width - 2)), Math.max(0, Math.min(x0, img.width - 2)) + 2];
  if (y1 - y0 < 2)
    [y0, y1] = [Math.max(0, Math.min(y0, img.height - 2)), Math.max(0, Math.min(y0, img.height - 2)) + 2];
  return { x0, y0, x1, y1 };
}

/** Ausschnitt als eigenes Bild (Kopie) */
export function cropImage(img: RgbaImage, r: { x0: number; y0: number; x1: number; y1: number }): RgbaImage {
  if (r.x0 === 0 && r.y0 === 0 && r.x1 === img.width && r.y1 === img.height) return img;
  const w = r.x1 - r.x0;
  const h = r.y1 - r.y0;
  const data = new Uint8ClampedArray(w * h * 4);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w * 4; i++)
      data[j * w * 4 + i] = img.data[((j + r.y0) * img.width + r.x0) * 4 + i] as number;
  return { width: w, height: h, data };
}

export function prepareTrace(
  img: RgbaImage,
  options: Partial<Pick<TraceOptions, "channel" | "color" | "invert" | "blur" | "maxSide" | "frame">> = {},
): PreparedTrace {
  const o = { ...DEFAULT_TRACE, ...options };
  const r = framePixels(img, o.frame);
  const sub = cropImage(img, r);
  const work = downscale(channelValues(sub, o), sub.width, sub.height, o.maxSide);
  return {
    v: gaussBlur(work.v, work.w, work.h, o.blur),
    w: work.w,
    h: work.h,
    imageWidth: img.width,
    imageHeight: img.height,
    ox: r.x0,
    oy: r.y0,
    sx: sub.width / work.w,
    sy: sub.height / work.h,
  };
}

/** Stufe 3: Iso-Konturen, Mindestfläche, Hierarchie (Teile mit Löchern, Arbeitspixel) */
export interface TraceParts {
  prep: PreparedTrace;
  parts: Part[];
  threshold: number;
}

export function traceParts(
  prep: PreparedTrace,
  options: Partial<Pick<TraceOptions, "threshold" | "minArea">> = {},
  /** Haltepunkte (Bildanteile): Konturen, die einen enthalten, fallen nicht unter die Mindestfläche (Saaten) */
  keep: readonly UV[] = [],
): TraceParts {
  const o = { ...DEFAULT_TRACE, ...options };
  const raw = o.threshold === "otsu" ? otsu(prep.v) : o.threshold;
  const t = Math.min(1 - 1e-6, Math.max(1e-6, raw));
  const pts = keep.map((p) => toWork(prep, p));
  return {
    prep,
    parts: partsOf(isoContours(prep.v, prep.w, prep.h, t), o.minArea * prep.w * prep.h, pts),
    threshold: t,
  };
}

/** Geschlossene Polygone (Arbeitspixel) → Teile mit Löchern ab Mindestfläche (oder mit Haltepunkt) */
export function partsOf(
  polys: Float64Array[],
  minPx: number,
  keep: readonly [number, number][] = [],
): Part[] {
  return hierarchy(
    polys
      .map(polyOf)
      .filter((p) => p.area >= Math.max(minPx, 0.5) || keep.some(([x, y]) => pointInPolygon(p.c, x, y))),
  );
}

export function traceImage(
  img: RgbaImage,
  options: Partial<TraceOptions & TraceSelection> = {},
): TraceResult {
  return tracePrepared(prepareTrace(img, options), options);
}

/** Schwelle, Konturen, Hierarchie, Auswahl und Anpassung auf einem vorbereiteten Bild */
export function tracePrepared(
  prep: PreparedTrace,
  options: Partial<TraceOptions & TraceSelection> = {},
): TraceResult {
  return traceResult(traceParts(prep, options), options);
}

/** Bildanteile (u nach rechts, v nach unten) → Arbeitspixel */
export function toWork(prep: PreparedTrace, p: UV): [number, number] {
  return [(p[0] * prep.imageWidth - prep.ox) / prep.sx, (p[1] * prep.imageHeight - prep.oy) / prep.sy];
}

const GROUND_MAX = 15;
const GROUND_MIN = 0.2;

/** Stufe 4: Auswahl, Löcher, Vektorisieren (Detail bzw. Knotenobergrenze), Boden waagerecht */
export function traceResult(
  tp: TraceParts,
  options: Partial<Pick<TraceOptions, "detail"> & TraceSelection> = {},
): TraceResult {
  const o = { ...DEFAULT_TRACE, ...DEFAULT_SELECTION, ...options };
  const { prep, parts } = tp;
  const sel = resolveSelection(tp, o);
  const warnings: string[] = [];
  const build = (tol: number) => {
    let nodes = 0;
    let holes = 0;
    const outlines: ImportOutline[] = [];
    for (const k of sel.parts) {
      const p = parts[k] as Part;
      const open = p.holes.filter((_, h) => !sel.filled.has(`${k}:${h}`));
      const contours = [p.outer, ...open].map((q) => {
        const cubics = (o.smooth ? smoothVectorize(q.c, tol) : vectorizeContour(q.c, tol)).map(
          (c) => c.map((v, e) => (e % 2 ? prep.oy + v * prep.sy : prep.ox + v * prep.sx)) as unknown as Cubic,
        );
        nodes += cubics.length;
        return { cubics, closed: true };
      });
      holes += open.length;
      outlines.push({ contours, fillRule: "evenodd", fill: true, group: "trace", name: `Umriss ${k + 1}` });
    }
    return { outlines, nodes, holes };
  };
  let tol = o.detail;
  let out = build(tol);
  if (o.maxNodes !== null && out.nodes > o.maxNodes) {
    const top: number = TRACE_LIMITS.detail[1];
    const atTop = build(top);
    if (atTop.nodes > o.maxNodes) {
      tol = top;
      out = atTop;
      warnings.push("maxNodes");
    } else {
      let lo = tol;
      let hi = top;
      let best = atTop;
      for (let i = 0; i < 6; i++) {
        const mid = (lo + hi) / 2;
        const r = build(mid);
        if (r.nodes <= o.maxNodes) {
          hi = mid;
          best = r;
        } else lo = mid;
      }
      tol = hi;
      out = best;
    }
  }
  let angle = 0;
  if (o.levelGround) {
    const g = groundAngle(
      sel.parts.map((k) => (parts[k] as Part).outer.c),
      prep,
    );
    if (g && Math.abs(g.angle) > GROUND_MIN && Math.abs(g.angle) <= GROUND_MAX) {
      angle = g.angle;
      const a = (-angle * Math.PI) / 180;
      const c = Math.cos(a);
      const s = Math.sin(a);
      const [mx, my] = g.mid;
      for (const ol of out.outlines)
        for (const ct of ol.contours)
          ct.cubics = ct.cubics.map((q) => {
            const r = q.slice() as unknown as number[];
            for (let e = 0; e < 8; e += 2) {
              const dx = (q[e] as number) - mx;
              const dy = (q[e + 1] as number) - my;
              r[e] = mx + c * dx - s * dy;
              r[e + 1] = my + s * dx + c * dy;
            }
            return r as unknown as Cubic;
          });
    }
  }
  return {
    source: {
      outlines: out.outlines,
      yDown: true,
      unit: null,
      ignored: [],
      viewport: { x: 0, y: 0, width: prep.imageWidth, height: prep.imageHeight },
    },
    threshold: tp.threshold,
    width: prep.w,
    height: prep.h,
    stats: { parts: out.outlines.length, holes: out.holes, nodes: out.nodes },
    detected: parts.length,
    selected: sel.parts.length,
    unmatched: sel.unmatched,
    angle,
    detail: tol,
    warnings,
  };
}

/** Gewählte Teile (Indizes) und gefüllte Löcher („k:h“) aus Auswahl- und Lochpunkten */
export function resolveSelection(
  tp: TraceParts,
  o: Pick<TraceSelection, "select" | "keep" | "fillHoles" | "holes">,
): { parts: number[]; filled: Set<string>; unmatched: number } {
  const { parts, prep } = tp;
  let chosen: Set<number>;
  let unmatched = 0;
  if (o.select.length > 0) {
    chosen = new Set();
    for (const p of o.select) {
      const k = containingPart(parts, toWork(prep, p));
      if (k < 0) unmatched++;
      else chosen.add(k);
    }
  } else if (o.keep === "largest" && parts.length > 0) {
    let best = 0;
    parts.forEach((p, k) => {
      if (p.outer.area > (parts[best] as Part).outer.area) best = k;
    });
    chosen = new Set([best]);
  } else chosen = new Set(parts.map((_, k) => k));
  const filled = new Set<string>();
  const holePts = o.holes.map((p) => toWork(prep, p));
  for (const k of chosen)
    (parts[k] as Part).holes.forEach((h, m) => {
      const hit = holePts.some(([x, y]) => pointInPolygon(h.c, x, y));
      if (o.fillHoles !== hit) filled.add(`${k}:${m}`);
    });
  // Inseln in einem gefüllten Loch eines gewählten Teils entfallen
  const sorted = [...chosen]
    .sort((a, b) => a - b)
    .filter((k) => {
      const q = (parts[k] as Part).outer.c;
      for (const f of filled) {
        const [pk, h] = f.split(":").map(Number) as [number, number];
        if (pk === k) continue;
        if (pointInPolygon(((parts[pk] as Part).holes[h] as Poly).c, q[0] as number, q[1] as number))
          return false;
      }
      return true;
    });
  return { parts: sorted, filled, unmatched };
}

/** Teil, dessen Rand den Punkt am engsten enthält (−1: keins) */
export function containingPart(parts: readonly Part[], [x, y]: readonly [number, number]): number {
  let best = -1;
  parts.forEach((p, k) => {
    const b = p.outer.box;
    if (x < b[0] || x > b[2] || y < b[1] || y > b[3] || !pointInPolygon(p.outer.c, x, y)) return;
    if (best < 0 || p.outer.area < (parts[best] as Part).outer.area) best = k;
  });
  return best;
}

/** Konvexe Hülle (Andrew) der Randpunkte in Bildpixeln → längste untere Kante: Winkel (Grad) und Mitte */
export function groundAngle(
  outers: readonly Float64Array[],
  prep: Pick<PreparedTrace, "ox" | "oy" | "sx" | "sy">,
): { angle: number; mid: [number, number] } | null {
  const pts: [number, number][] = [];
  for (const c of outers)
    for (let k = 0; k < c.length; k += 2)
      pts.push([prep.ox + (c[k] as number) * prep.sx, prep.oy + (c[k + 1] as number) * prep.sy]);
  if (pts.length < 3) return null;
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: [number, number], a: [number, number], b: [number, number]) =>
    (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: [number, number][] = [];
  for (const p of pts) {
    while (
      lower.length >= 2 &&
      cross(lower[lower.length - 2] as [number, number], lower[lower.length - 1] as [number, number], p) <= 0
    )
      lower.pop();
    lower.push(p);
  }
  const upper: [number, number][] = [];
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i] as [number, number];
    while (
      upper.length >= 2 &&
      cross(upper[upper.length - 2] as [number, number], upper[upper.length - 1] as [number, number], p) <= 0
    )
      upper.pop();
    upper.push(p);
  }
  const hull = lower.slice(0, -1).concat(upper.slice(0, -1));
  let cx = 0;
  let cy = 0;
  for (const [x, y] of hull) {
    cx += x;
    cy += y;
  }
  cx /= hull.length;
  cy /= hull.length;
  let best: { len: number; a: [number, number]; b: [number, number] } | null = null;
  const cosMax = Math.cos((20 * Math.PI) / 180);
  for (let k = 0; k < hull.length; k++) {
    const a = hull[k] as [number, number];
    const b = hull[(k + 1) % hull.length] as [number, number];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy);
    if (len === 0) continue;
    let nx = dy / len;
    let ny = -dx / len;
    if (nx * ((a[0] + b[0]) / 2 - cx) + ny * ((a[1] + b[1]) / 2 - cy) < 0) {
      nx = -nx;
      ny = -ny;
    }
    // Bild-y zeigt nach unten: „unten“ = (0, 1)
    if (ny < cosMax) continue;
    if (!best || len > best.len) best = { len, a, b };
  }
  if (!best) return null;
  const [a, b] = best.a[0] <= best.b[0] ? [best.a, best.b] : [best.b, best.a];
  return {
    angle: (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI,
    mid: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2],
  };
}
