// Boolesche Operationen und Konturversatz (Task_23, Aufarbeitung Abschnitt 6 und 8.4). Orakel: geschlossene
// Flächen (Quadrate, A(k), Kreislinse, Steiner-Formel), Mengenidentitäten, Undo = Ausgangsdokument.
import { describe, expect, it } from "vitest";
import { BooleanError, booleanShapes, offsetContours, splitShape } from "../../../../src/core/scene/boolean";
import { applyCommand } from "../../../../src/core/scene/commands";
import { shapeArea } from "../../../../src/core/scene/geometry";
import { cubicPoint, isLineSegment, K_CIRCLE, segmentsOf, toPath } from "../../../../src/core/scene/path";
import type { Geometry, PathNode, SceneDocument, Shape } from "../../../../src/core/scene/types";
import { rng, sampleScene } from "./fixtures";

const A_K = 2 + (12 * K_CIRCLE) / 5 - (3 * K_CIRCLE * K_CIRCLE) / 5;

let n = 0;
function sh(geometry: Geometry, x: number, y: number, rotation = 0, extra: Partial<Shape> = {}): Shape {
  n++;
  return {
    id: `b${n}`,
    name: `b${n}`,
    geometry,
    transform: { x, y, rotation },
    material: "copper",
    role: { kind: "none" },
    ...extra,
  };
}

const square = (s: number): Geometry => ({ kind: "rect", width: s, height: s });
const circle = (r: number): Geometry => {
  const h = K_CIRCLE * r;
  return {
    kind: "path",
    contours: [
      [
        [r, 0, 0, -h, 0, h],
        [0, r, h, 0, -h, 0],
        [-r, 0, 0, h, 0, -h],
        [0, -r, -h, 0, h, 0],
      ],
    ],
  };
};

function docWith(shapes: Shape[]): SceneDocument {
  const d = sampleScene();
  return { ...d, domain: { width: 4, height: 4 }, shapes };
}

function run(shapes: Shape[], op: "union" | "subtract" | "intersect") {
  const doc = docWith(shapes);
  const cmd = booleanShapes(
    doc,
    shapes.map((s) => s.id),
    op,
  );
  const res = applyCommand(doc, cmd);
  return { doc, cmd, after: res.doc, inverse: res.inverse };
}

const result = (d: SceneDocument) => d.shapes[d.shapes.length - 1] as Shape;
const pathOf = (s: Shape) => s.geometry as Extract<Geometry, { kind: "path" }>;

describe("Boolesche Operationen", () => {
  it("überlappende Quadrate: Vereinigung 1,5, Schnitt 0,5, A − B 0,5", () => {
    const a = sh(square(1), 0.5, 0.5);
    const b = sh(square(1), 1, 0.5);
    expect(shapeArea(result(run([a, b], "union").after))).toBeCloseTo(1.5, 8);
    expect(shapeArea(result(run([a, b], "intersect").after))).toBeCloseTo(0.5, 8);
    const sub = run([a, b], "subtract").after;
    expect(sub.shapes).toHaveLength(1);
    expect(shapeArea(sub.shapes[0] as Shape)).toBeCloseTo(0.5, 8);
  });

  it("anstoßende Quadrate: Vereinigung = ein Rechteck mit 4 Knoten", () => {
    const r = result(run([sh(square(1), 0.5, 0.5), sh(square(1), 1.5, 0.5)], "union").after);
    expect(shapeArea(r)).toBeCloseTo(2, 8);
    expect(pathOf(r).contours).toHaveLength(1);
    expect(pathOf(r).contours[0]).toHaveLength(4);
  });

  it("Quadrat 2 × 2 minus Kreis r = 0,5: Loch mit 4 gekrümmten Segmenten", () => {
    const after = run([sh(square(2), 1, 1), sh(circle(0.5), 1, 1)], "subtract").after;
    const r = after.shapes[0] as Shape;
    expect(Math.abs(shapeArea(r) / 3.214542514443144 - 1)).toBeLessThan(1e-6);
    const g = pathOf(r);
    expect(g.contours).toHaveLength(2);
    const hole = g.contours.find((c) => c.length === 4 && segmentsOf(c).every((s) => !isLineSegment(s)));
    expect(hole).toBeDefined();
  });

  it("zwei Kreise r = 1, Abstand 1: Linse und Vereinigung, Kurven erhalten, Schnittpunkte auf beiden Kreisen", () => {
    const a = sh(circle(1), 1.5, 2);
    const b = sh(circle(1), 2.5, 2);
    const inter = result(run([a, b], "intersect").after);
    const uni = result(run([a, b], "union").after);
    const lens = (2 * Math.PI) / 3 - Math.sqrt(3) / 2;
    expect(Math.abs(shapeArea(inter) / lens - 1)).toBeLessThan(5e-4);
    expect(Math.abs(shapeArea(uni) / (2 * Math.PI - lens) - 1)).toBeLessThan(5e-4);
    expect(Math.abs((shapeArea(inter) + shapeArea(uni)) / (2 * A_K) - 1)).toBeLessThan(1e-6);
    for (const r of [inter, uni]) {
      const c = pathOf(r).contours[0] as PathNode[];
      expect(c.length).toBeLessThanOrEqual(10);
      for (const s of segmentsOf(c)) expect(isLineSegment(s)).toBe(false);
    }
    // Knoten der Vereinigung liegen auf einem der beiden Bézier-Kreise (Schnittpunkte auf beiden)
    // Abstand zur Kurve: grobe Abtastung, dann Intervallschachtelung (unabhängig von der Rückgewinnung)
    const onCircle = (x: number, y: number, cx: number) => {
      let best = Number.POSITIVE_INFINITY;
      for (const s of segmentsOf(pathOf(a).contours[0] as PathNode[])) {
        const d = (t: number) => {
          const p = cubicPoint(s, Math.min(1, Math.max(0, t)));
          return Math.hypot(p[0] + cx - x, p[1] + 2 - y);
        };
        let t0 = 0;
        for (let i = 0; i <= 200; i++) if (d(i / 200) < d(t0)) t0 = i / 200;
        let lo = t0 - 1 / 200;
        let hi = t0 + 1 / 200;
        for (let k = 0; k < 100; k++) {
          const m1 = lo + (hi - lo) / 3;
          const m2 = hi - (hi - lo) / 3;
          if (d(m1) < d(m2)) hi = m2;
          else lo = m1;
        }
        best = Math.min(best, d((lo + hi) / 2));
      }
      return best;
    };
    let both = 0;
    for (const nd of pathOf(uni).contours[0] as PathNode[]) {
      const x = nd[0] + uni.transform.x;
      const y = nd[1] + uni.transform.y;
      if (onCircle(x, y, 1.5) < 1e-6 && onCircle(x, y, 2.5) < 1e-6) both++;
    }
    expect(both).toBe(2);
  });

  it("Zufallspaare: A∪B = A + B − A∩B, A − B = A − A∩B", () => {
    const r = rng(11);
    const kinds = (): Geometry => {
      switch (Math.floor(r() * 4)) {
        case 0:
          return { kind: "rect", width: 0.3 + r(), height: 0.3 + r() };
        case 1:
          return { kind: "ellipse", width: 0.3 + r(), height: 0.3 + r() };
        case 2:
          return {
            kind: "polygon",
            points: [
              [-0.5, -0.4],
              [0.6, -0.3],
              [0.1, 0.2],
              [0.2, 0.6],
            ],
          };
        default:
          return circle(0.3 + 0.5 * r());
      }
    };
    for (let t = 0; t < 20; t++) {
      const a = sh(kinds(), 1.6 + 0.4 * r(), 2, 6 * r());
      const b = sh(kinds(), 2 + 0.4 * r(), 2 + 0.2 * r(), 6 * r());
      // Flächen der Operanden als Pfad (Ellipse = Bézier-Näherung, Abschnitt 2.4)
      const A = shapeArea({ ...a, geometry: toPath(a.geometry) });
      const B = shapeArea({ ...b, geometry: toPath(b.geometry) });
      let I = 0;
      try {
        I = shapeArea(result(run([a, b], "intersect").after));
      } catch (e) {
        expect(e).toBeInstanceOf(BooleanError);
      }
      const U = shapeArea(result(run([a, b], "union").after));
      expect(Math.abs(U / (A + B - I) - 1)).toBeLessThan(1e-6);
      let D = 0;
      try {
        D = shapeArea(run([a, b], "subtract").after.shapes[0] as Shape);
      } catch (e) {
        expect(e).toBeInstanceOf(BooleanError);
      }
      expect(Math.abs(D - (A - I))).toBeLessThan(1e-6 * A);
    }
  });

  it("getrennte Körper vereinigen: eine Form mit 2 Konturen; Trennen ergibt zwei Formen gleicher Fläche", () => {
    const a = sh(circle(0.3), 1, 1);
    const b = sh(square(0.4), 3, 3);
    const { after } = run([a, b], "union");
    const u = result(after);
    expect(pathOf(u).contours).toHaveLength(2);
    const split = applyCommand(after, splitShape(after, u.id)).doc;
    const parts = split.shapes.filter((s) => s.name === u.name);
    expect(parts).toHaveLength(2);
    const areas = parts.map(shapeArea).sort((x, y) => x - y);
    expect(areas[0]).toBeCloseTo(0.16, 12);
    expect(areas[1]).toBeCloseTo(shapeArea(a), 12);
  });

  it("Eigenschaften vom obersten (Abziehen: vom untersten), Undo stellt das Dokument her", () => {
    const a = sh(square(1), 0.5, 0.5, 0, { material: "pvc", name: "unten" });
    const b = sh(square(1), 1, 0.5, 0, { role: { kind: "heater", power: 5 }, name: "oben" });
    for (const op of ["union", "intersect", "subtract"] as const) {
      const { doc, after, inverse } = run([a, b], op);
      const r = op === "subtract" ? (after.shapes[0] as Shape) : result(after);
      expect(r.name).toBe(op === "subtract" ? "unten" : "oben");
      expect(r.material).toBe(op === "subtract" ? "pvc" : "copper");
      expect(applyCommand(after, inverse).doc).toEqual(doc);
    }
  });

  it("Rückmeldung: Kurven zurückgewonnen (Kreise) bzw. Rückfall nicht ausgelöst", () => {
    const a = sh(circle(1), 1.5, 2);
    const b = sh(circle(1), 2.5, 2);
    const info = { recovered: false };
    booleanShapes(docWith([a, b]), [a.id, b.id], "union", info);
    expect(info.recovered).toBe(true);
  });

  it("Schnitt ohne Überlappung: Fehler „leer“, zu wenige Körper: Fehler", () => {
    const a = sh(square(0.5), 0.5, 0.5);
    const b = sh(square(0.5), 3, 3);
    expect(() => run([a, b], "intersect")).toThrow(BooleanError);
    expect(() => booleanShapes(docWith([a]), [a.id], "union")).toThrow(BooleanError);
  });
});

describe("Konturversatz (für Task_31)", () => {
  const area = (cs: number[][]) =>
    cs.reduce((acc, c) => {
      let a = 0;
      const m = c.length / 2;
      for (let i = 0, j = m - 1; i < m; j = i++)
        a +=
          (c[2 * j] as number) * (c[2 * i + 1] as number) - (c[2 * i] as number) * (c[2 * j + 1] as number);
      return acc + a / 2;
    }, 0);

  it("Rechteck 0,10 × 0,06 nach innen 4 mm: 0,092 × 0,052, 4 Ecken", () => {
    const cs = offsetContours(sh({ kind: "rect", width: 0.1, height: 0.06 }, 0.5, 0.5), -0.004);
    expect(cs).toHaveLength(1);
    expect((cs[0] as number[]).length / 2).toBe(4);
    expect(Math.abs(Math.abs(area(cs)) / 4.784e-3 - 1)).toBeLessThan(1e-8);
  });

  it("Rechteck nach außen 4 mm: Steiner-Fläche (Bögen einbeschrieben)", () => {
    const cs = offsetContours(sh({ kind: "rect", width: 0.1, height: 0.06 }, 0.5, 0.5, 0.3), 0.004);
    const rel = Math.abs(area(cs)) / 7.330265e-3 - 1;
    expect(rel).toBeLessThanOrEqual(1e-6);
    expect(rel).toBeGreaterThanOrEqual(-1e-4);
  });

  it("Vier-Bogen-Kreis r = 0,05 nach innen 4 mm", () => {
    const cs = offsetContours(sh(circle(0.05), 0.5, 0.5), -0.004);
    expect(Math.abs(Math.abs(area(cs)) / (Math.PI * 0.046 ** 2) - 1)).toBeLessThan(4e-4);
  });

  it("L-Form nach innen: einspringende Ecke rund", () => {
    const L: Geometry = {
      kind: "polygon",
      points: [
        [0, 0],
        [0.1, 0],
        [0.1, 0.04],
        [0.04, 0.04],
        [0.04, 0.1],
        [0, 0.1],
      ],
    };
    const t = 0.01;
    const cs = offsetContours(sh(L, 0.5, 0.5), -t, { arcTolerance: t / 1000 });
    // innere L-Form: Arme 0,08 × 0,02 und 0,02 × 0,08 (Überlappung 0,02²), einspringende Ecke außen um
    // den Viertelkreis-Zwickel t²(1 − π/4) größer als das scharfe L
    const sharp = 0.08 * 0.02 + 0.02 * 0.08 - 0.02 * 0.02;
    const expected = sharp + t * t * (1 - Math.PI / 4);
    expect(Math.abs(Math.abs(area(cs)) / expected - 1)).toBeLessThan(1e-4);
  });

  it("Versatz größer als die halbe Breite: leer; Hantel nach innen: zwei Konturen", () => {
    expect(offsetContours(sh({ kind: "rect", width: 0.1, height: 0.06 }, 0.5, 0.5), -0.031)).toEqual([]);
    const dumbbell: Geometry = {
      kind: "polygon",
      points: [
        [0, 0],
        [0.04, 0],
        [0.04, 0.018],
        [0.1, 0.018],
        [0.1, 0],
        [0.14, 0],
        [0.14, 0.04],
        [0.1, 0.04],
        [0.1, 0.022],
        [0.04, 0.022],
        [0.04, 0.04],
        [0, 0.04],
      ],
    };
    expect(offsetContours(sh(dumbbell, 0.5, 0.5), -0.005)).toHaveLength(2);
  });
});
