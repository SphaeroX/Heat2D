// Messer (Task_48): Körper entlang eines Linienzugs zerschneiden. Orakel geschlossen: Rechteckteile mit
// bekannter Fläche, Kreishälften = halbe Ausgangsfläche, Flächensumme = Ausgang − Streifen (Breite 10⁻⁶ der
// Gebietsgröße), Undo = Ausgangsdokument.
import { describe, expect, it } from "vitest";
import { BooleanError, booleanShapes, KNIFE_WIDTH, knifeShapes } from "../../../../src/core/scene/boolean";
import { applyCommand, type Command } from "../../../../src/core/scene/commands";
import { shapeArea } from "../../../../src/core/scene/geometry";
import { isLineSegment, K_CIRCLE, segmentsOf, toPath } from "../../../../src/core/scene/path";
import type { Geometry, SceneDocument, Shape } from "../../../../src/core/scene/types";
import { sampleScene } from "./fixtures";

let n = 0;
function sh(geometry: Geometry, x: number, y: number, extra: Partial<Shape> = {}): Shape {
  n++;
  return {
    id: `k${n}`,
    name: `k${n}`,
    geometry,
    transform: { x, y, rotation: 0 },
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
const docWith = (shapes: Shape[]): SceneDocument => ({
  ...sampleScene(),
  domain: { width: 4, height: 4 },
  shapes,
});
const added = (cmd: Command): Shape[] =>
  cmd.type === "batch" ? cmd.commands.flatMap((c) => (c.type === "addShape" ? [c.shape] : [])) : [];
const strip = (doc: SceneDocument, len: number) =>
  KNIFE_WIDTH * Math.max(doc.domain.width, doc.domain.height) * len;

describe("knifeShapes", () => {
  it("Rechteck senkrecht durchschnitten: zwei Teile mit den Teilflächen, Summe = Ausgang − Streifen", () => {
    const a = sh(square(1), 1, 1, { material: "pvc", role: { kind: "heater", power: 3 } });
    const doc = docWith([a]);
    const cmd = knifeShapes(doc, [1.2, 0, 1.2, 2]);
    const parts = added(cmd);
    expect(parts).toHaveLength(2);
    const areas = parts.map(shapeArea).sort((x, y) => x - y);
    expect(areas[0]).toBeCloseTo(0.3, 5);
    expect(areas[1]).toBeCloseTo(0.7, 5);
    expect(Math.abs((areas[0] as number) + (areas[1] as number) - (1 - strip(doc, 1)))).toBeLessThan(1e-9);
    for (const p of parts) {
      expect(p.material).toBe("pvc");
      expect(p.role).toEqual({ kind: "heater", power: 3 });
    }
    expect(new Set(parts.map((p) => p.id)).size).toBe(2);
  });

  it("Kreis durch die Mitte: zwei Hälften, Kurven bleiben erhalten", () => {
    const c = sh(circle(0.5), 2, 2);
    const doc = docWith([c]);
    const parts = added(knifeShapes(doc, [1, 2, 3, 2]));
    expect(parts).toHaveLength(2);
    const half = shapeArea(c) / 2;
    for (const p of parts) {
      expect(Math.abs(shapeArea(p) - half)).toBeLessThan(1e-5);
      const segs = toPath(p.geometry).contours.flatMap((ct) => segmentsOf(ct));
      expect(segs.some((s) => !isLineSegment(s))).toBe(true);
    }
  });

  it("Ring quer geschnitten: zwei Teile", () => {
    const outer = sh(circle(0.8), 2, 2);
    const inner = sh(circle(0.4), 2, 2);
    const d0 = docWith([outer, inner]);
    const ring = applyCommand(d0, booleanShapes(d0, [outer.id, inner.id], "subtract")).doc;
    const parts = added(knifeShapes(ring, [0.5, 2, 3.5, 2]));
    expect(parts).toHaveLength(2);
  });

  it("Linie endet im Körper bzw. liegt außerhalb: nichts geschnitten", () => {
    const a = sh(square(1), 1, 1);
    const doc = docWith([a]);
    for (const line of [
      [0, 1, 1.2, 1],
      [2, 0, 2, 2],
    ]) {
      expect(() => knifeShapes(doc, line)).toThrow(BooleanError);
      try {
        knifeShapes(doc, line);
      } catch (e) {
        expect((e as BooleanError).code).toBe("noCut");
      }
    }
  });

  it("Linienzug mit Knick schneidet eine Ecke ab", () => {
    const a = sh(square(1), 1, 1);
    const parts = added(knifeShapes(docWith([a]), [1.2, 0, 1.2, 1.2, 2, 1.2]));
    const areas = parts.map(shapeArea).sort((x, y) => x - y);
    expect(areas).toHaveLength(2);
    // Quadrat 0,5…1,5: abgetrennt x ∈ [1,2; 1,5], y ∈ [0,5; 1,2]
    expect(areas[0]).toBeCloseTo(0.3 * 0.7, 5);
    expect(areas[1]).toBeCloseTo(1 - 0.3 * 0.7, 5);
  });

  it("nur die angegebenen Formen; gesperrte Formen bleiben und werden gezählt", () => {
    const a = sh(square(1), 1, 1);
    const b = sh(square(1), 1, 2.6);
    const c = sh(square(1), 2.6, 1, { locked: { position: true } });
    const doc = docWith([a, b, c]);
    const only = applyCommand(doc, knifeShapes(doc, [1.2, 0, 1.2, 4], [a.id])).doc;
    expect(only.shapes.find((s) => s.id === b.id)).toEqual(b);
    expect(only.shapes).toHaveLength(4);
    const info = { locked: 0 };
    const all = applyCommand(doc, knifeShapes(doc, [0, 1.1, 4, 1.1], undefined, info)).doc;
    expect(info.locked).toBe(1);
    expect(all.shapes.find((s) => s.id === c.id)).toEqual(c);
    expect(all.shapes.find((s) => s.id === b.id)).toEqual(b);
    expect(all.shapes).toHaveLength(4);
  });

  it("Teile liegen an der Stelle der Ausgangsform; Undo stellt das Dokument her", () => {
    const a = sh(square(1), 1, 1);
    const b = sh(square(0.5), 3, 3);
    const doc = docWith([a, b]);
    const res = applyCommand(doc, knifeShapes(doc, [1.2, 0, 1.2, 2]));
    expect(res.doc.shapes.map((s) => s.id).at(-1)).toBe(b.id);
    expect(applyCommand(res.doc, res.inverse).doc).toEqual(doc);
  });
});
