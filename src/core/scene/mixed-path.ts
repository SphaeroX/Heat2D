// Gemischter Umriss aus Linien- und Spline-Abschnitten (Task_72): Punktfolge, jeder Abschnitt zwischen zwei
// Punkten hat einen Typ. Linienabschnitte werden Strecken (Griffe null), aufeinanderfolgende Spline-Abschnitte
// bilden eine Kette durch ihre Passpunkte (fitSpline, Task_57). An einem Wechsel Linie ↔ Spline liegt ein
// Kettenende; standardmäßig ein Knick, mit `smooth` schließt die Kurve tangential an die Strecke an
// (Nutzerentscheidung 2026-12-17).
// Erweiterung (Task_73 ff.): neuer Typ in `SegmentKind`, eigene Knotengriffe in `buildMixedContour` (Schleife
// „Nicht-Spline-Abschnitte“) und seine Endrichtungen in `segmentDir`. Kein DOM.

import { arcCubics, arcThrough3, type CircleArc, MAX_ARC_SWEEP, tangentArc } from "./arc";
import { type FitPoint, fitSpline } from "./fit-spline";
import type { PathNode } from "./types";

/**
 * Typ eines Abschnitts (Kante von Punkt i zu Punkt i + 1). `arc` (Task_73): Kreisbogen – mit `through` am
 * Endpunkt über drei Punkte, sonst tangential an den vorigen Abschnitt.
 */
export type SegmentKind = "line" | "spline" | "arc";
export const SEGMENT_KINDS: readonly SegmentKind[] = ["line", "spline", "arc"];

type V = [number, number];

/** Punkt des Umrisses: Passpunkt (Task_57) plus glatter Übergang Linie ↔ Spline. */
export interface MixedPoint extends FitPoint {
  /** am Übergang Linie ↔ Spline tangential statt Knick (Standard Knick) */
  smooth?: boolean;
  /**
   * Bogen über drei Punkte (Task_73): Durchgangspunkt des Bogens, der in diesem Punkt endet (Kante davor; beim
   * Startpunkt eines geschlossenen Umrisses die Schließkante). Ohne `through` ist ein Bogen tangential.
   */
  through?: readonly [number, number];
}

/** Rückmeldung von `buildMixedContour`: je Bogenkante der Kreisbogen bzw. null, wenn sie zur Strecke wurde. */
export interface ContourReport {
  arcs: Map<number, CircleArc | null>;
}

/** Ergebnis einer Nicht-Spline-Kante: Griffe an ihren Enden und Zwischenknoten (Bogenstücke). */
interface EdgeOut {
  out: V;
  in: V;
  mid: PathNode[];
}

const LINE_EDGE: EdgeOut = { out: [0, 0], in: [0, 0], mid: [] };

/** Kante aus kubischen Stücken (Bogen): Griffe an den Enden, Zwischenknoten an den Stückgrenzen. */
function edgeOfCubics(cs: readonly (readonly number[])[]): EdgeOut {
  const f = cs[0] as readonly number[];
  const l = cs[cs.length - 1] as readonly number[];
  const mid: PathNode[] = [];
  for (let j = 1; j < cs.length; j++) {
    const a = cs[j - 1] as readonly number[];
    const b = cs[j] as readonly number[];
    const x = b[0] as number;
    const y = b[1] as number;
    mid.push([x, y, (a[4] as number) - x, (a[5] as number) - y, (b[2] as number) - x, (b[3] as number) - y]);
  }
  return {
    out: [(f[2] as number) - (f[0] as number), (f[3] as number) - (f[1] as number)],
    in: [(l[4] as number) - (l[6] as number), (l[5] as number) - (l[7] as number)],
    mid,
  };
}

/**
 * Bézier-Knoten des Umrisses (Griffe relativ wie im Pfadformat). `segs[i]` ist der Typ der Kante i → i + 1
 * (geschlossen: die letzte Kante führt zum Start). Am Übergang Linie ↔ Spline liegt ein Knick, mit `smooth` schließt
 * die Kurve dort tangential an. Bögen (Task_73) werden in Stücke ≤ 90° zerlegt (zusätzliche Knoten); ein
 * tangentialer Bogen folgt der Endrichtung seines Vorgängers. Ein reiner Spline-Umriss entspricht `fitSpline`.
 * `report` sammelt je Bogenkante den Kreisbogen (null = Strecke).
 */
export function buildMixedContour(
  points: readonly MixedPoint[],
  segs: readonly SegmentKind[],
  closed: boolean,
  report?: ContourReport,
): PathNode[] {
  const n = points.length;
  if (n === 0) return [];
  // geschlossen ab drei Punkten; mit einem Bogen genügen zwei (Linie + Bogen, z. B. Halbkreis)
  const m = closed && (n >= 3 || (n === 2 && (segs[0] === "arc" || segs[1] === "arc"))) ? n : n - 1;
  const cyc = m === n;
  const kind = (i: number): SegmentKind => segs[i] ?? "line";
  let splines = 0;
  for (let i = 0; i < m; i++) if (kind(i) === "spline") splines++;
  if (splines === m && m > 0) return fitSpline(points, cyc);

  const hIn: number[][] = points.map(() => [0, 0]);
  const hOut: number[][] = points.map(() => [0, 0]);
  const at = (i: number) => points[((i % n) + n) % n] as MixedPoint;
  const xy = (i: number): V => [at(i).x, at(i).y];
  /** Ergebnis je Nicht-Spline-Kante (undefined = noch offen) */
  const edges: (EdgeOut | undefined)[] = new Array(m);
  const prevEdge = (i: number): number | null => (i > 0 ? i - 1 : cyc ? m - 1 : null);

  const setArc = (i: number, arc: CircleArc | null) => {
    if (kind(i) !== "arc") return;
    report?.arcs.set(i, arc);
    edges[i] = arc ? edgeOfCubics(arcCubics(arc, xy(i), xy(i + 1))) : LINE_EDGE;
  };

  // Linien und Bögen über drei Punkte stehen sofort fest
  for (let i = 0; i < m; i++) {
    if (kind(i) === "line") edges[i] = LINE_EDGE;
    else if (kind(i) === "arc") {
      const th = at(i + 1).through;
      if (th) setArc(i, arcThrough3(xy(i), [th[0], th[1]], xy(i + 1)));
    }
  }

  // Spline-Ketten: maximale Folgen von Spline-Abschnitten; geschlossen ab einem Nicht-Spline-Abschnitt zählen
  const chains: { i0: number; len: number; idx: number[] }[] = [];
  let s0 = 0;
  if (cyc) while (kind(s0) === "spline") s0++;
  let k = 0;
  while (k < m) {
    const i0 = cyc ? (s0 + k) % m : k;
    if (kind(i0) !== "spline") {
      k++;
      continue;
    }
    let len = 0;
    while (k + len < m && kind(cyc ? (s0 + k + len) % m : k + len) === "spline") len++;
    const idx: number[] = [];
    for (let c = 0; c <= len; c++) idx.push((i0 + c) % n);
    chains.push({ i0, len, idx });
    k += len;
  }
  const chainDone = chains.map(() => false);
  /** Kette je Spline-Kante */
  const chainOf: number[] = new Array(m).fill(-1);
  chains.forEach((c, ci) => {
    for (let e = 0; e < c.len; e++) chainOf[(c.i0 + e) % m] = ci;
  });
  const splineDone = (e: number) => chainDone[chainOf[e] as number] === true;

  /** Richtung am Ende der Kante e (Punkt e + 1), null, solange unbekannt bzw. bei Länge null */
  const endDir = (e: number): V | null => {
    if (kind(e) === "spline") {
      if (!splineDone(e)) return null;
      const h = hIn[(e + 1) % n] as V;
      return h[0] === 0 && h[1] === 0 ? null : [-h[0], -h[1]];
    }
    const ed = edges[e];
    if (!ed) return null;
    if (ed.in[0] !== 0 || ed.in[1] !== 0) return [-ed.in[0], -ed.in[1]];
    const [ax, ay] = xy(e);
    const [bx, by] = xy(e + 1);
    return ax === bx && ay === by ? null : [bx - ax, by - ay];
  };
  /** Richtung am Anfang der Nicht-Spline-Kante e (null bei tangentialem Bogen: der folgt seinem Vorgänger) */
  const startDir = (e: number): V | null => {
    const ed = edges[e];
    if (kind(e) === "spline" || !ed) return null;
    if (ed.out[0] !== 0 || ed.out[1] !== 0) return [ed.out[0], ed.out[1]];
    const [ax, ay] = xy(e);
    const [bx, by] = xy(e + 1);
    return ax === bx && ay === by ? null : [bx - ax, by - ay];
  };
  const pendingTangent = (e: number) => kind(e) === "arc" && !edges[e];

  const fitChain = (ci: number, force: boolean): boolean => {
    const { i0, len, idx } = chains[ci] as (typeof chains)[number];
    const chain: FitPoint[] = idx.map((j) => {
      const p = at(j);
      return {
        x: p.x,
        y: p.y,
        ...(p.corner ? { corner: true } : {}),
        ...(p.tangent ? { tangent: p.tangent } : {}),
      };
    });
    // tangentialer Anschluss an den Nachbarabschnitt nur mit `smooth` (sonst Knick)
    const bi = prevEdge(i0);
    if (at(i0).smooth && bi !== null) {
      if (pendingTangent(bi) && !force) return false;
      const d = endDir(bi);
      if (d) (chain[0] as FitPoint).dir = d;
    }
    const after = i0 + len;
    const last = idx[len] as number;
    if (at(last).smooth && (after < m || cyc)) {
      const d = startDir(after % m);
      if (d) (chain[len] as FitPoint).dir = d;
    }
    const fit = fitSpline(chain, false);
    idx.forEach((j, c) => {
      const f = fit[c] as PathNode;
      if (f.length !== 6) return;
      if (c > 0) hIn[j] = [f[2], f[3]];
      if (c < len) hOut[j] = [f[4], f[5]];
    });
    chainDone[ci] = true;
    return true;
  };

  // tangentiale Bögen und Spline-Ketten in Abhängigkeitsreihenfolge; ohne Fortschritt zwingen (Zyklus)
  for (;;) {
    let progress = false;
    let open = false;
    for (let i = 0; i < m; i++) {
      if (!pendingTangent(i)) continue;
      const p = prevEdge(i);
      if (p === null) {
        setArc(i, null);
        progress = true;
        continue;
      }
      if ((kind(p) === "spline" && !splineDone(p)) || pendingTangent(p)) {
        open = true;
        continue;
      }
      const d = endDir(p);
      setArc(i, d ? tangentArc(xy(i), d, xy(i + 1)) : null);
      progress = true;
    }
    chains.forEach((_, ci) => {
      if (chainDone[ci]) return;
      if (fitChain(ci, false)) progress = true;
      else open = true;
    });
    if (!open) break;
    if (!progress) {
      const ci = chainDone.indexOf(false);
      if (ci >= 0) fitChain(ci, true);
      else {
        const e = edges.findIndex((x, i) => i < m && !x && kind(i) === "arc");
        setArc(e, null);
      }
    }
  }

  // Griffe der Nicht-Spline-Kanten eintragen
  for (let i = 0; i < m; i++) {
    const ed = edges[i];
    if (!ed || kind(i) === "spline") continue;
    if (ed.out[0] !== 0 || ed.out[1] !== 0) hOut[i] = ed.out;
    if (ed.in[0] !== 0 || ed.in[1] !== 0) hIn[(i + 1) % n] = ed.in;
  }
  const out: PathNode[] = [];
  points.forEach((p, i) => {
    const [ix, iy] = hIn[i] as V;
    const [ox, oy] = hOut[i] as V;
    out.push(ix === 0 && iy === 0 && ox === 0 && oy === 0 ? [p.x, p.y] : [p.x, p.y, ix, iy, ox, oy]);
    const ed = i < m && kind(i) !== "spline" ? edges[i] : undefined;
    if (ed) for (const q of ed.mid) out.push(q);
  });
  return out;
}

/**
 * Abschnitt einer Segmentliste (API, Task_72/73): Linie oder Spline durch `points`; Bogen (`arc`) vom Ende des
 * vorigen Abschnitts über `through` nach `to`, ohne `through` tangential an den vorigen Abschnitt.
 */
export interface OutlineSegment {
  type: SegmentKind;
  /** Linie/Spline: Punkte nach dem Ende des vorigen Abschnitts (beim ersten Abschnitt: erster Punkt = Start), Welt in m */
  points?: readonly (readonly [number, number])[];
  /**
   * glatter (tangentialer) Übergang am Anfang des Abschnitts statt Knick; beim ersten Abschnitt gilt das für den
   * Startpunkt (Übergang von der Schließkante)
   */
  smooth?: boolean;
  /** Eckpunkte innerhalb eines Splines (Indizes in `points`) */
  corners?: readonly number[];
  /** Bogen über drei Punkte: Durchgangspunkt (Welt in m) */
  through?: readonly [number, number];
  /** Bogen: Endpunkt (Welt in m) */
  to?: readonly [number, number];
}

/**
 * Punktfolge und Abschnittstypen eines geschlossenen Umrisses aus einer Segmentliste. Endet der letzte Abschnitt
 * auf dem Start, schließt er den Umriss; sonst schließt eine Linie. Ein Bogen braucht einen Vorgänger (der
 * erste Abschnitt ist eine Linie oder ein Spline, notfalls mit nur dem Startpunkt). `closed: false` (Task_75,
 * Wand): offener Linienzug ohne Schließkante (`segs` eine Kante weniger als Punkte), mindestens zwei Punkte.
 */
export function outlineFromSegments(
  segments: readonly OutlineSegment[],
  closed = true,
): {
  points: MixedPoint[];
  segs: SegmentKind[];
} {
  const points: MixedPoint[] = [];
  const segs: SegmentKind[] = [];
  const num = (v: readonly number[] | undefined, at: string): [number, number] => {
    const x = v?.[0];
    const y = v?.[1];
    if (
      !Array.isArray(v) ||
      typeof x !== "number" ||
      typeof y !== "number" ||
      !Number.isFinite(x) ||
      !Number.isFinite(y)
    )
      throw new Error(`${at}: Zahl erwartet`);
    return [x, y];
  };
  segments.forEach((s, si) => {
    if (!SEGMENT_KINDS.includes(s.type))
      throw new Error(`segments[${si}].type: line, spline oder arc erwartet`);
    const startSmooth = s.smooth === true && points.length === 0;
    if (s.smooth && points.length > 0) (points[points.length - 1] as MixedPoint).smooth = true;
    if (s.type === "arc") {
      if (points.length === 0)
        throw new Error(`segments[${si}]: ein Bogen braucht einen Startpunkt (vorher line/spline)`);
      if (s.to === undefined) throw new Error(`segments[${si}].to: Endpunkt erwartet`);
      const [x, y] = num(s.to, `segments[${si}].to`);
      const p: MixedPoint = { x, y };
      if (s.through !== undefined) p.through = num(s.through, `segments[${si}].through`);
      segs.push("arc");
      points.push(p);
      return;
    }
    if (!s.points) throw new Error(`segments[${si}].points: Punkte erwartet`);
    s.points.forEach((q, pi) => {
      const [x, y] = num(q, `segments[${si}].points[${pi}]`);
      if (points.length > 0) segs.push(s.type);
      const p: MixedPoint = { x, y };
      if (s.corners?.includes(pi)) p.corner = true;
      if (startSmooth && pi === 0) p.smooth = true;
      points.push(p);
    });
  });
  if (!closed) {
    if (points.length < 2) throw new Error("segments: mindestens zwei Punkte");
    return { points, segs };
  }
  const first = points[0];
  const lastP = points[points.length - 1];
  if (first && lastP && points.length > 1 && first.x === lastP.x && first.y === lastP.y) {
    // letzter Abschnitt schließt: Endpunkt = Start (Eckmarke und Bogendurchgang übernehmen)
    points.pop();
    if (lastP.corner) first.corner = true;
    if (lastP.through) first.through = lastP.through;
  } else segs.push("line");
  const bow = segs.includes("arc");
  if (points.length < (bow ? 2 : 3)) throw new Error("segments: mindestens drei verschiedene Punkte");
  return { points, segs };
}

/** Geschlossene Kontur (Weltkoordinaten) aus einer Segmentliste; Bögen über 359° werden abgewiesen. */
export function pathFromSegments(segments: readonly OutlineSegment[]): PathNode[] {
  const o = outlineFromSegments(segments);
  const report: ContourReport = { arcs: new Map() };
  const c = buildMixedContour(o.points, o.segs, true, report);
  for (const [e, arc] of report.arcs)
    if (arc && Math.abs(arc.sweep) > MAX_ARC_SWEEP)
      throw new Error(`segments: Bogen ${e + 1} öffnet über 359° – Endpunkt vom Start wegsetzen`);
  return c;
}
