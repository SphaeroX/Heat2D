// Austrittsfläche von Ventilatoren (Task_30): Kanten, äußere Normalen, Blasrichtung, Kantenwahl am Zeiger.
// Rein, ohne DOM. Herleitung: docs/research/Task_30-ausstroemrichtung.md, Abschnitte 2.1 und 3.
// „Außen“ ist über die Probe „Kantenmitte + ε·n liegt nicht im Material“ definiert (gilt auch für Löcher).

import { localBox, type Point, polygonSignedArea } from "./geometry";
import { type Cubic, cubicPoint, flattenPath, isLineSegment, segmentsOf } from "./path";
import type { FanOutlet, Geometry, Shape } from "./types";

type Seg = readonly [Point, Point];

/** Winkel auf (−π, π] */
export function normalizeAngle(a: number): number {
  const t = 2 * Math.PI;
  let r = a - t * Math.floor(a / t);
  if (r > Math.PI) r -= t;
  return r;
}

function diag(g: Geometry): number {
  const b = localBox(g);
  return Math.hypot(b.x1 - b.x0, b.y1 - b.y0);
}

function pathSegments(g: Geometry & { kind: "path" }): Cubic[] {
  return g.contours.flatMap((c) => segmentsOf(c));
}

/** Liegt der lokale Punkt im Material der Geometrie (gerade-ungerade bei Pfaden)? */
export function localContains(g: Geometry, u: number, v: number): boolean {
  switch (g.kind) {
    case "rect":
      return Math.abs(u) <= g.width / 2 && Math.abs(v) <= g.height / 2;
    case "ellipse":
      return (u / (g.width / 2)) ** 2 + (v / (g.height / 2)) ** 2 <= 1;
    case "polygon":
      return evenOdd([flat(g.points)], u, v);
    case "path":
      return evenOdd(flattenPath(g, diag(g) / 512), u, v);
  }
}

function flat(points: readonly Point[]): Float64Array {
  const out = new Float64Array(points.length * 2);
  points.forEach(([x, y], i) => {
    out[2 * i] = x;
    out[2 * i + 1] = y;
  });
  return out;
}

/** Gerade-ungerade-Test über geschlossene Linienzüge (x, y, x, y, …) */
export function evenOdd(rings: readonly Float64Array[], u: number, v: number): boolean {
  let inside = false;
  for (const l of rings) {
    const n = l.length / 2;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const xi = l[2 * i] as number;
      const yi = l[2 * i + 1] as number;
      const xj = l[2 * j] as number;
      const yj = l[2 * j + 1] as number;
      if (yi > v !== yj > v && u < ((xj - xi) * (v - yi)) / (yj - yi) + xi) inside = !inside;
    }
  }
  return inside;
}

/** Zahl der Kanten (Ellipse 0; Pfad: alle Segmente, gekrümmte zählen mit, sind aber keine wählbare Kante) */
export function edgeCount(g: Geometry): number {
  switch (g.kind) {
    case "rect":
      return 4;
    case "ellipse":
      return 0;
    case "polygon":
      return g.points.length;
    case "path":
      return g.contours.reduce((s, c) => s + c.length, 0);
  }
}

/** Kante i als Strecke (lokal); null bei gekrümmten Pfadsegmenten oder ungültigem Index */
export function edgeSegment(g: Geometry, i: number): Seg | null {
  if (!Number.isInteger(i) || i < 0 || i >= edgeCount(g)) return null;
  switch (g.kind) {
    case "rect": {
      const a = g.width / 2;
      const b = g.height / 2;
      const segs: Seg[] = [
        [
          [a, -b],
          [a, b],
        ],
        [
          [a, b],
          [-a, b],
        ],
        [
          [-a, b],
          [-a, -b],
        ],
        [
          [-a, -b],
          [a, -b],
        ],
      ];
      return segs[i] as Seg;
    }
    case "ellipse":
      return null;
    case "polygon":
      return [g.points[i] as Point, g.points[(i + 1) % g.points.length] as Point];
    case "path": {
      const c = pathSegments(g)[i] as Cubic;
      return isLineSegment(c) ? [[c[0], c[1]] as Point, [c[6], c[7]] as Point] : null;
    }
  }
}

/** Ist `edge` für die Geometrie eine wählbare Kante? */
export function isValidEdge(g: Geometry, i: number): boolean {
  return edgeSegment(g, i) !== null;
}

/** Normale an einem Randpunkt mit Tangente (tx, ty): die Richtung, in der kein Material liegt */
function outwardAt(g: Geometry, px: number, py: number, tx: number, ty: number): number {
  const l = Math.hypot(tx, ty);
  let nx = ty / l;
  let ny = -tx / l;
  const e = 1e-6 * diag(g);
  if (localContains(g, px + e * nx, py + e * ny)) {
    nx = -nx;
    ny = -ny;
  }
  return Math.atan2(ny, nx);
}

/** Winkel der äußeren Normale der Kante i, lokal (−π, π]; wirft bei ungültiger Kante */
export function edgeNormalAngle(g: Geometry, i: number): number {
  const seg = edgeSegment(g, i);
  if (!seg) throw new Error(`Kante ${i} ist keine gerade Kante dieser Form`);
  if (g.kind === "rect") return normalizeAngle((i * Math.PI) / 2);
  const [[ax, ay], [bx, by]] = seg;
  if (g.kind === "polygon") {
    const s = Math.sign(polygonSignedArea(g.points));
    return Math.atan2(-s * (bx - ax), s * (by - ay));
  }
  return outwardAt(g, (ax + bx) / 2, (ay + by) / 2, bx - ax, by - ay);
}

/** Ellipsennormale am lokalen Punkt: α = atan2(v/b², u/a²); null im Mittelpunkt */
export function ellipseNormalAngle(g: Geometry & { kind: "ellipse" | "rect" }, [u, v]: Point): number | null {
  if (u === 0 && v === 0) return null;
  const a = g.width / 2;
  const b = g.height / 2;
  return Math.atan2(v / (b * b), u / (a * a));
}

/** Lokaler Austrittswinkel α (fehlt → 0 = lokale +x-Achse) */
export function outletLocalAngle(g: Geometry, outlet: FanOutlet | undefined): number {
  if (!outlet) return 0;
  if ("angle" in outlet) return outlet.angle;
  return isValidEdge(g, outlet.edge) ? edgeNormalAngle(g, outlet.edge) : 0;
}

/** Blasrichtung im Gebiet ψ = Drehung + α, rad gegen +x */
export function fanDirection(shape: Shape): number {
  const outlet = shape.role.kind === "fan" ? shape.role.outlet : undefined;
  return shape.transform.rotation + outletLocalAngle(shape.geometry, outlet);
}

function toLocal(shape: Shape, [x, y]: Point): [number, number] {
  const t = shape.transform;
  const c = Math.cos(t.rotation);
  const s = Math.sin(t.rotation);
  const dx = x - t.x;
  const dy = y - t.y;
  return [c * dx + s * dy, -s * dx + c * dy];
}

function footOnSegment(px: number, py: number, [[ax, ay], [bx, by]]: Seg): { d: number; t: number } {
  const dx = bx - ax;
  const dy = by - ay;
  const l2 = dx * dx + dy * dy;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)) : 0;
  return { d: Math.hypot(px - (ax + t * dx), py - (ay + t * dy)), t };
}

interface Candidate {
  /** Abstand zum Rand, lokal (m) */
  d: number;
  /** Kantenindex oder −1 bei gekrümmtem Rand */
  edge: number;
  /** äußere Normale am Fußpunkt, lokal */
  normal: number;
  /** Fußpunkt (für die Ecken-Regel) */
  fx: number;
  fy: number;
}

/** Nächster Randpunkt (Kanten und gekrümmte Pfadsegmente), Ecken nach der Voronoi-Regel */
function nearestBoundary(g: Geometry, u: number, v: number): Candidate | null {
  const cands: Candidate[] = [];
  if (g.kind === "path") {
    const segs = pathSegments(g);
    segs.forEach((c, i) => {
      if (isLineSegment(c)) {
        const seg: Seg = [
          [c[0], c[1]],
          [c[6], c[7]],
        ];
        const f = footOnSegment(u, v, seg);
        cands.push({
          d: f.d,
          edge: i,
          normal: edgeNormalAngle(g, i),
          fx: c[0] + f.t * (c[6] - c[0]),
          fy: c[1] + f.t * (c[7] - c[1]),
        });
        return;
      }
      // gekrümmt: Abtastung als Linienzug, Normale aus der Sehne am Fußpunkt
      const N = 64;
      let best: Candidate | null = null;
      let prev = cubicPoint(c, 0);
      for (let k = 1; k <= N; k++) {
        const cur = cubicPoint(c, k / N);
        const f = footOnSegment(u, v, [prev, cur]);
        if (!best || f.d < best.d) {
          const fx = prev[0] + f.t * (cur[0] - prev[0]);
          const fy = prev[1] + f.t * (cur[1] - prev[1]);
          best = {
            d: f.d,
            edge: -1,
            normal: outwardAt(g, fx, fy, cur[0] - prev[0], cur[1] - prev[1]),
            fx,
            fy,
          };
        }
        prev = cur;
      }
      if (best) cands.push(best);
    });
  } else {
    for (let i = 0; i < edgeCount(g); i++) {
      const seg = edgeSegment(g, i) as Seg;
      const f = footOnSegment(u, v, seg);
      cands.push({
        d: f.d,
        edge: i,
        normal: edgeNormalAngle(g, i),
        fx: seg[0][0] + f.t * (seg[1][0] - seg[0][0]),
        fy: seg[0][1] + f.t * (seg[1][1] - seg[0][1]),
      });
    }
  }
  let best: Candidate | null = null;
  const eps = 1e-9 * diag(g);
  for (const c of cands) {
    if (!best || c.d < best.d - eps) {
      best = c;
      continue;
    }
    if (Math.abs(c.d - best.d) <= eps) {
      // Ecke: die Kante, deren Normale stärker zum Zeiger zeigt
      const dot = (n: number, fx: number, fy: number) => Math.cos(n) * (u - fx) + Math.sin(n) * (v - fy);
      if (dot(c.normal, c.fx, c.fy) > dot(best.normal, best.fx, best.fy)) best = c;
    }
  }
  return best;
}

/** Nächste gerade Kante zum Weltpunkt innerhalb von `tol` (m); null, wenn keine nahe genug ist */
export function nearestEdge(shape: Shape, p: Point, tol: number): number | null {
  const [u, v] = toLocal(shape, p);
  const c = nearestBoundary(shape.geometry, u, v);
  return c && c.edge >= 0 && c.d <= tol ? c.edge : null;
}

export interface PickOptions {
  /** Klick im Inneren zählt (Modus „Austrittsfläche wählen“): nächste Kante ohne Toleranz */
  inside?: boolean;
  /** Einrasten bei Winkeln: Hauptachsen ±5° (Standard), 15°-Schritte oder frei */
  snap?: "axes" | "step15" | "none";
}

const AXIS_SNAP = (5 * Math.PI) / 180;
const STEP15 = Math.PI / 12;

function snapAngle(a: number, mode: PickOptions["snap"]): number {
  if (mode === "none") return normalizeAngle(a);
  if (mode === "step15") return normalizeAngle(Math.round(a / STEP15) * STEP15);
  const q = Math.round(a / (Math.PI / 2)) * (Math.PI / 2);
  return normalizeAngle(Math.abs(a - q) <= AXIS_SNAP ? q : a);
}

/**
 * Austrittsfläche am Weltpunkt (Aufarbeitung 3.3): gerade Kante → `{ edge }`; Ellipse und gekrümmte
 * Pfadsegmente → `{ angle }` der Normale am Klickpunkt (eingerastet). `tol` in m (aus den Bildschirm-px).
 */
export function pickOutlet(shape: Shape, p: Point, tol: number, opts: PickOptions = {}): FanOutlet | null {
  const g = shape.geometry;
  const [u, v] = toLocal(shape, p);
  const inside = opts.inside === true && localContains(g, u, v);
  if (g.kind === "ellipse") {
    const a = g.width / 2;
    const b = g.height / 2;
    const f = (u / a) ** 2 + (v / b) ** 2 - 1;
    const grad = 2 * Math.hypot(u / (a * a), v / (b * b));
    const d = grad > 0 ? Math.abs(f) / grad : Number.POSITIVE_INFINITY;
    if (!(d <= tol || inside)) return null;
    const n = ellipseNormalAngle(g, [u, v]);
    return n === null ? null : { angle: snapAngle(n, opts.snap) };
  }
  const c = nearestBoundary(g, u, v);
  if (!c || !(c.d <= tol || inside)) return null;
  return c.edge >= 0 ? { edge: c.edge } : { angle: snapAngle(c.normal, opts.snap) };
}
