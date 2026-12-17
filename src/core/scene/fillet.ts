// Ecken abrunden (Task_74): Verrundung und Fase an Ecken zwischen zwei geraden Kanten einer Pfadkontur.
// Verrundung: Kreisbogen tangential an beide Kanten, Tangentenlänge t = r / tan(α/2) (α = Innenwinkel),
// zerlegt mit `tangentArc`/`arcCubics` aus Task_73 (Stücke ≤ 90°, Radialfehler ≤ 2,73·10⁻⁴·r nach außen).
// Fase: Strecke zwischen den Punkten im Abstand d von der Ecke. Die Tangentenlänge wird auf die halbe Länge
// der kürzeren anliegenden Kante begrenzt (dann treffen sich die Tangentenpunkte benachbarter Verrundungen
// höchstens in der Kantenmitte und werden zu einem Knoten). Ecken an Kurven werden übersprungen. Kein DOM.

import { arcCubics, tangentArc } from "./arc";
import { isLineSegment, type PathGeometry, segmentsOf, toPath, validatePath } from "./path";
import type { Geometry, PathNode } from "./types";

export type FilletMode = "round" | "chamfer";

/** Grund, warum eine Ecke nicht bearbeitet wurde: an einer Kurve bzw. kein Knick (gerade durchlaufend). */
export type FilletSkip = "curve" | "straight";

export interface FilletReport {
  /** bearbeitete Ecken (Knotenindizes der Eingabe, aufsteigend) */
  applied: number[];
  /** übersprungene Ecken mit Grund */
  skipped: { node: number; reason: FilletSkip }[];
  /** begrenzte Ecken mit wirksamem Radius (Verrundung) bzw. Abstand (Fase) in m */
  limited: { node: number; radius: number }[];
}

type V = [number, number];

/** veränderlicher Knoten beim Zusammenbau (Griffe relativ) */
interface N {
  x: number;
  y: number;
  ix: number;
  iy: number;
  ox: number;
  oy: number;
}

/** kleinster Sinus des Knickwinkels, ab dem eine Ecke als Knick gilt */
const KINK = 1e-9;

const unit = (x: number, y: number): V => {
  const l = Math.hypot(x, y);
  return [x / l, y / l];
};

/** Laufrichtung eines Segments am Ende (Ankunft) bzw. am Anfang (Abfahrt), auch bei Griffen der Länge null. */
function endDir(c: readonly number[]): V {
  for (const k of [4, 2, 0]) {
    const dx = (c[6] as number) - (c[k] as number);
    const dy = (c[7] as number) - (c[k + 1] as number);
    if (dx !== 0 || dy !== 0) return unit(dx, dy);
  }
  return [0, 0];
}
function startDir(c: readonly number[]): V {
  for (const k of [2, 4, 6]) {
    const dx = (c[k] as number) - (c[0] as number);
    const dy = (c[k + 1] as number) - (c[1] as number);
    if (dx !== 0 || dy !== 0) return unit(dx, dy);
  }
  return [0, 0];
}

/**
 * Verrundet bzw. fast die Ecken `corners` (Knotenindizes; null = alle Ecken) einer geschlossenen Kontur mit
 * Radius bzw. Abstand `size` (m, > 0). Bei null werden nur Knicke zwischen Strecke und Kurve als übersprungen
 * gemeldet; gerade durchlaufende Knoten und Knoten zwischen zwei Kurven bleiben still unverändert.
 */
export function filletContour(
  contour: readonly PathNode[],
  corners: readonly number[] | null,
  size: number,
  mode: FilletMode,
): FilletReport & { contour: PathNode[] } {
  if (!(size > 0) || !Number.isFinite(size)) throw new RangeError("Radius bzw. Abstand muss > 0 sein");
  const n = contour.length;
  const segs = segmentsOf(contour);
  const want =
    corners === null ? null : new Set(corners.filter((i) => Number.isInteger(i) && i >= 0 && i < n));
  const report: FilletReport = { applied: [], skipped: [], limited: [] };
  // Tangentenlänge je bearbeiteter Ecke (0 = unverändert)
  const t = new Float64Array(n);
  const half = new Float64Array(n); // tan(α/2) bzw. 1 (Fase)
  const len = (i: number) => {
    const s = segs[(i + n) % n] as readonly number[];
    return Math.hypot((s[6] as number) - (s[0] as number), (s[7] as number) - (s[1] as number));
  };
  for (let i = 0; i < n; i++) {
    if (want && !want.has(i)) continue;
    const sin = segs[(i - 1 + n) % n];
    const sout = segs[i];
    if (!sin || !sout) continue;
    const din = endDir(sin);
    const dout = startDir(sout);
    const kink =
      Math.abs(din[0] * dout[1] - din[1] * dout[0]) > KINK || din[0] * dout[0] + din[1] * dout[1] < 0;
    if (!isLineSegment(sin) || !isLineSegment(sout)) {
      if (want || (kink && (isLineSegment(sin) || isLineSegment(sout))))
        report.skipped.push({ node: i, reason: "curve" });
      continue;
    }
    if (!kink) {
      if (want) report.skipped.push({ node: i, reason: "straight" });
      continue;
    }
    // Innenwinkel α zwischen den Kanten (Richtungen von der Ecke weg)
    const al = Math.acos(Math.max(-1, Math.min(1, -(din[0] * dout[0] + din[1] * dout[1]))));
    half[i] = mode === "round" ? Math.tan(al / 2) : 1;
    const ti = mode === "round" ? size / (half[i] as number) : size;
    const cap = Math.min(len(i - 1), len(i)) / 2;
    if (ti > cap * (1 + 1e-12)) {
      t[i] = cap;
      report.limited.push({ node: i, radius: cap * (half[i] as number) });
    } else t[i] = ti;
    report.applied.push(i);
  }

  const out: N[] = [];
  const push = (q: N) => {
    const last = out[out.length - 1];
    if (last && same(last, q)) {
      last.x = (last.x + q.x) / 2;
      last.y = (last.y + q.y) / 2;
      last.ox = q.ox;
      last.oy = q.oy;
    } else out.push(q);
  };
  for (let i = 0; i < n; i++) {
    const p = contour[i] as PathNode;
    const ti = t[i] as number;
    if (ti === 0) {
      push({
        x: p[0],
        y: p[1],
        ix: p.length === 6 ? p[2] : 0,
        iy: p.length === 6 ? p[3] : 0,
        ox: p.length === 6 ? p[4] : 0,
        oy: p.length === 6 ? p[5] : 0,
      });
      continue;
    }
    const din = endDir(segs[(i - 1 + n) % n] as readonly number[]);
    const dout = startDir(segs[i] as readonly number[]);
    const a: V = [p[0] - din[0] * ti, p[1] - din[1] * ti];
    const b: V = [p[0] + dout[0] * ti, p[1] + dout[1] * ti];
    const arc = mode === "round" ? tangentArc(a, din, b) : null;
    if (!arc) {
      push({ x: a[0], y: a[1], ix: 0, iy: 0, ox: 0, oy: 0 });
      push({ x: b[0], y: b[1], ix: 0, iy: 0, ox: 0, oy: 0 });
      continue;
    }
    const cubics = arcCubics(arc, a, b);
    let inX = 0;
    let inY = 0;
    for (const c of cubics) {
      push({ x: c[0], y: c[1], ix: inX, iy: inY, ox: c[2] - c[0], oy: c[3] - c[1] });
      inX = c[4] - c[6];
      inY = c[5] - c[7];
    }
    push({ x: b[0], y: b[1], ix: inX, iy: inY, ox: 0, oy: 0 });
  }
  // Schluss: letzter Knoten auf dem ersten (Verrundungen an Knoten n−1 und 0 treffen sich)
  const first = out[0];
  const last = out[out.length - 1];
  if (out.length > 1 && first && last && same(last, first)) {
    first.x = (first.x + last.x) / 2;
    first.y = (first.y + last.y) / 2;
    first.ix = last.ix;
    first.iy = last.iy;
    out.pop();
  }
  const result = out.map(
    (q): PathNode =>
      q.ix === 0 && q.iy === 0 && q.ox === 0 && q.oy === 0 ? [q.x, q.y] : [q.x, q.y, q.ix, q.iy, q.ox, q.oy],
  );
  return { contour: result, ...report };
}

function same(a: N, b: N): boolean {
  const s = Math.max(Math.abs(a.x), Math.abs(a.y), Math.abs(b.x), Math.abs(b.y), 1e-300);
  return Math.abs(a.x - b.x) <= 1e-12 * s && Math.abs(a.y - b.y) <= 1e-12 * s;
}

/**
 * Wie `filletContour` für alle Konturen eines Pfads; `nodes` zählt die Knoten fortlaufend über alle Konturen
 * (wie die Knotenanzeige). Indizes außerhalb des Pfads stehen in `unknown`.
 */
export function filletPath(
  g: PathGeometry,
  nodes: readonly number[] | null,
  size: number,
  mode: FilletMode,
): FilletReport & { geometry: PathGeometry; unknown: number[] } {
  const total = g.contours.reduce((s, c) => s + c.length, 0);
  const unknown = nodes ? nodes.filter((i) => !(Number.isInteger(i) && i >= 0 && i < total)) : [];
  const report: FilletReport = { applied: [], skipped: [], limited: [] };
  let base = 0;
  const contours = g.contours.map((c) => {
    const local = nodes ? nodes.filter((i) => i >= base && i < base + c.length).map((i) => i - base) : null;
    const off = base;
    base += c.length;
    if (local && local.length === 0) return c;
    const r = filletContour(c, local, size, mode);
    report.applied.push(...r.applied.map((i) => i + off));
    report.skipped.push(...r.skipped.map((s) => ({ ...s, node: s.node + off })));
    report.limited.push(...r.limited.map((l) => ({ ...l, node: l.node + off })));
    return r.contour;
  });
  return { geometry: { kind: "path", contours }, unknown, ...report };
}

/** Fehler von `filletGeometry`: keine bearbeitbare Ecke, unbekannter Knoten, Ergebnis ungültig. */
export class FilletError extends Error {
  constructor(
    readonly code: "noCorners" | "unknownNode" | "invalid",
    message: string,
  ) {
    super(message);
    this.name = "FilletError";
  }
}

/**
 * Ecken einer Formgeometrie abrunden bzw. fasen: Rechteck und Polygon werden zur Pfadform (Knoten wie
 * `toPath`), Ellipsen haben keine Ecken. Wirft `FilletError`, wenn keine Ecke bearbeitet wird, ein Knoten
 * unbekannt ist oder das Ergebnis die Pfadprüfung nicht besteht.
 */
export function filletGeometry(
  g: Geometry,
  nodes: readonly number[] | null,
  size: number,
  mode: FilletMode,
): FilletReport & { geometry: PathGeometry } {
  if (g.kind === "ellipse") throw new FilletError("noCorners", "Eine Ellipse hat keine Ecken");
  const res = filletPath(toPath(g), nodes, size, mode);
  if (res.unknown.length > 0)
    throw new FilletError("unknownNode", `Knoten ${res.unknown.join(", ")} gibt es nicht`);
  if (res.applied.length === 0)
    throw new FilletError("noCorners", "Keine Ecke zwischen zwei geraden Kanten gefunden");
  const err = validatePath(res.geometry);
  if (err !== null) throw new FilletError("invalid", `Ergebnis ungültig (${err})`);
  const { unknown: _u, ...rest } = res;
  return rest;
}
