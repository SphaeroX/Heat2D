// Randverfeinerung im Band (Task_78): Eine grobe geschlossene Kontur (Wasserscheide des Pinsels, Rand einer KI-Maske)
// wird quer zu sich in einem Band abgetastet; je Stützstelle wählt eine dynamische Programmierung (Viterbi, zyklisch;
// Amini, Weymouth & Jain 1990) die Lage der Silhouette, global optimal und glatt entlang der Kontur.
// Seitenbewusste Kosten statt „stärkste Kante“ (Research Abschnitt 2.2): Aus dem sicheren Hintergrund jenseits des
// Bands wird je Abschnitt die Umgebungsfarbe gelernt (Stichproben, lokales Rauschmaß). Eine Lage ist gut, wenn außen
// alles umgebungsfarbig und unmittelbar innen nicht umgebungsfarbig ist – also die äußerste tragfähige Kante. Eine
// starke Kante weiter innen (Scheibe unter dem Dach, Felge im Reifen) zählt nicht, weil außerhalb von ihr schon
// Objektfarbe liegt. Teilpixel-Lage zuletzt über das Maximum des Farbgradienten quer zur Kontur (± 1,5 px).
// Ergebnis: Polygone (Arbeitspixel) → Vorzeichenabstand als Feld v ∈ [0, 1] für die vorhandene Iso-Kontur-Stufe.
// Festlegungen: docs/research/Task_78-fahrzeugkontur.md, Abschnitte 2.2–2.4.

import { sample } from "./livewire";
import type { ObjectPrep } from "./object";
import { gaussBlur, isoContours } from "./trace";
import type { WheelFit } from "./wheels";

/** Abtastschritt quer zur Kontur (Arbeitspixel) */
const DELTA = 0.5;
/** Abstand der Stützstellen entlang der Kontur (Arbeitspixel) */
const STEP = 1;
/** so viele Querschritte innen müssen objektfarbig sein (2 px) */
const INSIDE = 4;
/** dahinter weitere Querschritte (4 px), die nicht umgebungsfarbig sein sollen: eine dünne Struktur der Umgebung im
 * Band (Fuge, Fensterrahmen) mit Umgebungsfarbe dahinter ist keine Silhouette */
const INSIDE_MORE = 8;
/** Querschritte außen mit vollem Gewicht (4 px), danach Gewicht FAR_WEIGHT */
const OUTSIDE = 8;
const FAR_WEIGHT = 0.15;
/** Glattheit: Kosten je (Querschritt-Sprung)² zwischen benachbarten Stützstellen; größter Sprung */
const LAMBDA = 0.25;
const MAX_JUMP = 3;
/** schwacher Zug zur Startlage (Kosten am Bandrand), wo die Farbe nichts entscheidet */
const PRIOR = 1;
/** Umgebungsstichproben: je Stützstelle bis zu so viele, Fenster ± WINDOW Stützstellen, davon höchstens MAX_SAMPLES */
const PER_SAMPLE = 4;
const WINDOW = 12;
const MAX_SAMPLES = 48;
/** Ortsaufschlag ferner Umgebungsstichproben: ab NEAR_PX px über dem Abstand der nächsten Stichprobe τ je SPATIAL px */
const NEAR_PX = 4;
const SPATIAL = 4;
/** Rauschmaß der Umgebung: Untergrenze (Oklab), sonst wären in rauschfreien Bildern winzige Unterschiede „Objekt“ */
const TAU_FLOOR = 0.0015;
/** Glättung der Farbkanäle vor dem Abtasten (σ, Arbeitspixel) */
const COLOR_SIGMA = 0.8;
/** Bogen unterhalb der Achse (Grad, 0 = rechts, 90 = unten), in dem der Reifenkreis den Rand festlegt */
const WHEEL_ARC = [25, 155] as const;

export interface RefineOptions {
  /** halbe Suchbreite quer zur Kontur (Arbeitspixel) */
  radius: number;
  /** Helligkeit schwächer gewichten (Schatten, Glanz) */
  tolerateLightness: boolean;
  /** Gewicht des Zugs zur Startlage (Standard 1); hoch, wenn die Startkontur selbst schon gut ist (Maske): ohne
   * tragfähige Kante im Band bleibt die Kontur dann auf ihr, statt einer fremden Kante zu folgen */
  prior?: number;
  /** Faktor auf die Glättung des Wegs (Standard 1); größer = ruhigerer Rand bei verrauschten Fotos */
  smooth?: number;
}

type P = [number, number];

/** Geschlossenes Polygon [x0, y0, …] mit Abstand ≤ step neu abtasten */
function resample(c: Float64Array, step: number): P[] {
  const n = c.length / 2;
  const out: P[] = [];
  let carry = 0;
  for (let k = 0; k < n; k++) {
    const x0 = c[2 * k] as number;
    const y0 = c[2 * k + 1] as number;
    const x1 = c[(2 * k + 2) % c.length] as number;
    const y1 = c[(2 * k + 3) % c.length] as number;
    const L = Math.hypot(x1 - x0, y1 - y0);
    let t = carry;
    while (t < L) {
      out.push([x0 + ((x1 - x0) * t) / L, y0 + ((y1 - y0) * t) / L]);
      t += step;
    }
    carry = t - L;
  }
  return out;
}

function smoothRing(pts: P[], passes: number): P[] {
  let cur = pts;
  const n = pts.length;
  for (let p = 0; p < passes; p++)
    cur = cur.map((q, k) => {
      const a = cur[(k - 1 + n) % n] as P;
      const b = cur[(k + 1) % n] as P;
      return [(a[0] + 2 * q[0] + b[0]) / 4, (a[1] + 2 * q[1] + b[1]) / 4];
    });
  return cur;
}

/** Glatte Farbkanäle für die Abtastung (je Vorbereitung zwischengespeichert) */
const smoothCache = new WeakMap<ObjectPrep, [Float32Array, Float32Array, Float32Array]>();
function smoothChannels(op: ObjectPrep): [Float32Array, Float32Array, Float32Array] {
  let c = smoothCache.get(op);
  if (!c) {
    c = [op.L, op.A, op.B].map((v) => gaussBlur(v, op.w, op.h, COLOR_SIGMA)) as [
      Float32Array,
      Float32Array,
      Float32Array,
    ];
    smoothCache.set(op, c);
  }
  return c;
}

/**
 * Verfeinerte Konturen: Startkonturen = Iso-Linie 0,5 von `start` (1 = Objekt), Suche im Band (region 2) quer zur
 * Kontur; region 0 = sicherer Hintergrund (Umgebungsfarbe), 1 = sicheres Objekt.
 */
export function refineContours(
  op: ObjectPrep,
  region: Uint8Array,
  start: Float32Array,
  options: RefineOptions,
): Float64Array[] {
  const { w, h } = op;
  const [Ls, As, Bs] = smoothChannels(op);
  const wL = options.tolerateLightness ? 0.25 : 1;
  const K = Math.ceil(options.radius / DELTA) + 2;
  const NK = 2 * K + 1;
  const reg = (x: number, y: number) => {
    const i = Math.floor(x);
    const j = Math.floor(y);
    if (i < 0 || j < 0 || i >= w || j >= h) return 0;
    return region[j * w + i] as number;
  };
  // Pixel im Band oder direkt daneben: dort darf die Silhouette liegen
  const near = new Uint8Array(w * h);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      if (region[j * w + i] !== 2) continue;
      for (let dj = -1; dj <= 1; dj++)
        for (let di = -1; di <= 1; di++) {
          const I = i + di;
          const J = j + dj;
          if (I >= 0 && J >= 0 && I < w && J < h) near[J * w + I] = 1;
        }
    }
  const out: Float64Array[] = [];
  for (const poly of isoContours(start, w, h, 0.5)) {
    if (poly.length < 16) continue;
    const c = smoothRing(resample(poly, STEP), 3);
    const N = c.length;
    if (N < 8) continue;
    // Normalen, nach außen gerichtet (Mehrheit: auf der +n-Seite ist das Startfeld kleiner)
    const nrm: P[] = c.map((_, s) => {
      const a = c[(s - 2 + N) % N] as P;
      const b = c[(s + 2) % N] as P;
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
    });
    let votes = 0;
    for (let s = 0; s < N; s++) {
      const [x, y] = c[s] as P;
      const [nx, ny] = nrm[s] as P;
      votes += Math.sign(
        sample(start, w, h, x - 1.5 * nx, y - 1.5 * ny) - sample(start, w, h, x + 1.5 * nx, y + 1.5 * ny),
      );
    }
    if (votes < 0) for (const q of nrm) [q[0], q[1]] = [-q[0], -q[1]];
    // Farben quer zur Kontur
    const colL = new Float32Array(N * NK);
    const colA = new Float32Array(N * NK);
    const colB = new Float32Array(N * NK);
    const valid = new Uint8Array(N * NK);
    for (let s = 0; s < N; s++) {
      const [x, y] = c[s] as P;
      const [nx, ny] = nrm[s] as P;
      for (let k = -K; k <= K; k++) {
        const px = x + k * DELTA * nx;
        const py = y + k * DELTA * ny;
        const q = s * NK + k + K;
        colL[q] = sample(Ls, w, h, px, py);
        colA[q] = sample(As, w, h, px, py);
        colB[q] = sample(Bs, w, h, px, py);
        const i = Math.floor(px);
        const j = Math.floor(py);
        valid[q] = i >= 0 && j >= 0 && i < w && j < h && near[j * w + i] ? 1 : 0;
      }
      // keine zulässige Lage (Kontur auf dem Bildrand, außerhalb des Bands): Startlage bleibt zulässig
      let any = false;
      for (let k = 0; k < NK && !any; k++) any = valid[s * NK + k] === 1;
      if (!any) valid[s * NK + K] = 1;
    }
    // Umgebungsstichproben je Stützstelle: die ersten Pixel sicheren Hintergrunds nach außen (Farbe und Ort)
    const bgL: number[][] = [];
    const bgA: number[][] = [];
    const bgB: number[][] = [];
    const bgX: number[][] = [];
    const bgY: number[][] = [];
    const reach = K * DELTA + 2 * options.radius + 4;
    for (let s = 0; s < N; s++) {
      const [x, y] = c[s] as P;
      const [nx, ny] = nrm[s] as P;
      const l: number[] = [];
      const a: number[] = [];
      const b: number[] = [];
      const xs: number[] = [];
      const ys: number[] = [];
      for (let t = 0; t <= reach && l.length < PER_SAMPLE; t += 1) {
        const px = x + t * nx;
        const py = y + t * ny;
        const r = reg(px, py);
        if (r === 1 && l.length === 0 && t > K * DELTA) break;
        if (r !== 0) {
          if (l.length > 0) break;
          continue;
        }
        l.push(sample(Ls, w, h, px + nx, py + ny));
        a.push(sample(As, w, h, px + nx, py + ny));
        b.push(sample(Bs, w, h, px + nx, py + ny));
        xs.push(px + nx);
        ys.push(py + ny);
      }
      bgL.push(l);
      bgA.push(a);
      bgB.push(b);
      bgX.push(xs);
      bgY.push(ys);
    }
    // Objektwert o ∈ [0, 1] je Querlage: Abstand zur Umgebungsfarbe des Abschnitts (Stichproben und Mischungen
    // räumlich benachbarter Stichproben – Mischpixel an Kanten der Umgebung), normiert auf deren Rauschen τ.
    // Ferne Stichproben zählen mit einem Ortsaufschlag (τ je SPATIAL px über NEAR_PX): Umgebung gleicher Farbe weit
    // weg (Pflaster unter einem gleich grauen Schweller) macht ein Pixel nicht zur Umgebung.
    const obj = new Float32Array(N * NK);
    const dist = (l1: number, a1: number, b1: number, l2: number, a2: number, b2: number) =>
      Math.sqrt(wL * (l1 - l2) ** 2 + (a1 - a2) ** 2 + (b1 - b2) ** 2);
    for (let s0 = 0; s0 < N; s0 += 4) {
      const L: number[] = [];
      const A: number[] = [];
      const B: number[] = [];
      const X: number[] = [];
      const Y: number[] = [];
      // Paare räumlich benachbarter Stichproben (Index): entlang der Normale und zur nächsten Stützstelle
      const pairs: number[] = [];
      let prevStart = -1;
      let prevLen = 0;
      for (let d = -WINDOW; d <= WINDOW; d++) {
        const s = (((s0 + d) % N) + N) % N;
        const l = bgL[s] as number[];
        const startIdx = L.length;
        for (let k = 0; k < l.length; k++) {
          L.push(l[k] as number);
          A.push((bgA[s] as number[])[k] as number);
          B.push((bgB[s] as number[])[k] as number);
          X.push((bgX[s] as number[])[k] as number);
          Y.push((bgY[s] as number[])[k] as number);
          if (k > 0) pairs.push(startIdx + k - 1, startIdx + k);
          if (prevStart >= 0 && k < prevLen && (d & 1) === 0) pairs.push(prevStart + k, startIdx + k);
        }
        prevStart = l.length > 0 ? startIdx : -1;
        prevLen = l.length;
      }
      const stride = Math.max(1, Math.ceil(L.length / MAX_SAMPLES));
      const idx: number[] = [];
      for (let k = 0; k < L.length; k += stride) idx.push(k);
      const M = idx.length;
      for (let s = s0; s < Math.min(N, s0 + 4); s++) for (let k = 0; k < NK; k++) obj[s * NK + k] = 0.5;
      if (M < 6) continue;
      // Rauschmaß: Median der mittleren Abstände jeder Stichprobe zu ihren drei nächsten Nachbarn
      const own: number[] = [];
      for (let i = 0; i < M; i++) {
        const p = idx[i] as number;
        let d1 = Number.POSITIVE_INFINITY;
        let d2 = d1;
        let d3 = d1;
        for (let j = 0; j < M; j++) {
          if (j === i) continue;
          const q = idx[j] as number;
          const v = dist(
            L[p] as number,
            A[p] as number,
            B[p] as number,
            L[q] as number,
            A[q] as number,
            B[q] as number,
          );
          if (v < d3) {
            if (v < d1) [d1, d2, d3] = [v, d1, d2];
            else if (v < d2) [d2, d3] = [v, d2];
            else d3 = v;
          }
        }
        own.push((d1 + d2 + d3) / 3);
      }
      own.sort((p, q) => p - q);
      const tau = Math.max(TAU_FLOOR, own[Math.floor(M / 2)] as number);
      // Ortsaufschlag relativ zur nächsten Stichprobe (die Umgebung beginnt je nach Band unterschiedlich weit außen)
      let dmin = 0;
      const pen = (px: number, py: number, qx: number, qy: number) =>
        (tau * Math.max(0, Math.hypot(px - qx, py - qy) - dmin - NEAR_PX)) / SPATIAL;
      for (let s = s0; s < Math.min(N, s0 + 4); s++) {
        const [cx, cy] = c[s] as P;
        const [nx, ny] = nrm[s] as P;
        for (let k = 0; k < NK; k++) {
          const q = s * NK + k;
          if (!valid[q]) continue;
          const px = cx + (k - K) * DELTA * nx;
          const py = cy + (k - K) * DELTA * ny;
          const cl = colL[q] as number;
          const ca = colA[q] as number;
          const cb = colB[q] as number;
          dmin = Number.POSITIVE_INFINITY;
          for (let j = 0; j < M; j++) {
            const r = idx[j] as number;
            dmin = Math.min(dmin, Math.hypot(px - (X[r] as number), py - (Y[r] as number)));
          }
          let d1 = Number.POSITIVE_INFINITY;
          let d2 = d1;
          let d3 = d1;
          for (let j = 0; j < M; j++) {
            const r = idx[j] as number;
            const v =
              dist(cl, ca, cb, L[r] as number, A[r] as number, B[r] as number) +
              pen(px, py, X[r] as number, Y[r] as number);
            if (v < d3) {
              if (v < d1) [d1, d2, d3] = [v, d1, d2];
              else if (v < d2) [d2, d3] = [v, d2];
              else d3 = v;
            }
          }
          const m3 = M >= 3 ? (d1 + d2 + d3) / 3 : d1;
          // Mischungen: kleinster Abstand zu einer Strecke zwischen benachbarten Stichproben
          let mix = Number.POSITIVE_INFINITY;
          for (let e = 0; e < pairs.length; e += 2) {
            const a = pairs[e] as number;
            const b = pairs[e + 1] as number;
            const dl = (L[b] as number) - (L[a] as number);
            const da = (A[b] as number) - (A[a] as number);
            const db = (B[b] as number) - (B[a] as number);
            const l2 = wL * dl * dl + da * da + db * db;
            const t =
              l2 > 0
                ? Math.max(
                    0,
                    Math.min(
                      1,
                      (wL * (cl - (L[a] as number)) * dl +
                        (ca - (A[a] as number)) * da +
                        (cb - (B[a] as number)) * db) /
                        l2,
                    ),
                  )
                : 0;
            const v =
              dist(
                cl,
                ca,
                cb,
                (L[a] as number) + t * dl,
                (A[a] as number) + t * da,
                (B[a] as number) + t * db,
              ) + pen(px, py, X[a] as number, Y[a] as number);
            if (v < mix) mix = v;
          }
          obj[q] = Math.min(1, Math.max(0, (Math.min(m3, 2 * mix) - 1.5 * tau) / (3 * tau)));
        }
      }
    }
    // Mischpixel zwischen zwei Objektfarben (Lack → Scheibe) können zufällig umgebungsfarbig sein: für die
    // Innenseite zählt o über ± 1 px gehoben (Maximum), für die Außenseite der Wert selbst
    const objIn = new Float32Array(N * NK);
    for (let s = 0; s < N; s++) {
      const base = s * NK;
      for (let k = 0; k < NK; k++) {
        let m = 0;
        for (let j = Math.max(0, k - 2); j <= Math.min(NK - 1, k + 2); j++)
          m = Math.max(m, obj[base + j] as number);
        objIn[base + k] = m;
      }
    }
    // Datenkosten: außen nichts Objektfarbiges, innen (6 px) nichts Umgebungsfarbiges, schwacher Zug zur Startlage
    const cost = new Float32Array(N * NK);
    for (let s = 0; s < N; s++) {
      const base = s * NK;
      // außen: die ersten 4 px voll, weiter außen schwach gewichtet (eine dunkle Fläche unter dem Fahrzeug, etwa ein
      // Schatten, darf die Kontur nicht nach außen ziehen); innen: Fenster
      let outer = 0;
      for (let k = NK - 1; k >= 0; k--) {
        if (k + OUTSIDE + 1 < NK) outer -= (1 - FAR_WEIGHT) * (obj[base + k + OUTSIDE + 1] as number);
        let inner = 0;
        for (let j = Math.max(0, k - INSIDE - INSIDE_MORE + 1); j <= k; j++)
          inner += 1 - (objIn[base + j] as number);
        // unmittelbar an der Lage (1 px) zählt der ungehobene Wert: Gegenkraft zum Außenterm, Lage bei o ≈ ½
        for (let j = Math.max(0, k - 1); j <= k; j++) inner += 1 - (obj[base + j] as number);
        const off = (k - K) * DELTA;
        cost[base + k] = valid[base + k]
          ? outer + inner + (options.prior ?? PRIOR) * (off / Math.max(1, options.radius)) ** 2
          : Number.POSITIVE_INFINITY;
        outer += obj[base + k] as number;
      }
    }
    const ks = viterbiCyclic(cost, N, NK, LAMBDA * (options.smooth ?? 1));
    if (!ks) {
      // kein durchgehender Weg: Startkontur unverändert übernehmen statt sie zu verlieren
      const f = new Float64Array(2 * N);
      c.forEach(([x, y], s) => {
        f[2 * s] = x;
        f[2 * s + 1] = y;
      });
      out.push(f);
      continue;
    }
    // Teilpixel: Maximum des Farbgradienten quer zur Kontur (± 1,5 px), nur über dem Rauschen
    const res: P[] = [];
    for (let s = 0; s < N; s++) {
      const [x, y] = c[s] as P;
      const [nx, ny] = nrm[s] as P;
      const k = (ks[s] as number) - K;
      const bx = x + k * DELTA * nx;
      const by = y + k * DELTA * ny;
      const grad = (t: number) => {
        const x0 = bx + (t - 0.25) * nx;
        const y0 = by + (t - 0.25) * ny;
        const x1 = bx + (t + 0.25) * nx;
        const y1 = by + (t + 0.25) * ny;
        return dist(
          sample(Ls, w, h, x0, y0),
          sample(As, w, h, x0, y0),
          sample(Bs, w, h, x0, y0),
          sample(Ls, w, h, x1, y1),
          sample(As, w, h, x1, y1),
          sample(Bs, w, h, x1, y1),
        );
      };
      const ts = [-1.5, -1.25, -1, -0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75, 1, 1.25, 1.5];
      const gs = ts.map(grad);
      let bi = 6;
      for (let i = 0; i < ts.length; i++) if ((gs[i] as number) > (gs[bi] as number)) bi = i;
      let t = 0;
      if ((gs[bi] as number) > TAU_FLOOR) t = ts[bi] as number;
      if ((gs[bi] as number) > TAU_FLOOR && bi > 0 && bi < ts.length - 1) {
        const a = gs[bi - 1] as number;
        const m = gs[bi] as number;
        const b = gs[bi + 1] as number;
        const den = a - 2 * m + b;
        t = (ts[bi] as number) + (den < 0 ? Math.max(-0.25, Math.min(0.25, (0.25 * (a - b)) / den)) : 0);
      }
      res.push([bx + t * nx, by + t * ny]);
    }
    const sm = smoothRing(res, 1);
    out.push(Float64Array.from(sm.flat()));
  }
  return out;
}

/** Zyklischer Viterbi: zwei Durchläufe (frei, dann Start an der Mitte des ersten Wegs festgehalten) */
function viterbiCyclic(cost: Float32Array, N: number, NK: number, lambda = LAMBDA): Int32Array | null {
  const run = (from: number, fixed: number | null): Int32Array | null => {
    const back = new Int8Array(N * NK);
    let prev = new Float64Array(NK);
    let cur = new Float64Array(NK);
    for (let k = 0; k < NK; k++) {
      const c0 = cost[from * NK + k] as number;
      prev[k] = fixed === null ? c0 : k === fixed ? c0 : Number.POSITIVE_INFINITY;
    }
    for (let t = 1; t < N; t++) {
      const s = (from + t) % N;
      for (let k = 0; k < NK; k++) {
        let best = Number.POSITIVE_INFINITY;
        let arg = 0;
        for (let d = -MAX_JUMP; d <= MAX_JUMP; d++) {
          const kp = k + d;
          if (kp < 0 || kp >= NK) continue;
          const v = (prev[kp] as number) + lambda * d * d;
          if (v < best) {
            best = v;
            arg = d;
          }
        }
        cur[k] = best + (cost[s * NK + k] as number);
        back[s * NK + k] = arg;
      }
      [prev, cur] = [cur, prev];
    }
    // Ende: bei festem Start muss der Sprung zurück zum Start erlaubt sein
    let end = -1;
    let bestEnd = Number.POSITIVE_INFINITY;
    for (let k = 0; k < NK; k++) {
      let v = prev[k] as number;
      if (fixed !== null) {
        const d = fixed - k;
        if (Math.abs(d) > MAX_JUMP) continue;
        v += lambda * d * d;
      }
      if (v < bestEnd) {
        bestEnd = v;
        end = k;
      }
    }
    if (end < 0 || !Number.isFinite(bestEnd)) return null;
    const ks = new Int32Array(N);
    let k = end;
    for (let t = N - 1; t >= 0; t--) {
      const s = (from + t) % N;
      ks[s] = k;
      if (t > 0) k += back[s * NK + k] as number;
    }
    return ks;
  };
  const first = run(0, null);
  if (!first) return null;
  const mid = Math.floor(N / 2);
  return run(mid, first[mid] as number) ?? first;
}

/**
 * Feld v ∈ [0, 1] aus Polygonen (Arbeitspixel): innen nach Umlaufzahl (≠ 0), am Rand der Vorzeichenabstand
 * (v = ½ ± d, Iso-Linie 0,5 liegt genau auf dem Polygon); außerhalb des Rechtecks `rect` bleibt `fallback`.
 */
export function polygonField(
  polys: readonly Float64Array[],
  w: number,
  h: number,
  rect: { x0: number; y0: number; x1: number; y1: number },
  fallback: Float32Array,
): Float32Array<ArrayBuffer> {
  const v = Float32Array.from(fallback);
  const wind = new Int32Array(w * h);
  // Umlaufzahl je Pixelmitte per Zeile
  for (let j = rect.y0; j < rect.y1; j++) {
    const y = j + 0.5;
    const xs: [number, number][] = [];
    for (const c of polys) {
      const n = c.length / 2;
      for (let k = 0; k < n; k++) {
        const x0 = c[2 * k] as number;
        const y0 = c[2 * k + 1] as number;
        const x1 = c[(2 * k + 2) % c.length] as number;
        const y1 = c[(2 * k + 3) % c.length] as number;
        if (y0 <= y !== y1 <= y) xs.push([x0 + ((y - y0) * (x1 - x0)) / (y1 - y0), y1 > y0 ? 1 : -1]);
      }
    }
    xs.sort((a, b) => a[0] - b[0]);
    let wn = 0;
    let q = 0;
    for (let i = rect.x0; i < rect.x1; i++) {
      const x = i + 0.5;
      while (q < xs.length && (xs[q] as [number, number])[0] < x) {
        wn += (xs[q] as [number, number])[1];
        q++;
      }
      wind[j * w + i] = wn;
    }
  }
  const dmin = new Float32Array(w * h).fill(1);
  for (const c of polys) {
    const n = c.length / 2;
    for (let k = 0; k < n; k++) {
      const ax = c[2 * k] as number;
      const ay = c[2 * k + 1] as number;
      const bx = c[(2 * k + 2) % c.length] as number;
      const by = c[(2 * k + 3) % c.length] as number;
      const dx = bx - ax;
      const dy = by - ay;
      const l2 = dx * dx + dy * dy;
      for (
        let j = Math.max(rect.y0, Math.floor(Math.min(ay, by) - 1.5));
        j < Math.min(rect.y1, Math.ceil(Math.max(ay, by) + 1.5));
        j++
      )
        for (
          let i = Math.max(rect.x0, Math.floor(Math.min(ax, bx) - 1.5));
          i < Math.min(rect.x1, Math.ceil(Math.max(ax, bx) + 1.5));
          i++
        ) {
          const px = i + 0.5 - ax;
          const py = j + 0.5 - ay;
          const t = l2 > 0 ? Math.max(0, Math.min(1, (px * dx + py * dy) / l2)) : 0;
          const d = Math.hypot(px - t * dx, py - t * dy);
          if (d < (dmin[j * w + i] as number)) dmin[j * w + i] = d;
        }
    }
  }
  for (let j = rect.y0; j < rect.y1; j++)
    for (let i = rect.x0; i < rect.x1; i++) {
      const p = j * w + i;
      const d = Math.min(0.5, dmin[p] as number);
      v[p] = wind[p] !== 0 ? 0.5 + d : 0.5 - d;
    }
  return v;
}

/**
 * Räder ins Feld (Arbeitspixel): unterhalb der Achse (Bogen WHEEL_ARC) gilt der gefittete Reifenkreis
 * (Vorzeichenabstand; Formvorwissen – Schatten am Reifen ziehen den Rand nicht weg),
 * unterhalb der Bodenlinie ist Hintergrund. `band` = halbe Breite der Zone um den Kreis (Arbeitspixel).
 */
export function applyWheels(v: Float32Array, op: ObjectPrep, fit: WheelFit, band: number): void {
  const { w, h } = op;
  const ws = fit.wheels.map((q) => ({
    cx: (q.cx - op.ox) / op.sx,
    cy: (q.cy - op.oy) / op.sy,
    r: q.r / Math.sqrt(op.sx * op.sy),
  }));
  for (const q of ws) {
    const inner = q.r - Math.max(band, 0.4 * q.r);
    // außen bis 0,3 r: neben und unter dem Reifen liegt unterhalb der Achse kein Fahrzeug (nur Schatten, Boden)
    const outer = q.r + Math.max(band, 0.3 * q.r);
    for (let j = Math.max(0, Math.floor(q.cy)); j < Math.min(h, Math.ceil(q.cy + outer + 1)); j++)
      for (
        let i = Math.max(0, Math.floor(q.cx - outer - 1));
        i < Math.min(w, Math.ceil(q.cx + outer + 1));
        i++
      ) {
        const dx = i + 0.5 - q.cx;
        const dy = j + 0.5 - q.cy;
        const d = Math.hypot(dx, dy);
        if (d < inner || d > outer) continue;
        const a = (Math.atan2(dy, dx) * 180) / Math.PI;
        const c = Math.min(1, Math.max(0, 0.5 + (q.r - d)));
        if (a >= WHEEL_ARC[0] && a <= WHEEL_ARC[1]) v[j * w + i] = c;
        // unterhalb der Achse außerhalb des Reifens nur abtragen (Schatten neben dem Reifen), nichts hinzufügen
        else if (d > q.r && dy > 0) v[j * w + i] = Math.min(v[j * w + i] as number, c);
      }
  }
  // Bodenlinie: Gerade durch die tiefsten Reifenpunkte; darunter (bis 2 Radien tief) Hintergrund
  const a = ws[0] as { cx: number; cy: number; r: number };
  const b = ws[1] as { cx: number; cy: number; r: number };
  const ya = a.cy + a.r;
  const yb = b.cy + b.r;
  const slope = (yb - ya) / (b.cx - a.cx || 1);
  const x0 = Math.max(0, Math.floor(Math.min(a.cx, b.cx) - 1.6 * a.r));
  const x1 = Math.min(w, Math.ceil(Math.max(a.cx, b.cx) + 1.6 * b.r));
  for (let i = x0; i < x1; i++) {
    const yg = ya + slope * (i + 0.5 - a.cx);
    for (
      let j = Math.max(0, Math.floor(yg - 1));
      j < Math.min(h, Math.ceil(yg + 2 * Math.max(a.r, b.r)));
      j++
    ) {
      const p = j * w + i;
      v[p] = Math.min(v[p] as number, Math.min(1, Math.max(0, 0.5 - (j + 0.5 - yg))));
    }
  }
}

/** Chamfer-Abstand (3-4, Pixel) zur Menge mask[p] === 1 */
export function chamfer(mask: Uint8Array, w: number, h: number): Float32Array {
  const INF = 1e9;
  const d = new Float32Array(w * h);
  for (let p = 0; p < w * h; p++) d[p] = mask[p] ? 0 : INF;
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? INF : (d[y * w + x] as number));
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const p = y * w + x;
      d[p] = Math.min(
        d[p] as number,
        at(x - 1, y) + 3,
        at(x, y - 1) + 3,
        at(x - 1, y - 1) + 4,
        at(x + 1, y - 1) + 4,
      );
    }
  for (let y = h - 1; y >= 0; y--)
    for (let x = w - 1; x >= 0; x--) {
      const p = y * w + x;
      d[p] = Math.min(
        d[p] as number,
        at(x + 1, y) + 3,
        at(x, y + 1) + 3,
        at(x + 1, y + 1) + 4,
        at(x - 1, y + 1) + 4,
      );
    }
  for (let p = 0; p < w * h; p++) d[p] = (d[p] as number) / 3;
  return d;
}
