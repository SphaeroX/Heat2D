// Luftmassen (Task_59): Fluid-Form aus dem strömenden Fluid mit eigener Anfangstemperatur, unter allen Körpern
// eingefügt; Hinweis auf Fluid-Formen, die wegen eines anderen Materialschlüssels ruhen (Fluidregel Task_31).
import { describe, expect, it } from "vitest";
import { addAirMass, airMassFluid, isAirMass, restingFluidShapes } from "../../../../src/core/scene/air-mass";
import { applyCommand } from "../../../../src/core/scene/commands";
import type { SceneDocument } from "../../../../src/core/scene/types";
import { flowProblemFromScene } from "../../../../src/sim/flow-scene";
import { rasterizeScene } from "../../../../src/sim/raster/raster-cpu";
import { MAT, scene, shape } from "../../sim/raster/helpers";

const flow: SceneDocument["flow"] = {
  boundary: {
    west: { type: "outlet" },
    east: { type: "wall" },
    south: { type: "wall" },
    north: { type: "wall" },
  },
};

function room(): SceneDocument {
  return scene({
    grid: { nx: 20, ny: 20 },
    materials: { ...MAT, air: { ...MAT.air, mu: 1.8e-5, beta: 3.4e-3 } },
    shapes: [
      shape({ kind: "rect", width: 0.1, height: 1 }, { x: 0.5, y: 0.5, rotation: 0 }, { material: "steel" }),
    ],
    flow,
  });
}

describe("Luftmasse", () => {
  it("Material = strömendes Fluid, Einfügen an Position 0, ein Kommando mit Undo", () => {
    const doc = room();
    const cmd = addAirMass(doc, {
      geometry: { kind: "rect", width: 0.4, height: 1 },
      transform: { x: 0.8, y: 0.5, rotation: 0 },
      temperature: 294.15,
      name: "Raumluft",
    });
    expect(cmd.type).toBe("addShape");
    const r = applyCommand(doc, cmd);
    const am = r.doc.shapes[0];
    expect(am?.material).toBe("air");
    expect(am?.initialTemperature).toBe(294.15);
    expect(am?.name).toBe("Raumluft");
    expect(am?.role).toEqual({ kind: "none" });
    expect(r.doc.shapes[1]?.material).toBe("steel"); // Wand bleibt oben
    expect(isAirMass(r.doc, am as never)).toBe(true);
    expect(isAirMass(r.doc, r.doc.shapes[1] as never)).toBe(false);
    expect(applyCommand(r.doc, r.inverse).doc).toEqual(doc);
  });

  it("die Luftmasse strömt mit (Fluidanteil 1), die Wand bleibt fest", () => {
    const doc = applyCommand(
      room(),
      addAirMass(room(), {
        geometry: { kind: "rect", width: 0.4, height: 1 },
        transform: { x: 0.8, y: 0.5, rotation: 0 },
        temperature: 294.15,
      }),
    ).doc;
    const pr = flowProblemFromScene(doc, rasterizeScene(doc));
    if (!pr) throw new Error("kein Strömungsproblem");
    expect(pr.fluid[10 * 20 + 16]).toBe(1); // in der Luftmasse
    expect(pr.fluid[10 * 20 + 10]).toBe(0); // Wand
    expect(restingFluidShapes(doc)).toEqual([]);
  });

  it("ohne Strömung: Hintergrund-Fluid; ohne Fluid: undefined", () => {
    const { flow: _f, ...still } = room();
    expect(airMassFluid(still)).toBe("air");
    expect(
      airMassFluid({ ...still, background: { material: "steel" }, materials: { steel: MAT.steel } }),
    ).toBe(undefined);
  });

  it("Hinweis: Fluid-Form mit anderem Schlüssel ruht (nur mit Strömung)", () => {
    const doc = room();
    const other: SceneDocument = {
      ...doc,
      materials: { ...doc.materials, air2: { ...MAT.air, name: "Luft 2", mu: 1.8e-5 } },
      shapes: [
        ...doc.shapes,
        shape({ kind: "rect", width: 0.2, height: 0.2 }, { x: 0.2, y: 0.5 }, { material: "air2", id: "L2" }),
      ],
    };
    expect(restingFluidShapes(other)).toEqual(["L2"]);
    const { flow: _f, ...still } = other;
    expect(restingFluidShapes(still)).toEqual([]);
  });
});
