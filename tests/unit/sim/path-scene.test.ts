// Pfadformen in Ventilator und Genauigkeitsampel (Task_23): Ventilator wirkt über das umschreibende Rechteck
// der lokalen Hülle, kleinste Ausdehnung aus der lokalen Hülle (wie Polygon).
import { describe, expect, it } from "vitest";
import type { PathNode, SceneDocument, Shape } from "../../../src/core/scene/types";
import { minCellsAcrossBodies } from "../../../src/sim/balance";
import { sceneFans } from "../../../src/sim/flow-scene";
import { sampleScene } from "../core/scene/fixtures";

// Kontur lokal in [0,02 … 0,06] × [−0,01 … 0,01] (Hüllmitte (0,04 | 0), nicht im Ursprung)
const nodes: PathNode[] = [
  [0.02, -0.01],
  [0.06, -0.01, 0, 0, 0, 0],
  [0.06, 0.01],
  [0.02, 0.01],
];
const fan: Shape = {
  id: "f",
  name: "Lüfter",
  geometry: { kind: "path", contours: [nodes] },
  transform: { x: 0.1, y: 0.05, rotation: Math.PI / 2 },
  material: "pvc",
  role: { kind: "fan", speed: 2 },
};

describe("Pfadform als Ventilator und in der Ampel", () => {
  it("Ventilator: Hülle 0,04 × 0,02 um die gedrehte Hüllmitte", () => {
    const doc: SceneDocument = { ...sampleScene(), shapes: [fan] };
    const [f] = sceneFans(doc);
    expect(f?.length).toBeCloseTo(0.04, 15);
    expect(f?.width).toBeCloseTo(0.02, 15);
    expect(f?.x).toBeCloseTo(0.1, 15);
    expect(f?.y).toBeCloseTo(0.05 + 0.04, 15);
  });

  it("kleinste Ausdehnung in Zellen", () => {
    const doc: SceneDocument = { ...sampleScene(), shapes: [{ ...fan, role: { kind: "none" } }] };
    expect(minCellsAcrossBodies(doc)).toBeCloseTo(0.02 / 0.005, 12);
  });
});
