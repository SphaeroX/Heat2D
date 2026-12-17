// Spline durch Passpunkte (Task_57): lokaler Hobby-Spline. Richtung am glatten Passpunkt = Tangente des
// Kreises durch ihn und seine Nachbarn, Grifflängen aus Hobbys Geschwindigkeitsfunktion mit der Schranke
// „tension atleast 1“ (keine Schleifen). Ecken und Enden offener Kurven sind Kettenenden (gespiegelte
// Kreistangente), zwei Kettenenden nacheinander ergeben eine Strecke. Herleitung und Orakel:
// docs/research/Task_57-passpunkt-spline.md. Kein DOM.

import type { PathNode } from "./types";

type V = [number, number];

/** Passpunkt (Welt- oder lokale Koordinaten, m). */
export interface FitPoint {
  x: number;
  y: number;
  /** Eckpunkt (Knick): Kettenende */
  corner?: boolean;
  /** vorgegebene Tangente: Ausgangsgriff (relativ, m), Eingangsgriff = −tangent */
  tangent?: readonly [number, number];
  /** fester Knoten: Griffe [ix, iy, ox, oy] unverändert (Knotenbearbeitung) */
  handles?: readonly [number, number, number, number];
  /**
   * vorgegebene Laufrichtung, Grifflängen nach Hobby (Task_72): tangentialer Anschluss einer Kette an eine
   * Strecke; gilt auch an Kettenenden (dort sonst gespiegelte Kreistangente)
   */
  dir?: readonly [number, number];
}

const SQRT5 = Math.sqrt(5);

/**
 * Hobbys Geschwindigkeit f(θ, φ): Grifflänge am Segmentanfang in Sehnenlängen (Spannung 1), höchstens 4
 * (METAFONT `velocity`).
 */
export function hobbyVelocity(theta: number, phi: number): number {
  const st = Math.sin(theta);
  const sf = Math.sin(phi);
  const ct = Math.cos(theta);
  const cf = Math.cos(phi);
  const num = 2 + Math.SQRT2 * (st - sf / 16) * (sf - st / 16) * (ct - cf);
  const den = 3 * (1 + 0.5 * (SQRT5 - 1) * ct + 0.5 * (3 - SQRT5) * cf);
  return den > 0 && num < 4 * den ? num / den : 4;
}

const len = (v: readonly number[]) => Math.hypot(v[0] as number, v[1] as number);
const unit = (v: V): V | null => {
  const l = len(v);
  return l > 0 ? [v[0] / l, v[1] / l] : null;
};
const ang = (a: V, b: V) => Math.atan2(a[0] * b[1] - a[1] * b[0], a[0] * b[0] + a[1] * b[1]);

/** Tangente des Kreises durch p−, p, p+ in p (Laufrichtung). */
function circleDir(pm: V, p: V, pp: V): V | null {
  const a: V = [p[0] - pm[0], p[1] - pm[1]];
  const b: V = [pp[0] - p[0], pp[1] - p[1]];
  const la = len(a);
  const lb = len(b);
  if (la === 0) return unit(b);
  if (lb === 0) return unit(a);
  const t: V = [(a[0] / la) * lb + (b[0] / lb) * la, (a[1] / la) * lb + (b[1] / lb) * la];
  // Kehrtwende mit gleichen Längen: senkrecht zur Sehne
  return unit(t) ?? [-a[1] / la, a[0] / la];
}

/** Spiegelung der Richtung d an der Sehnenrichtung c (Kreis-Ende einer Kette). */
function reflect(d: V, c: V): V {
  const k = 2 * (d[0] * c[0] + d[1] * c[1]);
  return [k * c[0] - d[0], k * c[1] - d[1]];
}

/**
 * Kubische Bézier-Knoten durch die Passpunkte (Griffe relativ wie im Pfadformat). `closed`: periodisch,
 * sonst offen mit Kettenenden an Anfang und Ende. Knoten ohne Griffe als `[x, y]`.
 */
export function fitSpline(points: readonly FitPoint[], closed: boolean): PathNode[] {
  const n = points.length;
  if (n === 0) return [];
  const P: V[] = points.map((p) => [p.x, p.y]);
  const cyc = closed && n >= 3;
  const prev = (i: number) => (i > 0 ? i - 1 : cyc ? n - 1 : -1);
  const next = (i: number) => (i < n - 1 ? i + 1 : cyc ? 0 : -1);
  const fixedH = (i: number) => points[i]?.handles;
  // Kettenende: Ecke oder Ende der offenen Kurve (fest gilt nicht als Ende, liefert eigene Richtungen)
  const isEnd = (i: number) => !fixedH(i) && (points[i]?.corner === true || prev(i) < 0 || next(i) < 0);
  // vorgegebene Richtung (Task_72), auch an Kettenenden
  const dirOf = (i: number): V | null => {
    const d = points[i]?.dir;
    return d && !fixedH(i) ? unit([d[0], d[1]]) : null;
  };
  /** Kettenende ohne eigene Richtung */
  const free = (i: number) => isEnd(i) && !dirOf(i);

  // 1. Richtungen glatter Knoten (automatisch, Vorgabe, fest)
  const dIn: (V | null)[] = new Array(n).fill(null);
  const dOut: (V | null)[] = new Array(n).fill(null);
  for (let i = 0; i < n; i++) {
    const h = fixedH(i);
    if (h) {
      dIn[i] = unit([-h[0], -h[1]]);
      dOut[i] = unit([h[2], h[3]]);
      continue;
    }
    const dv = dirOf(i);
    if (dv) {
      dIn[i] = dv;
      dOut[i] = dv;
      continue;
    }
    if (isEnd(i)) continue;
    const t = points[i]?.tangent;
    const d = (t && unit([t[0], t[1]])) || circleDir(P[prev(i)] as V, P[i] as V, P[next(i)] as V);
    dIn[i] = d;
    dOut[i] = d;
  }
  // 2. Kettenenden und fehlende Seiten fester Knoten: gespiegelte Nachbarrichtung
  const straight: boolean[] = new Array(n).fill(false); // Segment i → next(i) gerade
  const segs = cyc ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const j = next(i);
    const c = unit([(P[j] as V)[0] - (P[i] as V)[0], (P[j] as V)[1] - (P[i] as V)[1]]);
    if (!c) {
      straight[i] = true;
      continue;
    }
    const a = free(i) ? null : dOut[i];
    const b = free(j) ? null : dIn[j];
    if (!a && !b) {
      straight[i] = true;
      continue;
    }
    if (!a) dOut[i] = reflect(b as V, c);
    if (!b) dIn[j] = reflect(a as V, c);
  }

  // 3. Grifflängen je Segment
  const hIn: V[] = P.map(() => [0, 0]);
  const hOut: V[] = P.map(() => [0, 0]);
  for (let i = 0; i < segs; i++) {
    if (straight[i]) continue;
    const j = next(i);
    const ch: V = [(P[j] as V)[0] - (P[i] as V)[0], (P[j] as V)[1] - (P[i] as V)[1]];
    const L = len(ch);
    const u = dOut[i] as V;
    const w = dIn[j] as V;
    const theta = ang(ch, u);
    const phi = ang(w, ch);
    let a = hobbyVelocity(theta, phi);
    let b = hobbyVelocity(phi, theta);
    const st = Math.sin(theta);
    const sf = Math.sin(phi);
    if ((st >= 0 && sf >= 0) || (st <= 0 && sf <= 0)) {
      // „tension atleast 1“: Griffe nicht über den Schnittpunkt der Tangenten hinaus
      const sine = Math.abs(st) * Math.cos(phi) + Math.abs(sf) * Math.cos(theta);
      if (sine > 0) {
        a = Math.min(a, Math.abs(sf) / sine);
        b = Math.min(b, Math.abs(st) / sine);
      }
    }
    hOut[i] = [u[0] * a * L, u[1] * a * L];
    hIn[j] = [-w[0] * b * L, -w[1] * b * L];
  }

  // 4. Vorgaben und feste Knoten überschreiben
  return points.map((p, i): PathNode => {
    let [ix, iy] = hIn[i] as V;
    let [ox, oy] = hOut[i] as V;
    if (p.handles) [ix, iy, ox, oy] = p.handles;
    else if (p.tangent && !isEnd(i) && (p.tangent[0] !== 0 || p.tangent[1] !== 0)) {
      [ox, oy] = p.tangent;
      [ix, iy] = [-p.tangent[0], -p.tangent[1]];
    }
    return ix === 0 && iy === 0 && ox === 0 && oy === 0 ? [p.x, p.y] : [p.x, p.y, ix, iy, ox, oy];
  });
}

const handlesOf = (n: PathNode): [number, number, number, number] =>
  n.length === 6 ? [n[2], n[3], n[4], n[5]] : [0, 0, 0, 0];

/** Knick: Griffe nicht gegenläufig parallel oder einer bzw. beide null. */
function isKink(n: PathNode): boolean {
  const [ix, iy, ox, oy] = handlesOf(n);
  const li = Math.hypot(ix, iy);
  const lo = Math.hypot(ox, oy);
  if (li === 0 || lo === 0) return true;
  return Math.abs(ix * oy - iy * ox) > 1e-9 * li * lo || ix * ox + iy * oy >= 0;
}

/**
 * Erkennt die automatischen Knoten einer geschlossenen Kontur (Aufarbeitung Abschnitt 6): Ergebnis sind
 * Passpunkte für `fitSpline` – automatisch glatt `{x, y}`, automatisch Ecke `{x, y, corner}`, fest
 * `{x, y, handles}`. `fitSpline(classifyContour(c), true)` gibt die Kontur (bis auf Rundung) zurück.
 */
export function classifyContour(contour: readonly PathNode[]): FitPoint[] {
  const n = contour.length;
  const specs: FitPoint[] = contour.map((k) =>
    isKink(k) ? { x: k[0], y: k[1], corner: true } : { x: k[0], y: k[1] },
  );
  if (n < 3) return contour.map((k) => ({ x: k[0], y: k[1], handles: handlesOf(k) }));
  let size = 0;
  for (const k of contour) size = Math.max(size, Math.abs(k[0]), Math.abs(k[1]));
  for (let i = 0; i < n; i++) {
    const a = contour[i] as PathNode;
    const b = contour[(i + 1) % n] as PathNode;
    size = Math.max(size, Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const tol = 1e-9 * Math.max(size, 1e-12);
  const dirTol = 1e-9;
  for (let iter = 0; iter <= n; iter++) {
    const fit = fitSpline(specs, true);
    const dirMis: number[] = [];
    const lenMis: number[] = [];
    for (let i = 0; i < n; i++) {
      if (specs[i]?.handles) continue;
      const h = handlesOf(contour[i] as PathNode);
      const f = handlesOf(fit[i] as PathNode);
      let dirBad = false;
      let lenBad = false;
      for (const s of [0, 2]) {
        const lh = Math.hypot(h[s] as number, h[s + 1] as number);
        const lf = Math.hypot(f[s] as number, f[s + 1] as number);
        if ((lh === 0) !== (lf === 0)) dirBad = true;
        else if (lh > 0) {
          const cr = Math.abs(
            (h[s] as number) * (f[s + 1] as number) - (h[s + 1] as number) * (f[s] as number),
          );
          const dt = (h[s] as number) * (f[s] as number) + (h[s + 1] as number) * (f[s + 1] as number);
          if (cr > dirTol * lh * lf || dt <= 0) dirBad = true;
          else if (Math.abs(lh - lf) > tol) lenBad = true;
        }
      }
      if (dirBad) dirMis.push(i);
      else if (lenBad) lenMis.push(i);
    }
    const fix = dirMis.length > 0 ? dirMis : lenMis;
    if (fix.length === 0) break;
    for (const i of fix) {
      const k = contour[i] as PathNode;
      specs[i] = { x: k[0], y: k[1], handles: handlesOf(k) };
    }
  }
  return specs;
}
