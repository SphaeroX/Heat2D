// Freihand (Task_23): Strich in Bildschirmpixeln → geschlossene Pfadform. Ablauf und Schwellen:
// docs/research/Task_23-freiform-splines.md, Abschnitt 5. Eigene Umsetzung nach Ramer (1972),
// Douglas/Peucker (1973) und P. J. Schneider, „An Algorithm for Automatically Fitting Digitized Curves“,
// Graphics Gems (1990). Kein DOM.

import { type Cubic, type PathGeometry, pathLocalBox, validatePath } from "./path";
import type { PathNode, Transform } from "./types";

type Pt = readonly [number, number];

/** Schwellen in Bildschirmpixeln (unabhängig vom Zoom). */
export const FREEHAND = {
  /** Mindestabstand aufeinanderfolgender Abtastpunkte (Zittern) */
  minStep: 2,
  /** Ramer–Douglas–Peucker */
  rdpEps: 1,
  /** Richtungsänderung, ab der ein Eckknoten entsteht (rad) */
  cornerAngle: Math.PI / 3,
  /** größter Abstand Kurve ↔ Abtastpunkte */
  fitTol: 2,
  /** Anteil der Bogenlänge am Anfang und Ende, in dem ein Kringel abgeschnitten wird */
  loopWindow: 0.15,
  /** Bogenlänge, über die die Richtung an einem möglichen Eckknoten gemessen wird (gegen Rauschen) */
  cornerSpan: 8,
  /** kleinste Ausdehnung eines Strichs */
  minExtent: 6,
} as const;

const sub = (a: Pt, b: Pt): [number, number] => [a[0] - b[0], a[1] - b[1]];
const len = (a: Pt) => Math.hypot(a[0], a[1]);
function unit(a: Pt): [number, number] {
  const l = len(a);
  return l > 0 ? [a[0] / l, a[1] / l] : [1, 0];
}

function segDist(p: Pt, a: Pt, b: Pt): number {
  const e = sub(b, a);
  const l2 = e[0] * e[0] + e[1] * e[1];
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * e[0] + (p[1] - a[1]) * e[1]) / l2)) : 0;
  return Math.hypot(p[0] - a[0] - t * e[0], p[1] - a[1] - t * e[1]);
}

/** Ramer–Douglas–Peucker: Indizes der behaltenen Punkte (aufsteigend, Anfang und Ende immer). */
export function simplifyRdp(pts: readonly Pt[], eps: number): number[] {
  const n = pts.length;
  if (n <= 2) return pts.map((_, i) => i);
  const keep = new Uint8Array(n);
  keep[0] = keep[n - 1] = 1;
  const stack: [number, number][] = [[0, n - 1]];
  while (stack.length > 0) {
    const [a, b] = stack.pop() as [number, number];
    let best = -1;
    let bi = -1;
    for (let i = a + 1; i < b; i++) {
      const d = segDist(pts[i] as Pt, pts[a] as Pt, pts[b] as Pt);
      if (d > best) {
        best = d;
        bi = i;
      }
    }
    if (best > eps) {
      keep[bi] = 1;
      stack.push([a, bi], [bi, b]);
    }
  }
  const out: number[] = [];
  keep.forEach((k, i) => {
    if (k) out.push(i);
  });
  return out;
}

// ---------- Schneider ----------

function bez(c: Cubic, t: number): [number, number] {
  const s = 1 - t;
  const b0 = s * s * s;
  const b1 = 3 * s * s * t;
  const b2 = 3 * s * t * t;
  const b3 = t * t * t;
  return [b0 * c[0] + b1 * c[2] + b2 * c[4] + b3 * c[6], b0 * c[1] + b1 * c[3] + b2 * c[5] + b3 * c[7]];
}

function bezD1(c: Cubic, t: number): [number, number] {
  const s = 1 - t;
  return [
    3 * s * s * (c[2] - c[0]) + 6 * s * t * (c[4] - c[2]) + 3 * t * t * (c[6] - c[4]),
    3 * s * s * (c[3] - c[1]) + 6 * s * t * (c[5] - c[3]) + 3 * t * t * (c[7] - c[5]),
  ];
}

function bezD2(c: Cubic, t: number): [number, number] {
  const s = 1 - t;
  return [
    6 * s * (c[4] - 2 * c[2] + c[0]) + 6 * t * (c[6] - 2 * c[4] + c[2]),
    6 * s * (c[5] - 2 * c[3] + c[1]) + 6 * t * (c[7] - 2 * c[5] + c[3]),
  ];
}

function chordParams(d: readonly Pt[], first: number, last: number): number[] {
  const u = [0];
  for (let i = first + 1; i <= last; i++)
    u.push((u[u.length - 1] as number) + len(sub(d[i] as Pt, d[i - 1] as Pt)));
  const total = u[u.length - 1] as number;
  return u.map((v) => (total > 0 ? v / total : 0));
}

function generate(d: readonly Pt[], first: number, last: number, u: number[], t1: Pt, t2: Pt): Cubic {
  const p0 = d[first] as Pt;
  const p3 = d[last] as Pt;
  let c00 = 0;
  let c01 = 0;
  let c11 = 0;
  let x0 = 0;
  let x1 = 0;
  for (let i = 0; i < u.length; i++) {
    const t = u[i] as number;
    const s = 1 - t;
    const b0 = s * s * s;
    const b1 = 3 * s * s * t;
    const b2 = 3 * s * t * t;
    const b3 = t * t * t;
    const a0: Pt = [t1[0] * b1, t1[1] * b1];
    const a1: Pt = [t2[0] * b2, t2[1] * b2];
    c00 += a0[0] * a0[0] + a0[1] * a0[1];
    c01 += a0[0] * a1[0] + a0[1] * a1[1];
    c11 += a1[0] * a1[0] + a1[1] * a1[1];
    const p = d[first + i] as Pt;
    const tx = p[0] - (p0[0] * (b0 + b1) + p3[0] * (b2 + b3));
    const ty = p[1] - (p0[1] * (b0 + b1) + p3[1] * (b2 + b3));
    x0 += a0[0] * tx + a0[1] * ty;
    x1 += a1[0] * tx + a1[1] * ty;
  }
  const det = c00 * c11 - c01 * c01;
  const seg = len(sub(p3, p0));
  let al = det !== 0 ? (x0 * c11 - x1 * c01) / det : 0;
  let ar = det !== 0 ? (c00 * x1 - c01 * x0) / det : 0;
  if (al < 1e-6 * seg || ar < 1e-6 * seg) al = ar = seg / 3;
  return [
    p0[0],
    p0[1],
    p0[0] + t1[0] * al,
    p0[1] + t1[1] * al,
    p3[0] + t2[0] * ar,
    p3[1] + t2[1] * ar,
    p3[0],
    p3[1],
  ];
}

function maxError(d: readonly Pt[], first: number, last: number, c: Cubic, u: number[]): [number, number] {
  let mx = 0;
  let split = Math.floor((first + last) / 2);
  for (let i = first + 1; i < last; i++) {
    const p = bez(c, u[i - first] as number);
    const e = (p[0] - (d[i] as Pt)[0]) ** 2 + (p[1] - (d[i] as Pt)[1]) ** 2;
    if (e >= mx) {
      mx = e;
      split = i;
    }
  }
  return [mx, split];
}

function reparam(d: readonly Pt[], first: number, c: Cubic, u: number[]): number[] {
  return u.map((t, i) => {
    const p = d[first + i] as Pt;
    const q = bez(c, t);
    const q1 = bezD1(c, t);
    const q2 = bezD2(c, t);
    const num = (q[0] - p[0]) * q1[0] + (q[1] - p[1]) * q1[1];
    const den = q1[0] * q1[0] + q1[1] * q1[1] + (q[0] - p[0]) * q2[0] + (q[1] - p[1]) * q2[1];
    if (den === 0) return t;
    return Math.min(1, Math.max(0, t - num / den));
  });
}

function fitRec(
  d: readonly Pt[],
  first: number,
  last: number,
  t1: Pt,
  t2: Pt,
  err2: number,
  out: Cubic[],
): void {
  const p0 = d[first] as Pt;
  const p3 = d[last] as Pt;
  if (last - first === 1) {
    const dist = len(sub(p3, p0)) / 3;
    out.push([
      p0[0],
      p0[1],
      p0[0] + t1[0] * dist,
      p0[1] + t1[1] * dist,
      p3[0] + t2[0] * dist,
      p3[1] + t2[1] * dist,
      p3[0],
      p3[1],
    ]);
    return;
  }
  let u = chordParams(d, first, last);
  let c = generate(d, first, last, u, t1, t2);
  let [e, split] = maxError(d, first, last, c, u);
  if (e < err2) {
    out.push(c);
    return;
  }
  if (e < 256 * err2) {
    for (let k = 0; k < 16; k++) {
      u = reparam(d, first, c, u);
      c = generate(d, first, last, u, t1, t2);
      [e, split] = maxError(d, first, last, c, u);
      if (e < err2) {
        out.push(c);
        return;
      }
    }
  }
  const center = unit(sub(d[split - 1] as Pt, d[split + 1] as Pt));
  fitRec(d, first, split, t1, center, err2, out);
  fitRec(d, split, last, [-center[0], -center[1]], t2, err2, out);
}

/** Tangente am Ende p0 aus p0, p1, p2 (Ableitung der Parabel mit Sehnenlängen-Parametern, 2. Ordnung). */
function endTangent(p0: Pt, p1: Pt, p2: Pt | undefined): [number, number] {
  if (!p2) return unit(sub(p1, p0));
  const s1 = len(sub(p1, p0));
  const s2 = s1 + len(sub(p2, p1));
  if (s1 === 0 || s2 === s1) return unit(sub(p1, p0));
  const a = -(s1 + s2) / (s1 * s2);
  const b = s2 / (s1 * (s2 - s1));
  const c = -s1 / (s2 * (s2 - s1));
  return unit([a * p0[0] + b * p1[0] + c * p2[0], a * p0[1] + b * p1[1] + c * p2[1]]);
}

/**
 * Passt kubische Segmente an die Punktfolge an (größter Abstand ≤ `tol`). `closed`: letzter Punkt = erster,
 * gemeinsame Tangente am Anfang (kein Knick). Tangenten an den Enden sonst aus den Nachbarpunkten.
 */
export function fitCubics(pts: readonly Pt[], tol: number, opts: { closed?: boolean } = {}): Cubic[] {
  const d = pts.slice();
  const n = d.length;
  if (n < 2) return [];
  let t1: Pt;
  let t2: Pt;
  if (opts.closed) {
    d[n - 1] = d[0] as Pt;
    const t = unit(sub(d[1] as Pt, d[n - 2] as Pt));
    t1 = t;
    t2 = [-t[0], -t[1]];
  } else {
    t1 = endTangent(d[0] as Pt, d[1] as Pt, d[2]);
    t2 = endTangent(d[n - 1] as Pt, d[n - 2] as Pt, d[n - 3]);
  }
  const out: Cubic[] = [];
  fitRec(d, 0, n - 1, t1, t2, tol * tol, out);
  return out;
}

/**
 * Wie `fitCubics` (offen), aber mit vorgegebenen Einheitstangenten (Task_80): `t1` zeigt am Anfang in Laufrichtung,
 * `t2` am Ende zurück in die Kurve (Schneider-Konvention). Damit schließt die Anpassung G1-stetig an Nachbarstücke an.
 */
export function fitCubicsTangent(pts: readonly Pt[], tol: number, t1: Pt, t2: Pt): Cubic[] {
  if (pts.length < 2) return [];
  const out: Cubic[] = [];
  fitRec(pts, 0, pts.length - 1, unit(t1), unit(t2), tol * tol, out);
  return out;
}

// ---------- Strich → Pfad ----------

function properCross(a: Pt, b: Pt, c: Pt, d: Pt): number | null {
  const r = sub(b, a);
  const s = sub(d, c);
  const den = r[0] * s[1] - r[1] * s[0];
  if (den === 0) return null;
  const qp = sub(c, a);
  const t = (qp[0] * s[1] - qp[1] * s[0]) / den;
  const u = (qp[0] * r[1] - qp[1] * r[0]) / den;
  return t > 0 && t < 1 && u > 0 && u < 1 ? t : null;
}

export type StrokeResult =
  | { geometry: PathGeometry; transform: Transform }
  | { error: "tooSmall" | "selfIntersection" };

/**
 * Freihandstrich (Bildschirmpixel) → geschlossene Pfadform in Weltkoordinaten. `toWorld` ist die affine
 * Abbildung Bildschirm → Welt; `closePx`: Ende so nah am Anfang wird auf ihn gezogen, sonst schließt eine
 * Strecke. Kringel am Schluss werden abgeschnitten, andere Selbstüberschneidungen abgewiesen.
 */
export function strokeToPath(
  raw: readonly Pt[],
  opts: { toWorld: (p: [number, number]) => Pt; closePx: number; minExtentPx?: number },
): StrokeResult {
  // 1. Zittern
  let pts: Pt[] = [];
  for (const p of raw) {
    const last = pts[pts.length - 1];
    if (!last || len(sub(p, last)) >= FREEHAND.minStep) pts.push(p);
  }
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const ext = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
  if (pts.length < 3 || !(ext >= (opts.minExtentPx ?? FREEHAND.minExtent))) return { error: "tooSmall" };

  // 2. Überlappung am Schluss abschneiden (genau ein Schnitt zwischen Anfangs- und Endstück)
  const arc = [0];
  for (let i = 1; i < pts.length; i++)
    arc.push((arc[i - 1] as number) + len(sub(pts[i] as Pt, pts[i - 1] as Pt)));
  const total = arc[arc.length - 1] as number;
  const hits: { i: number; j: number; x: Pt }[] = [];
  for (let i = 0; i + 1 < pts.length; i++) {
    for (let j = i + 2; j + 1 < pts.length; j++) {
      const t = properCross(pts[i] as Pt, pts[i + 1] as Pt, pts[j] as Pt, pts[j + 1] as Pt);
      if (t !== null) {
        const a = pts[i] as Pt;
        const b = pts[i + 1] as Pt;
        hits.push({ i, j, x: [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])] });
      }
    }
  }
  let closedSmooth = false;
  if (
    hits.length === 1 &&
    (arc[(hits[0] as { i: number }).i + 1] as number) <= FREEHAND.loopWindow * total &&
    (arc[(hits[0] as { j: number }).j] as number) >= (1 - FREEHAND.loopWindow) * total
  ) {
    const h = hits[0] as { i: number; j: number; x: Pt };
    pts = [h.x, ...pts.slice(h.i + 1, h.j + 1), h.x];
    closedSmooth = true;
  } else if (hits.length > 0) return { error: "selfIntersection" };

  // 3. Schließen
  if (!closedSmooth) {
    const first = pts[0] as Pt;
    if (len(sub(pts[pts.length - 1] as Pt, first)) <= opts.closePx) {
      while (pts.length > 3 && len(sub(pts[pts.length - 2] as Pt, first)) <= opts.closePx)
        pts.splice(pts.length - 2, 1);
      pts[pts.length - 1] = first;
      closedSmooth = true;
    }
  }
  if (pts.length < 4) return { error: "tooSmall" };

  // 4. Ecken (RDP + Winkel); ohne Schließen per Strecke sind Anfang und Ende Ecken
  const loop = closedSmooth ? pts : [...pts, pts[0] as Pt];
  const keep = simplifyRdp(loop, FREEHAND.rdpEps);
  const m = loop.length - 1; // Punkte der geschlossenen Schleife ohne Wiederholung
  const isCorner = new Set<number>();
  // Richtung über ≥ cornerSpan Bogenlänge vor und nach dem Punkt (Rauschen zählt nicht als Ecke)
  const at = (i: number) => loop[((i % m) + m) % m] as Pt;
  const reach = (i: number, dir: 1 | -1): Pt => {
    let acc = 0;
    let k = i;
    for (let step = 0; step < m - 1; step++) {
      const nk = k + dir;
      acc += len(sub(at(nk), at(k)));
      k = nk;
      if (acc >= FREEHAND.cornerSpan) break;
    }
    return at(k);
  };
  const cand: { i: number; ang: number }[] = [];
  for (const i of keep.slice(0, -1)) {
    if (!closedSmooth && i === 0) continue;
    const a = unit(sub(at(i), reach(i, -1)));
    const b = unit(sub(reach(i, 1), at(i)));
    const ang = Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1])));
    if (ang > FREEHAND.cornerAngle) cand.push({ i, ang });
  }
  // je Ecke nur der Kandidat mit dem größten Winkel (Nachbarn innerhalb cornerSpan unterdrücken)
  const near = (i: number, j: number) => {
    const d = Math.abs((arcOf[i] as number) - (arcOf[j] as number));
    return Math.min(d, loopLen - d) < FREEHAND.cornerSpan;
  };
  const arcOf = [0];
  for (let i = 1; i <= m; i++) arcOf.push((arcOf[i - 1] as number) + len(sub(at(i), at(i - 1))));
  const loopLen = arcOf[m] as number;
  for (const c of cand.sort((x, y) => y.ang - x.ang)) {
    if ([...isCorner].some((k) => near(k, c.i))) continue;
    isCorner.add(c.i);
  }
  if (!closedSmooth) {
    isCorner.add(0);
    isCorner.add(m - 1);
  }

  // 5. Kurvenanpassung je Teilstück
  const cubics: Cubic[] = [];
  const corners = [...isCorner].sort((a, b) => a - b);
  if (corners.length === 0) {
    cubics.push(...fitCubics(loop, FREEHAND.fitTol, { closed: true }));
  } else {
    for (let q = 0; q < corners.length; q++) {
      const a = corners[q] as number;
      const b = q + 1 < corners.length ? (corners[q + 1] as number) : (corners[0] as number) + m;
      const piece: Pt[] = [];
      for (let i = a; i <= b; i++) piece.push(loop[i % m] as Pt);
      const p0 = piece[0] as Pt;
      const p3 = piece[piece.length - 1] as Pt;
      // innerhalb der Anpasstoleranz gerade → Strecke
      const straight = piece.every((p) => segDist(p, p0, p3) <= FREEHAND.fitTol);
      if (straight) cubics.push([p0[0], p0[1], p0[0], p0[1], p3[0], p3[1], p3[0], p3[1]]);
      else cubics.push(...fitCubics(piece, FREEHAND.fitTol));
    }
  }

  // 6. Knoten (Bildschirm) → Welt; Ursprung = Mitte der Hülle
  const nodes: PathNode[] = cubics.map((c, i) => {
    const prev = cubics[(i - 1 + cubics.length) % cubics.length] as Cubic;
    const p: [number, number] = [c[0], c[1]];
    const w = opts.toWorld(p);
    const line = (k: Cubic) => k[2] === k[0] && k[3] === k[1] && k[4] === k[6] && k[5] === k[7];
    const out = line(c) ? w : opts.toWorld([c[2], c[3]]);
    const inn = line(prev) ? w : opts.toWorld([prev[4], prev[5]]);
    const h = [inn[0] - w[0], inn[1] - w[1], out[0] - w[0], out[1] - w[1]] as const;
    return h.every((v) => v === 0) ? [w[0], w[1]] : [w[0], w[1], h[0], h[1], h[2], h[3]];
  });
  const world: PathGeometry = { kind: "path", contours: [nodes] };
  const box = pathLocalBox(world);
  const cx = (box.x0 + box.x1) / 2;
  const cy = (box.y0 + box.y1) / 2;
  const geometry: PathGeometry = {
    kind: "path",
    contours: [
      nodes.map((n) =>
        n.length === 6 ? [n[0] - cx, n[1] - cy, n[2], n[3], n[4], n[5]] : [n[0] - cx, n[1] - cy],
      ),
    ],
  };
  if (validatePath(geometry) !== null) return { error: "selfIntersection" };
  return { geometry, transform: { x: cx, y: cy, rotation: 0 } };
}
