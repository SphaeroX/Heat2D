// Pfadformen in der Strahlung (Task_23): Lochränder werden eigene Flächenstücke, Normalen zeigen ins
// Durchsichtige (ins Loch bzw. nach außen), im Loch liegt das Darunterliegende.
import { describe, expect, it } from "vitest";
import { pathFromRect } from "../../../../src/core/scene/path";
import type { PathNode, SceneDocument } from "../../../../src/core/scene/types";
import { buildPatches, sceneSampler } from "../../../../src/sim/radiation/model";
import { scene, shape } from "../raster/helpers";

const refl = { type: "reflective" as const };
const rad = (doc: SceneDocument): SceneDocument => ({
  ...doc,
  radiation: { boundary: { west: refl, east: refl, south: refl, north: refl } },
});

describe("Strahlungsflächen einer Pfadform mit Loch", () => {
  it("Rahmen 0,4 × 0,4 mit Loch 0,2 × 0,2: Umfang außen + innen, Lochnormalen zeigen zur Mitte", () => {
    const outer = pathFromRect(0.4, 0.4).contours[0] as PathNode[];
    const inner = pathFromRect(0.2, 0.2).contours[0] as PathNode[];
    const s = shape({ kind: "path", contours: [outer, inner] }, { x: 0.5, y: 0.5 });
    const doc = rad(scene({ shapes: [s] }));
    const { patches } = buildPatches(doc, { patchLength: 0.05 });
    const surf = patches.filter((p) => p.kind === "surface");
    const len = surf.reduce((a, p) => a + p.length, 0);
    expect(len).toBeCloseTo(1.6 + 0.8, 10);
    for (const p of surf) {
      const mx = (p.x0 + p.x1) / 2 - 0.5;
      const my = (p.y0 + p.y1) / 2 - 0.5;
      const innerEdge = Math.max(Math.abs(mx), Math.abs(my)) < 0.15;
      const radial = mx * p.nx + my * p.ny;
      if (innerEdge) expect(radial).toBeLessThan(0);
      else expect(radial).toBeGreaterThan(0);
    }
    const at = sceneSampler(doc, 0.05);
    expect(at(0.5, 0.5).owner).toBe(-1); // Loch: Hintergrund
    expect(at(0.5, 0.36).owner).toBe(0);
  });
});
