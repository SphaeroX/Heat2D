// Offene Linien als Wand (Task_75): ein offener Linienzug aus dem Pfad-Werkzeug (Linien, Splines, Bögen) wird mit
// einer Dicke zu geschlossenen Konturen. Kurven werden in Sehnen zerlegt (Lageabweichung ≤ Toleranz); die Wand ist
// die Vereinigung (clipper2-ts über `unionContours`, nonzero) aus Rechtecken je Strecke, Gehrungskeilen (Grenze 4
// wie `strokeOutline`, darüber Fase) und Endkappen – so bleibt auch die Gegenseite einer zu engen Kurve erhalten,
// die `strokeOutline` (Polygonversatz) verliert. Die Ganzzahlrundung von clipper2 (2⁻³⁰ der Ausdehnung) wird an
// den Ecken zurückgenommen: Ergebnisecken nahe einer exakt berechneten Stückecke werden dorthin gezogen – gerade
// Wände sind damit exakt. Ergebnis: Strecken, Weltkoordinaten. Kein DOM.

import { MAX_ARC_SWEEP } from "./arc";
import { unionContours } from "./boolean";
import {
  buildMixedContour,
  type ContourReport,
  type MixedPoint,
  type OutlineSegment,
  outlineFromSegments,
} from "./mixed-path";
import { type Cubic, cubicVertices, MAX_PATH_NODES } from "./path";
import type { PathNode, SceneDocument } from "./types";

/** Lage der Wand zur gezeichneten Linie: mittig bzw. links/rechts in Zeichenrichtung (links = gegen den Uhrzeigersinn). */
export type WallAlign = "center" | "left" | "right";
/** Enden der Wand: stumpf (rechtwinklig am Endpunkt) oder rund (Halbkreis). */
export type WallCap = "butt" | "round";
export const WALL_ALIGNS: readonly WallAlign[] = ["center", "left", "right"];
export const WALL_CAPS: readonly WallCap[] = ["butt", "round"];

export interface WallOptions {
  /** Wanddicke, m (> 0) */
  thickness: number;
  align?: WallAlign;
  cap?: WallCap;
  /** Zerlegungstoleranz für Kurven und runde Enden, m */
  tolerance: number;
}

export interface WallResult {
  /** geschlossene Konturen (Weltkoordinaten, nur Strecken), gerade-ungerade */
  contours: PathNode[][];
  /**
   * Fläche weicht um mehr als 0,1 % von t · Länge (+ runde Enden) ab: die Wand überschneidet sich selbst (enge
   * Kurve, Kreuzung, Spalt kleiner als die Dicke) bzw. eine sehr spitze Ecke wurde gekappt – zusammengefasst
   */
  overlap: boolean;
}

export class WallError extends Error {
  constructor(
    readonly code: "tooFew" | "thickness" | "empty" | "tooLarge" | "tooMany",
    message: string,
  ) {
    super(message);
    this.name = "WallError";
  }
}

/** Gehrungsgrenze (Gehrungslänge / halbe Dicke) wie `strokeOutline`: 4 ⇔ 1 + n₁·n₂ ≥ 1/8 */
const MITER_LIMIT = 4;

type V = [number, number];

/** Zellgröße der Szene (m) */
const cellOf = (doc: SceneDocument) =>
  Math.min(doc.domain.width / doc.grid.nx, doc.domain.height / doc.grid.ny);

/** Zerlegungstoleranz für Wände im Editor: wie die Rasterung der Pfadformen (⅛ Teilzelle = Zelle/32). */
export function wallTolerance(doc: SceneDocument): number {
  return cellOf(doc) / 32;
}

/** Standarddicke: zwei Zellen, aufgerundet auf eine gültige Ziffer (5 mm Zelle → 10 mm, 1,56 mm → 4 mm). */
export function defaultWallThickness(doc: SceneDocument): number {
  const v = 2 * cellOf(doc);
  const p = 10 ** Math.floor(Math.log10(v));
  const m = Math.ceil(v / p - 1e-9);
  return Number((m * p).toPrecision(12));
}

/** Punkte (x, y, …) ohne aufeinanderfolgende Duplikate */
function points(line: readonly number[]): V[] {
  const out: V[] = [];
  for (let i = 0; i + 1 < line.length; i += 2) {
    const x = line[i] as number;
    const y = line[i + 1] as number;
    if (!Number.isFinite(x) || !Number.isFinite(y))
      throw new WallError("empty", "Punkte müssen endlich sein");
    const l = out[out.length - 1];
    if (!l || l[0] !== x || l[1] !== y) out.push([x, y]);
  }
  return out;
}

/** Einheitsnormale links der Strecke a → b */
function normal(a: V, b: V): V {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const l = Math.hypot(dx, dy);
  return [-dy / l, dx / l];
}

/**
 * Exakte Versatzecken des Linienzugs im Abstand d (links > 0): Endpunkte senkrecht, innen Gehrungspunkt bzw. bei
 * überschrittener Grenze die beiden Fasenpunkte. `all` sammelt zusätzlich die Fasenpunkte jeder Ecke (Fangziele).
 */
function offsetLine(pts: readonly V[], d: number, all?: V[], ends?: WallEnds): V[] {
  const n = pts.length;
  const out: V[] = [];
  const add = (q: V) => {
    out.push(q);
    all?.push(q);
  };
  for (let i = 0; i < n; i++) {
    const p = pts[i] as V;
    const n1 = i > 0 ? normal(pts[i - 1] as V, p) : null;
    const n2 = i < n - 1 ? normal(p, pts[i + 1] as V) : null;
    if (!n1 || !n2) {
      const m = endNormal(i === 0 ? ends?.start : ends?.end) ?? ((n1 ?? n2) as V);
      add([p[0] + m[0] * d, p[1] + m[1] * d]);
      continue;
    }
    const k = 1 + n1[0] * n2[0] + n1[1] * n2[1];
    all?.push([p[0] + n1[0] * d, p[1] + n1[1] * d], [p[0] + n2[0] * d, p[1] + n2[1] * d]);
    if (k * MITER_LIMIT * MITER_LIMIT >= 2) {
      add([p[0] + ((n1[0] + n2[0]) / k) * d, p[1] + ((n1[1] + n2[1]) / k) * d]);
    } else {
      out.push([p[0] + n1[0] * d, p[1] + n1[1] * d], [p[0] + n2[0] * d, p[1] + n2[1] * d]);
    }
  }
  return out;
}

/** Wahre Richtungen der Linie an Anfang und Ende (Kurven: Tangente statt erster/letzter Sehne). */
export interface WallEnds {
  start?: readonly [number, number] | null;
  end?: readonly [number, number] | null;
}

/** Einheitsnormale links einer Richtung (null bei Länge 0) */
function endNormal(d: readonly [number, number] | null | undefined): V | null {
  if (!d) return null;
  const l = Math.hypot(d[0], d[1]);
  return l > 0 ? [-d[1] / l, d[0] / l] : null;
}

const lengthOf = (pts: readonly V[]) => {
  let l = 0;
  for (let i = 1; i < pts.length; i++)
    l += Math.hypot((pts[i] as V)[0] - (pts[i - 1] as V)[0], (pts[i] as V)[1] - (pts[i - 1] as V)[1]);
  return l;
};

const shoelace = (c: readonly number[]) => {
  let a = 0;
  const n = c.length / 2;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    a += (c[2 * i] as number) * (c[2 * j + 1] as number) - (c[2 * j] as number) * (c[2 * i + 1] as number);
  }
  return a / 2;
};

/** Polygon gegen den Uhrzeigersinn (für die nonzero-Vereinigung) */
function ccw(pts: readonly V[]): number[] {
  const c = pts.flatMap((p) => [p[0], p[1]]);
  if (shoelace(c) >= 0) return c;
  const r: number[] = [];
  for (let i = pts.length - 1; i >= 0; i--) r.push((pts[i] as V)[0], (pts[i] as V)[1]);
  return r;
}

/** Halbkreis um p mit Radius h auf der Seite −dir (Startkappe) bzw. +dir; Ecken auf dem Kreis, Sehnenhöhe ≤ tol */
function halfDisc(p: V, dir: V, h: number, tol: number): V[] {
  const steps = Math.max(2, Math.ceil(Math.PI / (2 * Math.acos(Math.max(-1, 1 - tol / h)))));
  const a0 = Math.atan2(dir[1], dir[0]) - Math.PI / 2;
  const out: V[] = [];
  for (let i = 0; i <= steps; i++) {
    const a = a0 + (Math.PI * i) / steps;
    out.push([p[0] + h * Math.cos(a), p[1] + h * Math.sin(a)]);
  }
  return out;
}

/**
 * Wand aus einem offenen Linienzug (x, y, x, y, …, Weltkoordinaten): Dicke `thickness`, Lage zur Linie, Enden.
 * Aufbau als Vereinigung von Rechtecken je Strecke, Gehrungskeilen an der Außenseite jeder Ecke (Grenze 4, darüber
 * Fase) und Halbkreisen als runde Enden – das ist die Menge aller Punkte im Abstand ≤ t/2 quer zur Linie, auch wo
 * sich die Wand selbst überschneidet (`overlap`). `tolerance`: Sehnenhöhe runder Enden (Standard t/100). `ends`: wahre
 * Richtungen an den Enden (Kurven), damit die Stirnseiten senkrecht zur Kurve und nicht zur ersten Sehne stehen.
 * @throws WallError bei weniger als zwei verschiedenen Punkten, Dicke ≤ 0 oder leerem Ergebnis
 */
export function wallFromPolyline(
  line: readonly number[],
  thickness: number,
  align: WallAlign = "center",
  cap: WallCap = "butt",
  tolerance?: number,
  ends?: WallEnds,
): WallResult {
  if (!(thickness > 0) || !Number.isFinite(thickness))
    throw new WallError("thickness", "Dicke muss > 0 sein");
  const pts = points(line);
  if (pts.length < 2) throw new WallError("tooFew", "mindestens zwei verschiedene Punkte");
  const h = thickness / 2;
  const base = align === "center" ? pts : offsetLine(pts, align === "left" ? h : -h, undefined, ends);
  const nStart = endNormal(ends?.start);
  const nEnd = endNormal(ends?.end);
  const tol = Math.max(tolerance ?? thickness / 100, h * 1e-6);
  const pieces: number[][] = [];
  const targets: V[] = [];
  const piece = (ps: V[]) => {
    pieces.push(ccw(ps));
    targets.push(...ps);
  };
  let joins = 0;
  for (let i = 0; i + 1 < base.length; i++) {
    const a = base[i] as V;
    const b = base[i + 1] as V;
    const n = normal(a, b);
    // Stirnseiten an den Enden senkrecht zur wahren Richtung
    const na = (i === 0 ? nStart : null) ?? n;
    const nb = (i + 2 === base.length ? nEnd : null) ?? n;
    piece([
      [a[0] - na[0] * h, a[1] - na[1] * h],
      [b[0] - nb[0] * h, b[1] - nb[1] * h],
      [b[0] + nb[0] * h, b[1] + nb[1] * h],
      [a[0] + na[0] * h, a[1] + na[1] * h],
    ]);
    if (i === 0) continue;
    // Ecke an a: Keil auf der Außenseite
    const n1 = normal(base[i - 1] as V, a);
    const turn = n1[0] * n[1] - n1[1] * n[0];
    const dot = n1[0] * n[0] + n1[1] * n[1];
    if (turn === 0) continue;
    const s = turn > 0 ? -h : h;
    const k = 1 + dot;
    const p1: V = [a[0] + n1[0] * s, a[1] + n1[1] * s];
    const p2: V = [a[0] + n[0] * s, a[1] + n[1] * s];
    const half = Math.atan2(Math.abs(turn), dot) / 2;
    // Innenpunkt des Keils: auf der Winkelhalbierenden h/2 nach innen (nicht auf der Stirnkante des Rechtecks –
    // ein Eckpunkt mitten auf einer fremden Kante hinterließe nach der Ganzzahlrundung Spalte)
    const bl = Math.hypot(n1[0] + n[0], n1[1] + n[1]);
    if (bl < 1e-9) continue;
    const pin: V = [a[0] - ((n1[0] + n[0]) / bl) * s * 0.5, a[1] - ((n1[1] + n[1]) / bl) * s * 0.5];
    // innerer Gehrungspunkt (Schnitt der Innenkanten) als Fangziel
    targets.push([a[0] - ((n1[0] + n[0]) / k) * s, a[1] - ((n1[1] + n[1]) / k) * s]);
    // Fächer auf der Innenseite: bei Krümmungsradius < t/2 laufen die Normalen hinter dem Krümmungsmittelpunkt
    // wieder auseinander – ohne diesen Keil bliebe dort ein Kamm aus Rechteckenden (sonst liegt er in den Rechtecken)
    const pout: V = [a[0] + ((n1[0] + n[0]) / bl) * s * 0.5, a[1] + ((n1[1] + n[1]) / bl) * s * 0.5];
    piece([pout, [a[0] - n1[0] * s, a[1] - n1[1] * s], [a[0] - n[0] * s, a[1] - n[1] * s]]);
    if (k * MITER_LIMIT * MITER_LIMIT >= 2) {
      piece([pin, p1, [a[0] + ((n1[0] + n[0]) / k) * s, a[1] + ((n1[1] + n[1]) / k) * s], p2]);
    } else {
      piece([pin, p1, p2]);
      // Fase statt Gehrung: fehlende Spitze in der Flächenbilanz
      joins += Math.abs(shoelace([a, p1, p2].flat())) - h * h * Math.tan(half);
    }
  }
  let capArea = 0;
  if (cap === "round") {
    const a = base[0] as V;
    const a1 = base[1] as V;
    const b = base[base.length - 1] as V;
    const b0 = base[base.length - 2] as V;
    // Kappen nach außen: am Anfang gegen die Laufrichtung, am Ende in Laufrichtung (Richtung = (n_y, −n_x))
    const d0: V = nStart ? [-nStart[1], nStart[0]] : [a[0] - a1[0], a[1] - a1[1]];
    const d1: V = nEnd ? [nEnd[1], -nEnd[0]] : [b[0] - b0[0], b[1] - b0[1]];
    for (const [p, d] of [
      [a, d0],
      [b, d1],
    ] as [V, V][]) {
      const hd = halfDisc(p, d, h, tol);
      pieces.push(ccw(hd));
      capArea += Math.abs(shoelace(hd.flat()));
    }
  }
  const raw = unionContours(pieces);
  let ext = thickness;
  for (const p of base) ext = Math.max(ext, Math.abs(p[0]), Math.abs(p[1]));
  const r = ext * 2 ** -22;
  const grid = new Map<string, V[]>();
  for (const t of targets) {
    const k = `${Math.floor(t[0] / (4 * r))},${Math.floor(t[1] / (4 * r))}`;
    const b = grid.get(k);
    if (b) b.push(t);
    else grid.set(k, [t]);
  }
  const snap = (x: number, y: number): V => {
    const cx = Math.floor(x / (4 * r));
    const cy = Math.floor(y / (4 * r));
    let best: V | null = null;
    let bd = r;
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++)
        for (const t of grid.get(`${cx + i},${cy + j}`) ?? []) {
          const d = Math.hypot(t[0] - x, t[1] - y);
          if (d <= bd) {
            bd = d;
            best = t;
          }
        }
    return best ? [best[0], best[1]] : [x, y];
  };
  const contours: PathNode[][] = [];
  let a = 0;
  for (const c of raw) {
    const out: PathNode[] = [];
    for (let i = 0; i + 1 < c.length; i += 2) {
      const p = snap(c[i] as number, c[i + 1] as number);
      const l = out[out.length - 1];
      if (!l || l[0] !== p[0] || l[1] !== p[1]) out.push(p);
    }
    while (out.length > 1) {
      const f = out[0] as PathNode;
      const l = out[out.length - 1] as PathNode;
      if (f[0] === l[0] && f[1] === l[1]) out.pop();
      else break;
    }
    if (out.length < 3) continue;
    contours.push(out);
    a += shoelace(out.flat());
  }
  if (contours.length === 0) throw new WallError("empty", "Wand ohne Fläche");
  const tl = thickness * lengthOf(base);
  const expected = tl + joins + capArea;
  return { contours, overlap: Math.abs(Math.abs(a) - expected) > 1e-3 * tl };
}

/** Sehnenzug einer offenen Knotenfolge (Kante i → i + 1, ohne Schließkante) */
function chordLine(nodes: readonly PathNode[], tol: number): number[] {
  const line: number[] = [];
  for (let i = 0; i + 1 < nodes.length; i++) {
    const a = nodes[i] as PathNode;
    const b = nodes[i + 1] as PathNode;
    const c: Cubic = [
      a[0],
      a[1],
      a[0] + (a[4] ?? 0),
      a[1] + (a[5] ?? 0),
      b[0] + (b[2] ?? 0),
      b[1] + (b[3] ?? 0),
      b[0],
      b[1],
    ];
    const v = cubicVertices(c, tol, false);
    for (let k = line.length === 0 ? 0 : 2; k < v.length; k++) line.push(v[k] as number);
  }
  return line;
}

/**
 * Wand aus einer offenen Bézier-Knotenfolge (z. B. `buildMixedContour(…, false)`). Kurven werden mit `tolerance`
 * in Sehnen zerlegt; überschreitet das Ergebnis die Knotengrenze der Pfadform, wird die Zerlegung vergröbert.
 */
export function wallFromNodes(nodes: readonly PathNode[], opts: WallOptions): WallResult {
  if (nodes.length < 2) throw new WallError("tooFew", "mindestens zwei Punkte");
  const t = opts.thickness;
  let tol = Math.max(opts.tolerance, t * 1e-7);
  // wahre Endrichtungen aus den Griffen (gekrümmte Enden), sonst die Sehne
  const f = nodes[0] as PathNode;
  const l = nodes[nodes.length - 1] as PathNode;
  const ends: WallEnds = {
    start: f.length === 6 && (f[4] !== 0 || f[5] !== 0) ? [f[4], f[5]] : null,
    end: l.length === 6 && (l[2] !== 0 || l[3] !== 0) ? [-l[2], -l[3]] : null,
  };
  for (let k = 0; k < 40; k++) {
    const line = chordLine(nodes, tol);
    // Sehnenzahl wächst mit 1/√tol: vorab vergröbern, wenn schon die Mittellinie zu viele Punkte hat
    const n = line.length / 2;
    const room = MAX_PATH_NODES / 2 - 16;
    if (n > room) {
      tol *= Math.max(1.5, (n / room) ** 2);
      continue;
    }
    const res = wallFromPolyline(line, t, opts.align ?? "center", opts.cap ?? "butt", tol, ends);
    let total = 0;
    for (const c of res.contours) total += c.length;
    if (total <= MAX_PATH_NODES) return res;
    tol *= 4;
  }
  throw new WallError("tooMany", "Wand hat zu viele Knoten");
}

/**
 * Wand aus einer offenen Segmentliste (API, Task_72/73): Abschnitte wie `shape.add` mit `segments`, ohne
 * Schließkante. Bögen über 359° werden abgewiesen.
 */
export function wallFromSegments(segments: readonly OutlineSegment[], opts: WallOptions): WallResult {
  const o = outlineFromSegments(segments, false);
  return wallFromOutline(o.points, o.segs, opts);
}

/** Wand aus Punkten und Kantentypen des Pfad-Werkzeugs (offen). */
export function wallFromOutline(
  pts: readonly MixedPoint[],
  segs: Parameters<typeof buildMixedContour>[1],
  opts: WallOptions,
): WallResult {
  const report: ContourReport = { arcs: new Map() };
  const nodes = buildMixedContour(pts, segs, false, report);
  for (const [e, arc] of report.arcs)
    if (arc && Math.abs(arc.sweep) > MAX_ARC_SWEEP)
      throw new WallError("tooLarge", `Bogen ${e + 1} öffnet über 359° – Endpunkt vom Start wegsetzen`);
  return wallFromNodes(nodes, opts);
}
