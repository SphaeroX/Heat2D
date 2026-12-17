// Boolesche Operationen (Vereinigen, Abziehen, Schnitt, Trennen) und Konturversatz für Pfadformen (Task_23).
// Clipping auf flächentreu zerlegten Konturen mit clipper2-ts (Ganzzahlen, robust), danach Kurven aus den
// Ursprungssegmenten zurückgewinnen. Ablauf und Fehlerschranken: docs/research/Task_23-freiform-splines.md,
// Abschnitt 6. Einzige Stelle mit clipper2-ts.

import {
  Clipper64,
  ClipType,
  EndType,
  FillRule,
  inflatePaths,
  JoinType,
  type Path64,
  type Paths64,
  type Point64,
  type PolyPath64,
  PolyTree64,
} from "clipper2-ts";
import type { Command } from "./commands";
import { nextShapeId } from "./create";
import { shapeLock } from "./lock";
import {
  type Cubic,
  cubicArea,
  cubicPoint,
  cubicVertices,
  isLineSegment,
  type PathGeometry,
  pathLocalBox,
  segmentsOf,
  subCubic,
  toPath,
  validatePath,
} from "./path";
import type { PathNode, SceneDocument, Shape, Transform } from "./types";

export type BooleanOp = "union" | "subtract" | "intersect";

export class BooleanError extends Error {
  constructor(
    readonly code: "empty" | "tooFew" | "unknown" | "notPath" | "noCut",
    message: string,
  ) {
    super(message);
    this.name = "BooleanError";
  }
}

/** Kontur im Gebiet als (x, y, x, y, …) */
export type WorldContour = number[];

const SEG_SHIFT = 2048;
const Z_CROSS = -2;

// ---------- Formen → Weltsegmente ----------

/** Pfad der Form in Gebietskoordinaten (Knoten verschoben und gedreht, Griffe gedreht). */
export function worldPath(shape: Shape): PathGeometry {
  const g = toPath(shape.geometry);
  const t = shape.transform;
  const c = Math.cos(t.rotation);
  const s = Math.sin(t.rotation);
  const rot = (u: number, v: number): [number, number] => [c * u - s * v, s * u + c * v];
  return {
    kind: "path",
    contours: g.contours.map((k) =>
      k.map((n): PathNode => {
        const [x, y] = rot(n[0], n[1]);
        if (n.length !== 6) return [t.x + x, t.y + y];
        const [ix, iy] = rot(n[2], n[3]);
        const [ox, oy] = rot(n[4], n[5]);
        return [t.x + x, t.y + y, ix, iy, ox, oy];
      }),
    ),
  };
}

interface Segments {
  /** alle Segmente aller Operanden, global nummeriert */
  cubics: Cubic[];
  /** Zahl der Teilstücke je Segment */
  pieces: number[];
  /** Nachfolger in der Kontur */
  next: number[];
}

/** Ganzzahl-Konturen mit Marken z = Segment·2048 + i. */
function toPaths(g: PathGeometry, segs: Segments, delta: number, q: number): Paths64 {
  const out: Paths64 = [];
  for (const contour of g.contours) {
    const cs = segmentsOf(contour);
    const base = segs.cubics.length;
    const path: Path64 = [];
    cs.forEach((c, k) => {
      const id = base + k;
      const v = cubicVertices(c, delta);
      const n = v.length / 2 - 1;
      segs.cubics.push(c);
      segs.pieces.push(n);
      segs.next.push(base + ((k + 1) % cs.length));
      for (let i = 0; i < n; i++) {
        path.push({
          x: Math.round((v[2 * i] as number) / q),
          y: Math.round((v[2 * i + 1] as number) / q),
          z: id * SEG_SHIFT + i,
        });
      }
    });
    out.push(path);
  }
  return out;
}

// ---------- Clipper ----------

/** Schnittpunkte: z = −3 − k, Eintrag k nennt die Marken der beiden geschnittenen Kanten. */
type Crossings = [number, number, number, number][];

function execute(
  op: ClipType,
  subject: Paths64,
  clip: Paths64,
  crossings?: Crossings,
  fillRule: FillRule = FillRule.EvenOdd,
): PolyTree64 {
  const c = new Clipper64();
  c.preserveCollinear = false;
  c.zCallback = (b1: Point64, t1: Point64, b2: Point64, t2: Point64, ip: Point64) => {
    if (!crossings) {
      ip.z = Z_CROSS;
      return;
    }
    ip.z = -3 - crossings.length;
    crossings.push([b1.z ?? -1, t1.z ?? -1, b2.z ?? -1, t2.z ?? -1]);
  };
  c.addSubject(subject);
  if (clip.length > 0) c.addClip(clip);
  const tree = new PolyTree64();
  c.execute(op, fillRule, tree);
  return tree;
}

function area64(p: Path64): number {
  let a = 0;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const pi = p[i] as Point64;
    const pj = p[j] as Point64;
    a += pj.x * pi.y - pi.x * pj.y;
  }
  return a / 2;
}

function perimeter64(p: Path64): number {
  let l = 0;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const pi = p[i] as Point64;
    const pj = p[j] as Point64;
    l += Math.hypot(pi.x - pj.x, pi.y - pj.y);
  }
  return l;
}

/** Splitter aus Rundung an anstoßenden Kanten verwerfen (|A| < 8·q·Umfang, in Rastereinheiten). */
const splinter = (p: Path64) => p.length < 3 || Math.abs(area64(p)) < 8 * perimeter64(p);

/** Baum → Gruppen (Außenkontur mit ihren direkten Löchern), Splitter verworfen. */
function groups(tree: PolyPath64): Path64[][] {
  const out: Path64[][] = [];
  const visit = (node: PolyPath64) => {
    for (let i = 0; i < node.count; i++) {
      const outer = node.child(i);
      const poly = outer.polygon;
      const group: Path64[] = [];
      if (poly && !splinter(poly)) group.push(poly);
      for (let k = 0; k < outer.count; k++) {
        const hole = outer.child(k);
        if (hole.polygon && !splinter(hole.polygon)) group.push(hole.polygon);
        visit(hole);
      }
      if (group.length > 0 && poly && !splinter(poly)) out.push(group);
      else if (group.length > 0) out.push(...group.map((g) => [g]));
    }
  };
  visit(tree);
  return out;
}

// ---------- Kurven zurückgewinnen (Abschnitt 6.4) ----------

interface Label {
  seg: number;
  /** Kurvenparameter */
  t: number;
}

/** Newton für B_A(tA) = B_B(tB) (Abschnitt 6.4). */
function intersect(a: Cubic, ta0: number, b: Cubic, tb0: number, D: number): [number, number] | null {
  let ta = ta0;
  let tb = tb0;
  const d1 = (c: Cubic, t: number): [number, number] => {
    const s = 1 - t;
    return [
      3 * s * s * (c[2] - c[0]) + 6 * s * t * (c[4] - c[2]) + 3 * t * t * (c[6] - c[4]),
      3 * s * s * (c[3] - c[1]) + 6 * s * t * (c[5] - c[3]) + 3 * t * t * (c[7] - c[5]),
    ];
  };
  for (let k = 0; k < 16; k++) {
    const pa = cubicPoint(a, ta);
    const pb = cubicPoint(b, tb);
    const fx = pa[0] - pb[0];
    const fy = pa[1] - pb[1];
    if (Math.hypot(fx, fy) <= 1e-13 * D) return [ta, tb];
    const ja = d1(a, ta);
    const jb = d1(b, tb);
    // J = [ja, −jb]
    const det = -ja[0] * jb[1] + jb[0] * ja[1];
    if (Math.abs(det) < 1e-300) return null;
    ta -= (-fx * jb[1] + jb[0] * fy) / det;
    tb -= (ja[0] * fy - ja[1] * fx) / det;
    if (!(ta >= -0.5 && ta <= 1.5 && tb >= -0.5 && tb <= 1.5)) return null;
  }
  const pa = cubicPoint(a, ta);
  const pb = cubicPoint(b, tb);
  return Math.hypot(pa[0] - pb[0], pa[1] - pb[1]) < 1e-11 * D ? [ta, tb] : null;
}

interface Ctx {
  segs: Segments;
  prev: Map<number, number>;
  crossings: Crossings;
  q: number;
  D: number;
  memo: Map<number, { labels: Label[]; pos: [number, number] | null }>;
}

const adjacent = (ctx: Ctx, a: Label, b: Label) =>
  a.seg === b.seg && Math.abs(a.t - b.t) <= (1 + 1e-9) / (ctx.segs.pieces[a.seg] as number);

/** gemeinsames Segment zweier Markenlisten (benachbarte Parameter) */
function common(ctx: Ctx, a: Label[], b: Label[]): [Label, Label] | null {
  for (const la of a) for (const lb of b) if (adjacent(ctx, la, lb)) return [la, lb];
  return null;
}

/**
 * Marken und exakte Lage eines Punkts mit Marke z: Ecke i von Segment s (Knoten i = 0 gehört auch als t = 1
 * zum Vorgänger); Schnittpunkt: Newton auf den beiden geschnittenen Segmenten innerhalb ihrer Kantenintervalle.
 */
function resolve(ctx: Ctx, z: number): { labels: Label[]; pos: [number, number] | null } {
  const hit = ctx.memo.get(z);
  if (hit) return hit;
  let res: { labels: Label[]; pos: [number, number] | null } = { labels: [], pos: null };
  if (z >= 0) {
    const seg = Math.floor(z / SEG_SHIFT);
    const i = z - seg * SEG_SHIFT;
    const n = ctx.segs.pieces[seg] as number;
    const labels: Label[] = [{ seg, t: i / n }];
    let pos: [number, number] | null = null;
    if (i === 0) {
      const p = ctx.prev.get(seg);
      if (p !== undefined) labels.push({ seg: p, t: 1 });
      const c = ctx.segs.cubics[seg] as Cubic;
      pos = [c[0], c[1]];
    }
    res = { labels, pos };
  } else if (z <= -3) {
    const e = ctx.crossings[-3 - z] as [number, number, number, number];
    const ea = common(ctx, resolve(ctx, e[0]).labels, resolve(ctx, e[1]).labels);
    const eb = common(ctx, resolve(ctx, e[2]).labels, resolve(ctx, e[3]).labels);
    if (ea && eb && ea[0].seg !== eb[0].seg) {
      const ca = ctx.segs.cubics[ea[0].seg] as Cubic;
      const cb = ctx.segs.cubics[eb[0].seg] as Cubic;
      const r = intersect(ca, (ea[0].t + ea[1].t) / 2, cb, (eb[0].t + eb[1].t) / 2, ctx.D);
      const tol = 1e-9;
      if (
        r &&
        r[0] >= Math.min(ea[0].t, ea[1].t) - tol &&
        r[0] <= Math.max(ea[0].t, ea[1].t) + tol &&
        r[1] >= Math.min(eb[0].t, eb[1].t) - tol &&
        r[1] <= Math.max(eb[0].t, eb[1].t) + tol
      ) {
        res = {
          labels: [
            { seg: ea[0].seg, t: r[0] },
            { seg: eb[0].seg, t: r[1] },
          ],
          pos: cubicPoint(ca, r[0]),
        };
      }
    }
  }
  ctx.memo.set(z, res);
  return res;
}

type Piece = { kind: "curve"; seg: number; t0: number; t1: number } | { kind: "line"; to: [number, number] };

/** Eine Ergebniskontur (mit Marken) → Folge kubischer Segmente in Weltkoordinaten. */
function recover(path: Path64, ctx: Ctx): Cubic[] {
  const m = path.length;
  const info = path.map((p) => resolve(ctx, p.z ?? -1));
  const pos = (k: number): [number, number] => {
    const i = ((k % m) + m) % m;
    const p = path[i] as Point64;
    return (info[i] as { pos: [number, number] | null }).pos ?? [p.x * ctx.q, p.y * ctx.q];
  };
  const lab = (k: number) => (info[((k % m) + m) % m] as { labels: Label[] }).labels;
  // Startpunkt: ein Punkt, an dem kein Lauf auf demselben Segment durchläuft
  let start = 0;
  for (let k = 0; k < m; k++) {
    const before = common(ctx, lab(k - 1), lab(k));
    const after = common(ctx, lab(k), lab(k + 1));
    if (
      !before ||
      !after ||
      before[0].seg !== after[0].seg ||
      Math.sign(before[1].t - before[0].t) !== Math.sign(after[1].t - after[0].t)
    ) {
      start = k;
      break;
    }
  }
  const pieces: Piece[] = [];
  for (let s = 0; s < m; s++) {
    const k = start + s;
    const c = common(ctx, lab(k), lab(k + 1));
    const last = pieces[pieces.length - 1];
    if (c) {
      const t0 = c[0].t;
      const t1 = c[1].t;
      if (
        last?.kind === "curve" &&
        last.seg === c[0].seg &&
        last.t1 === t0 &&
        Math.sign(t1 - t0) === Math.sign(last.t1 - last.t0)
      )
        last.t1 = t1;
      else pieces.push({ kind: "curve", seg: c[0].seg, t0, t1 });
    } else pieces.push({ kind: "line", to: pos(k + 1) });
  }
  const cubics: Cubic[] = [];
  const D = ctx.D;
  const segOf = (p: { seg: number }) => ctx.segs.cubics[p.seg] as Cubic;
  const endOf = (p: Piece): [number, number] => (p.kind === "curve" ? cubicPoint(segOf(p), p.t1) : p.to);
  let cur = endOf(pieces[pieces.length - 1] as Piece);
  for (const p of pieces) {
    if (p.kind === "curve") {
      const s0 = cubicPoint(segOf(p), p.t0);
      if (Math.hypot(s0[0] - cur[0], s0[1] - cur[1]) > 1e-13 * D)
        cubics.push([cur[0], cur[1], cur[0], cur[1], s0[0], s0[1], s0[0], s0[1]]);
      if (isLineSegment(segOf(p))) {
        const e = cubicPoint(segOf(p), p.t1);
        cubics.push([s0[0], s0[1], s0[0], s0[1], e[0], e[1], e[0], e[1]]);
        cur = e;
      } else {
        const c = subCubic(segOf(p), p.t0, p.t1);
        cubics.push([s0[0], s0[1], c[2], c[3], c[4], c[5], c[6], c[7]]);
        cur = [c[6], c[7]];
      }
    } else {
      if (Math.hypot(p.to[0] - cur[0], p.to[1] - cur[1]) > 1e-13 * D)
        cubics.push([cur[0], cur[1], cur[0], cur[1], p.to[0], p.to[1], p.to[0], p.to[1]]);
      cur = p.to;
    }
  }
  return cubics;
}

/** Kubiken einer geschlossenen Folge → Knoten (Griffe relativ, Strecken ohne Griffe). */
export function nodesOf(cs: readonly Cubic[]): PathNode[] {
  return cs.map((c, i) => {
    const pr = cs[(i - 1 + cs.length) % cs.length] as Cubic;
    const ix = isLineSegment(pr) ? 0 : pr[4] - c[0];
    const iy = isLineSegment(pr) ? 0 : pr[5] - c[1];
    const ox = isLineSegment(c) ? 0 : c[2] - c[0];
    const oy = isLineSegment(c) ? 0 : c[3] - c[1];
    return ix === 0 && iy === 0 && ox === 0 && oy === 0 ? [c[0], c[1]] : [c[0], c[1], ix, iy, ox, oy];
  });
}

/** Weltkonturen → Pfad in lokalen Koordinaten (Ursprung = Mitte der Hülle, Drehung 0). */
function placePath(contours: PathNode[][]): { geometry: PathGeometry; transform: Transform } {
  const world: PathGeometry = { kind: "path", contours };
  const b = pathLocalBox(world);
  const cx = (b.x0 + b.x1) / 2;
  const cy = (b.y0 + b.y1) / 2;
  return {
    geometry: {
      kind: "path",
      contours: contours.map((c) =>
        c.map(
          (n): PathNode =>
            n.length === 6 ? [n[0] - cx, n[1] - cy, n[2], n[3], n[4], n[5]] : [n[0] - cx, n[1] - cy],
        ),
      ),
    },
    transform: { x: cx, y: cy, rotation: 0 },
  };
}

const RECOVERY_TOL = 1e-4;

/** Gruppe von Ergebniskonturen → Pfadform (Kurven zurückgewonnen; Rückfall: reine Strecken). */
function groupToPath(
  group: Path64[],
  ctx: Ctx,
): { geometry: PathGeometry; transform: Transform; recovered: boolean } {
  const q = ctx.q;
  // Clipper liefert Außenkonturen und Löcher gegensinnig: vorzeichenbehaftete Summe = Fläche
  const polyArea = Math.abs(group.reduce((a, p) => a + area64(p), 0)) * q * q;
  try {
    const contours = group.map((p) => nodesOf(recover(p, ctx)));
    const placed = placePath(contours);
    if (validatePath(placed.geometry) === null) {
      let a = 0;
      for (const c of placed.geometry.contours) for (const sg of segmentsOf(c)) a += cubicArea(sg);
      if (Math.abs(Math.abs(a) / polyArea - 1) <= RECOVERY_TOL) return { ...placed, recovered: true };
    }
  } catch {
    // Rückfall
  }
  const contours = group.map((p) => p.map((pt): PathNode => [pt.x * q, pt.y * q]));
  return { ...placePath(contours), recovered: false };
}

interface Prepared extends Ctx {
  delta: number;
}

function prepare(doc: SceneDocument, paths: PathGeometry[]): Prepared {
  let x0 = Number.POSITIVE_INFINITY;
  let y0 = Number.POSITIVE_INFINITY;
  let x1 = Number.NEGATIVE_INFINITY;
  let y1 = Number.NEGATIVE_INFINITY;
  for (const p of paths) {
    const b = pathLocalBox(p);
    x0 = Math.min(x0, b.x0);
    y0 = Math.min(y0, b.y0);
    x1 = Math.max(x1, b.x1);
    y1 = Math.max(y1, b.y1);
  }
  const D = Math.hypot(x1 - x0, y1 - y0);
  const scale = Math.max(
    doc.domain.width,
    doc.domain.height,
    Math.abs(x0),
    Math.abs(x1),
    Math.abs(y0),
    Math.abs(y1),
  );
  return {
    segs: { cubics: [], pieces: [], next: [] },
    prev: new Map(),
    crossings: [],
    memo: new Map(),
    q: scale * 2 ** -30,
    D,
    delta: 1e-4 * D,
  };
}

function finishPrev(pr: Prepared): void {
  pr.segs.next.forEach((nx, s) => {
    pr.prev.set(nx, s);
  });
}

/**
 * Boolesche Operation auf den Formen `ids` als ein Batch-Kommando (Undo stellt den Ausgangszustand her).
 * Vereinigen/Schnitt: Eigenschaften und Platz vom obersten Körper; Abziehen: unterster minus alle anderen,
 * Eigenschaften vom untersten. Die Eingangskörper werden ersetzt.
 * `info.recovered`: false, wenn die Kurvenrückgewinnung auf Strecken zurückfallen musste (Hinweis in der Oberfläche).
 * @throws BooleanError bei weniger als zwei Formen, unbekannter ID oder leerem Ergebnis
 */
export function booleanShapes(
  doc: SceneDocument,
  ids: readonly string[],
  op: BooleanOp,
  info?: { recovered: boolean },
): Command {
  const operands = doc.shapes.filter((s) => ids.includes(s.id));
  if (operands.length !== new Set(ids).size) throw new BooleanError("unknown", "Unbekannte Form");
  if (operands.length < 2) throw new BooleanError("tooFew", "Mindestens zwei Körper auswählen");
  const paths = operands.map(worldPath);
  const pr = prepare(doc, paths);
  const int = paths.map((p) => toPaths(p, pr.segs, pr.delta, pr.q));
  finishPrev(pr);
  const clipType =
    op === "union" ? ClipType.Union : op === "intersect" ? ClipType.Intersection : ClipType.Difference;
  let acc: Paths64 = int[0] as Paths64;
  let tree = new PolyTree64();
  if (op === "subtract") {
    // abgezogene Körper erst unter sich vereinigen (gerade-ungerade je Menge, Abschnitt 6.3)
    const clip = int
      .slice(1)
      .reduce(
        (a, b) => (a.length === 0 ? b : treePaths(execute(ClipType.Union, a, b, pr.crossings))),
        [] as Paths64,
      );
    tree = execute(ClipType.Difference, acc, clip, pr.crossings);
  } else {
    for (let k = 1; k < int.length; k++) {
      tree = execute(clipType, acc, int[k] as Paths64, pr.crossings);
      acc = treePaths(tree);
    }
  }
  const gs = groups(tree);
  if (gs.length === 0) throw new BooleanError("empty", "Ergebnis ist leer");
  const owner = op === "subtract" ? (operands[0] as Shape) : (operands[operands.length - 1] as Shape);
  const placed = placeMany(gs, pr, true);
  if (info) info.recovered = placed.every((p) => p.recovered);
  const index =
    doc.shapes.findIndex((s) => s.id === owner.id) -
    operands.filter((s) => doc.shapes.indexOf(s) < doc.shapes.indexOf(owner)).length;
  const others = doc.shapes.filter((s) => !ids.includes(s.id));
  const id = nextShapeId({ ...doc, shapes: others }, "path");
  const shape: Shape = {
    ...owner,
    id,
    geometry: placed[0]?.geometry as PathGeometry,
    transform: placed[0]?.transform as Transform,
  };
  return {
    type: "batch",
    commands: [
      ...operands.map((s): Command => ({ type: "deleteShape", id: s.id })),
      { type: "addShape", shape, index },
    ],
  };
}

function treePaths(tree: PolyPath64): Paths64 {
  const out: Paths64 = [];
  const visit = (n: PolyPath64) => {
    for (let i = 0; i < n.count; i++) {
      const c = n.child(i);
      if (c.polygon && !splinter(c.polygon)) out.push(c.polygon);
      visit(c);
    }
  };
  visit(tree);
  return out;
}

/** Gruppen → Pfade; `merge`: alle Gruppen in eine Form (mehrteilig). */
function placeMany(
  gs: Path64[][],
  pr: Prepared,
  merge: boolean,
): { geometry: PathGeometry; transform: Transform; recovered: boolean }[] {
  if (merge) return [groupToPath(gs.flat(), pr)];
  return gs.map((g) => groupToPath(g, pr));
}

/**
 * Trennen: je Außenkontur (mit ihren Löchern) ein Körper mit den Eigenschaften der Ausgangsform.
 * @throws BooleanError, wenn die Form nur aus einem Teil besteht
 */
export function splitShape(doc: SceneDocument, id: string): Command {
  const src = doc.shapes.find((s) => s.id === id);
  if (!src) throw new BooleanError("unknown", "Unbekannte Form");
  const path = worldPath(src);
  const pr = prepare(doc, [path]);
  const int = toPaths(path, pr.segs, pr.delta, pr.q);
  finishPrev(pr);
  const gs = groups(execute(ClipType.Union, int, [], pr.crossings));
  if (gs.length < 2) throw new BooleanError("tooFew", "Die Form hat nur einen Teil");
  const placed = placeMany(gs, pr, false);
  const index = doc.shapes.indexOf(src);
  const cmds: Command[] = [{ type: "deleteShape", id }];
  let cur: SceneDocument = { ...doc, shapes: doc.shapes.filter((s) => s.id !== id) };
  placed.forEach((p, k) => {
    const nid = nextShapeId(cur, "path");
    const shape: Shape = { ...src, id: nid, geometry: p.geometry, transform: p.transform };
    cur = { ...cur, shapes: [...cur.shapes, shape] };
    cmds.push({ type: "addShape", shape, index: index + k });
  });
  return { type: "batch", commands: cmds };
}

// ---------- Messer (Task_48) ----------

/** Breite des Schnitts als Anteil der größeren Gebietskante (weit unter jeder Zellweite). */
export const KNIFE_WIDTH = 1e-6;

/** Rechteck um die Strecke a–b (Halbbreite h) bzw. Quadrat um a (b = a) als Pfad in Weltkoordinaten. */
function stripPiece(ax: number, ay: number, bx: number, by: number, h: number): PathGeometry {
  const L = Math.hypot(bx - ax, by - ay);
  const [ux, uy] = L > 0 ? [(bx - ax) / L, (by - ay) / L] : [1, 0];
  const [nx, ny] = [-uy * h, ux * h];
  const [ex, ey] = L > 0 ? [0, 0] : [ux * h, uy * h];
  return {
    kind: "path",
    contours: [
      [
        [ax - ex + nx, ay - ey + ny],
        [bx + ex + nx, by + ey + ny],
        [bx + ex - nx, by + ey - ny],
        [ax - ex - nx, ay - ey - ny],
      ],
    ],
  };
}

/**
 * Messer: zieht einen Streifen der Breite `KNIFE_WIDTH · max(Gebiet)` entlang des Linienzugs `line`
 * (x, y, x, y, … in m) von den Formen `ids` (ohne Angabe: alle) ab; jede Form, die dabei in mehrere Teile
 * zerfällt, wird durch die Teile ersetzt (Eigenschaften der Ausgangsform, an ihrer Stelle). Formen mit
 * gesperrter Größe oder Lage bleiben unverändert (`info.locked` zählt sie). Ein Batch-Kommando.
 * @throws BooleanError `noCut`, wenn keine Form durchtrennt wurde
 */
export function knifeShapes(
  doc: SceneDocument,
  line: readonly number[],
  ids?: readonly string[],
  info?: { locked: number; recovered?: boolean },
): Command {
  const n = Math.floor(line.length / 2);
  if (n < 2) throw new BooleanError("noCut", "Schnittlinie braucht mindestens zwei Punkte");
  const h = (KNIFE_WIDTH * Math.max(doc.domain.width, doc.domain.height)) / 2;
  const pt = (i: number): [number, number] => [line[2 * i] as number, line[2 * i + 1] as number];
  const strip: PathGeometry[] = [];
  for (let i = 0; i + 1 < n; i++) strip.push(stripPiece(...pt(i), ...pt(i + 1), h));
  // Gelenke: Quadrat um jeden inneren Knick, damit am Knick keine Brücke stehen bleibt
  for (let i = 1; i + 1 < n; i++) strip.push(stripPiece(...pt(i), ...pt(i), h));
  const targets = doc.shapes.filter((s) => !ids || ids.includes(s.id));
  let locked = 0;
  let recovered = true;
  const cmds: Command[] = [];
  let cur = doc;
  for (const src of targets) {
    const lk = shapeLock(src);
    const paths = [worldPath(src), ...strip];
    const pr = prepare(doc, paths);
    const int = paths.map((p) => toPaths(p, pr.segs, pr.delta, pr.q));
    finishPrev(pr);
    const clip = int
      .slice(1)
      .reduce(
        (a, b) => (a.length === 0 ? b : treePaths(execute(ClipType.Union, a, b, pr.crossings))),
        [] as Paths64,
      );
    const gs = groups(execute(ClipType.Difference, int[0] as Paths64, clip, pr.crossings));
    if (gs.length < 2) continue;
    if (lk.size || lk.position) {
      locked++;
      continue;
    }
    const placed = placeMany(gs, pr, false);
    if (!placed.every((p) => p.recovered)) recovered = false;
    const index = cur.shapes.findIndex((s) => s.id === src.id);
    cmds.push({ type: "deleteShape", id: src.id });
    cur = { ...cur, shapes: cur.shapes.filter((s) => s.id !== src.id) };
    placed.forEach((p, k) => {
      const shape: Shape = {
        ...src,
        id: nextShapeId(cur, "path"),
        geometry: p.geometry,
        transform: p.transform,
      };
      cur = { ...cur, shapes: [...cur.shapes.slice(0, index + k), shape, ...cur.shapes.slice(index + k)] };
      cmds.push({ type: "addShape", shape, index: index + k });
    });
  }
  if (info) {
    info.locked = locked;
    info.recovered = recovered;
  }
  if (cmds.length === 0) throw new BooleanError("noCut", "Die Linie durchtrennt keinen Körper");
  return { type: "batch", commands: cmds };
}

/**
 * Versetzt die Kontur(en) der Form um `delta` (m; > 0 nach außen, < 0 nach innen), runde Verbindungen
 * (Abschnitt 6.6). Ergebnis in Gebietskoordinaten, gerade-ungerade, Strecken; leer, wenn die Form verschwindet.
 */
export function offsetContours(
  shape: Shape,
  delta: number,
  opts: { arcTolerance?: number } = {},
): WorldContour[] {
  // in Koordinaten um die Position rechnen (feineres Ganzzahlraster), danach zurückschieben
  const { x: tx, y: ty } = shape.transform;
  const path = worldPath({ ...shape, transform: { ...shape.transform, x: 0, y: 0 } });
  const b = pathLocalBox(path);
  const D = Math.hypot(b.x1 - b.x0, b.y1 - b.y0);
  const q = Math.max(Math.abs(b.x0), Math.abs(b.x1), Math.abs(b.y0), Math.abs(b.y1), D) * 2 ** -30;
  const segs: Segments = { cubics: [], pieces: [], next: [] };
  const int = toPaths(path, segs, 1e-4 * D, q);
  // gerade-ungerade normieren (Löcher richtig orientiert), dann versetzen
  const norm = treePaths(execute(ClipType.Union, int, []));
  const arcTol = opts.arcTolerance ?? Math.abs(delta) / 100;
  const res = inflatePaths(norm, delta / q, JoinType.Round, EndType.Polygon, 2, arcTol / q);
  return treePaths(execute(ClipType.Union, res, [])).map((p) =>
    p.flatMap((pt) => [tx + pt.x * q, ty + pt.y * q]),
  );
}

// ---------- Import (Task_44): Füllregeln normalisieren, Strich als Wand ----------

/** Konturen eines Elements in Gebietskoordinaten (geschlossen) mit seiner Füllregel */
export interface FillSet {
  contours: (readonly PathNode[])[];
  fillRule: "nonzero" | "evenodd";
}

/** Teil = Außenkontur mit ihren Löchern, Konturen in Gebietskoordinaten */
export interface NormalizedPart {
  contours: PathNode[][];
  recovered: boolean;
}

/**
 * Normalisiert die Flächen mehrerer Elemente (je mit eigener Füllregel, Task_44 Research Abschnitt 4) zu
 * überschneidungsfreien Teilen (gerade-ungerade, Löcher); Elemente untereinander werden vereinigt. Kurven werden
 * aus den Ursprungssegmenten zurückgewonnen (wie bei den Booleschen Operationen).
 */
export function normalizeFill(doc: SceneDocument, sets: readonly FillSet[]): NormalizedPart[] {
  const live = sets.filter((s) => s.contours.length > 0);
  if (live.length === 0) return [];
  const paths = live.map((s): PathGeometry => ({ kind: "path", contours: s.contours }));
  const pr = prepare(doc, paths);
  const int = paths.map((p) => toPaths(p, pr.segs, pr.delta, pr.q));
  finishPrev(pr);
  let tree: PolyTree64;
  if (live.length === 1) {
    const rule = (live[0] as FillSet).fillRule === "evenodd" ? FillRule.EvenOdd : FillRule.NonZero;
    tree = execute(ClipType.Union, int[0] as Paths64, [], pr.crossings, rule);
  } else {
    const all: Paths64 = [];
    live.forEach((s, k) => {
      const rule = s.fillRule === "evenodd" ? FillRule.EvenOdd : FillRule.NonZero;
      all.push(...treePaths(execute(ClipType.Union, int[k] as Paths64, [], pr.crossings, rule)));
    });
    tree = execute(ClipType.Union, all, [], pr.crossings, FillRule.NonZero);
  }
  return groups(tree).map((g) => {
    const placed = groupToPath(g, pr);
    const { x, y } = placed.transform;
    return {
      contours: placed.geometry.contours.map((c) =>
        c.map(
          (n): PathNode =>
            n.length === 6 ? [n[0] + x, n[1] + y, n[2], n[3], n[4], n[5]] : [n[0] + x, n[1] + y],
        ),
      ),
      recovered: placed.recovered,
    };
  });
}

/**
 * Strich als Wand (Task_44 Research Abschnitt 6): Mittellinie (x, y, x, y, …, Gebietskoordinaten) um ±width/2
 * versetzt. Ergebnis gerade-ungerade, Strecken.
 */
export function strokeOutline(
  line: readonly number[],
  closed: boolean,
  width: number,
  join: "miter" | "round" | "bevel",
  cap: "butt" | "round" | "square",
): WorldContour[] {
  if (line.length < 4 || !(width > 0)) return [];
  let ext = width;
  for (const v of line) ext = Math.max(ext, Math.abs(v));
  const q = ext * 2 ** -30;
  const path: Path64 = [];
  for (let i = 0; i + 1 < line.length; i += 2)
    path.push({ x: Math.round((line[i] as number) / q), y: Math.round((line[i + 1] as number) / q) });
  const jt = join === "round" ? JoinType.Round : join === "bevel" ? JoinType.Bevel : JoinType.Miter;
  const et = closed
    ? EndType.Joined
    : cap === "round"
      ? EndType.Round
      : cap === "square"
        ? EndType.Square
        : EndType.Butt;
  const res = inflatePaths([path], width / 2 / q, jt, et, 4, width / 100 / q);
  return treePaths(execute(ClipType.Union, res, [], undefined, FillRule.NonZero)).map((p) =>
    p.flatMap((pt) => [pt.x * q, pt.y * q]),
  );
}

/**
 * Vereinigung einfacher Polygone (x, y, x, y, …, Gebietskoordinaten), Füllregel nonzero – Stücke müssen gleich
 * orientiert sein (gegen den Uhrzeigersinn). Ergebnis gerade-ungerade, Strecken (Task_75: Wand aus Rechtecken,
 * Gehrungskeilen und Endkappen; `strokeOutline` verliert die Gegenseite, wenn der Krümmungsradius < halbe Dicke).
 */
export function unionContours(contours: readonly (readonly number[])[]): WorldContour[] {
  let ext = 0;
  for (const c of contours) for (const v of c) ext = Math.max(ext, Math.abs(v));
  if (!(ext > 0)) return [];
  const q = ext * 2 ** -30;
  const paths: Paths64 = contours
    .filter((c) => c.length >= 6)
    .map((c) => {
      const p: Path64 = [];
      for (let i = 0; i + 1 < c.length; i += 2)
        p.push({ x: Math.round((c[i] as number) / q), y: Math.round((c[i + 1] as number) / q) });
      return p;
    });
  return treePaths(execute(ClipType.Union, paths, [], undefined, FillRule.NonZero)).map((p) =>
    p.flatMap((pt) => [pt.x * q, pt.y * q]),
  );
}
