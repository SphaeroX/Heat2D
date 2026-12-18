// Pinsel für Fotos (Task_46, Stufe D): Der Nutzer malt einen Streifen über die Kontur. Außerhalb des Streifens ist die
// Lage sicher – Flächen mit Verbindung zum Bildrand sind Hintergrund, umschlossene Flächen Objekt, verschachtelte
// Streifen wechseln ab (Löcher). Nur im Streifen entscheidet ein Farbmodell aus der Nachbarschaft des Streifens
// (Oklab-Histogramme wie im Objektmodus); wo die Farben nicht trennen, zieht eine schwache Vorgabe die Kontur zur
// Strichmitte. Ergebnis ist ein Feld v ∈ [0, 1] für die vorhandene Iso-Kontur-Stufe.
// Festlegungen: docs/research/Task_46-konturauswahl-fotos.md, Abschnitt 6b.

import { quantile } from "./color";
import {
  colorBins,
  colorModel,
  LOG_EPS as EPS,
  FIELD_SIGMA,
  LOG_CLAMP,
  mixedLimit,
  type ObjectPrep,
  prepareObject,
} from "./object";
import { applyWheels, polygonField, refineContours } from "./refine";
import {
  DEFAULT_SELECTION,
  type Frame,
  gaussBlur,
  type PreparedTrace,
  type RgbaImage,
  type TraceResult,
  type TraceSelection,
  traceParts,
  traceResult,
  UPSCALE_BELOW,
  type UV,
} from "./trace";
import { detectWheels, type WheelFit } from "./wheels";

export interface BrushOptions {
  /** Striche als Punktfolgen in Bildanteilen */
  strokes: readonly (readonly UV[])[];
  /** Pinselradius in Bildpixeln */
  radius: number;
  tolerateLightness: boolean;
  blur: number;
  minArea: number;
  detail: number;
  maxSide: number;
  /** Task_78: Randverfeinerung im Band (seitenbewusst, global glatt), vorerst nur auf Anforderung (Abnahme offen);
   * aus = Wasserscheide + Farbe (Task_46) */
  refine: boolean;
  /** Task_78: Räder als Kreise erkennen, Bodenlinie darunter als Hintergrund (Fahrzeuge in Seitenansicht) */
  wheels: boolean;
}

export const DEFAULT_BRUSH: BrushOptions = {
  strokes: [],
  radius: 8,
  tolerateLightness: false,
  blur: 1,
  minArea: 0.001,
  detail: 1,
  maxSide: 1024,
  refine: false,
  wheels: false,
};

/** Standardauswahl beim Pinsel: alle Teile, Löcher bleiben (verschachtelte Striche sind gewollt) */
export const BRUSH_SELECTION: TraceSelection = { ...DEFAULT_SELECTION };

/** Lücke zwischen Anfang und Ende eines Strichs, die noch geschlossen wird (in Pinselradien) */
const CLOSE_GAP = 4;
/** Gewicht des Abstands in der Wasserscheide (je Pinselradius, Kantenstärke normiert auf das 98-%-Quantil); gemessen
 * 0,1 … 1 an den Szenen C, D: 1 hält dünne Teile zwischen zwei Kanten (Dach vor Busfenstern) am besten */
const COMPACT = 1;
/** Halbe Breite der Zone um die Grenze der Wasserscheide, in der die Farbe die Lage teilpixelgenau setzt (px); breiter
 * zieht die Kontur in ähnlich gefärbte Flächen (Scheibe ≈ graues Haus, Szene C), schmaler verliert die Teilpixel-Lage */
const ZONE = 2;
/** Gewicht der Vorgabe zur Grenze der Wasserscheide dort, wo die Farbe nichts sagt (|ℓ| klein) */
const PRIOR = 0.5;

/** Vorbereitung: ganzes Bild in Arbeitsgröße (Farbkanäle, Gradient); kleine Bilder (lange Seite < 640 px) × 2
 * hochgerechnet (Task_78) */
export function prepareBrush(
  img: RgbaImage,
  options: Partial<Pick<BrushOptions, "blur" | "maxSide" | "refine">> = {},
): ObjectPrep {
  return prepareObject(
    img,
    {
      frame: [0, 0, 1, 1],
      blur: options.blur ?? 1,
      maxSide: options.maxSide ?? 1024,
    },
    // ×2-Vergrößerung kleiner Bilder nur mit Randverfeinerung (Task_78); ohne bleibt der Pinsel wie in Task_46
    options.refine ? UPSCALE_BELOW : 0,
  );
}

/** Streifen der Striche als Maske (Arbeitspixel); offene Striche mit kleiner Lücke werden geschlossen */
export function brushBand(op: ObjectPrep, strokes: readonly (readonly UV[])[], radius: number): Uint8Array {
  const { w, h } = op;
  const band = new Uint8Array(w * h);
  const toW = (p: UV): [number, number] => [
    (p[0] * op.imageWidth - op.ox) / op.sx,
    (p[1] * op.imageHeight - op.oy) / op.sy,
  ];
  const r = radius / Math.min(op.sx, op.sy);
  const seg = (a: [number, number], b: [number, number]) => {
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const L2 = dx * dx + dy * dy;
    for (
      let j = Math.max(0, Math.floor(Math.min(a[1], b[1]) - r));
      j <= Math.min(h - 1, Math.ceil(Math.max(a[1], b[1]) + r));
      j++
    )
      for (
        let i = Math.max(0, Math.floor(Math.min(a[0], b[0]) - r));
        i <= Math.min(w - 1, Math.ceil(Math.max(a[0], b[0]) + r));
        i++
      ) {
        const px = i + 0.5 - a[0];
        const py = j + 0.5 - a[1];
        const t = L2 > 0 ? Math.max(0, Math.min(1, (px * dx + py * dy) / L2)) : 0;
        if ((px - t * dx) ** 2 + (py - t * dy) ** 2 <= r * r) band[j * w + i] = 1;
      }
  };
  for (const s of strokes) {
    const q = s.map(toW);
    if (q.length === 0) continue;
    if (q.length === 1) seg(q[0] as [number, number], q[0] as [number, number]);
    let len = 0;
    for (let k = 1; k < q.length; k++) {
      const p0 = q[k - 1] as [number, number];
      const p1 = q[k] as [number, number];
      seg(p0, p1);
      len += Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
    }
    const a = q[0] as [number, number];
    const b = q[q.length - 1] as [number, number];
    const gap = Math.hypot(a[0] - b[0], a[1] - b[1]);
    if (gap > 0 && gap <= CLOSE_GAP * r && len > 2 * CLOSE_GAP * r) seg(b, a);
  }
  return band;
}

/** Zusammenhangskomponenten (4er-Nachbarschaft bei `want` = 0, 8er bei 1) der Pixel mit band[p] === want */
function label(band: Uint8Array, w: number, h: number, want: 0 | 1): { lab: Int32Array; count: number } {
  const lab = new Int32Array(w * h).fill(-1);
  const stack: number[] = [];
  let count = 0;
  const nb =
    want === 0
      ? [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ]
      : [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
          [1, 1],
          [1, -1],
          [-1, 1],
          [-1, -1],
        ];
  for (let s = 0; s < w * h; s++) {
    if (band[s] !== want || (lab[s] as number) >= 0) continue;
    lab[s] = count;
    stack.push(s);
    while (stack.length > 0) {
      const p = stack.pop() as number;
      const x = p % w;
      const y = (p - x) / w;
      for (const [dx, dy] of nb as [number, number][]) {
        const X = x + dx;
        const Y = y + dy;
        if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
        const q = Y * w + X;
        if (band[q] === want && (lab[q] as number) < 0) {
          lab[q] = count;
          stack.push(q);
        }
      }
    }
    count++;
  }
  return { lab, count };
}

/** Sichere Lage außerhalb des Streifens: 1 = Objekt, 0 = Hintergrund, 2 = Streifen. Ebenen von außen nach innen
 * abwechselnd (Breitensuche über Flächen, die sich einen Streifen teilen). */
export function brushRegions(
  band: Uint8Array,
  w: number,
  h: number,
): { region: Uint8Array; closed: boolean } {
  const free = label(band, w, h, 0);
  const strip = label(band, w, h, 1);
  // je Streifenkomponente die angrenzenden freien Flächen
  const touch: Set<number>[] = Array.from({ length: strip.count }, () => new Set<number>());
  for (let p = 0; p < w * h; p++) {
    if (!band[p]) continue;
    const x = p % w;
    const y = (p - x) / w;
    const b = strip.lab[p] as number;
    if (x > 0 && !band[p - 1]) touch[b]?.add(free.lab[p - 1] as number);
    if (x < w - 1 && !band[p + 1]) touch[b]?.add(free.lab[p + 1] as number);
    if (y > 0 && !band[p - w]) touch[b]?.add(free.lab[p - w] as number);
    if (y < h - 1 && !band[p + w]) touch[b]?.add(free.lab[p + w] as number);
  }
  const adj: Set<number>[] = Array.from({ length: free.count }, () => new Set<number>());
  for (const t of touch) for (const a of t) for (const b of t) if (a !== b) adj[a]?.add(b);
  const level = new Int32Array(free.count).fill(-1);
  const queue: number[] = [];
  for (let p = 0; p < w * h; p++) {
    const x = p % w;
    const y = (p - x) / w;
    if (band[p] || !(x === 0 || y === 0 || x === w - 1 || y === h - 1)) continue;
    const c = free.lab[p] as number;
    if ((level[c] as number) < 0) {
      level[c] = 0;
      queue.push(c);
    }
  }
  for (let k = 0; k < queue.length; k++) {
    const c = queue[k] as number;
    for (const d of adj[c] ?? []) {
      if ((level[d] as number) >= 0) continue;
      level[d] = (level[c] as number) + 1;
      queue.push(d);
    }
  }
  const region = new Uint8Array(w * h);
  let closed = false;
  for (let p = 0; p < w * h; p++) {
    if (band[p]) region[p] = 2;
    else if (((level[free.lab[p] as number] as number) & 1) === 1) {
      region[p] = 1;
      closed = true;
    }
  }
  return { region, closed };
}

/** Abstand (Chamfer 3-4, in Pixeln) zur Menge mask[p] === 1 */
/** Rechteck in Arbeitspixeln (halboffen) */
interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** Abstand (Chamfer 3-4, in Pixeln) zur Menge mask[p] === 1, nur im Rechteck (außerhalb: unendlich) */
function distance(mask: Uint8Array, w: number, R: Rect): Float32Array {
  const INF = 1e9;
  const n = mask.length;
  const d = new Float32Array(n).fill(INF);
  for (let y = R.y0; y < R.y1; y++) for (let x = R.x0; x < R.x1; x++) if (mask[y * w + x]) d[y * w + x] = 0;
  const at = (x: number, y: number) =>
    x < R.x0 || y < R.y0 || x >= R.x1 || y >= R.y1 ? INF : (d[y * w + x] as number);
  for (let y = R.y0; y < R.y1; y++)
    for (let x = R.x0; x < R.x1; x++) {
      const p = y * w + x;
      d[p] = Math.min(
        d[p] as number,
        at(x - 1, y) + 3,
        at(x, y - 1) + 3,
        at(x - 1, y - 1) + 4,
        at(x + 1, y - 1) + 4,
      );
    }
  for (let y = R.y1 - 1; y >= R.y0; y--)
    for (let x = R.x1 - 1; x >= R.x0; x--) {
      const p = y * w + x;
      d[p] = Math.min(
        d[p] as number,
        at(x + 1, y) + 3,
        at(x, y + 1) + 3,
        at(x + 1, y + 1) + 4,
        at(x - 1, y + 1) + 4,
      );
    }
  for (let y = R.y0; y < R.y1; y++)
    for (let x = R.x0; x < R.x1; x++) d[y * w + x] = (d[y * w + x] as number) / 3;
  return d;
}

/** Quantile des Gradienten je Vorbereitung (Sortieren kostet ≈ 40 ms bei 0,4 MP) */
const gradStats = new WeakMap<ObjectPrep, { g98: number; mixed: number }>();
function statsOf(op: ObjectPrep): { g98: number; mixed: number } {
  let s = gradStats.get(op);
  if (!s) {
    s = { g98: quantile(op.grad, 0.98) || 1, mixed: mixedLimit(op.grad) };
    gradStats.set(op, s);
  }
  return s;
}

/** Kompakte Wasserscheide (Meyer 1991; Neubert & Protzel 2014) im Streifen: region 0/1 sicher, 2 offen.
 * Ergebnis 1 = Objekt, 0 = Hintergrund für alle Pixel. */
export function watershed(
  grad: Float32Array,
  region: Uint8Array,
  w: number,
  h: number,
  r: number,
  g98 = quantile(grad, 0.98) || 1,
): Uint8Array {
  const n = w * h;
  const K = 256;
  const lab = new Uint8Array(n);
  const done = new Uint8Array(n);
  const dist = new Float32Array(n);
  const buckets: number[][] = [];
  let pending = 0;
  let cur = 0;
  const push = (q: number, from: number, step: number) => {
    const d = (dist[from] as number) + step;
    // nie hinter die laufende Stufe (bergab bleibt die Front auf der aktuellen Höhe)
    const pr = Math.max(
      cur,
      Math.round(K * (Math.min(1, (grad[q] as number) / g98) + (COMPACT * d) / Math.max(1, r))),
    );
    let bk = buckets[pr];
    if (bk === undefined) {
      bk = [];
      buckets[pr] = bk;
    }
    bk.push(q, from, d);
    pending++;
  };
  const visit = (p: number) => {
    const x = p % w;
    const y = (p - x) / w;
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        const X = x + dx;
        const Y = y + dy;
        if ((!dx && !dy) || X < 0 || Y < 0 || X >= w || Y >= h) continue;
        const q = Y * w + X;
        if (!done[q] && region[q] === 2) push(q, p, dx && dy ? Math.SQRT2 : 1);
      }
  };
  for (let p = 0; p < n; p++)
    if (region[p] !== 2) {
      lab[p] = region[p] as number;
      done[p] = 1;
    }
  // Fronten starten an den sicheren Nachbarn der Streifenpixel (nicht an allen sicheren Pixeln)
  for (let p = 0; p < n; p++) {
    if (region[p] !== 2) continue;
    const x = p % w;
    const y = (p - x) / w;
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        const X = x + dx;
        const Y = y + dy;
        if ((!dx && !dy) || X < 0 || Y < 0 || X >= w || Y >= h) continue;
        const q = Y * w + X;
        if (region[q] !== 2) push(p, q, dx && dy ? Math.SQRT2 : 1);
      }
  }
  for (let pr = 0; pending > 0; pr++) {
    cur = pr;
    const b = buckets[pr];
    if (!b) continue;
    for (let k = 0; k < b.length; k += 3) {
      pending--;
      const q = b[k] as number;
      if (done[q]) continue;
      const from = b[k + 1] as number;
      done[q] = 1;
      lab[q] = lab[from] as number;
      dist[q] = b[k + 2] as number;
      visit(q);
    }
    buckets[pr] = [];
  }
  return lab;
}

/** Entscheidungsfeld v ∈ [0, 1] aus Strichen: sicher außerhalb des Streifens; im Streifen Randverfeinerung
 * (Task_78) bzw. ohne `refine` Farbmodell + Vorgabe um die Grenze der Wasserscheide (Task_46). `wheels` = erkannte
 * Räder (null = keine gefunden oder nicht gesucht). */
export function brushField(
  op: ObjectPrep,
  options: Partial<Pick<BrushOptions, "strokes" | "radius" | "tolerateLightness" | "refine" | "wheels">> = {},
): PreparedTrace & { closed: boolean; wheels: WheelFit | null } {
  const o = { ...DEFAULT_BRUSH, ...options };
  const { w, h } = op;
  const n = w * h;
  const band = brushBand(op, o.strokes, o.radius);
  const { region, closed } = brushRegions(band, w, h);
  const v: Float32Array<ArrayBuffer> = new Float32Array(n);
  const base = {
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
  if (!closed) return { ...base, closed, wheels: null };
  // 1) Wasserscheide im Streifen: Fronten von beiden sicheren Seiten, Rangfolge = Kantenstärke + Abstand zur eigenen
  //    Seite (kompakt); die Fronten treffen sich an der stärksten Kante, ohne Kante in der Mitte des Streifens
  const st = statsOf(op);
  const rw = o.radius / Math.min(op.sx, op.sy);
  const lab = watershed(op.grad, region, w, h, rw, st.g98);
  if (o.refine) return { ...base, ...refinedField(op, band, region, lab, rw, o), closed };
  // Ab hier nur im Rechteck um den Streifen mit Rand (Zone, Nachbarschaft, Glättung): außerhalb ist die Lage sicher
  const near = Math.max(2, o.radius / Math.min(op.sx, op.sy));
  const M = Math.ceil(Math.max(ZONE, near) + 3 * FIELD_SIGMA + 2);
  const R = { x0: w, y0: h, x1: 0, y1: 0 };
  for (let p = 0; p < n; p++)
    if (band[p]) {
      const x = p % w;
      const y = (p - x) / w;
      if (x < R.x0) R.x0 = x;
      if (x >= R.x1) R.x1 = x + 1;
      if (y < R.y0) R.y0 = y;
      if (y >= R.y1) R.y1 = y + 1;
    }
  R.x0 = Math.max(0, R.x0 - M);
  R.y0 = Math.max(0, R.y0 - M);
  R.x1 = Math.min(w, R.x1 + M);
  R.y1 = Math.min(h, R.y1 + M);
  // 2) Vorzeichenabstand zur Grenze der Wasserscheide (positiv auf der Objektseite)
  const isF = new Uint8Array(n);
  const isB = new Uint8Array(n);
  for (let p = 0; p < n; p++) {
    isF[p] = lab[p] === 1 ? 1 : 0;
    isB[p] = lab[p] === 1 ? 0 : 1;
  }
  const dF = distance(isF, w, R);
  const dB = distance(isB, w, R);
  const dU = distance(band, w, R);
  // 3) Farbmodell aus den Etiketten im Streifen und knapp daneben (ohne Mischpixel) – teilpixelgenaue Lage nur in
  //    einer schmalen Zone um die Grenze; dort zieht eine Vorgabe zur Grenze, wo die Farbe unsicher ist
  const { bin, nL, size } = colorBins(op, o.tolerateLightness, R);
  const hO = new Float64Array(size);
  const hU = new Float64Array(size);
  for (let y = R.y0; y < R.y1; y++)
    for (let x = R.x0; x < R.x1; x++) {
      const p = y * w + x;
      if ((dU[p] as number) > near || (op.grad[p] as number) > st.mixed) continue;
      const c = bin[p] as number;
      if (lab[p] === 1) hO[c] = (hO[c] as number) + 1;
      else hU[c] = (hU[c] as number) + 1;
    }
  const pO = colorModel(hO, nL);
  const pU = colorModel(hU, nL);
  const rwid = R.x1 - R.x0;
  const rh = R.y1 - R.y0;
  const l = new Float32Array(rwid * rh);
  for (let y = R.y0; y < R.y1; y++)
    for (let x = R.x0; x < R.x1; x++) {
      const p = y * w + x;
      const k = (y - R.y0) * rwid + (x - R.x0);
      const sd = lab[p] === 1 ? (dB[p] as number) - 0.5 : 0.5 - (dF[p] as number);
      if (Math.abs(sd) > ZONE) l[k] = sd > 0 ? LOG_CLAMP : -LOG_CLAMP;
      else {
        const c = bin[p] as number;
        const lp = Math.max(
          -LOG_CLAMP,
          Math.min(LOG_CLAMP, Math.log(((pO[c] as number) + EPS) / ((pU[c] as number) + EPS))),
        );
        l[k] = lp + PRIOR * (1 - Math.abs(lp) / LOG_CLAMP) * (sd / ZONE);
      }
    }
  const ls = gaussBlur(l, rwid, rh, FIELD_SIGMA);
  for (let p = 0; p < n; p++) v[p] = region[p] === 1 ? 1 : 0;
  for (let y = R.y0; y < R.y1; y++)
    for (let x = R.x0; x < R.x1; x++) {
      const p = y * w + x;
      if (region[p] === 2) v[p] = 1 / (1 + Math.exp(-(ls[(y - R.y0) * rwid + (x - R.x0)] as number)));
    }
  return { ...base, closed, wheels: null };
}

/** Rechteck um die Pixel mit mask[p] ≠ 0, um m erweitert (halboffen, im Bild) */
export function boundsOf(mask: Uint8Array, w: number, h: number, m: number) {
  const R = { x0: w, y0: h, x1: 0, y1: 0 };
  for (let p = 0; p < w * h; p++)
    if (mask[p]) {
      const x = p % w;
      const y = (p - x) / w;
      if (x < R.x0) R.x0 = x;
      if (x >= R.x1) R.x1 = x + 1;
      if (y < R.y0) R.y0 = y;
      if (y >= R.y1) R.y1 = y + 1;
    }
  return {
    x0: Math.max(0, R.x0 - m),
    y0: Math.max(0, R.y0 - m),
    x1: Math.min(w, R.x1 + m),
    y1: Math.min(h, R.y1 + m),
  };
}

/** Task_78: Startlage (Wasserscheide) → Randverfeinerung im Band → Feld; optional Räder */
function refinedField(
  op: ObjectPrep,
  band: Uint8Array,
  region: Uint8Array,
  lab: Uint8Array,
  rw: number,
  o: Pick<BrushOptions, "tolerateLightness" | "wheels">,
): { v: Float32Array<ArrayBuffer>; wheels: WheelFit | null } {
  const { w, h } = op;
  const start = new Float32Array(w * h);
  for (let p = 0; p < w * h; p++) start[p] = lab[p] === 1 ? 1 : 0;
  const polys = refineContours(op, region, start, { radius: rw + 1, tolerateLightness: o.tolerateLightness });
  const R = boundsOf(band, w, h, 3);
  const v = polygonField(polys, w, h, R, start);
  let wheels: WheelFit | null = null;
  if (o.wheels) {
    wheels = detectWheels(op, frameOf(op, R));
    if (wheels) applyWheels(v, op, wheels, rw);
  }
  return { v, wheels };
}

/** Rechteck in Arbeitspixeln → Rahmen in Bildanteilen */
export function frameOf(op: ObjectPrep, R: { x0: number; y0: number; x1: number; y1: number }): Frame {
  return [
    (op.ox + R.x0 * op.sx) / op.imageWidth,
    (op.oy + R.y0 * op.sy) / op.imageHeight,
    (op.ox + R.x1 * op.sx) / op.imageWidth,
    (op.oy + R.y1 * op.sy) / op.imageHeight,
  ];
}

/** Gesamtablauf mit dem Pinsel (Standardauswahl: alle Teile, Löcher bleiben) */
export function brushTrace(
  img: RgbaImage,
  options: Partial<BrushOptions & TraceSelection> = {},
): TraceResult {
  const o = { ...DEFAULT_BRUSH, ...BRUSH_SELECTION, ...options };
  const field = brushField(prepareBrush(img, o), o);
  return traceResult(traceParts(field, { threshold: 0.5, minArea: o.minArea }), o);
}
