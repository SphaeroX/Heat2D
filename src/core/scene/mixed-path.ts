// Gemischter Umriss aus Linien- und Spline-Abschnitten (Task_72): Punktfolge, jeder Abschnitt zwischen zwei
// Punkten hat einen Typ. Linienabschnitte werden Strecken (Griffe null), aufeinanderfolgende Spline-Abschnitte
// bilden eine Kette durch ihre Passpunkte (fitSpline, Task_57). An einem Wechsel Linie ↔ Spline liegt ein
// Kettenende; ohne Eckpunkt-Markierung schließt die Kurve dort tangential an die Strecke an.
// Erweiterung (Task_73 ff.): neuer Typ in `SegmentKind`, eigene Knotengriffe in `buildMixedContour` (Schleife
// „Nicht-Spline-Abschnitte“) und seine Endrichtungen in `segmentDir`. Kein DOM.

import { type FitPoint, fitSpline } from "./fit-spline";
import type { PathNode } from "./types";

/** Typ eines Abschnitts (Kante von Punkt i zu Punkt i + 1). */
export type SegmentKind = "line" | "spline";
export const SEGMENT_KINDS: readonly SegmentKind[] = ["line", "spline"];

type V = [number, number];

/**
 * Laufrichtung eines Nicht-Spline-Abschnitts a → b an seinem Anfang (`at = "start"`) bzw. Ende; null bei
 * Länge null. Grundlage des tangentialen Anschlusses einer Spline-Kette.
 */
function segmentDir(kind: SegmentKind, a: FitPoint, b: FitPoint, _at: "start" | "end"): V | null {
  if (kind !== "line") return null;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  return dx === 0 && dy === 0 ? null : [dx, dy];
}

/**
 * Bézier-Knoten des Umrisses (Griffe relativ wie im Pfadformat). `segs[i]` ist der Typ der Kante i → i + 1
 * (geschlossen: die letzte Kante führt zum Start). Eckpunkte (`corner`) am Übergang Linie ↔ Spline ergeben einen
 * Knick, sonst schließt die Kurve tangential an. Ein reiner Spline-Umriss entspricht `fitSpline`.
 */
export function buildMixedContour(
  points: readonly FitPoint[],
  segs: readonly SegmentKind[],
  closed: boolean,
): PathNode[] {
  const n = points.length;
  if (n === 0) return [];
  const m = closed && n >= 3 ? n : n - 1;
  const cyc = m === n;
  const kind = (i: number): SegmentKind => segs[i] ?? "line";
  let splines = 0;
  for (let i = 0; i < m; i++) if (kind(i) === "spline") splines++;
  if (splines === m && m > 0) return fitSpline(points, cyc);

  const hIn: number[][] = points.map(() => [0, 0]);
  const hOut: number[][] = points.map(() => [0, 0]);
  const at = (i: number) => points[((i % n) + n) % n] as FitPoint;

  // Spline-Ketten: maximale Folgen von Spline-Abschnitten; geschlossen ab einem Nicht-Spline-Abschnitt zählen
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
    const chain: FitPoint[] = idx.map((j) => {
      const p = at(j);
      return {
        x: p.x,
        y: p.y,
        ...(p.corner ? { corner: true } : {}),
        ...(p.tangent ? { tangent: p.tangent } : {}),
      };
    });
    // tangentialer Anschluss an den Nachbarabschnitt (außer Eckpunkt oder offenes Ende)
    const before = i0 - 1;
    if (!at(i0).corner && (before >= 0 || cyc)) {
      const bi = (before + m) % m;
      const d = segmentDir(kind(bi), at(bi), at(bi + 1), "end");
      if (d) (chain[0] as FitPoint).dir = d;
    }
    const after = i0 + len;
    const last = idx[len] as number;
    if (!at(last).corner && (after < m || cyc)) {
      const ai = after % m;
      const d = segmentDir(kind(ai), at(ai), at(ai + 1), "start");
      if (d) (chain[len] as FitPoint).dir = d;
    }
    const fit = fitSpline(chain, false);
    idx.forEach((j, c) => {
      const f = fit[c] as PathNode;
      if (f.length !== 6) return;
      if (c > 0) hIn[j] = [f[2], f[3]];
      if (c < len) hOut[j] = [f[4], f[5]];
    });
    k += len;
  }
  // Nicht-Spline-Abschnitte: Linie = Griffe null (bereits gesetzt)
  return points.map((p, i): PathNode => {
    const [ix, iy] = hIn[i] as V;
    const [ox, oy] = hOut[i] as V;
    return ix === 0 && iy === 0 && ox === 0 && oy === 0 ? [p.x, p.y] : [p.x, p.y, ix, iy, ox, oy];
  });
}

/** Abschnitt einer Segmentliste (API, Task_72). */
export interface OutlineSegment {
  type: SegmentKind;
  /** Punkte nach dem Ende des vorigen Abschnitts (beim ersten Abschnitt: erster Punkt = Start), Welt in m */
  points: readonly (readonly [number, number])[];
  /** Knick am Anfang des Abschnitts (Übergang vom vorigen), sonst tangential */
  kink?: boolean;
  /** Eckpunkte innerhalb des Abschnitts (Indizes in `points`) */
  corners?: readonly number[];
}

/**
 * Punktfolge und Abschnittstypen eines geschlossenen Umrisses aus einer Segmentliste. Endet der letzte Abschnitt
 * auf dem Start, schließt er den Umriss; sonst schließt eine Linie.
 */
export function outlineFromSegments(segments: readonly OutlineSegment[]): {
  points: FitPoint[];
  segs: SegmentKind[];
} {
  const points: FitPoint[] = [];
  const segs: SegmentKind[] = [];
  segments.forEach((s, si) => {
    if (!SEGMENT_KINDS.includes(s.type)) throw new Error(`segments[${si}].type: line oder spline erwartet`);
    if (s.kink && points.length > 0) (points[points.length - 1] as FitPoint).corner = true;
    s.points.forEach(([x, y], pi) => {
      if (!Number.isFinite(x) || !Number.isFinite(y))
        throw new Error(`segments[${si}].points[${pi}]: Zahl erwartet`);
      if (points.length > 0) segs.push(s.type);
      const p: FitPoint = { x, y };
      if (s.corners?.includes(pi)) p.corner = true;
      points.push(p);
    });
  });
  const first = points[0];
  const lastP = points[points.length - 1];
  if (first && lastP && points.length > 1 && first.x === lastP.x && first.y === lastP.y) {
    // letzter Abschnitt schließt: Endpunkt = Start (Eckmarke übernehmen)
    points.pop();
    if (lastP.corner) first.corner = true;
  } else segs.push("line");
  if (points.length < 3) throw new Error("segments: mindestens drei verschiedene Punkte");
  return { points, segs };
}

/** Geschlossene Kontur (Weltkoordinaten) aus einer Segmentliste. */
export function pathFromSegments(segments: readonly OutlineSegment[]): PathNode[] {
  const o = outlineFromSegments(segments);
  return buildMixedContour(o.points, o.segs, true);
}
