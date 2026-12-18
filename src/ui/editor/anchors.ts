// Anker des Pfad-Entwurfs (Task_82): Der Punktzug des Pfad-Werkzeugs enthält gesetzte Anker und die
// Zwischenpunkte der Live-Wire-Abschnitte (Kantenfang, Task_77). Hier wird er in Abschnitte Anker → Anker zerlegt,
// damit sich einzelne Anker verschieben, einfügen und löschen lassen; nur die betroffenen Abschnitte werden neu
// gesucht, alle übrigen bleiben bitgleich. Koordinaten in Welt (m); die Wegsuche liefert der Aufrufer.

import type { Point } from "../../core/scene/geometry";
import type { MixedPoint, SegmentKind } from "../../core/scene/mixed-path";

/**
 * Punkt des Umrisses: `wire` = Zwischenpunkt eines Live-Wire-Abschnitts (Rücktaste nimmt ihn mit), `edge` = der
 * Linien-Abschnitt, der in diesem Anker endet, folgt der Bildkante (beim Startpunkt eines geschlossenen Umrisses
 * die Schließkante) und wird nach dem Verschieben neu gesucht.
 */
export type DraftPoint = MixedPoint & { wire?: true; edge?: true };

/** Punktzug mit Kantentypen (`segs[i]`: Kante i → i + 1); geschlossen: `close` = Typ der Kante letzter → erster */
export interface AnchorOutline {
  pts: DraftPoint[];
  segs: SegmentKind[];
  closed: boolean;
  close: SegmentKind;
}

/** Abschnitt von Anker i zu Anker i + 1 (geschlossen: der letzte zum Startpunkt) */
export interface Section {
  kind: SegmentKind;
  edge: boolean;
  /** Zwischenpunkte des Live-Wire-Wegs (ohne die Anker) */
  via: DraftPoint[];
}

/** Weg entlang der Bildkante von a nach b, ohne a, mit b als letztem Punkt; null ohne Kantenfang an dieser Stelle */
export type WireFn = (a: Point, b: Point) => Point[] | null;

const xy = (p: DraftPoint): Point => [p.x, p.y];
const wirePoint = (q: Point): DraftPoint => ({ x: q[0], y: q[1], wire: true });

/** Anker ohne die Kennung `edge` (die gehört zum Abschnitt) */
function bare(p: DraftPoint): DraftPoint {
  const { edge: _e, ...rest } = p;
  return rest;
}

/** Indizes der Anker im Punktzug */
export function anchorPoints(o: AnchorOutline): number[] {
  const out: number[] = [];
  o.pts.forEach((p, i) => {
    if (!p.wire) out.push(i);
  });
  return out;
}

/** Punktzug → Anker (ohne `edge`) und Abschnitte */
export function toSections(o: AnchorOutline): { anchors: DraftPoint[]; sections: Section[] } {
  const idx = anchorPoints(o);
  const anchors = idx.map((i) => bare(o.pts[i] as DraftPoint));
  const sections: Section[] = [];
  for (let j = 0; j + 1 < idx.length; j++) {
    const a = idx[j] as number;
    const b = idx[j + 1] as number;
    sections.push({ kind: o.segs[a] ?? "line", edge: !!o.pts[b]?.edge, via: o.pts.slice(a + 1, b) });
  }
  if (o.closed && idx.length > 0) {
    const a = idx[idx.length - 1] as number;
    sections.push({
      kind: a < o.pts.length - 1 ? (o.segs[a] ?? "line") : o.close,
      edge: !!o.pts[0]?.edge,
      via: o.pts.slice(a + 1),
    });
  }
  return { anchors, sections };
}

/** Anker und Abschnitte → Punktzug */
export function fromSections(
  anchors: readonly DraftPoint[],
  sections: readonly Section[],
  closed: boolean,
): AnchorOutline {
  const n = anchors.length;
  const pts: DraftPoint[] = [];
  const segs: SegmentKind[] = [];
  let close: SegmentKind = "line";
  for (let i = 0; i < n; i++) {
    const inc = i > 0 ? sections[i - 1] : closed ? sections[n - 1] : undefined;
    const p = bare(anchors[i] as DraftPoint);
    pts.push(inc?.edge ? { ...p, edge: true } : p);
    const s = sections[i];
    if (!s) continue;
    const last = closed && i === n - 1;
    for (const q of s.via) {
      segs.push(s.kind);
      pts.push(q);
    }
    if (last) close = s.kind;
    else segs.push(s.kind);
  }
  return { pts, segs, closed, close };
}

/** Kantenweg des Abschnitts neu: Linie mit Kantenfang über die Wegsuche, alles andere ohne Zwischenpunkte */
function reroute(s: Section, a: Point, b: Point, wire: WireFn, reverse = false): Section {
  if (s.kind !== "line" || !s.edge) return { ...s, via: [] };
  let path: Point[] | null;
  if (reverse) {
    // vom festen Endpunkt aus suchen (dessen Wegekarte bleibt beim Ziehen zwischengespeichert), dann umdrehen
    const back = wire(b, a);
    path = back ? [...back.slice(0, -1).reverse(), b] : null;
  } else path = wire(a, b);
  return { ...s, via: path ? path.slice(0, -1).map(wirePoint) : [] };
}

/** Index des Abschnitts, der in Anker k endet (geschlossen: zyklisch), sonst -1 */
function incoming(k: number, n: number, closed: boolean): number {
  return k > 0 ? k - 1 : closed ? n - 1 : -1;
}

/**
 * Anker k nach `at` verschieben; die beiden angrenzenden Abschnitte werden neu gesucht (Kantenweg über `wire`, sonst
 * gerade/Spline/Bogen wie gezeichnet), alle übrigen bleiben bitgleich.
 */
export function moveAnchor(o: AnchorOutline, k: number, at: Point, wire: WireFn): AnchorOutline {
  const { anchors, sections } = toSections(o);
  const n = anchors.length;
  if (k < 0 || k >= n) return o;
  anchors[k] = { ...(anchors[k] as DraftPoint), x: at[0], y: at[1] };
  const si = incoming(k, n, o.closed);
  if (si >= 0) sections[si] = reroute(sections[si] as Section, xy(anchors[si] as DraftPoint), at, wire);
  const so = k < sections.length ? k : -1;
  if (so >= 0) {
    const b = anchors[(k + 1) % n] as DraftPoint;
    sections[so] = reroute(sections[so] as Section, at, xy(b), wire, true);
  }
  return fromSections(anchors, sections, o.closed);
}

/**
 * Anker auf Abschnitt si einfügen, an der Stelle des gezeichneten Wegs, die `at` am nächsten liegt; der Abschnitt
 * wird geteilt, seine Lage bleibt gleich. Nur Linien-Abschnitte (mit oder ohne Kantenweg); sonst null.
 */
export function insertAnchor(
  o: AnchorOutline,
  si: number,
  at: Point,
): { outline: AnchorOutline; index: number } | null {
  const { anchors, sections } = toSections(o);
  const n = anchors.length;
  const s = sections[si];
  if (s?.kind !== "line") return null;
  const poly: Point[] = [
    xy(anchors[si] as DraftPoint),
    ...s.via.map(xy),
    xy(anchors[(si + 1) % n] as DraftPoint),
  ];
  let best = { d: Infinity, j: 0, q: poly[0] as Point };
  for (let j = 0; j + 1 < poly.length; j++) {
    const [ax, ay] = poly[j] as Point;
    const [bx, by] = poly[j + 1] as Point;
    const dx = bx - ax;
    const dy = by - ay;
    const l2 = dx * dx + dy * dy;
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((at[0] - ax) * dx + (at[1] - ay) * dy) / l2)) : 0;
    const q: Point = [ax + t * dx, ay + t * dy];
    const d = Math.hypot(at[0] - q[0], at[1] - q[1]);
    if (d < best.d) best = { d, j, q };
  }
  const s1: Section = { kind: "line", edge: s.edge, via: s.via.slice(0, best.j) };
  const s2: Section = { kind: "line", edge: s.edge, via: s.via.slice(best.j) };
  anchors.splice(si + 1, 0, { x: best.q[0], y: best.q[1] });
  sections.splice(si, 1, s1, s2);
  return { outline: fromSections(anchors, sections, o.closed), index: si + 1 };
}

/**
 * Anker k löschen. Offen: erster bzw. letzter Anker nehmen ihren Abschnitt mit; sonst werden die Nachbarn verbunden:
 * zwei Linien → eine Linie (Kantenweg, wenn einer der beiden der Kante folgte, neu gesucht), sonst gilt der Typ des
 * folgenden Abschnitts. Geschlossen bleiben mindestens drei Anker (sonst null), offen mindestens einer.
 */
export function deleteAnchor(o: AnchorOutline, k: number, wire: WireFn): AnchorOutline | null {
  let { anchors, sections } = toSections(o);
  const n = anchors.length;
  if (k < 0 || k >= n) return null;
  if (o.closed ? n <= 3 : n <= 1) return null;
  if (!o.closed && (k === 0 || k === n - 1)) {
    anchors.splice(k, 1);
    sections.splice(k === 0 ? 0 : k - 1, 1);
    if (k === 0) {
      // neuer Startpunkt: ohne einlaufenden Abschnitt (kein Bogen-Durchgangspunkt)
      const { through: _t, ...rest } = anchors[0] as DraftPoint;
      anchors[0] = rest;
    }
    return fromSections(anchors, sections, false);
  }
  if (o.closed && k === 0) {
    // Startpunkt löschen: um einen Anker weiterdrehen, dann wie ein innerer Anker
    anchors = [...anchors.slice(1), anchors[0] as DraftPoint];
    sections = [...sections.slice(1), sections[0] as Section];
    k = n - 1;
  }
  const sa = sections[k - 1] as Section;
  const sb = sections[k] as Section;
  const merged: Section =
    sa.kind === "line" && sb.kind === "line"
      ? { kind: "line", edge: sa.edge || sb.edge, via: [] }
      : { kind: sb.kind, edge: sb.edge, via: [] };
  const a = xy(anchors[k - 1] as DraftPoint);
  const b = xy(anchors[(k + 1) % n] as DraftPoint);
  anchors.splice(k, 1);
  sections.splice(k - 1, 2, reroute(merged, a, b, wire));
  return fromSections(anchors, sections, o.closed);
}
