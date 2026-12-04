// Task_40: Markierung der nachgeführten Spiegelebene im Feld. Orakel: Linie durch die Formmitte senkrecht zur
// Winkelhalbierenden von Sonne und Ziel (Spiegelung der Sonnenrichtung an der Linie zeigt aufs Ziel).
import { describe, expect, it } from "vitest";
import type { SceneDocument } from "../../../../src/core/scene/types";
import { heliostatMarks } from "../../../../src/ui/editor/heliostat";
import { MAT, scene, shape } from "../../sim/raster/helpers";

const deg = Math.PI / 180;

function doc(): SceneDocument {
  const h = shape({ kind: "rect", width: 0.2, height: 0.01 }, { x: 0.5, y: 0.2 }, { material: "copper" });
  const plain = shape({ kind: "rect", width: 0.1, height: 0.1 }, { x: 0.2, y: 0.5 }, { material: "copper" });
  return {
    ...scene({
      domain: { width: 1, height: 1 },
      shapes: [
        { ...h, id: "H", heliostat: { x: 0.1, y: 0.8 } },
        { ...plain, id: "P" },
      ],
    }),
    materials: { ...MAT },
  } as SceneDocument;
}

describe("heliostatMarks", () => {
  it("nur Formen mit Heliostat; Ebene ⟂ Halbierende, Länge = größere Ausdehnung", () => {
    const m = heliostatMarks(doc(), 70 * deg);
    expect(m.map((x) => x.id)).toEqual(["H"]);
    const k0 = m[0] as (typeof m)[number];
    const k = { a: k0.a as [number, number], b: k0.b as [number, number], target: k0.target };
    const ex = k.b[0] - k.a[0];
    const ey = k.b[1] - k.a[1];
    expect(Math.hypot(ex, ey)).toBeCloseTo(0.2, 12);
    expect((k.a[0] + k.b[0]) / 2).toBeCloseTo(0.5, 12);
    expect((k.a[1] + k.b[1]) / 2).toBeCloseTo(0.2, 12);
    // Spiegelung von −ŝ an der Linie ergibt die Richtung zum Ziel
    const L = Math.hypot(ex, ey);
    const nx = -ey / L;
    const ny = ex / L;
    const dx = -Math.cos(70 * deg);
    const dy = -Math.sin(70 * deg);
    const dn = dx * nx + dy * ny;
    const rx = dx - 2 * dn * nx;
    const ry = dy - 2 * dn * ny;
    const tl = Math.hypot(0.1 - 0.5, 0.8 - 0.2);
    expect(rx).toBeCloseTo((0.1 - 0.5) / tl, 12);
    expect(ry).toBeCloseTo((0.8 - 0.2) / tl, 12);
    expect(k.target).toEqual([0.1, 0.8]);
  });

  it("ohne Sonnenstand keine Ebene, aber das Ziel", () => {
    const m = heliostatMarks(doc(), null);
    expect(m[0]?.a).toBeNull();
    expect(m[0]?.target).toEqual([0.1, 0.8]);
  });
});
