// Editier-Operationen für Pfadformen (Task_23): Treffertest (gerade-ungerade), Skalieren (Knoten und Griffe
// affin, exakt), Knotenoperationen (verschieben, Griff ziehen mit Kopplung, einfügen per de Casteljau ohne
// Formänderung, löschen, Segment gerade ↔ gekrümmt, automatisch glätten, Typ ableiten).
import { describe, expect, it } from "vitest";
import { pathArea, segmentsOf } from "../../../../src/core/scene/path";
import type { PathNode, Shape } from "../../../../src/core/scene/types";
import {
  autoSmooth,
  deleteNode,
  insertNode,
  moveHandle,
  moveNode,
  nodeType,
  toggleSegment,
} from "../../../../src/ui/editor/node-ops";
import { containsPoint, handlePoints, resizeShape } from "../../../../src/ui/editor/shape-ops";

type PG = { kind: "path"; contours: PathNode[][] };

const square = (s: number): PathNode[] => [
  [-s, -s],
  [s, -s],
  [s, s],
  [-s, s],
];

function shapeOf(g: PG, rotation = 0): Shape {
  return {
    id: "p",
    name: "p",
    geometry: g,
    transform: { x: 1, y: 2, rotation },
    material: "m",
    role: { kind: "none" },
  };
}

const blob: PG = {
  kind: "path",
  contours: [
    [
      [0, 0, 0, 0, 0.3, -0.1],
      [1, 0, -0.2, -0.2, 0.2, 0.2],
      [1, 1, 0.1, -0.3, -0.1, 0.3],
      [0, 1],
    ],
  ],
};

describe("Treffertest und Skalieren", () => {
  it("Loch trifft nicht, Rahmen trifft", () => {
    const s = shapeOf({ kind: "path", contours: [square(1), square(0.5)] });
    expect(containsPoint(s, [1, 2])).toBe(false);
    expect(containsPoint(s, [1.75, 2])).toBe(true);
    expect(containsPoint(s, [2.2, 2])).toBe(false);
    expect(containsPoint(s, [2.05, 2], 0.1)).toBe(true);
  });

  it("Griffe an der lokalen Hülle, Skalieren skaliert Knoten und Griffe exakt", () => {
    const s = shapeOf(blob);
    const h = handlePoints(s);
    expect(h.bl[0]).toBeLessThanOrEqual(1);
    const r = resizeShape(s, "r", [1 + 2 * (h.r[0] - 1), h.r[1]]);
    expect(r.geometry.kind).toBe("path");
    const g = r.geometry as PG;
    // Breite verdoppelt (an der linken Hüllkante fest), Höhe gleich → Fläche verdoppelt
    expect(pathArea(g)).toBeCloseTo(2 * pathArea(blob), 12);
    expect(g.contours[0]?.[1]?.[4]).toBeCloseTo(0.4, 12);
  });
});

describe("Knotenoperationen", () => {
  it("Knoten verschieben bewegt Griffe mit", () => {
    const g = moveNode(blob, 0, 1, [1.5, 0.2]);
    expect(g.contours[0]?.[1]).toEqual([1.5, 0.2, -0.2, -0.2, 0.2, 0.2]);
  });

  it("Griff ziehen: symmetrischer Knoten führt den Gegengriff gespiegelt mit, Alt bricht die Kopplung", () => {
    const sym: PG = {
      kind: "path",
      contours: [
        [
          [0, 0, -0.1, 0, 0.1, 0],
          [1, 0],
          [0.5, 1],
        ],
      ],
    };
    expect(nodeType(sym.contours[0]?.[0] as PathNode)).toBe("symmetric");
    const a = moveHandle(sym, 0, 0, "out", [0.2, 0.2]);
    expect(a.contours[0]?.[0]).toEqual([0, 0, -0.2, -0.2, 0.2, 0.2]);
    const b = moveHandle(sym, 0, 0, "out", [0.2, 0.2], { free: true });
    expect(b.contours[0]?.[0]).toEqual([0, 0, -0.1, 0, 0.2, 0.2]);
    // glatt (ungleich lang): Gegengriff behält die Länge, folgt der Richtung
    const smooth: PG = {
      kind: "path",
      contours: [
        [
          [0, 0, -0.3, 0, 0.1, 0],
          [1, 0],
          [0.5, 1],
        ],
      ],
    };
    expect(nodeType(smooth.contours[0]?.[0] as PathNode)).toBe("smooth");
    const c = moveHandle(smooth, 0, 0, "out", [0, 0.5]);
    const n = c.contours[0]?.[0] as unknown as number[];
    expect(n[2]).toBeCloseTo(0, 15);
    expect(n[3]).toBeCloseTo(-0.3, 15);
    expect(nodeType([0, 0] as PathNode)).toBe("corner");
  });

  it("Knoten einfügen ändert die Form nicht (Fläche exakt, neuer Knoten auf der Kurve)", () => {
    const g = insertNode(blob, 0, 1, 0.3);
    expect(g.contours[0]).toHaveLength(5);
    expect(pathArea(g)).toBeCloseTo(pathArea(blob), 14);
    const before = segmentsOf(blob.contours[0] as PathNode[])[1];
    const after = segmentsOf(g.contours[0] as PathNode[]);
    expect(after[1]?.[0]).toBe(before?.[0]);
    expect(after[2]?.[6]).toBe(before?.[6]);
  });

  it("Knoten löschen (mindestens 2 bleiben), Segment gerade ↔ gekrümmt", () => {
    const g = deleteNode(blob, 0, 2);
    expect(g?.contours[0]).toHaveLength(3);
    const tri: PG = {
      kind: "path",
      contours: [
        [
          [0, 0],
          [1, 0],
          [0, 1],
        ],
      ],
    };
    expect(deleteNode(tri, 0, 0)).toBeNull();
    const curved = toggleSegment(tri, 0, 0);
    const seg = segmentsOf(curved.contours[0] as PathNode[])[0] as unknown as number[];
    // Drittelpunkte: Form unverändert, Segment jetzt gekrümmt bearbeitbar
    for (const [i, v] of [1 / 3, 0, 2 / 3, 0].entries()) expect(seg[2 + i]).toBeCloseTo(v, 15);
    expect(pathArea(curved)).toBeCloseTo(0.5, 15);
    const back = toggleSegment(curved, 0, 0);
    expect(back.contours[0]?.[0]).toEqual([0, 0]);
    expect(back.contours[0]?.[1]).toEqual([1, 0]);
  });

  it("automatisch glätten: Catmull-Rom-Griffe out = (p₊ − p₋)/6, in = −out", () => {
    const g = autoSmooth({ kind: "path", contours: [square(1)] }, 0);
    const n = g.contours[0]?.[1] as unknown as number[];
    // Knoten (1, −1), Nachbarn (−1, −1) und (1, 1)
    expect(n.slice(4)).toEqual([2 / 6, 2 / 6]);
    expect(n.slice(2, 4)).toEqual([-2 / 6, -2 / 6]);
    expect(nodeType(n as unknown as PathNode)).toBe("symmetric");
  });
});
