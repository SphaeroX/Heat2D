// Pfadgeometrie (Task_23): kubische Bézierkonturen, Füllregel gerade-ungerade. Fläche nach Green,
// Schwerpunkt per Gauß-Legendre, exakte Hülle, flächentreue Zerlegung für Rasterung und Strahlung, Prüfung.
// Herleitungen und Sollwerte: docs/research/Task_23-freiform-splines.md. Kein DOM.

import type { Geometry, PathNode, Transform } from "./types";

export type PathGeometry = Extract<Geometry, { kind: "path" }>;

/** Kubisches Segment als [x0, y0, x1, y1, x2, y2, x3, y3]. */
export type Cubic = readonly [number, number, number, number, number, number, number, number];

export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** Grenzen eines Pfads (Validierung, Teilen-Link). */
export const MAX_CONTOURS = 64;
export const MAX_PATH_NODES = 2048;
/** Konstante des Vier-Bogen-Kreises mit kleinster radialer Abweichung (Mortensen), Abschnitt 2.4. */
export const K_CIRCLE = 0.5519150244935106;

const hx = (n: PathNode, i: number) => (n.length === 6 ? (n[i] as number) : 0);

/** Segmente einer geschlossenen Kontur (letzter Knoten → erster eingeschlossen). */
export function segmentsOf(contour: readonly PathNode[]): Cubic[] {
  const out: Cubic[] = [];
  const n = contour.length;
  for (let i = 0; i < n; i++) {
    const a = contour[i] as PathNode;
    const b = contour[(i + 1) % n] as PathNode;
    out.push([a[0], a[1], a[0] + hx(a, 4), a[1] + hx(a, 5), b[0] + hx(b, 2), b[1] + hx(b, 3), b[0], b[1]]);
  }
  return out;
}

/** true, wenn beide Griffe des Segments null sind (Strecke). */
export function isLineSegment(c: Cubic): boolean {
  return c[2] === c[0] && c[3] === c[1] && c[4] === c[6] && c[5] === c[7];
}

const cross = (ax: number, ay: number, bx: number, by: number) => ax * by - ay * bx;

/** Green-Beitrag ½∫B × B′ dt eines Segments (Abschnitt 2.2), positiv gegen den Uhrzeigersinn. */
export function cubicArea(c: Cubic): number {
  const [x0, y0, x1, y1, x2, y2, x3, y3] = c;
  return (
    (6 * cross(x0, y0, x1, y1) +
      3 * cross(x0, y0, x2, y2) +
      cross(x0, y0, x3, y3) +
      3 * cross(x1, y1, x2, y2) +
      3 * cross(x1, y1, x3, y3) +
      6 * cross(x2, y2, x3, y3)) /
    20
  );
}

/** vorzeichenbehaftete Fläche einer Kontur */
export function contourSignedArea(contour: readonly PathNode[]): number {
  let a = 0;
  for (const s of segmentsOf(contour)) a += cubicArea(s);
  return a;
}

/** Punkt B(t) */
export function cubicPoint(c: Cubic, t: number): [number, number] {
  const s = 1 - t;
  const b0 = s * s * s;
  const b1 = 3 * s * s * t;
  const b2 = 3 * s * t * t;
  const b3 = t * t * t;
  return [b0 * c[0] + b1 * c[2] + b2 * c[4] + b3 * c[6], b0 * c[1] + b1 * c[3] + b2 * c[5] + b3 * c[7]];
}

function cubicD1(c: Cubic, t: number): [number, number] {
  const s = 1 - t;
  const a = 3 * s * s;
  const b = 6 * s * t;
  const d = 3 * t * t;
  return [
    a * (c[2] - c[0]) + b * (c[4] - c[2]) + d * (c[6] - c[4]),
    a * (c[3] - c[1]) + b * (c[5] - c[3]) + d * (c[7] - c[5]),
  ];
}

function cubicD2(c: Cubic, t: number): [number, number] {
  const s = 1 - t;
  return [
    6 * s * (c[0] - 2 * c[2] + c[4]) + 6 * t * (c[2] - 2 * c[4] + c[6]),
    6 * s * (c[1] - 2 * c[3] + c[5]) + 6 * t * (c[3] - 2 * c[5] + c[7]),
  ];
}

/** Teilt ein Segment bei t (de Casteljau, exakt). */
export function splitCubic(c: Cubic, t: number): [Cubic, Cubic] {
  const l = (a: number, b: number) => a + (b - a) * t;
  const [x0, y0, x1, y1, x2, y2, x3, y3] = c;
  const ax = l(x0, x1);
  const ay = l(y0, y1);
  const bx = l(x1, x2);
  const by = l(y1, y2);
  const cx = l(x2, x3);
  const cy = l(y2, y3);
  const dx = l(ax, bx);
  const dy = l(ay, by);
  const ex = l(bx, cx);
  const ey = l(by, cy);
  const fx = l(dx, ex);
  const fy = l(dy, ey);
  return [
    [x0, y0, ax, ay, dx, dy, fx, fy],
    [fx, fy, ex, ey, cx, cy, x3, y3],
  ];
}

/** Teilkurve über [t0, t1] (t0 > t1: umgekehrte Richtung). */
export function subCubic(c: Cubic, t0: number, t1: number): Cubic {
  if (t0 > t1) {
    const s = subCubic(c, t1, t0);
    return [s[6], s[7], s[4], s[5], s[2], s[3], s[0], s[1]];
  }
  let seg = c;
  if (t1 < 1) seg = splitCubic(seg, t1)[0];
  if (t0 > 0) seg = splitCubic(seg, t0 / t1)[1];
  return seg;
}

// ---------- Tiefe (gerade-ungerade) ----------

/** Paritätstest eines Punkts gegen eine Zerlegung (Kreuzungszahl). */
function insideLoop(x: number, y: number, loop: Float64Array): boolean {
  let inside = false;
  const n = loop.length / 2;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = loop[2 * i] as number;
    const yi = loop[2 * i + 1] as number;
    const xj = loop[2 * j] as number;
    const yj = loop[2 * j + 1] as number;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Tiefe jeder Kontur = Zahl der anderen Konturen, die sie enthalten (Abschnitt 2.2). */
function depths(g: PathGeometry): number[] {
  if (g.contours.length === 1) return [0];
  const box = pathLocalBox(g);
  const delta = Math.hypot(box.x1 - box.x0, box.y1 - box.y0) * 2 ** -14;
  const loops = g.contours.map((c) => flattenContour(c, delta, false));
  return g.contours.map((c, ci) => {
    const [px, py] = cubicPoint(segmentsOf(c)[0] as Cubic, 0.37);
    let d = 0;
    loops.forEach((l, li) => {
      if (li !== ci && insideLoop(px, py, l)) d++;
    });
    return d;
  });
}

/** Fläche der Pfadform (gerade-ungerade), m². */
export function pathArea(g: PathGeometry): number {
  const d = depths(g);
  let a = 0;
  g.contours.forEach((c, i) => {
    a += ((d[i] as number) % 2 === 0 ? 1 : -1) * Math.abs(contourSignedArea(c));
  });
  return a;
}

// 5-Punkt-Gauß-Legendre auf [0, 1] (exakt bis Grad 9)
const GL_X = [-0.906179845938664, -0.5384693101056831, 0, 0.5384693101056831, 0.906179845938664].map(
  (x) => (x + 1) / 2,
);
const GL_W = [
  0.2369268850561891, 0.4786286704993665, 0.5688888888888889, 0.4786286704993665, 0.2369268850561891,
].map((w) => w / 2);

/** Schwerpunkt der Pfadform in lokalen Koordinaten (Abschnitt 2.3). */
export function pathCentroid(g: PathGeometry): [number, number] {
  const d = depths(g);
  let A = 0;
  let mx = 0;
  let my = 0;
  g.contours.forEach((c, ci) => {
    let ac = 0;
    let mxc = 0;
    let myc = 0;
    for (const s of segmentsOf(c)) {
      ac += cubicArea(s);
      for (let k = 0; k < 5; k++) {
        const t = GL_X[k] as number;
        const w = GL_W[k] as number;
        const [x, y] = cubicPoint(s, t);
        const [dx, dy] = cubicD1(s, t);
        mxc += w * 0.5 * x * x * dy;
        myc -= w * 0.5 * y * y * dx;
      }
    }
    const sign = ((d[ci] as number) % 2 === 0 ? 1 : -1) * Math.sign(ac);
    A += sign * ac;
    mx += sign * mxc;
    my += sign * myc;
  });
  return [mx / A, my / A];
}

// ---------- Hülle ----------

/** Nullstellen von B′ einer Achse in (0, 1): a·t² + b·t + c mit Koeffizienten aus den Kontrollwerten. */
function extremaParams(p0: number, p1: number, p2: number, p3: number, out: number[]): void {
  const a = -p0 + 3 * p1 - 3 * p2 + p3;
  const b = 2 * (p0 - 2 * p1 + p2);
  const c = p1 - p0;
  if (Math.abs(a) < 1e-300) {
    if (b !== 0) out.push(-c / b);
    return;
  }
  const disc = b * b - 4 * a * c;
  if (disc < 0) return;
  const q = Math.sqrt(disc);
  out.push((-b + q) / (2 * a), (-b - q) / (2 * a));
}

function cubicBox(c: Cubic, box: Box): void {
  const ts = [0, 1];
  extremaParams(c[0], c[2], c[4], c[6], ts);
  extremaParams(c[1], c[3], c[5], c[7], ts);
  for (const t of ts) {
    if (!(t >= 0 && t <= 1)) continue;
    const [x, y] = cubicPoint(c, t);
    if (x < box.x0) box.x0 = x;
    if (y < box.y0) box.y0 = y;
    if (x > box.x1) box.x1 = x;
    if (y > box.y1) box.y1 = y;
  }
}

const emptyBox = (): Box => ({
  x0: Number.POSITIVE_INFINITY,
  y0: Number.POSITIVE_INFINITY,
  x1: Number.NEGATIVE_INFINITY,
  y1: Number.NEGATIVE_INFINITY,
});

/** exaktes achsparalleles Hüllrechteck in lokalen Koordinaten */
export function pathLocalBox(g: PathGeometry): Box {
  const box = emptyBox();
  for (const c of g.contours) for (const s of segmentsOf(c)) cubicBox(s, box);
  return box;
}

/** exaktes Hüllrechteck im Gebiet (Kontrollpunkte erst drehen, Abschnitt 2.5) */
export function pathWorldBounds(g: PathGeometry, t: Transform): Box {
  const co = Math.cos(t.rotation);
  const si = Math.sin(t.rotation);
  const box = emptyBox();
  for (const c of g.contours) {
    for (const s of segmentsOf(c)) {
      const w: number[] = [];
      for (let k = 0; k < 8; k += 2) {
        const u = s[k] as number;
        const v = s[k + 1] as number;
        w.push(t.x + co * u - si * v, t.y + si * u + co * v);
      }
      cubicBox(w as unknown as Cubic, box);
    }
  }
  return box;
}

// ---------- Zerlegung (Abschnitt 3) ----------

const MAX_PIECES = 1024;

/** Zahl der Teilstücke nach Wang (Abschnitt 3.2) */
function pieces(c: Cubic, delta: number, nMin: number): number {
  const mx = Math.max(
    Math.hypot(c[0] - 2 * c[2] + c[4], c[1] - 2 * c[3] + c[5]),
    Math.hypot(c[2] - 2 * c[4] + c[6], c[3] - 2 * c[5] + c[7]),
  );
  if (mx === 0) return 1;
  return Math.min(MAX_PIECES, Math.max(nMin, Math.ceil(Math.sqrt((3 * mx) / (4 * delta)))));
}

/** Kanonische Richtung: lexikographisch kleinerer Endpunkt zuerst (Abschnitt 4, keine Fugen). */
function canonical(c: Cubic): boolean {
  if (c[0] !== c[6]) return c[0] < c[6];
  if (c[1] !== c[7]) return c[1] < c[7];
  if (c[2] !== c[4]) return c[2] < c[4];
  return c[3] <= c[5];
}

/**
 * Ecken V_0 … V_n eines Segments in seiner Richtung (V_0 = P₀, V_n = P₃). `areaTrue`: flächentreu verschoben
 * (λ aus der Flächengleichung, Abschnitt 3.3), sonst Sehnen. Strecken: [P₀, P₃]. Richtungssymmetrisch.
 */
export function cubicVertices(c0: Cubic, delta: number, areaTrue = true): Float64Array {
  if (isLineSegment(c0)) return Float64Array.of(c0[0], c0[1], c0[6], c0[7]);
  const fwd = canonical(c0);
  const c: Cubic = fwd ? c0 : [c0[6], c0[7], c0[4], c0[5], c0[2], c0[3], c0[0], c0[1]];
  const n = pieces(c, delta, 3);
  const bx: number[] = [c[0]];
  const by: number[] = [c[1]];
  const wx: number[] = [0];
  const wy: number[] = [0];
  for (let i = 1; i < n; i++) {
    const t = i / n;
    const [x, y] = cubicPoint(c, t);
    const [ddx, ddy] = cubicD2(c, t);
    bx.push(x);
    by.push(y);
    wx.push(-ddx / (12 * n * n));
    wy.push(-ddy / (12 * n * n));
  }
  bx.push(c[6]);
  by.push(c[7]);
  wx.push(0);
  wy.push(0);
  let lambda = 0;
  if (areaTrue) {
    const polyArea = (l: number) => {
      let a = 0;
      for (let i = 0; i < n; i++) {
        a += cross(
          (bx[i] as number) + l * (wx[i] as number),
          (by[i] as number) + l * (wy[i] as number),
          (bx[i + 1] as number) + l * (wx[i + 1] as number),
          (by[i + 1] as number) + l * (wy[i + 1] as number),
        );
      }
      return a / 2;
    };
    const target = cubicArea(c);
    const f0 = polyArea(0);
    if (Math.abs(target - f0) < 1e-18) lambda = 0;
    else {
      const f1 = polyArea(1);
      const fm = polyArea(-1);
      const qa = (f1 + fm) / 2 - f0;
      const qb = (f1 - fm) / 2;
      const qc = f0 - target;
      lambda = 1;
      if (Math.abs(qa) < 1e-300) {
        if (qb !== 0) lambda = -qc / qb;
      } else {
        const disc = qb * qb - 4 * qa * qc;
        if (disc >= 0) {
          const q = Math.sqrt(disc);
          const r1 = (-qb + q) / (2 * qa);
          const r2 = (-qb - q) / (2 * qa);
          lambda = Math.abs(r1 - 1) < Math.abs(r2 - 1) ? r1 : r2;
        }
      }
      if (!(lambda >= 0 && lambda <= 2)) lambda = 1;
    }
  }
  const out = new Float64Array(2 * (n + 1));
  for (let i = 0; i <= n; i++) {
    const k = fwd ? i : n - i;
    out[2 * k] = i === 0 || i === n ? (bx[i] as number) : (bx[i] as number) + lambda * (wx[i] as number);
    out[2 * k + 1] = i === 0 || i === n ? (by[i] as number) : (by[i] as number) + lambda * (wy[i] as number);
  }
  return out;
}

function flattenSegment(c: Cubic, delta: number, areaTrue: boolean, out: number[]): void {
  const v = cubicVertices(c, delta, areaTrue);
  for (let i = 0; i + 2 < v.length; i++) out.push(v[i] as number);
}

function flattenContour(contour: readonly PathNode[], delta: number, areaTrue: boolean): Float64Array {
  const out: number[] = [];
  for (const s of segmentsOf(contour)) flattenSegment(s, delta, areaTrue, out);
  return Float64Array.from(out);
}

const cache = new WeakMap<object, Map<number, Float64Array[]>>();

/**
 * Flächentreue Zerlegung (Abschnitt 3.3): je Kontur ein geschlossener Linienzug (x, y, x, y, …, ohne
 * Wiederholung des Startpunkts) in lokalen Koordinaten; Lageabweichung ≤ δ, Fläche = Green bis auf Rundung.
 * Ergebnis je Geometrieobjekt und δ zwischengespeichert – nicht verändern.
 */
export function flattenPath(g: PathGeometry, delta: number): Float64Array[] {
  let m = cache.get(g);
  if (!m) {
    m = new Map();
    cache.set(g, m);
  }
  let r = m.get(delta);
  if (!r) {
    r = g.contours.map((c) => flattenContour(c, delta, true));
    m.set(delta, r);
  }
  return r;
}

/** Sehnenzerlegung (Ecken auf der Kurve), für die Prüfung */
export function flattenChords(g: PathGeometry, delta: number): Float64Array[] {
  return g.contours.map((c) => flattenContour(c, delta, false));
}

// ---------- Umwandlung ----------

export function pathFromRect(width: number, height: number): PathGeometry {
  const a = width / 2;
  const b = height / 2;
  return {
    kind: "path",
    contours: [
      [
        [-a, -b],
        [a, -b],
        [a, b],
        [-a, b],
      ],
    ],
  };
}

export function pathFromPolygon(points: readonly (readonly [number, number])[]): PathGeometry {
  return { kind: "path", contours: [points.map(([x, y]) => [x, y] as const)] };
}

/** Ellipse als vier kubische Bögen (k = K_CIRCLE, Fläche +7,55·10⁻⁵ relativ, Abschnitt 2.4). */
export function pathFromEllipse(width: number, height: number): PathGeometry {
  const a = width / 2;
  const b = height / 2;
  const ka = K_CIRCLE * a;
  const kb = K_CIRCLE * b;
  return {
    kind: "path",
    contours: [
      [
        [a, 0, 0, -kb, 0, kb],
        [0, b, ka, 0, -ka, 0],
        [-a, 0, 0, kb, 0, -kb],
        [0, -b, -ka, 0, ka, 0],
      ],
    ],
  };
}

/** Geometrie einer beliebigen Form als Pfad (Rechteck, Polygon exakt; Ellipse Bézier-Näherung). */
export function toPath(g: Geometry): PathGeometry {
  switch (g.kind) {
    case "rect":
      return pathFromRect(g.width, g.height);
    case "ellipse":
      return pathFromEllipse(g.width, g.height);
    case "polygon":
      return pathFromPolygon(g.points);
    case "path":
      return g;
  }
}

/** Verschiebt und skaliert alle Knoten und Griffe (affin, exakt). */
export function mapPath(
  g: PathGeometry,
  f: (x: number, y: number) => [number, number],
  sx = 1,
  sy = 1,
): PathGeometry {
  return {
    kind: "path",
    contours: g.contours.map((c) =>
      c.map((n): PathNode => {
        const [x, y] = f(n[0], n[1]);
        return n.length === 6 ? [x, y, n[2] * sx, n[3] * sy, n[4] * sx, n[5] * sy] : [x, y];
      }),
    ),
  };
}

// ---------- Prüfung (Abschnitt 7.3) ----------

function orient(ax: number, ay: number, bx: number, by: number, cx: number, cy: number): number {
  return (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
}

/** echte Kreuzung oder kollineare Überdeckung (Berührung in einem Punkt ist erlaubt) */
function badPair(e: Float64Array, i: number, j: number): boolean {
  const ax = e[4 * i] as number;
  const ay = e[4 * i + 1] as number;
  const bx = e[4 * i + 2] as number;
  const by = e[4 * i + 3] as number;
  const cx = e[4 * j] as number;
  const cy = e[4 * j + 1] as number;
  const dx = e[4 * j + 2] as number;
  const dy = e[4 * j + 3] as number;
  const o1 = orient(ax, ay, bx, by, cx, cy);
  const o2 = orient(ax, ay, bx, by, dx, dy);
  const o3 = orient(cx, cy, dx, dy, ax, ay);
  const o4 = orient(cx, cy, dx, dy, bx, by);
  if (o1 * o2 < 0 && o3 * o4 < 0) return true;
  if (o1 === 0 && o2 === 0) {
    // kollinear: Überdeckung positiver Länge?
    const useX = Math.abs(bx - ax) >= Math.abs(by - ay);
    const p0 = useX ? ax : ay;
    const p1 = useX ? bx : by;
    const q0 = useX ? cx : cy;
    const q1 = useX ? dx : dy;
    const lo = Math.max(Math.min(p0, p1), Math.min(q0, q1));
    const hi = Math.min(Math.max(p0, p1), Math.max(q0, q1));
    return hi > lo;
  }
  return false;
}

/** Fehlertext mit relativem Pfad (z. B. „contours[1][4]: …“) oder null, wenn der Pfad gültig ist. */
export function validatePath(g: PathGeometry): string | null {
  const cs = g.contours;
  if (!Array.isArray(cs) || cs.length < 1 || cs.length > MAX_CONTOURS)
    return `contours: 1 bis ${MAX_CONTOURS} Konturen erwartet`;
  let total = 0;
  for (let ci = 0; ci < cs.length; ci++) {
    const c = cs[ci] as readonly PathNode[];
    if (!Array.isArray(c) || c.length < 2) return `contours[${ci}]: mindestens 2 Knoten erwartet`;
    total += c.length;
    if (total > MAX_PATH_NODES) return `contours: höchstens ${MAX_PATH_NODES} Knoten erlaubt`;
    for (let ni = 0; ni < c.length; ni++) {
      const n = c[ni] as readonly number[];
      if (!Array.isArray(n) || (n.length !== 2 && n.length !== 6))
        return `contours[${ci}][${ni}]: Knoten braucht 2 oder 6 Zahlen`;
      if (!n.every((v) => typeof v === "number" && Number.isFinite(v)))
        return `contours[${ci}][${ni}]: Zahlen müssen endlich sein`;
    }
    const segs = segmentsOf(c);
    for (let si = 0; si < segs.length; si++) {
      const s = segs[si] as Cubic;
      if (s[0] === s[6] && s[1] === s[7] && isLineSegment(s))
        return `contours[${ci}][${si}]: Segment der Länge null`;
    }
    if (c.length === 2 && segs.every(isLineSegment))
      return `contours[${ci}]: 2 Knoten brauchen mindestens ein gekrümmtes Segment`;
  }
  // Einfachheit auf der Sehnenzerlegung (δ_V = 2⁻¹²·D)
  const box = pathLocalBox(g);
  const D = Math.hypot(box.x1 - box.x0, box.y1 - box.y0);
  const loops = flattenChords(g, D * 2 ** -12);
  let m = 0;
  for (const l of loops) m += l.length / 2;
  const edges = new Float64Array(4 * m);
  const loopOf = new Int32Array(m);
  const idxIn = new Int32Array(m);
  const lenOf: number[] = [];
  let k = 0;
  loops.forEach((l, li) => {
    const n = l.length / 2;
    lenOf.push(n);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      edges[4 * k] = l[2 * i] as number;
      edges[4 * k + 1] = l[2 * i + 1] as number;
      edges[4 * k + 2] = l[2 * j] as number;
      edges[4 * k + 3] = l[2 * j + 1] as number;
      loopOf[k] = li;
      idxIn[k] = i;
      k++;
    }
  });
  // Sweep über x
  const order = Array.from({ length: m }, (_, i) => i).sort(
    (a, b) =>
      Math.min(edges[4 * a] as number, edges[4 * a + 2] as number) -
      Math.min(edges[4 * b] as number, edges[4 * b + 2] as number),
  );
  const active: number[] = [];
  for (const e of order) {
    const ex0 = Math.min(edges[4 * e] as number, edges[4 * e + 2] as number);
    const ey0 = Math.min(edges[4 * e + 1] as number, edges[4 * e + 3] as number);
    const ey1 = Math.max(edges[4 * e + 1] as number, edges[4 * e + 3] as number);
    for (let a = active.length - 1; a >= 0; a--) {
      const f = active[a] as number;
      if (Math.max(edges[4 * f] as number, edges[4 * f + 2] as number) < ex0) {
        active.splice(a, 1);
        continue;
      }
      if (Math.max(edges[4 * f + 1] as number, edges[4 * f + 3] as number) < ey0) continue;
      if (Math.min(edges[4 * f + 1] as number, edges[4 * f + 3] as number) > ey1) continue;
      if (loopOf[f] === loopOf[e]) {
        const n = lenOf[loopOf[e] as number] as number;
        const d = Math.abs((idxIn[f] as number) - (idxIn[e] as number));
        if (d === 1 || d === n - 1) {
          // benachbart: nur kollineares Zurücklaufen ist ein Fehler
          if (badPair(edges, e, f) && !sharesOnlyEndpoint(edges, e, f))
            return "contours: Kontur überschneidet sich selbst";
          continue;
        }
      }
      if (badPair(edges, e, f)) {
        return loopOf[f] === loopOf[e]
          ? `contours[${loopOf[e]}]: Kontur überschneidet sich selbst`
          : `contours[${loopOf[f]}], contours[${loopOf[e]}]: Konturen überschneiden oder überdecken sich`;
      }
    }
    active.push(e);
  }
  for (let ci = 0; ci < cs.length; ci++)
    if (contourSignedArea(cs[ci] as readonly PathNode[]) === 0) return `contours[${ci}]: Fläche null`;
  if (pathArea(g) <= 0) return "contours: Fläche muss positiv sein";
  return null;
}

function sharesOnlyEndpoint(e: Float64Array, i: number, j: number): boolean {
  // benachbarte kollineare Kanten in gleicher Richtung überdecken sich nicht
  const ax = (e[4 * i + 2] as number) - (e[4 * i] as number);
  const ay = (e[4 * i + 3] as number) - (e[4 * i + 1] as number);
  const bx = (e[4 * j + 2] as number) - (e[4 * j] as number);
  const by = (e[4 * j + 3] as number) - (e[4 * j + 1] as number);
  return ax * bx + ay * by > 0;
}
