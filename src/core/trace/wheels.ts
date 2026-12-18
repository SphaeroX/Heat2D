// Räder erkennen (Task_78): Seitenansicht eines Fahrzeugs → zwei Reifenkreise und die Bodenlinie darunter.
// 1. Kreismittelpunkte per Hough mit Gradientenrichtung (Duda & Hart 1972; zweistufig nach Yuen et al. 1990): jedes
//    starke Kantenpixel stimmt entlang seiner Gradientenrichtung (beide Vorzeichen) für Mittelpunkte im Radiusbereich.
// 2. Reifenradius je Kandidat: Maximum des mittleren radialen Helligkeitsanstiegs (dunkler Reifen → hellerer Grund)
//    über den unteren Bogen (oben verdeckt das Radhaus), außerhalb des stärksten Abfalls (Felgenrand). Die Mittelung über ≈ 100–200 Bogenpixel hebt die schwache
//    Kante Reifen/Schatten aus dem Pflasterrauschen; Felgen- und Nabenkanten haben das andere Vorzeichen.
// 3. Paar ähnlicher Kreise auf ähnlicher Höhe; Feinlage per Strahlen (Kante je Strahl, Teilpixel) und algebraischem
//    Kreisausgleich (Kåsa 1976) mit Ausreißerabwurf. Bodenlinie = Gerade durch die tiefsten Punkte beider Reifen.
// Festlegungen: docs/research/Task_78-fahrzeugkontur.md, Abschnitt 2.4.

import { sample } from "./livewire";
import type { ObjectPrep } from "./object";
import { type Frame, gaussBlur } from "./trace";

export interface Wheel {
  /** Mittelpunkt und Reifenradius in Bildpixeln */
  cx: number;
  cy: number;
  r: number;
}

export interface WheelFit {
  wheels: [Wheel, Wheel];
  /** Bodenlinie durch die tiefsten Reifenpunkte: Höhe in der Mitte zwischen den Rädern (Bildpixel), Winkel in Grad
   * (positiv = rechts tiefer), Endpunkte */
  ground: { y: number; angle: number; a: [number, number]; b: [number, number] };
}

/** Radiusbereich relativ zur Breite des Suchbereichs (Reifen 3–16 % der Fahrzeuglänge) */
const R_MIN = 0.03;
const R_MAX = 0.16;
/** Anteil der stärksten Kantenpixel, die stimmen */
const STRONG = 0.1;
/** Mittelpunkte nur im unteren Teil des Suchbereichs (Anteil der Höhe von oben) */
const LOWER = 0.4;
/** unterer Bogen für Radius und Feinlage (Grad, y nach unten: 90° = senkrecht nach unten) */
const ARC: [number, number] = [20, 160];
/** kleinster mittlerer Helligkeitsanstieg an der Reifenkante (Oklab L je 0,5 px), darunter kein Rad */
const MIN_STEP = 0.004;

interface Candidate {
  x: number;
  y: number;
  votes: number;
  r: number;
  step: number;
}

/** Kreis durch Punkte nach Kåsa: x² + y² + Dx + Ey + F = 0 im Ausgleich */
export function fitCircle(pts: readonly [number, number][]): { cx: number; cy: number; r: number } | null {
  if (pts.length < 3) return null;
  let mx = 0;
  let my = 0;
  for (const [x, y] of pts) {
    mx += x;
    my += y;
  }
  mx /= pts.length;
  my /= pts.length;
  // zentriert rechnen (Kondition)
  let suu = 0;
  let svv = 0;
  let suv = 0;
  let suuu = 0;
  let svvv = 0;
  let suvv = 0;
  let svuu = 0;
  for (const [x, y] of pts) {
    const u = x - mx;
    const v = y - my;
    suu += u * u;
    svv += v * v;
    suv += u * v;
    suuu += u * u * u;
    svvv += v * v * v;
    suvv += u * v * v;
    svuu += v * u * u;
  }
  const det = suu * svv - suv * suv;
  if (Math.abs(det) < 1e-12) return null;
  const b1 = 0.5 * (suuu + suvv);
  const b2 = 0.5 * (svvv + svuu);
  const uc = (b1 * svv - b2 * suv) / det;
  const vc = (b2 * suu - b1 * suv) / det;
  const r = Math.sqrt(uc * uc + vc * vc + (suu + svv) / pts.length);
  return { cx: uc + mx, cy: vc + my, r };
}

/** Mittlerer radialer Anstieg dL/dr über den unteren Bogen (je 0,5 px), Radien r0 … r1 in Schritten von 0,5 */
function radialSteps(L: Float32Array, w: number, h: number, cx: number, cy: number, r0: number, r1: number) {
  const n = Math.max(2, Math.round((r1 - r0) / 0.5) + 1);
  const mean = new Float64Array(n + 1);
  const rs = Array.from({ length: n + 1 }, (_, k) => r0 - 0.25 + k * 0.5);
  for (let k = 0; k <= n; k++) {
    const r = rs[k] as number;
    const m = Math.max(16, Math.round(((ARC[1] - ARC[0]) * Math.PI * r) / 180));
    let s = 0;
    for (let q = 0; q < m; q++) {
      const a = ((ARC[0] + ((ARC[1] - ARC[0]) * (q + 0.5)) / m) * Math.PI) / 180;
      s += sample(L, w, h, cx + r * Math.cos(a), cy + r * Math.sin(a));
    }
    mean[k] = s / m;
  }
  // Anstieg zwischen benachbarten Radien, an der Stelle r0 + k·0,5
  return Array.from({ length: n }, (_, k) => ({
    r: r0 + k * 0.5,
    d: (mean[k + 1] as number) - (mean[k] as number),
  }));
}

/** Kante je Strahl (größter Anstieg dunkel → hell nach außen) nahe r, Teilpixel per Parabel */
function rayEdges(
  L: Float32Array,
  w: number,
  h: number,
  c: { cx: number; cy: number; r: number },
  span: number,
) {
  const pts: [number, number][] = [];
  for (let deg = ARC[0] - 10; deg <= ARC[1] + 10; deg += 2.5) {
    const a = (deg * Math.PI) / 180;
    const ux = Math.cos(a);
    const uy = Math.sin(a);
    const at = (r: number) => sample(L, w, h, c.cx + r * ux, c.cy + r * uy);
    let best = -1;
    let bestD = -Infinity;
    const ds: number[] = [];
    for (let k = 0; ; k++) {
      const r = c.r - span + k * 0.25;
      if (r > c.r + span) break;
      const d = at(r + 0.5) - at(r - 0.5);
      ds.push(d);
      if (d > bestD) {
        bestD = d;
        best = k;
      }
    }
    if (bestD < MIN_STEP || best <= 0 || best >= ds.length - 1) continue;
    const a0 = ds[best - 1] as number;
    const a2 = ds[best + 1] as number;
    const den = a0 - 2 * bestD + a2;
    const off = den < 0 ? Math.max(-0.5, Math.min(0.5, (0.5 * (a0 - a2)) / den)) : 0;
    const r = c.r - span + (best + off) * 0.25;
    pts.push([c.cx + r * ux, c.cy + r * uy]);
  }
  return pts;
}

/** Feinlage: Strahlkanten → Kreisausgleich, Ausreißer > 1,5 px verwerfen, zweimal */
function refineWheel(L: Float32Array, w: number, h: number, c: { cx: number; cy: number; r: number }) {
  let cur = c;
  for (let it = 0; it < 3; it++) {
    const pts = rayEdges(L, w, h, cur, it === 0 ? 3 : 2);
    let fit = fitCircle(pts);
    if (!fit) return null;
    const keep = pts.filter(
      ([x, y]) =>
        Math.abs(Math.hypot(x - (fit as Wheel).cx, y - (fit as Wheel).cy) - (fit as Wheel).r) <= 1.5,
    );
    if (keep.length >= 8) fit = fitCircle(keep) ?? fit;
    if (Math.hypot(fit.cx - cur.cx, fit.cy - cur.cy) > 4 || Math.abs(fit.r - cur.r) > 4) return null;
    cur = fit;
  }
  return cur;
}

/**
 * Zwei Räder und die Bodenlinie im Rahmen `frame` (Bildanteile; null = ganzes Bild) suchen. null, wenn kein
 * passendes Paar (ähnliche Radien, ähnliche Höhe, deutlicher Abstand, sichtbare Reifenkante) gefunden wird.
 */
export function detectWheels(op: ObjectPrep, frame: Frame | null): WheelFit | null {
  const { w, h } = op;
  const f = frame ?? [0, 0, 1, 1];
  const toW = (u: number, v: number): [number, number] => [
    (u * op.imageWidth - op.ox) / op.sx,
    (v * op.imageHeight - op.oy) / op.sy,
  ];
  const [bx0, by0] = toW(Math.min(f[0], f[2]), Math.min(f[1], f[3]));
  const [bx1, by1] = toW(Math.max(f[0], f[2]), Math.max(f[1], f[3]));
  const box = {
    x0: Math.max(1, Math.floor(bx0)),
    y0: Math.max(1, Math.floor(by0)),
    x1: Math.min(w - 1, Math.ceil(bx1)),
    y1: Math.min(h - 1, Math.ceil(by1)),
  };
  const bw = box.x1 - box.x0;
  const bh = box.y1 - box.y0;
  if (bw < 16 || bh < 8) return null;
  const L = gaussBlur(op.L, w, h, 1.5);
  // Gradient der Helligkeit im Suchbereich
  const gx = new Float32Array(w * h);
  const gy = new Float32Array(w * h);
  const mags: number[] = [];
  for (let j = box.y0; j < box.y1; j++)
    for (let i = box.x0; i < box.x1; i++) {
      const p = j * w + i;
      const a = L[p - w - 1] as number;
      const b = L[p - w] as number;
      const c = L[p - w + 1] as number;
      const d = L[p - 1] as number;
      const e = L[p + 1] as number;
      const f2 = L[p + w - 1] as number;
      const g = L[p + w] as number;
      const k = L[p + w + 1] as number;
      gx[p] = (c + 2 * e + k - a - 2 * d - f2) / 8;
      gy[p] = (f2 + 2 * g + k - a - 2 * b - c) / 8;
      mags.push(Math.hypot(gx[p] as number, gy[p] as number));
    }
  mags.sort((a, b) => a - b);
  const thr = Math.max(0.004, mags[Math.floor((1 - STRONG) * mags.length)] ?? 0);
  const rMin = Math.max(3, R_MIN * bw);
  const rMax = Math.max(rMin + 2, R_MAX * bw);
  const yLow = box.y0 + LOWER * bh;
  const acc = new Float32Array(w * h);
  for (let j = box.y0; j < box.y1; j++)
    for (let i = box.x0; i < box.x1; i++) {
      const p = j * w + i;
      const m = Math.hypot(gx[p] as number, gy[p] as number);
      if (m < thr) continue;
      const ux = (gx[p] as number) / m;
      const uy = (gy[p] as number) / m;
      for (let r = rMin; r <= rMax; r += 1)
        for (const s of [1, -1]) {
          const X = Math.floor(i + 0.5 + s * r * ux);
          const Y = Math.floor(j + 0.5 + s * r * uy);
          if (X < box.x0 || X >= box.x1 || Y < yLow || Y >= box.y1) continue;
          acc[Y * w + X] = (acc[Y * w + X] as number) + 1;
        }
    }
  const A = gaussBlur(acc, w, h, 1.5);
  // lokale Maxima (7 × 7) im unteren Teil
  const cands: Candidate[] = [];
  for (let j = Math.ceil(yLow); j < box.y1; j++)
    for (let i = box.x0; i < box.x1; i++) {
      const v = A[j * w + i] as number;
      if (v <= 0) continue;
      let peak = true;
      for (let dj = -3; dj <= 3 && peak; dj++)
        for (let di = -3; di <= 3; di++) {
          if (!di && !dj) continue;
          const J = j + dj;
          const I = i + di;
          if (J < 0 || I < 0 || J >= h || I >= w) continue;
          if ((A[J * w + I] as number) > v || ((A[J * w + I] as number) === v && J * w + I < j * w + i)) {
            peak = false;
            break;
          }
        }
      if (peak) cands.push({ x: i + 0.5, y: j + 0.5, votes: v, r: 0, step: 0 });
    }
  cands.sort((a, b) => b.votes - a.votes);
  const top = cands.slice(0, 16);
  for (const c of top) {
    const steps = radialSteps(L, w, h, c.x, c.y, rMin * 0.5, rMax + 2);
    // Felge/Nabe: stärkster Abfall hell → dunkel nach außen; die Reifenkante liegt außerhalb davon (sonst wäre der
    // Innenring einer Speichenfelge – dunkle Zwischenräume → heller Felgenring – der größte Anstieg)
    let neg = steps[0] as { r: number; d: number };
    for (const s of steps) if (s.d < neg.d) neg = s;
    const after = neg.d < -3 * MIN_STEP ? steps.filter((s) => s.r > neg.r + 1) : steps;
    let best = { r: 0, d: -Infinity };
    for (const s of after) if (s.r >= rMin && s.d > best.d) best = s;
    c.r = best.r;
    c.step = best.d;
  }
  const ok = top.filter((c) => c.step >= MIN_STEP && c.r < rMax + 1);
  let pair: [Candidate, Candidate] | null = null;
  let pairScore = -Infinity;
  for (let a = 0; a < ok.length; a++)
    for (let b = a + 1; b < ok.length; b++) {
      const p = ok[a] as Candidate;
      const q = ok[b] as Candidate;
      const dx = Math.abs(p.x - q.x);
      const rr = Math.max(p.r, q.r);
      if (dx < 3 * rr || Math.abs(p.y - q.y) > 0.25 * dx) continue;
      if (Math.max(p.r, q.r) / Math.min(p.r, q.r) > 1.3) continue;
      const score = p.step * Math.sqrt(p.votes) + q.step * Math.sqrt(q.votes);
      if (score > pairScore) {
        pairScore = score;
        pair = [p, q];
      }
    }
  if (!pair) return null;
  const fine = pair.map((c) => refineWheel(L, w, h, { cx: c.x, cy: c.y, r: c.r }));
  if (!fine[0] || !fine[1]) return null;
  const toImg = (c: { cx: number; cy: number; r: number }): Wheel => ({
    cx: op.ox + c.cx * op.sx,
    cy: op.oy + c.cy * op.sy,
    r: c.r * Math.sqrt(op.sx * op.sy),
  });
  const ws = fine.map((c) => toImg(c as Wheel)).sort((a, b) => a.cx - b.cx) as [Wheel, Wheel];
  const a: [number, number] = [ws[0].cx, ws[0].cy + ws[0].r];
  const b: [number, number] = [ws[1].cx, ws[1].cy + ws[1].r];
  return {
    wheels: ws,
    ground: {
      y: (a[1] + b[1]) / 2,
      angle: (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI,
      a,
      b,
    },
  };
}
