// Anker des Pfad-Entwurfs (Task_82): Zerlegung des Punktzugs (Anker + Live-Wire-Zwischenpunkte) in Abschnitte,
// Verschieben (nur die zwei Nachbarabschnitte neu), Einfügen (Abschnitt geteilt, Lage unverändert), Löschen
// (Nachbarn verbunden). Orakel: Abschnitte von Hand gezählt; Wegsuche durch eine Attrappe mit bekanntem Ergebnis.
import { describe, expect, it } from "vitest";
import type { Point } from "../../../../src/core/scene/geometry";
import {
  type AnchorOutline,
  anchorPoints,
  type DraftPoint,
  deleteAnchor,
  fromSections,
  insertAnchor,
  moveAnchor,
  toSections,
  type WireFn,
} from "../../../../src/ui/editor/anchors";

const A = (x: number, y: number, over: Partial<DraftPoint> = {}): DraftPoint => ({ x, y, ...over });
const Wp = (x: number, y: number): DraftPoint => ({ x, y, wire: true });

/** Attrappe des Live-Wire-Wegs: Knick über den Mittelpunkt, um 1 nach oben versetzt (ohne a, mit b) */
const bend: WireFn = (a, b) => [
  [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + 1],
  [b[0], b[1]],
];

/** offener Zug: A0 –(Kantenweg, 2 Zwischenpunkte)→ A1 –(Linie gerade)→ A2 –(Kantenweg, 1 Zwischenpunkt)→ A3 */
function open(): AnchorOutline {
  return {
    pts: [A(0, 0), Wp(1, 1), Wp(2, 1), A(3, 0, { edge: true }), A(6, 0), Wp(7, 1), A(8, 0, { edge: true })],
    segs: ["line", "line", "line", "line", "line", "line"],
    closed: false,
    close: "line",
  };
}

describe("Abschnitte", () => {
  it("Anker und Abschnitte aus dem Punktzug; Rückweg bitgleich", () => {
    const o = open();
    const { anchors, sections } = toSections(o);
    expect(anchors.map((p) => [p.x, p.y])).toEqual([
      [0, 0],
      [3, 0],
      [6, 0],
      [8, 0],
    ]);
    expect(sections.map((s) => [s.kind, s.edge, s.via.length])).toEqual([
      ["line", true, 2],
      ["line", false, 0],
      ["line", true, 1],
    ]);
    expect(fromSections(anchors, sections, false)).toEqual(o);
    expect(anchorPoints(o)).toEqual([0, 3, 4, 6]);
  });

  it("geschlossen: Schließabschnitt mit Zwischenpunkten am Ende, Kennung am Startpunkt", () => {
    const o: AnchorOutline = {
      pts: [A(0, 0, { edge: true }), A(4, 0), A(4, 4), Wp(2, 5)],
      segs: ["line", "spline", "line"],
      closed: true,
      close: "line",
    };
    const { sections } = toSections(o);
    expect(sections.map((s) => [s.kind, s.edge, s.via.length])).toEqual([
      ["line", false, 0],
      ["spline", false, 0],
      ["line", true, 1],
    ]);
    expect(fromSections(toSections(o).anchors, sections, true)).toEqual(o);
  });
});

describe("Anker verschieben", () => {
  it("nur die zwei Nachbarabschnitte neu, übrige bitgleich; Wege mit der Wegsuche", () => {
    const o = open();
    const r = moveAnchor(o, 2, [6, 2], bend);
    const before = toSections(o);
    const after = toSections(r);
    expect(after.anchors[2]).toMatchObject({ x: 6, y: 2 });
    expect(after.sections[0]).toEqual(before.sections[0]);
    // A1 → A2: gerade Linie bleibt gerade (kein Kantenweg)
    expect(after.sections[1]).toEqual(before.sections[1]);
    // A2 → A3: Kantenweg neu: Mittelpunkt (7, 1) + 1 nach oben
    expect(after.sections[2]?.via.map((p) => [p.x, p.y])).toEqual([[7, 2]]);
    expect(after.anchors[3]).toEqual(before.anchors[3]);
  });

  it("geschlossen: Startpunkt verschieben berechnet Schließ- und ersten Abschnitt", () => {
    const o: AnchorOutline = {
      pts: [A(0, 0, { edge: true }), A(4, 0, { edge: true }), A(4, 4), Wp(2, 5)],
      segs: ["line", "line", "line"],
      closed: true,
      close: "line",
    };
    const calls: [Point, Point][] = [];
    const spy: WireFn = (a, b) => {
      calls.push([a, b]);
      return bend(a, b);
    };
    const r = moveAnchor(o, 0, [0, -2], spy);
    const s = toSections(r).sections;
    expect(s[0]?.via.map((p) => [p.x, p.y])).toEqual([[2, 0]]);
    expect(s[2]?.via.map((p) => [p.x, p.y])).toEqual([[2, 2]]);
    expect(calls).toHaveLength(2);
  });

  it("Wegsuche liefert nichts (Kante außerhalb des Bilds): gerade Strecke", () => {
    const r = moveAnchor(open(), 1, [3, 3], () => null);
    expect(toSections(r).sections[0]?.via).toEqual([]);
    expect(toSections(r).sections[0]?.edge).toBe(true);
  });
});

describe("Anker einfügen und löschen", () => {
  it("Einfügen teilt den Abschnitt an der nächsten Stelle des Wegs, Lage unverändert", () => {
    const o = open();
    const r = insertAnchor(o, 0, [1.5, 1.2]);
    expect(r).not.toBeNull();
    const { outline, index } = r as { outline: AnchorOutline; index: number };
    expect(index).toBe(1);
    // gleiche Punktfolge, nur der Punkt (1,5; 1) ist dazugekommen und Anker
    expect(outline.pts.map((p) => [p.x, p.y])).toEqual([
      [0, 0],
      [1, 1],
      [1.5, 1],
      [2, 1],
      [3, 0],
      [6, 0],
      [7, 1],
      [8, 0],
    ]);
    const s = toSections(outline).sections;
    expect(s.map((q) => [q.edge, q.via.length])).toEqual([
      [true, 1],
      [true, 1],
      [false, 0],
      [true, 1],
    ]);
  });

  it("Einfügen in einen Spline-Abschnitt: abgelehnt (null)", () => {
    const o: AnchorOutline = { pts: [A(0, 0), A(4, 0)], segs: ["spline"], closed: false, close: "line" };
    expect(insertAnchor(o, 0, [2, 0])).toBeNull();
  });

  it("Löschen verbindet die Nachbarn: Kantenweg neu gesucht, Anzahl Anker −1", () => {
    const r = deleteAnchor(open(), 1, bend) as AnchorOutline;
    const { anchors, sections } = toSections(r);
    expect(anchors.map((p) => [p.x, p.y])).toEqual([
      [0, 0],
      [6, 0],
      [8, 0],
    ]);
    expect(sections[0]).toMatchObject({ kind: "line", edge: true });
    expect(sections[0]?.via.map((p) => [p.x, p.y])).toEqual([[3, 1]]);
  });

  it("Löschen des letzten bzw. ersten Ankers im offenen Zug nimmt seinen Abschnitt mit", () => {
    const last = toSections(deleteAnchor(open(), 3, bend) as AnchorOutline);
    expect(last.anchors).toHaveLength(3);
    expect(last.sections).toHaveLength(2);
    const first = deleteAnchor(open(), 0, bend) as AnchorOutline;
    expect(first.pts[0]).toEqual({ x: 3, y: 0 });
    expect(toSections(first).sections).toHaveLength(2);
  });

  it("geschlossen: unter drei Anker wird nicht gelöscht", () => {
    const o: AnchorOutline = {
      pts: [A(0, 0), A(4, 0), A(4, 4)],
      segs: ["line", "line"],
      closed: true,
      close: "line",
    };
    expect(deleteAnchor(o, 1, bend)).toBeNull();
  });
});
