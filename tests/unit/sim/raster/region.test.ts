import { describe, expect, it } from "vitest";
import { applyCommand } from "../../../../src/core/scene/commands";
import { CpuRasterBackend, SceneCompiler } from "../../../../src/sim/raster/compiler";
import { rasterizeScene } from "../../../../src/sim/raster/raster-cpu";
import { changedRegion } from "../../../../src/sim/raster/region";
import { randomCommand, rng, sampleScene } from "../../core/scene/fixtures";

// Änderungserkennung: Neu-Rasterung nur im geänderten Bereich muss dasselbe Ergebnis liefern wie eine
// vollständige Rasterung (Orakel: vollständige CPU-Rasterung).

describe("Änderungserkennung und Neu-Rasterung", () => {
  it("Randbedingung/Leistung/Name ändern: keine Neu-Rasterung; Gitter ändern: vollständig", () => {
    const a = sampleScene();
    const b = applyCommand(a, {
      type: "updateScene",
      changes: { boundary: { south: { type: "dirichlet", T: 280 } }, name: "x" },
    }).doc;
    expect(changedRegion(a, b)).toBeNull();
    const c = applyCommand(a, {
      type: "updateShape",
      id: "s2",
      changes: { role: { kind: "heater", power: 99 } },
    }).doc;
    expect(changedRegion(a, c)).toBeNull();
    const d = applyCommand(a, { type: "updateScene", changes: { grid: { nx: 30, ny: 20 } } }).doc;
    expect(changedRegion(a, d)).toBe("full");
    expect(changedRegion(null, a)).toBe("full");
  });

  it("Verschieben einer Form: Bereich = alte ∪ neue Hülle (in Zellen, mit Rand), nicht das ganze Gitter", () => {
    const a = sampleScene();
    const b = applyCommand(a, { type: "transformShape", id: "s2", transform: { x: 0.06 } }).doc;
    const reg = changedRegion(a, b);
    expect(reg).not.toBeNull();
    expect(reg).not.toBe("full");
    if (reg && reg !== "full") {
      expect((reg.i1 - reg.i0) * (reg.j1 - reg.j0)).toBeLessThan(0.25 * 40 * 20);
      // Ellipse 0,03 × 0,02 um (0,05…0,06; 0,05) bei dx = dy = 0,005
      expect(reg.i0).toBeLessThanOrEqual(Math.floor((0.05 - 0.015) / 0.005));
      expect(reg.i1).toBeGreaterThanOrEqual(Math.ceil((0.06 + 0.015) / 0.005));
    }
  });

  it("inkrementelle Rasterung nach zufälligen Kommandos = vollständige Rasterung (bitgleich)", async () => {
    const r = rng(77);
    const counter = { n: 0 };
    const compiler = new SceneCompiler(new CpuRasterBackend());
    let doc = sampleScene();
    await compiler.compile(doc);
    let partial = 0;
    for (let i = 0; i < 60; i++) {
      doc = applyCommand(doc, randomCommand(r, doc, counter)).doc;
      const res = await compiler.compile(doc);
      if (res.region !== "full") partial++;
      const full = rasterizeScene(doc, { heaterSlots: compiler.heaterSlots });
      expect(compiler.fields?.data).toEqual(full.data);
    }
    expect(partial).toBeGreaterThan(20);
  });
});
