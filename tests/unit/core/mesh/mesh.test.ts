// Task_47: 3D-Modell laden (STL binär/ASCII, OBJ) und achsparallel schneiden. Orakel geschlossen
// (Würfelquadrat, Kreis-/Ringflächen) und unabhängig gerechnet (evenodd-Fläche per Punkt-in-Polygon).
// Aufarbeitung docs/research/Task_47-3d-schnitt.md.
import { describe, expect, it } from "vitest";
import { type Axis, MeshError, readMesh, weldTriangles } from "../../../../src/core/mesh/read";
import { sliceMesh, sliceStats, sliceToSource } from "../../../../src/core/mesh/slice";
import { planImport } from "../../../../src/core/scene/import/outlines";
import { pathArea, validatePath } from "../../../../src/core/scene/path";
import { scene } from "../../sim/raster/helpers";
import { cube, evenOddArea, icosphere, stlAscii, stlBinary, torus } from "./fixtures";

const enc = (s: string) => new TextEncoder().encode(s);
const AXES: Axis[] = ["x", "y", "z"];

describe("readMesh", () => {
  it("liest binäres STL (auch mit Kopf „solid …“) und verschweißt die Ecken", () => {
    const m = readMesh(stlBinary(cube()));
    expect(m.indices.length / 3).toBe(12);
    expect(m.positions.length / 3).toBe(8);
    expect(m.bounds.min).toEqual([-1, -1, -1]);
    expect(m.bounds.max).toEqual([1, 1, 1]);
  });

  it("liest ASCII-STL mit demselben Ergebnis", () => {
    const a = readMesh(enc(stlAscii(cube(1, [2, 0, 0]))));
    expect(a.indices.length / 3).toBe(12);
    expect(a.positions.length / 3).toBe(8);
    expect(a.bounds.min).toEqual([1, -1, -1]);
  });

  it("liest OBJ mit Vierecken, v/vt/vn-Indizes und negativen Indizes", () => {
    const obj = [
      "# Würfel",
      "o box",
      "v -1 -1 -1",
      "v 1 -1 -1",
      "v 1 1 -1",
      "v -1 1 -1",
      "v -1 -1 1",
      "v 1 -1 1",
      "v 1 1 1",
      "v -1 1 1",
      "vt 0 0",
      "vn 0 0 1",
      "f 1/1/1 4/1/1 3/1/1 2/1/1",
      "f 5//1 6//1 7//1 8//1",
      "f -8 -7 -3 -4",
      "f 2 3 7 6",
      "f 3 4 8 7",
      "f 4 1 5 8",
    ].join("\n");
    const m = readMesh(enc(obj), "box.obj");
    expect(m.indices.length / 3).toBe(12);
    const s = sliceMesh(m, "z", 0.3);
    expect(evenOddArea(s.loops)).toBeCloseTo(4, 12);
  });

  it("meldet leere, kaputte oder nicht unterstützte Dateien", () => {
    expect(() => readMesh(new Uint8Array(0))).toThrow(MeshError);
    expect(() => readMesh(enc("hallo welt"))).toThrow(MeshError);
    expect(() => readMesh(enc("solid x\nendsolid x"))).toThrow(MeshError);
    expect(() => readMesh(enc("v 0 0 0\nf 1 2 3"), "a.obj")).toThrow(MeshError);
  });

  it("verwirft entartete Dreiecke", () => {
    const m = weldTriangles([0, 0, 0, 1, 0, 0, 1, 0, 0, ...cube()]);
    expect(m.indices.length / 3).toBe(12);
  });
});

describe("sliceMesh", () => {
  const box = weldTriangles(cube());

  it("Würfel: jeder Schnitt auf jeder Achse ist ein Quadrat der Fläche 4", () => {
    for (const a of AXES)
      for (const p of [-0.999, -0.5, 0, 0.123, 0.75, 0.999]) {
        const s = sliceMesh(box, a, p);
        expect(s.loops.length, `${a}=${p}`).toBe(1);
        expect(s.open).toBe(0);
        expect(evenOddArea(s.loops)).toBeCloseTo(4, 10);
      }
  });

  it("Ecken genau auf der Ebene erzeugen keine entarteten Schleifen", () => {
    // Würfel aus zwei gestapelten Würfeln: Ecken bei z = 0 liegen genau auf der Ebene
    const m = weldTriangles([...cube(0.5, [0, 0, 0.5]), ...cube(0.5, [0, 0, -0.5])]);
    const s = sliceMesh(m, "z", 0);
    expect(evenOddArea(s.loops)).toBeGreaterThan(0.99);
    expect(evenOddArea(s.loops)).toBeLessThanOrEqual(1 + 1e-12);
    // Ebene durch die Unterseite (alle Ecken auf der Ebene) zählt als „darunter“: leer oder volle Fläche, nie halb
    const bottom = sliceMesh(box, "z", -1);
    const a = evenOddArea(bottom.loops);
    expect(a === 0 || Math.abs(a - 4) < 1e-9).toBe(true);
  });

  it("Ebenenkoordinaten: X → (y, z), Y → (x, z), Z → (x, y)", () => {
    const m = weldTriangles(cube(1, [10, 20, 30]));
    const bb = (a: Axis, p: number) => {
      const l = sliceMesh(m, a, p).loops[0] as Float64Array;
      const u = l.filter((_, i) => i % 2 === 0);
      const v = l.filter((_, i) => i % 2 === 1);
      return [Math.min(...u), Math.min(...v)];
    };
    expect(bb("x", 10)).toEqual([19, 29]);
    expect(bb("y", 20)).toEqual([9, 29]);
    expect(bb("z", 30)).toEqual([9, 19]);
  });

  it("Kugel: Schnitt in Höhe h ist ein Kreis mit Fläche ≤ πρ², Abweichung < 3 %", () => {
    const m = weldTriangles(icosphere(5, 4));
    for (const a of AXES)
      for (const h of [0, 1.7, -3.2]) {
        const s = sliceMesh(m, a, h);
        expect(s.loops.length).toBe(1);
        const exact = Math.PI * (25 - h * h);
        const area = evenOddArea(s.loops);
        expect(area).toBeLessThanOrEqual(exact * 1.001);
        expect(area).toBeGreaterThan(exact * 0.97);
      }
  });

  it("Torus: Z-Schnitt ist ein Ring (1 Teil, 1 Loch), X-Schnitt zwei Kreise", () => {
    const R = 3;
    const r = 1;
    const m = weldTriangles(torus(R, r));
    const ring = sliceMesh(m, "z", 0);
    expect(ring.loops.length).toBe(2);
    expect(sliceStats(ring)).toMatchObject({ parts: 1, holes: 1 });
    expect(evenOddArea(ring.loops)).toBeCloseTo(4 * Math.PI * R * r, 0);
    expect(Math.abs(evenOddArea(ring.loops) / (4 * Math.PI * R * r) - 1)).toBeLessThan(0.01);
    const two = sliceMesh(m, "x", 0);
    expect(sliceStats(two)).toMatchObject({ parts: 2, holes: 0 });
    expect(Math.abs(evenOddArea(two.loops) / (2 * Math.PI * r * r) - 1)).toBeLessThan(0.01);
  });

  it("Schnitt außerhalb der Hülle ist leer", () => {
    expect(sliceMesh(box, "y", 1.5).loops).toEqual([]);
    expect(sliceMesh(box, "z", -7).loops).toEqual([]);
  });

  it("binäres, ASCII-STL und Suppe ergeben dieselbe Schnittfläche", () => {
    const tri = torus(3, 1, 40, 20);
    const a = evenOddArea(sliceMesh(readMesh(stlBinary(tri)), "y", 0.4).loops);
    const b = evenOddArea(sliceMesh(readMesh(enc(stlAscii(tri))), "y", 0.4).loops);
    const c = evenOddArea(sliceMesh(weldTriangles(tri), "y", 0.4).loops);
    expect(a).toBeCloseTo(c, 4); // float32 in der Binärdatei
    expect(b).toBeCloseTo(c, 10);
  });

  it("offenes Netz: kleine Lücke wird geschlossen, große Lücke gezählt", () => {
    const tri = cube();
    // Seitenfläche +x (Dreiecke 6 und 7 = Zahlen 54…71) entfernen → Schnitt bei z = 0 hat Lücke der Länge 2
    const holed = [...tri.slice(0, 54), ...tri.slice(72)];
    const s = sliceMesh(weldTriangles(holed), "z", 0);
    expect(s.loops.length).toBe(0);
    expect(s.open).toBe(1);
    // winzige Lücke: ein Dreieck der +x-Seite minimal versetzt (nicht verschweißt), < 1 % der Diagonale
    const nudged = tri.slice();
    for (let k = 54; k < 63; k += 3) nudged[k] = (nudged[k] as number) + 1e-3;
    const t = sliceMesh(weldTriangles(nudged), "z", 0);
    expect(t.loops.length).toBe(1);
    expect(t.open).toBe(0);
    expect(evenOddArea(t.loops)).toBeCloseTo(4, 2);
  });
});

describe("sliceToSource", () => {
  it("Ring wird über die Pipeline zu einer gültigen Pfadform mit Loch (Originalgröße in mm)", () => {
    const m = weldTriangles(torus(30, 10)); // mm
    const src = sliceToSource(sliceMesh(m, "z", 0), 0.001);
    expect(src.yDown).toBe(false);
    expect(src.unit).toBe(0.001);
    expect(src.outlines).toHaveLength(1);
    expect(src.outlines[0]?.fillRule).toBe("evenodd");
    const doc = scene({ shapes: [], domain: { width: 0.2, height: 0.2 }, grid: { nx: 200, ny: 200 } });
    const plan = planImport(doc, src, { placement: { mode: "trueSize" }, simplify: 0 });
    expect(plan.shapes).toHaveLength(1);
    const g = plan.shapes[0]?.geometry;
    if (g?.kind !== "path") throw new Error("Pfad erwartet");
    expect(validatePath(g)).toBeNull();
    expect(g.contours).toHaveLength(2);
    const exact = 4 * Math.PI * 0.03 * 0.01;
    expect(Math.abs(pathArea(g) / exact - 1)).toBeLessThan(0.01);
  });

  it("vereinfacht feine Schleifen ohne sichtbaren Flächenverlust", () => {
    const m = weldTriangles(icosphere(1, 6)); // sehr fein
    const s = sliceMesh(m, "z", 0);
    const raw = (s.loops[0] as Float64Array).length / 2;
    const src = sliceToSource(s, 1, 2e-3);
    const n = src.outlines[0]?.contours[0]?.cubics.length ?? 0;
    expect(n).toBeLessThan(raw);
    expect(n).toBeGreaterThan(8);
    expect(sliceStats(s).nodes).toBe(raw);
  });

  it("leerer Schnitt ergibt keine Umrisse", () => {
    const src = sliceToSource({ loops: [], open: 0 }, 1);
    expect(src.outlines).toEqual([]);
  });
});
