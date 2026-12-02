// Szene → Strömungsproblem (Task_13): Fluid und μ, Ränder, Flächenanteile aus der Rasterung.
import { describe, expect, it } from "vitest";
import kanal from "../../../src/core/scene/examples/kanal-hindernis.json?raw";
import { parseScene } from "../../../src/core/scene/serialize";
import { FlowSceneError, flowProblemFromScene, sceneFluid } from "../../../src/sim/flow-scene";
import { rasterizeScene } from "../../../src/sim/raster/raster-cpu";
import { buildFlowGeometry } from "../../../src/sim/ref/flow";

describe("Strömungsproblem aus der Szene", () => {
  it("Beispiel „Kanal mit Hindernis“: Luft mit μ, Einlass/Auslass, Festkörper geschlossen", () => {
    const doc = parseScene(kanal);
    const pr = flowProblemFromScene(doc, rasterizeScene(doc));
    if (!pr) throw new Error("kein Strömungsproblem");
    expect(pr.rho).toBe(1.204);
    expect(pr.mu).toBe(1.813e-5);
    expect(pr.bc.west).toEqual({ type: "inlet", velocity: 0.05 });
    const geo = buildFlowGeometry(pr);
    expect(geo.singular).toBe(false);
    // Zylinder D = 0,05 m bei 512 × 128 (Δ = 1,95 mm): etwa π(0,025)²/Δ² ≈ 515 Festkörperzellen
    const solid = [...pr.fluid].filter((f) => f === 0).length;
    expect(solid).toBeGreaterThan(400);
  });

  it("ohne `flow` kein Problem; fehlendes μ aus der Bibliothek, sonst Fehler", () => {
    const doc = parseScene(kanal);
    const { flow: _f, ...still } = doc;
    expect(flowProblemFromScene(still, rasterizeScene(still))).toBeNull();
    const noMu = {
      ...doc,
      materials: { ...doc.materials, "air-dry": { ...doc.materials["air-dry"], mu: undefined } },
    };
    // gleicher Schlüssel und Werte wie die Bibliothek → μ der Bibliothek
    delete (noMu.materials["air-dry"] as { mu?: number }).mu;
    expect(sceneFluid(noMu as typeof doc).mu).toBe(1.813e-5);
    const custom = {
      ...doc,
      background: { material: "gas" },
      materials: {
        ...doc.materials,
        gas: { name: "Gas", k: 0.02, rho: 1, cp: 1000, phase: "fluid" as const },
      },
    };
    expect(() => sceneFluid(custom)).toThrow(FlowSceneError);
    const solidOnly = { ...doc, background: { material: "aluminium" } };
    expect(() => sceneFluid(solidOnly)).toThrow(/kein Fluid/);
  });
});
