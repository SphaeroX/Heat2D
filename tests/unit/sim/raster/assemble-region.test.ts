import { describe, expect, it } from "vitest";
import { applyCommand } from "../../../../src/core/scene/commands";
import { assembleProblem } from "../../../../src/sim/raster/assemble";
import { CpuRasterBackend, SceneCompiler } from "../../../../src/sim/raster/compiler";
import { rasterizeScene } from "../../../../src/sim/raster/raster-cpu";
import { buildCoefficients, updateCoefficientsRegion } from "../../../../src/sim/ref/coefficients";
import { maxStableDt, rowStableDt } from "../../../../src/sim/ref/explicit";
import { randomCommand, rng, sampleScene } from "../../core/scene/fixtures";

// Zusammenbau nur im Änderungsbereich (Task_07, Live-Ziehen): Orakel ist der vollständige Zusammenbau
// `assembleProblem` bzw. `buildCoefficients`/`maxStableDt` (Task_04/06) – das Ergebnis muss bitgleich sein.

describe("Zusammenbau im Änderungsbereich", () => {
  it("nach zufälligen Kommandos = vollständiger Zusammenbau (bitgleich), meist ohne Vollzusammenbau", async () => {
    const r = rng(2024);
    const counter = { n: 0 };
    const compiler = new SceneCompiler(new CpuRasterBackend());
    let doc = sampleScene();
    await compiler.compile(doc);
    let regional = 0;
    for (let i = 0; i < 80; i++) {
      doc = applyCommand(doc, randomCommand(r, doc, counter)).doc;
      const res = await compiler.compile(doc);
      if (res.update.kind === "region") regional++;
      const full = assembleProblem(
        doc,
        rasterizeScene(doc, { heaterSlots: compiler.heaterSlots }),
        compiler.heaterSlots,
      );
      expect(res.problem.rhoCp, `Schritt ${i}`).toEqual(full.problem.rhoCp);
      expect(res.problem.k).toEqual(full.problem.k);
      expect(res.problem.kHalf).toEqual(full.problem.kHalf);
      expect(res.problem.q, `q Schritt ${i}`).toEqual(full.problem.q);
      expect(res.problem.fixed).toEqual(full.problem.fixed);
      expect(res.problem.fixedT).toEqual(full.problem.fixedT);
      expect(res.problem.bc).toEqual(full.problem.bc);
      expect(res.T0).toEqual(full.T0);
      expect(res.heaters).toEqual(full.heaters);
    }
    expect(regional).toBeGreaterThan(30);
  });

  it("Verschieben einer Form: Zusammenbau nur im Bereich, Leistung ändern: nur die Hülle der Quelle", async () => {
    const compiler = new SceneCompiler(new CpuRasterBackend());
    let doc = sampleScene();
    await compiler.compile(doc);
    doc = applyCommand(doc, { type: "transformShape", id: "s1", transform: { x: 0.11 } }).doc;
    const moved = await compiler.compile(doc);
    expect(moved.update.kind).toBe("region");
    if (moved.update.kind === "region" && moved.update.region) {
      const { i0, i1, j0, j1 } = moved.update.region;
      expect((i1 - i0) * (j1 - j0)).toBeLessThan(40 * 20);
    }
    doc = applyCommand(doc, {
      type: "updateShape",
      id: "s2",
      changes: { role: { kind: "heater", power: 3 } },
    }).doc;
    const power = await compiler.compile(doc);
    expect(power.update.kind).toBe("region");
    if (power.update.kind === "region") {
      expect(power.update.region).not.toBeNull();
      const reg = power.update.region;
      // Ellipse 0,03 × 0,02 um (0,05; 0,05), dx = dy = 0,005 → höchstens 6 + 4 Zellen Rand je Richtung
      if (reg) expect((reg.i1 - reg.i0) * (reg.j1 - reg.j0)).toBeLessThanOrEqual(12 * 10);
    }
    // Randbedingung ändern: kein Neu-Rastern, aber vollständiger Zusammenbau (Randkoeffizienten)
    doc = applyCommand(doc, {
      type: "updateScene",
      changes: { boundary: { south: { type: "dirichlet", T: 280 } } },
    }).doc;
    expect((await compiler.compile(doc)).update.kind).toBe("full");
  });
});

describe("Koeffizienten im Änderungsbereich", () => {
  it("updateCoefficientsRegion + rowStableDt = buildCoefficients + maxStableDt (bitgleich)", async () => {
    const r = rng(99);
    const counter = { n: 0 };
    let doc = sampleScene();
    const compiler = new SceneCompiler(new CpuRasterBackend());
    const first = await compiler.compile(doc);
    const c = buildCoefficients(first.problem);
    for (let i = 0; i < 40; i++) {
      const cmd = randomCommand(r, doc, counter);
      if (cmd.type === "updateScene") continue; // Gitter/Rand: vollständiger Pfad
      doc = applyCommand(doc, cmd).doc;
      const res = await compiler.compile(doc);
      if (res.update.kind !== "region") {
        Object.assign(c, buildCoefficients(res.problem));
        continue;
      }
      if (res.update.region) updateCoefficientsRegion(c, res.problem, res.update.region);
      const ref = buildCoefficients(res.problem);
      expect(c.cap).toEqual(ref.cap);
      expect(c.source).toEqual(ref.source);
      expect(c.gx).toEqual(ref.gx);
      expect(c.gy).toEqual(ref.gy);
      expect(c.fixed).toEqual(ref.fixed);
      expect(c.fixedT).toEqual(ref.fixedT);
      expect(c.sides).toEqual(ref.sides);
      let dt = Number.POSITIVE_INFINITY;
      for (let j = 0; j < c.grid.ny; j++) dt = Math.min(dt, rowStableDt(c, j));
      expect(dt).toBe(maxStableDt(ref));
    }
  });
});
