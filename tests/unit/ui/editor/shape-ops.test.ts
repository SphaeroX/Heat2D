import { describe, expect, it } from "vitest";
import { shapeArea, shapeBounds } from "../../../../src/core/scene/geometry";
import type { Shape } from "../../../../src/core/scene/types";
import {
  containsPoint,
  handlePoints,
  hitShape,
  localBox,
  moveShape,
  nextShapeId,
  polygonFromPoints,
  resizeShape,
  rotateShape,
  shapeFromDrag,
} from "../../../../src/ui/editor/shape-ops";
import { sampleScene } from "../../core/scene/fixtures";

// Geometrische Editier-Operationen (Welt in m, y nach oben). Orakel: analytische Lage von Ecken,
// Flächen und Hüllen.

/** Gleichheit von Zahlenfeldern bis auf Gleitkomma-Rundung. */
function near(a: Record<string, number>, b: Record<string, number>) {
  expect(Object.keys(a).sort()).toEqual(Object.keys(b).sort());
  for (const k of Object.keys(b)) expect(a[k], k).toBeCloseTo(b[k] as number, 14);
}

const rect = (over: Partial<Shape> = {}): Shape => ({
  id: "a",
  name: "A",
  geometry: { kind: "rect", width: 0.04, height: 0.02 },
  transform: { x: 0.1, y: 0.05, rotation: 0 },
  material: "copper",
  role: { kind: "none" },
  ...over,
});

describe("Zeichnen aus einer Ziehgeste", () => {
  it("Rechteck aus zwei Ecken: Mittelpunkt und Maße in Weltkoordinaten", () => {
    const g = shapeFromDrag("rect", [0.01, 0.02], [0.05, 0.005]);
    expect(g.geometry).toEqual({ kind: "rect", width: 0.04, height: 0.015 });
    expect(g.transform.x).toBeCloseTo(0.03, 15);
    expect(g.transform.y).toBeCloseTo(0.0125, 15);
    expect(g.transform.rotation).toBe(0);
  });

  it("Umschalt: Quadrat bzw. Kreis (größere Kante), Mindestgröße bei einem Klick", () => {
    const g = shapeFromDrag("ellipse", [0, 0], [0.03, 0.01], { square: true });
    expect(g.geometry).toEqual({ kind: "ellipse", width: 0.03, height: 0.03 });
    expect(g.transform.x).toBeCloseTo(0.015, 15);
    expect(g.transform.y).toBeCloseTo(0.015, 15);
    const tiny = shapeFromDrag("rect", [0.1, 0.1], [0.1, 0.1], { minSize: 0.001 });
    expect(tiny.geometry).toEqual({ kind: "rect", width: 0.001, height: 0.001 });
  });

  it("Polygon aus Klickpunkten: Ursprung in der Hüllmitte, Weltlage der Punkte bleibt", () => {
    const pts: [number, number][] = [
      [0.1, 0.1],
      [0.2, 0.1],
      [0.15, 0.2],
    ];
    const g = polygonFromPoints(pts);
    near({ ...g.transform }, { x: 0.15, y: 0.15, rotation: 0 });
    const s = rect({ geometry: g.geometry, transform: g.transform });
    expect(shapeArea(s)).toBeCloseTo(0.005, 15);
    near({ ...shapeBounds(s) }, { x0: 0.1, y0: 0.1, x1: 0.2, y1: 0.2 });
  });
});

describe("Treffer und Griffe", () => {
  it("Punkt in Rechteck/Ellipse/Polygon, gedreht, mit Toleranz", () => {
    const r = rect({ transform: { x: 0.1, y: 0.05, rotation: Math.PI / 2 } });
    expect(containsPoint(r, [0.1, 0.069])).toBe(true); // gedreht: Breite liegt jetzt senkrecht
    expect(containsPoint(r, [0.119, 0.05])).toBe(false);
    expect(containsPoint(r, [0.1115, 0.05], 0.002)).toBe(true);
    const e = rect({ geometry: { kind: "ellipse", width: 0.04, height: 0.02 } });
    expect(containsPoint(e, [0.119, 0.05])).toBe(true);
    expect(containsPoint(e, [0.118, 0.059])).toBe(false);
    const p = rect({
      geometry: {
        kind: "polygon",
        points: [
          [-0.01, -0.01],
          [0.01, -0.01],
          [0, 0.01],
        ],
      },
    });
    expect(containsPoint(p, [0.1, 0.05])).toBe(true);
    expect(containsPoint(p, [0.108, 0.058])).toBe(false);
  });

  it("oberste Form gewinnt (Zeichenreihenfolge)", () => {
    const doc = sampleScene();
    // s1 (Platte, gedreht) und s2 (Ellipse) überlappen nicht; s2 trifft bei (0,05; 0,05)
    expect(hitShape(doc, [0.05, 0.05])).toBe("s2");
    expect(hitShape(doc, [0.1, 0.05])).toBe("s1");
    expect(hitShape(doc, [0.19, 0.095])).toBeNull();
    const top = {
      ...doc,
      shapes: [...doc.shapes, rect({ id: "z", transform: { x: 0.05, y: 0.05, rotation: 0 } })],
    };
    expect(hitShape(top, [0.05, 0.05])).toBe("z");
  });

  it("acht Griffe an Ecken und Kantenmitten der lokalen Hülle, mitgedreht", () => {
    const h = handlePoints(rect({ transform: { x: 0, y: 0, rotation: Math.PI / 2 } }));
    // lokal: r = (0,02; 0) → Welt gedreht um 90° → (0; 0,02)
    expect(h.r[0]).toBeCloseTo(0, 15);
    expect(h.r[1]).toBeCloseTo(0.02, 15);
    expect(h.t[0]).toBeCloseTo(-0.01, 15);
    expect(h.tl[0]).toBeCloseTo(-0.01, 15);
    expect(h.tl[1]).toBeCloseTo(-0.02, 15);
    expect(localBox(rect())).toEqual({ u0: -0.02, v0: -0.01, u1: 0.02, v1: 0.01 });
  });
});

describe("Transformationen", () => {
  it("Verschieben ändert nur die Position", () => {
    near({ ...moveShape(rect(), 0.01, -0.02).transform }, { x: 0.11, y: 0.03, rotation: 0 });
  });

  it("Skalieren am rechten Griff: linke Kante bleibt, gedreht im lokalen System", () => {
    const s = rect({ transform: { x: 0, y: 0, rotation: Math.PI / 2 } });
    // rechter Griff liegt (gedreht) oben bei (0; 0,02); ziehen nach (0; 0,05) → Breite 0,07
    const r = resizeShape(s, "r", [0.003, 0.05]);
    expect(r.geometry.kind).toBe("rect");
    if (r.geometry.kind === "rect") {
      expect(r.geometry.width).toBeCloseTo(0.07, 15);
      expect(r.geometry.height).toBeCloseTo(0.02, 15);
    }
    // linke Kante (lokal u = −0,02 → Welt y = −0,02) bleibt
    const nb = shapeBounds({ ...s, ...r });
    expect(nb.y0).toBeCloseTo(-0.02, 15);
    expect(nb.y1).toBeCloseTo(0.05, 15);
  });

  it("Eckgriff mit Seitenverhältnis; Mindestgröße verhindert Umklappen", () => {
    const r = resizeShape(rect(), "tr", [0.16, 0.06], { keepAspect: true });
    if (r.geometry.kind !== "rect") throw new Error();
    expect(r.geometry.width / r.geometry.height).toBeCloseTo(2, 12);
    const flat = resizeShape(rect(), "l", [0.5, 0.05], { minSize: 0.001 });
    if (flat.geometry.kind !== "rect") throw new Error();
    expect(flat.geometry.width).toBeCloseTo(0.001, 15);
  });

  it("Polygon skalieren: Punkte relativ zur festen Kante, Ursprung bleibt", () => {
    const p = rect({
      geometry: {
        kind: "polygon",
        points: [
          [-0.01, -0.01],
          [0.01, -0.01],
          [0, 0.01],
        ],
      },
      transform: { x: 0, y: 0, rotation: 0 },
    });
    const r = resizeShape(p, "r", [0.03, 0]);
    expect(r.transform).toEqual(p.transform);
    near({ ...shapeBounds({ ...p, ...r }) }, { x0: -0.01, y0: -0.01, x1: 0.03, y1: 0.01 });
  });

  it("Drehen um die Position; Umschalt rastet auf 15°", () => {
    const s = rect({ transform: { x: 0, y: 0, rotation: 0.1 } });
    const r = rotateShape(s, [1, 0], [0, 1]);
    expect(r.transform.rotation).toBeCloseTo(0.1 + Math.PI / 2, 15);
    const q = rotateShape(s, [1, 0], [Math.cos(0.5), Math.sin(0.5)], { step: Math.PI / 12 });
    expect(q.transform.rotation).toBeCloseTo(Math.PI / 6, 15);
  });

  it("neue IDs sind eindeutig", () => {
    const doc = sampleScene();
    const id = nextShapeId(doc, "rect");
    expect(doc.shapes.some((s) => s.id === id)).toBe(false);
    expect(nextShapeId({ ...doc, shapes: [...doc.shapes, rect({ id })] }, "rect")).not.toBe(id);
  });
});
