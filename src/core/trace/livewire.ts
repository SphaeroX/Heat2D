// Nachfahren (Task_46): Intelligent Scissors nach Mortensen & Barrett (SIGGRAPH 1995). Bild als Graph mit
// 8 Nachbarn, Knotenkosten aus dem Oklab-Farbgradienten (1 … 32), Schritt 5·c gerade / 7·c diagonal; kürzeste Wege
// vom Anker per Dial-Warteschlange (Dial 1969), in Scheiben ausbreitbar. Pixelweg → zyklisch geglättet → vorhandene
// Hierarchie-, Auswahl- und Anpassungsstufen. Festlegungen: docs/research/Task_46-konturauswahl-fotos.md, Abschn. 6.

import { oklabChannels, quantile, sobel } from "./color";
import {
  cropImage,
  DEFAULT_SELECTION,
  downscale,
  type Frame,
  framePixels,
  gaussBlur,
  type PreparedTrace,
  partsOf,
  type RgbaImage,
  type TraceResult,
  type TraceSelection,
  toWork,
  traceResult,
  type UV,
} from "./trace";

/** Größte Knotenkosten (Fläche ohne Kante); Schritt diagonal kostet höchstens 7 · MAX_COST */
const MAX_COST = 32;
/** Kleinste Knotenkosten (stärkste Kante). Verhältnis 4 : 1 statt 32 : 1 – sonst nimmt der Weg lieber einen mehr als
 * doppelt so langen Umweg über eine starke innere Kante (Reifen/Lack) als die schwächere Außenkante (Reifen/Schatten) */
const MIN_COST = 8;
/** Stauchung des Gradienten (√): schwache, echte Kanten werden deutlich billiger als Flächen */
const GAMMA = 0.5;
const RING = 7 * MAX_COST + 1;
const UNREACHED = 0x7fffffff;
/** Umkreis (Bildpixel), in dem ein Anker auf das Gradientenmaximum schnappt (Touch: 8) */
export const SNAP_RADIUS = 4;

/** Knotenkosten c = 8 + round(24 · (1 − min(1, G / G₉₈)^0,5)) ∈ {8 … 32} */
export function edgeCost(grad: Float32Array): Uint8Array {
  const g98 = quantile(grad, 0.98);
  const out = new Uint8Array(grad.length);
  for (let p = 0; p < grad.length; p++) {
    const g = (g98 > 0 ? Math.min(1, (grad[p] as number) / g98) : 0) ** GAMMA;
    out[p] = MIN_COST + Math.round((MAX_COST - MIN_COST) * (1 - g));
  }
  return out;
}

/** Blockgröße (Arbeitspixel) des lokalen Gradientenmaßes in `localEdgeCost` */
const LOCAL_BLOCK = 16;
/** Kante gilt lokal als voll, wenn G ≥ LOCAL_K · lokales Rauschmaß (unteres Quartil im Block) */
const LOCAL_K = 4;
/** Untergrenze des lokalen Maßes relativ zu G₉₈ (sonst wird Rauschen in glatten Flächen zur Kante) */
const LOCAL_FLOOR = 0.02;

/**
 * Knotenkosten mit lokaler Normierung (Task_78): g = max(G / G₉₈, G / (K · σ)), σ = unteres Quartil des Gradienten im Block (Rauschen
 * der glatten Anteile, unempfindlich gegen Kanten im Block)
 * um das Pixel (bilinear zwischen Blockmitten), mindestens LOCAL_FLOOR · G₉₈. Eine schwache, aber im Umfeld klar
 * herausragende Kante (Weiß vor Weiß am Dach) wird so billig wie eine starke; Kosten wie `edgeCost` in {8 … 32}.
 */
export function localEdgeCost(grad: Float32Array, w: number, h: number): Uint8Array {
  const g98 = quantile(grad, 0.98);
  const out = new Uint8Array(grad.length);
  if (!(g98 > 0)) return out.fill(MAX_COST);
  const bw = Math.ceil(w / LOCAL_BLOCK);
  const bh = Math.ceil(h / LOCAL_BLOCK);
  const med = new Float32Array(bw * bh);
  const buf: number[] = [];
  for (let bj = 0; bj < bh; bj++)
    for (let bi = 0; bi < bw; bi++) {
      buf.length = 0;
      for (let j = bj * LOCAL_BLOCK; j < Math.min(h, (bj + 1) * LOCAL_BLOCK); j++)
        for (let i = bi * LOCAL_BLOCK; i < Math.min(w, (bi + 1) * LOCAL_BLOCK); i++)
          buf.push(grad[j * w + i] as number);
      buf.sort((a, b) => a - b);
      med[bj * bw + bi] = Math.max(LOCAL_FLOOR * g98, (buf[buf.length >> 2] as number) ?? 0);
    }
  for (let j = 0; j < h; j++) {
    const fy = Math.min(bh - 1, Math.max(0, (j + 0.5) / LOCAL_BLOCK - 0.5));
    const j0 = Math.min(bh - 1, Math.floor(fy));
    const j1 = Math.min(bh - 1, j0 + 1);
    const ty = fy - j0;
    for (let i = 0; i < w; i++) {
      const fx = Math.min(bw - 1, Math.max(0, (i + 0.5) / LOCAL_BLOCK - 0.5));
      const i0 = Math.min(bw - 1, Math.floor(fx));
      const i1 = Math.min(bw - 1, i0 + 1);
      const tx = fx - i0;
      const sigma =
        (1 - ty) * ((1 - tx) * (med[j0 * bw + i0] as number) + tx * (med[j0 * bw + i1] as number)) +
        ty * ((1 - tx) * (med[j1 * bw + i0] as number) + tx * (med[j1 * bw + i1] as number));
      const G = grad[j * w + i] as number;
      const g = Math.min(1, Math.max(G / g98, G / (LOCAL_K * sigma))) ** GAMMA;
      out[j * w + i] = MIN_COST + Math.round((MAX_COST - MIN_COST) * (1 - g));
    }
  }
  return out;
}

/** Wegekarte vom Anker (Pixelindex): Distanzen und Vorgänger, Ausbreitung in Scheiben */
export class LiveWire {
  readonly dist: Int32Array;
  readonly prev: Int32Array;
  private readonly done: Uint8Array;
  private readonly buckets: number[][];
  private cur = 0;
  private pending = 1;

  constructor(
    private readonly cost: Uint8Array,
    private readonly w: number,
    private readonly h: number,
    readonly source: number,
  ) {
    const n = w * h;
    this.dist = new Int32Array(n).fill(UNREACHED);
    this.prev = new Int32Array(n).fill(-1);
    this.done = new Uint8Array(n);
    this.buckets = Array.from({ length: RING }, () => []);
    this.dist[source] = 0;
    (this.buckets[0] as number[]).push(source);
  }

  /** Höchstens `max` Pixel abschließen; true, wenn die Karte vollständig ist */
  expand(max: number): boolean {
    const { w, h, cost, dist, prev, done, buckets } = this;
    let n = 0;
    while (this.pending > 0 && n < max) {
      const b = buckets[this.cur % RING] as number[];
      if (b.length === 0) {
        this.cur++;
        continue;
      }
      const p = b.pop() as number;
      this.pending--;
      if (done[p] || dist[p] !== this.cur) continue;
      done[p] = 1;
      n++;
      const x = p % w;
      const y = (p - x) / w;
      for (let dy = -1; dy <= 1; dy++) {
        const Y = y + dy;
        if (Y < 0 || Y >= h) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const X = x + dx;
          if ((!dx && !dy) || X < 0 || X >= w) continue;
          const q = Y * w + X;
          if (done[q]) continue;
          const nd = this.cur + (dx && dy ? 7 : 5) * (cost[q] as number);
          if (nd < (dist[q] as number)) {
            dist[q] = nd;
            prev[q] = p;
            (buckets[nd % RING] as number[]).push(q);
            this.pending++;
          }
        }
      }
    }
    return this.pending === 0;
  }

  settled(q: number): boolean {
    return this.done[q] === 1;
  }

  /** Billigster Weg Anker → q (Pixelindizes, beide eingeschlossen); rechnet bei Bedarf weiter */
  pathTo(q: number): number[] {
    while (!this.done[q] && !this.expand(4096));
    const out: number[] = [];
    for (let p = q; p !== -1; p = this.prev[p] as number) out.push(p);
    return out.reverse();
  }
}

/** Anker auf das Gradientenmaximum im Umkreis r (Arbeitspixel) ziehen; liegt er schon auf dem Maximum: unverändert */
export function snapAnchor(
  grad: Float32Array,
  w: number,
  h: number,
  x: number,
  y: number,
  r: number,
): [number, number] {
  const ci = Math.min(w - 1, Math.max(0, Math.floor(x)));
  const cj = Math.min(h - 1, Math.max(0, Math.floor(y)));
  let best = cj * w + ci;
  let bestD = 0;
  for (let j = Math.max(0, Math.floor(y - r)); j <= Math.min(h - 1, Math.floor(y + r)); j++)
    for (let i = Math.max(0, Math.floor(x - r)); i <= Math.min(w - 1, Math.floor(x + r)); i++) {
      const d = Math.hypot(i + 0.5 - x, j + 0.5 - y);
      if (d > r) continue;
      const p = j * w + i;
      const g = grad[p] as number;
      const gb = grad[best] as number;
      if (g > gb || (g === gb && p !== best && d < bestD)) {
        best = p;
        bestD = d;
      }
    }
  if (best === cj * w + ci) return [x, y];
  return [(best % w) + 0.5, Math.floor(best / w) + 0.5];
}

export interface WireOptions {
  frame: Frame | null;
  /** Glättung σ der Farbkanäle in Arbeitspixeln */
  blur: number;
  maxSide: number;
}

export const DEFAULT_WIRE: WireOptions = { frame: null, blur: 1, maxSide: 1024 };

/** Vorbereitetes Bild fürs Nachfahren: Gradient (als v) und Knotenkosten in Arbeitsgröße */
export interface WirePrep extends PreparedTrace {
  grad: Float32Array;
  cost: Uint8Array;
}

export function prepareWire(img: RgbaImage, options: Partial<WireOptions> = {}): WirePrep {
  const o = { ...DEFAULT_WIRE, ...options };
  const f = framePixels(img, o.frame);
  const sub = cropImage(img, f);
  const chs = oklabChannels(sub).map((c) => downscale(c, sub.width, sub.height, o.maxSide));
  const w = (chs[0] as { w: number }).w;
  const h = (chs[0] as { h: number }).h;
  const grad = sobel(
    chs.map((c) => gaussBlur(c.v, w, h, o.blur)),
    w,
    h,
  );
  return {
    v: grad,
    grad,
    cost: edgeCost(grad),
    w,
    h,
    imageWidth: img.width,
    imageHeight: img.height,
    ox: f.x0,
    oy: f.y0,
    sx: sub.width / w,
    sy: sub.height / h,
  };
}

export interface PathOptions extends WireOptions {
  /** Geschlossene Züge, je Liste von Ankern in Bildanteilen (mindestens 3) */
  path: readonly (readonly UV[])[];
  /** Anker durch billigste Wege verbinden; aus = Polygon durch die Anker */
  snap: boolean;
  /** Toleranz der Anpassung in Arbeitspixeln (mindestens 1) */
  detail: number;
}

/** Zyklisch mit (1, 2, 1) / 4 glätten */
function smoothRing(pts: [number, number][]): [number, number][] {
  const n = pts.length;
  return pts.map((p, k) => {
    const a = pts[(k - 1 + n) % n] as [number, number];
    const b = pts[(k + 1) % n] as [number, number];
    return [(a[0] + 2 * p[0] + b[0]) / 4, (a[1] + 2 * p[1] + b[1]) / 4];
  });
}

/** Wert an einer Stelle (Pixel i deckt [i, i + 1), Stützstelle in der Mitte), bilinear, Rand geklemmt */
export function sample(v: Float32Array, w: number, h: number, x: number, y: number): number {
  const fx = Math.min(w - 1, Math.max(0, x - 0.5));
  const fy = Math.min(h - 1, Math.max(0, y - 0.5));
  const i = Math.min(w - 2, Math.floor(fx));
  const j = Math.min(h - 2, Math.floor(fy));
  const tx = fx - i;
  const ty = fy - j;
  const a = v[j * w + i] as number;
  const b = v[j * w + i + 1] as number;
  const c = v[(j + 1) * w + i] as number;
  const d = v[(j + 1) * w + i + 1] as number;
  return (1 - ty) * ((1 - tx) * a + tx * b) + ty * ((1 - tx) * c + tx * d);
}

/**
 * Teilpixel: jeden Wegpunkt quer zum Weg auf das Gradientenmaximum schieben (Raster ± 1,5 px, Parabel). Offen
 * (Task_77): Endpunkte bleiben, Nachbarn an den Enden geklemmt.
 */
export function refine(
  pts: [number, number][],
  grad: Float32Array,
  w: number,
  h: number,
  closed = true,
): [number, number][] {
  const n = pts.length;
  if (n < 5 || w < 2 || h < 2) return pts;
  return pts.map((p, k) => {
    if (!closed && (k === 0 || k === n - 1)) return p;
    const a = pts[closed ? (k - 2 + n) % n : Math.max(0, k - 2)] as [number, number];
    const b = pts[closed ? (k + 2) % n : Math.min(n - 1, k + 2)] as [number, number];
    const tl = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (tl === 0) return p;
    const nx = -(b[1] - a[1]) / tl;
    const ny = (b[0] - a[0]) / tl;
    const at = (s: number) => sample(grad, w, h, p[0] + s * nx, p[1] + s * ny);
    let best = 0;
    let gb = at(0);
    for (const s of [-1.5, -1, -0.5, 0.5, 1, 1.5]) {
      const g = at(s);
      if (g > gb) {
        gb = g;
        best = s;
      }
    }
    const gm = at(best - 0.5);
    const gp = at(best + 0.5);
    const den = gm - 2 * gb + gp;
    // Scheitel der Parabel durch (−½, gm), (0, gb), (½, gp)
    const off = den < 0 ? Math.max(-0.5, Math.min(0.5, (0.5 * (gm - gp)) / (2 * den))) : 0;
    const s = best + off;
    return [p[0] + s * nx, p[1] + s * ny];
  });
}

/** Ein Zug → geschlossenes Polygon in Arbeitspixeln */
export function wireRing(prep: WirePrep, anchors: readonly UV[], snap: boolean): Float64Array {
  if (anchors.length < 3) throw new Error("path: mindestens 3 Anker je Zug");
  const { w, h, grad, cost } = prep;
  const work = anchors.map((a) => toWork(prep, a));
  if (!snap) return Float64Array.from(work.flat());
  const r = SNAP_RADIUS / Math.min(prep.sx, prep.sy);
  const idx = work.map(([x, y]) => {
    const [sx, sy] = snapAnchor(grad, w, h, x, y, r);
    return Math.min(h - 1, Math.max(0, Math.floor(sy))) * w + Math.min(w - 1, Math.max(0, Math.floor(sx)));
  });
  const pix: number[] = [];
  for (let k = 0; k < idx.length; k++) {
    const from = idx[k] as number;
    const to = idx[(k + 1) % idx.length] as number;
    if (from === to) continue;
    pix.push(...new LiveWire(cost, w, h, from).pathTo(to).slice(0, -1));
  }
  let pts = pix.map((p) => [(p % w) + 0.5, Math.floor(p / w) + 0.5] as [number, number]);
  pts = refine(pts, grad, w, h);
  if (pts.length >= 3) pts = smoothRing(smoothRing(pts));
  return Float64Array.from(pts.flat());
}

/** Gesamtablauf im Modus „Nachfahren“ (Standardauswahl: alle Züge, Löcher offen) */
export function pathTrace(
  img: RgbaImage,
  options: Partial<PathOptions & TraceSelection> & Pick<PathOptions, "path">,
): TraceResult {
  const o = { ...DEFAULT_WIRE, ...DEFAULT_SELECTION, snap: true, detail: 1, ...options };
  const prep = prepareWire(img, o);
  const polys = o.path.map((z) => wireRing(prep, z, o.snap)).filter((c) => c.length >= 6);
  return traceResult(
    { prep, parts: partsOf(polys, 0), threshold: 0.5 },
    { ...o, detail: Math.max(1, o.detail) },
  );
}
