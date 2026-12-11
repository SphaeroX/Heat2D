// Task_51: Vergleich zweier Szenen über stabile IDs (src/core/project/diff.ts). Toleranzfrei: gleiche Zahl oder
// nicht; Werte von Hand festgelegt.
import { describe, expect, it } from "vitest";
import { changedShapeIds, diffCount, diffScenes, isEmptyDiff } from "../../../../src/core/project/diff";
import type { SceneDocument, Shape } from "../../../../src/core/scene/types";
import { sampleScene } from "../scene/fixtures";

const clone = <T>(x: T): T => structuredClone(x);
const shape = (d: SceneDocument, id: string): Shape => d.shapes.find((s) => s.id === id) as Shape;

describe("Diff zweier Szenen", () => {
  it("identische Szenen → leerer Diff", () => {
    const a = sampleScene();
    const d = diffScenes(a, clone(a));
    expect(isEmptyDiff(d)).toBe(true);
    expect(diffCount(d)).toBe(0);
    expect(d).toEqual({ shapes: [], sensors: [], scene: [], objects: [] });
  });

  it("verschoben um (0,01; 0) m → Δx = 0,01 exakt, Δy = 0", () => {
    const a = sampleScene();
    shape(a, "s2").transform.x = 0.01;
    const b = clone(a);
    shape(b, "s2").transform.x = 0.02;
    const d = diffScenes(a, b);
    expect(d.shapes).toHaveLength(1);
    const e = d.shapes[0];
    expect(e?.id).toBe("s2");
    expect(e?.status).toBe("changed");
    expect(e?.changes).toEqual([{ kind: "moved", from: [0.01, 0.05], to: [0.02, 0.05], dx: 0.01, dy: 0 }]);
    expect(e?.changes[0]?.kind === "moved" && e.changes[0].dx).toBe(0.01);
    expect(diffCount(d)).toBe(1);
  });

  it("gedreht: alt → neu und Δ Winkel", () => {
    const a = sampleScene();
    const b = clone(a);
    shape(b, "s1").transform.rotation = 0.5;
    const d = diffScenes(a, b);
    expect(d.shapes[0]?.changes).toEqual([{ kind: "rotated", from: 0.3, to: 0.5, delta: 0.5 - 0.3 }]);
  });

  it("Größe/Geometrie geändert", () => {
    const a = sampleScene();
    const b = clone(a);
    shape(b, "s1").geometry = { kind: "rect", width: 0.1, height: 0.02 };
    const d = diffScenes(a, b);
    expect(d.shapes[0]?.changes).toEqual([
      {
        kind: "geometry",
        from: { kind: "rect", width: 0.08, height: 0.02 },
        to: { kind: "rect", width: 0.1, height: 0.02 },
      },
    ]);
  });

  it("Material und Rolle/Leistung geändert", () => {
    const a = sampleScene();
    const b = clone(a);
    shape(b, "s1").material = "pvc";
    shape(b, "s2").role = { kind: "heater", power: 20 };
    const d = diffScenes(a, b);
    expect(d.shapes.map((s) => s.id)).toEqual(["s1", "s2"]);
    expect(d.shapes[0]?.changes).toEqual([{ kind: "material", from: "copper", to: "pvc" }]);
    expect(d.shapes[1]?.changes).toEqual([
      { kind: "role", from: { kind: "heater", power: 12.5 }, to: { kind: "heater", power: 20 } },
    ]);
  });

  it("neu und entfernt (entfernte nach den Formen des Ziels)", () => {
    const a = sampleScene();
    const b = clone(a);
    b.shapes = b.shapes.filter((s) => s.id !== "s2");
    b.shapes.push({ ...clone(shape(a, "s1")), id: "s9", name: "Neu" });
    const d = diffScenes(a, b);
    expect(d.shapes.map((s) => [s.id, s.status, s.name])).toEqual([
      ["s9", "added", "Neu"],
      ["s2", "removed", "Heizung"],
    ]);
    expect(d.shapes[0]?.changes).toEqual([]);
    expect(changedShapeIds(d)).toEqual(["s2"]);
  });

  it("Kombination: verschoben, gedreht und Material zugleich; weitere Eigenschaften", () => {
    const a = sampleScene();
    const b = clone(a);
    const s = shape(b, "s3");
    s.transform = { x: 0.125, y: 0.03, rotation: 0 };
    s.material = "pvc";
    s.initialTemperature = 330;
    s.name = "Keil";
    const d = diffScenes(a, b);
    expect(d.shapes[0]?.changes.map((c) => c.kind)).toEqual([
      "moved",
      "rotated",
      "material",
      "property",
      "property",
    ]);
    expect(d.shapes[0]?.changes.slice(3)).toEqual([
      { kind: "property", field: "name", from: "Dreieck", to: "Keil" },
      { kind: "property", field: "initialTemperature", from: undefined, to: 330 },
    ]);
    expect(d.shapes[0]?.name).toBe("Keil");
    expect(changedShapeIds(d)).toEqual(["s3"]);
  });

  it("Reihenfolge allein ist ein eigenes Merkmal (spätere Formen liegen oben); minimal viele Einträge", () => {
    const a = sampleScene();
    const b = clone(a);
    // s1 von unten nach oben: nur s1 hat die Reihenfolge geändert (s2, s3 bleiben zueinander gleich)
    b.shapes = [shape(b, "s2"), shape(b, "s3"), shape(b, "s1")];
    const d = diffScenes(a, b);
    expect(d.shapes).toEqual([
      { id: "s1", name: "Platte", status: "changed", changes: [{ kind: "order", from: 0, to: 2 }] },
    ]);
  });

  it("Sensoren: neu, entfernt, verschoben, Eigenschaft", () => {
    const a = sampleScene();
    a.sensors = [
      { id: "T1", name: "T1", kind: "thermometer", x: 0.01, y: 0.02 },
      { id: "Q1", name: "Q1", kind: "heatFlux", x: 0.1, y: 0.05, length: 0.02, angle: 0 },
    ];
    const b = clone(a);
    b.sensors = [
      { id: "T1", name: "T1", kind: "thermometer", x: 0.02, y: 0.02 },
      { id: "Q1", name: "Q1", kind: "heatFlux", x: 0.1, y: 0.05, length: 0.04, angle: 0 },
      { id: "M1", name: "M1", kind: "areaMean", x: 0.1, y: 0.05, width: 0.01, height: 0.01 },
    ];
    let d = diffScenes(a, b);
    expect(d.sensors).toEqual([
      {
        id: "T1",
        name: "T1",
        status: "changed",
        changes: [{ kind: "moved", from: [0.01, 0.02], to: [0.02, 0.02], dx: 0.01, dy: 0 }],
      },
      {
        id: "Q1",
        name: "Q1",
        status: "changed",
        changes: [{ kind: "property", field: "length", from: 0.02, to: 0.04 }],
      },
      { id: "M1", name: "M1", status: "added", changes: [] },
    ]);
    d = diffScenes(b, a);
    expect(d.sensors.find((s) => s.id === "M1")?.status).toBe("removed");
  });

  it("Szenenwerte: Gebiet, Gitter, Ränder, Hintergrund, Materialwerte, Strömung an/aus", () => {
    const a = sampleScene();
    const b = clone(a);
    b.grid = { nx: 80, ny: 40 };
    b.boundary.south = { type: "dirichlet", T: 280 };
    b.background = { material: "pvc" };
    (b.materials.copper as { k: number }).k = 394;
    b.materials.steel = { name: "Stahl", k: 50, rho: 7850, cp: 490, phase: "solid" };
    b.flow = {
      boundary: {
        west: { type: "wall" },
        east: { type: "wall" },
        south: { type: "wall" },
        north: { type: "wall" },
      },
    } as SceneDocument["flow"];
    const d = diffScenes(a, b);
    expect(d.scene.map((c) => c.field)).toEqual([
      "grid",
      "background",
      "boundary.south",
      "materials.copper",
      "materials.steel",
      "flow",
    ]);
    expect(d.scene[0]).toEqual({ field: "grid", from: { nx: 40, ny: 20 }, to: { nx: 80, ny: 40 } });
    expect(d.scene.find((c) => c.field === "materials.steel")?.from).toBeUndefined();
    expect(d.scene.find((c) => c.field === "flow")?.from).toBeUndefined();
    expect(d.shapes).toEqual([]);
  });

  it("Szenenname zählt nicht; Schlüsselreihenfolge in Objekten zählt nicht", () => {
    const a = sampleScene();
    const b = clone(a);
    b.name = "anders";
    b.shapes[0] = { ...b.shapes[0], transform: { rotation: 0.3, y: 0.05, x: 0.1 } } as Shape;
    expect(isEmptyDiff(diffScenes(a, b))).toBe(true);
  });

  it("weitere Objektlisten (Beschriftungen, Partikel, Verschatter): neu/entfernt/geändert", () => {
    const a = sampleScene();
    a.annotations = [{ id: "A1", kind: "text", text: "Hallo", x: 0.01, y: 0.01, size: 0.005 }];
    const b = clone(a);
    (b.annotations?.[0] as { text: string }).text = "Hi";
    b.particles = [{ id: "P1", name: "P1", x: 0.1, y: 0.05, diameter: 0.001, density: 1000 }];
    const d = diffScenes(a, b);
    expect(d.objects).toEqual([
      { list: "annotations", id: "A1", name: "A1", status: "changed" },
      { list: "particles", id: "P1", name: "P1", status: "added" },
    ]);
    expect(diffCount(d)).toBe(2);
  });
});
