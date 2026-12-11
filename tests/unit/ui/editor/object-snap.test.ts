// Objektfang (Task_49): reine Fangfunktionen ohne DOM. Orakel: von Hand gerechnete Lagen einfacher
// Anordnungen (achsparallele Rechtecke, gedrehtes Rechteck, Dreieck); „bündig“ heißt, die Kanten haben nach
// dem Einrasten denselben Zahlenwert (toBe, nicht toBeCloseTo).
import { describe, expect, it } from "vitest";
import { shapeBounds } from "../../../../src/core/scene/geometry";
import { distToSegment } from "../../../../src/core/scene/hit";
import type { SceneDocument, Shape } from "../../../../src/core/scene/types";
import {
  placeSnapped,
  shapeTarget,
  snapMove,
  snapPoint,
  snapTargets,
} from "../../../../src/ui/editor/object-snap";
import { moveShape } from "../../../../src/ui/editor/shape-ops";
import { sampleScene } from "../../core/scene/fixtures";

/** 1000 px/m: 1 px = 1 mm; Toleranz 6 px = 6 mm. */
const TOL = { px: 6, scale: 1000 };

const rect = (id: string, x: number, y: number, w: number, h: number, rotation = 0): Shape => ({
  id,
  name: id,
  geometry: { kind: "rect", width: w, height: h },
  transform: { x, y, rotation },
  material: "copper",
  role: { kind: "none" },
});
/** Gebiet 1 m × 1 m, damit der Gebietsrand die Testanordnungen nicht stört. */
const docOf = (shapes: Shape[]): SceneDocument => ({
  ...sampleScene(),
  domain: { width: 1, height: 1 },
  shapes,
});
const box = (s: Shape) => shapeBounds(s);
const moved = (s: Shape, dx: number, dy: number, r: ReturnType<typeof snapMove>): Shape => {
  const pl = placeSnapped(moveShape(s, dx, dy), r);
  return { ...s, geometry: pl.geometry, transform: pl.transform };
};

// A: x 0,08 … 0,12, y 0,04 … 0,06 (Mitte 0,1 | 0,05)
const A = rect("a", 0.1, 0.05, 0.04, 0.02);

describe("snapMove – Rahmenkanten", () => {
  it("B 5 px rechts neben A → linke Kante von B = rechte Kante von A, Hilfslinie dort", () => {
    // B: 0,02 × 0,02 bei x = 0,3 → x0 = 0,29; y 0,08 … 0,10 (fern von A in y)
    const B = rect("b", 0.3, 0.09, 0.02, 0.02);
    const dx = 0.125 - 0.29; // linke Kante landet bei 0,125: 5 px neben A.x1 = 0,12
    const r = snapMove(B, dx, 0, snapTargets(docOf([A, B]), ["b"]), TOL);
    expect(r.x).not.toBeNull();
    expect(r.y).toBeNull();
    const b2 = moved(B, r.dx, r.dy, r);
    expect(box(b2).x0).toBe(box(A).x1);
    expect(r.guides.some((g) => g.a[0] === box(A).x1 && g.b[0] === box(A).x1)).toBe(true);
  });

  it("außerhalb der Toleranz (7 px) → kein Fang, Versatz unverändert", () => {
    const B = rect("b", 0.3, 0.09, 0.02, 0.02);
    const dx = 0.127 - 0.29;
    const r = snapMove(B, dx, 0, snapTargets(docOf([A, B]), ["b"]), TOL);
    expect(r.x).toBeNull();
    expect(r.dx).toBe(dx);
    expect(r.guides).toHaveLength(0);
  });

  it("x und y rasten unabhängig: bündig rechts anliegend und oben fluchtend", () => {
    // B: 0,02 × 0,07 (Mitte und Unterkante weit weg von A); Ecke 6,1 px von der Ecke von A → kein Knotenfang
    const B = rect("b", 0.3, 0.3, 0.02, 0.07); // y 0,265 … 0,335
    const dx = 0.125 - 0.29; // 5 px Spalt
    const dy = 0.0635 - 0.335; // Oberkante 3,5 px über A.y1 = 0,06
    const r = snapMove(B, dx, dy, snapTargets(docOf([A, B]), ["b"]), TOL);
    const b2 = moved(B, r.dx, r.dy, r);
    expect(box(b2).x0).toBe(box(A).x1);
    expect(box(b2).y1).toBe(box(A).y1);
    expect(r.guides.length).toBeGreaterThanOrEqual(2);
  });

  it("Mitte an Mitte", () => {
    const B = rect("b", 0.3, 0.3, 0.07, 0.01); // Kanten weit weg von denen von A
    const dx = 0.103 - 0.3; // Mitte 3 px neben A.xm
    const r = snapMove(B, dx, 0, snapTargets(docOf([A, B]), ["b"]), TOL);
    const b2 = moved(B, r.dx, r.dy, r);
    expect((box(b2).x0 + box(b2).x1) / 2).toBe((box(A).x0 + box(A).x1) / 2);
  });

  it("Gebietsrand: linke Kante rastet auf x = 0", () => {
    const B = rect("b", 0.3, 0.3, 0.02, 0.02);
    const dx = 0.004 - 0.29;
    const r = snapMove(B, dx, 0, snapTargets(docOf([B]), ["b"]), TOL);
    expect(box(moved(B, r.dx, r.dy, r)).x0).toBe(0);
  });

  it("Knoten auf Knoten: Ecke von B rastet auf die Ecke von A (beide Achsen)", () => {
    const B = rect("b", 0.3, 0.3, 0.02, 0.02);
    // linke untere Ecke von B (0,29 | 0,29) nach (0,123 | 0,063): nahe der Ecke (0,12 | 0,06) von A
    const r = snapMove(B, 0.123 - 0.29, 0.063 - 0.29, snapTargets(docOf([A, B]), ["b"]), TOL);
    const b2 = moved(B, r.dx, r.dy, r);
    expect(box(b2).x0).toBe(box(A).x1);
    expect(box(b2).y0).toBe(box(A).y1);
    expect(r.marker).not.toBeNull();
  });

  it("Umschalt-Sperre einer Achse: gesperrte Achse rastet nicht", () => {
    const B = rect("b", 0.3, 0.063, 0.02, 0.02); // y0 = 0,053 nahe A.ym/y1 – darf nicht fangen
    const r = snapMove(B, 0.125 - 0.29, 0, snapTargets(docOf([A, B]), ["b"]), TOL, { lockY: true });
    expect(r.y).toBeNull();
    expect(r.dy).toBe(0);
    expect(box(moved(B, r.dx, r.dy, r)).x0).toBe(box(A).x1);
  });
});

describe("snapPoint – Rangfolge und Geometrie", () => {
  const targets = () => snapTargets(docOf([A]));

  it("Knoten vor Kante vor Rahmenlinie", () => {
    // nahe der Ecke (0,12 | 0,06): Knoten
    const n = snapPoint([0.122, 0.063], targets(), TOL);
    expect(n.kind).toBe("node");
    expect(n.point[0]).toBe(box(A).x1);
    expect(n.point[1]).toBe(box(A).y1);
    // nahe der Oberkante, abseits von Ecken und Mitte: Kante, y exakt auf der Kante
    const e = snapPoint([0.087, 0.063], targets(), TOL);
    expect(e.kind).toBe("edge");
    expect(e.point[1]).toBe(box(A).y1);
    expect(e.y).toBe(true);
    // rechts außerhalb, weit über A: nur die Rahmenlinie x = A.x1
    const l = snapPoint([0.123, 0.3], targets(), TOL);
    expect(l.kind).toBe("axis");
    expect(l.point[0]).toBe(box(A).x1);
    expect(l.x).toBe(true);
    expect(l.y).toBe(false);
    expect(l.point[1]).toBe(0.3);
    expect(l.guides).toHaveLength(1);
  });

  it("ohne Ziel in der Nähe: Punkt unverändert, keine Achse gefangen", () => {
    const r = snapPoint([0.4, 0.4], targets(), TOL);
    expect(r.kind).toBeNull();
    expect(r.point).toEqual([0.4, 0.4]);
    expect(r.x || r.y).toBe(false);
  });

  it("gedrehtes Rechteck: Ecke exakt, schräge Kante – Punkt liegt auf der Kante", () => {
    const R = rect("r", 0.5, 0.5, 0.1, 0.06, 0.5);
    const t = shapeTarget(R);
    const corner = t.nodes[2] as [number, number];
    const c = snapPoint([corner[0] + 0.002, corner[1] - 0.003], [t], TOL);
    expect(c.kind).toBe("node");
    expect(c.point[0]).toBe(corner[0]);
    expect(c.point[1]).toBe(corner[1]);
    // Mitte der Kante Knoten 0 → 1, 3 mm daneben
    const [a, b] = t.edges[0] as [[number, number], [number, number]];
    const m: [number, number] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const nx = -(b[1] - a[1]);
    const ny = b[0] - a[0];
    const L = Math.hypot(nx, ny);
    const e = snapPoint([m[0] + (0.003 * nx) / L, m[1] + (0.003 * ny) / L], [t], TOL);
    expect(e.kind).toBe("edge");
    expect(e.x && e.y).toBe(true);
    expect(distToSegment(e.point, a, b)).toBeLessThan(1e-15);
  });

  it("Polygon (Dreieck): Punkt rastet auf die schräge Kante", () => {
    const T: Shape = {
      id: "t",
      name: "t",
      geometry: {
        kind: "polygon",
        points: [
          [-0.05, -0.05],
          [0.05, -0.05],
          [0, 0.05],
        ],
      },
      transform: { x: 0.5, y: 0.5, rotation: 0 },
      material: "copper",
      role: { kind: "none" },
    };
    // Kante (0,55 | 0,45) → (0,5 | 0,55), Mitte (0,525 | 0,5), Normale nach außen ∝ (2, 1)
    const e = snapPoint(
      [0.525 + 0.004 * (2 / Math.sqrt(5)), 0.5 + 0.004 * (1 / Math.sqrt(5))],
      [shapeTarget(T)],
      TOL,
    );
    expect(e.kind).toBe("edge");
    expect(distToSegment(e.point, [0.55, 0.45], [0.5, 0.55])).toBeLessThan(1e-15);
  });

  it("eigene Form ist kein Fangziel", () => {
    const B = rect("b", 0.3, 0.3, 0.02, 0.02);
    const ts = snapTargets(docOf([A, B]), ["b"]);
    expect(ts.some((t) => t.id === "b")).toBe(false);
    expect(ts.some((t) => t.id === "a")).toBe(true);
    expect(ts.some((t) => t.id === null)).toBe(true); // Gebiet
  });

  it("Toleranz in Bildschirm-px: skaliert mit dem Zoom", () => {
    // Punkt 4 mm rechts der Kante x = 0,12, weit über A
    const p: [number, number] = [0.124, 0.3];
    expect(snapPoint(p, targets(), { px: 6, scale: 1000 }).x).toBe(true); // 4 px
    expect(snapPoint(p, targets(), { px: 6, scale: 100 }).x).toBe(true); // 0,4 px
    expect(snapPoint(p, targets(), { px: 6, scale: 3000 }).x).toBe(false); // 12 px
  });
});
