import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { applyCommand } from "../../../../src/core/scene/commands";
import { GpuHeatSolver } from "../../../../src/sim/gpu/heat-solver";
import { CpuRasterBackend, SceneCompiler } from "../../../../src/sim/raster/compiler";
import { randomCommand, rng, sampleScene } from "../../../unit/core/scene/fixtures";
import { requireDevice } from "../../helpers/gpu";

// Teilaktualisierung des GPU-Lösers (Task_07, Live-Ziehen): `updateRegion` lädt nur die geänderten
// Zeilen hoch. Orakel ist `setProblem` mit dem vollständigen Problem (Task_05, gegen f64 geprüft):
// Temperaturfeld, Δt_pos und Bilanz müssen danach bitgleich sein.

let device: GPUDevice;
beforeAll(async () => {
  ({ device } = await requireDevice());
});
afterAll(() => device?.destroy());

describe("GpuHeatSolver.updateRegion", () => {
  it("= setProblem (bitgleich) über zufällige Formänderungen bei laufender Rechnung", async () => {
    let doc = applyCommand(sampleScene(), { type: "updateScene", changes: { grid: { nx: 80, ny: 40 } } }).doc;
    const compiler = new SceneCompiler(new CpuRasterBackend());
    const first = await compiler.compile(doc);
    const a = GpuHeatSolver.create(device, first.problem, { tRef: first.tRef });
    const b = GpuHeatSolver.create(device, first.problem, { tRef: first.tRef });
    for (const s of [a, b]) {
      s.setTemperature(first.T0);
      s.setTimeStep(s.dtPos * 27);
      s.step(20);
    }
    const r = rng(5);
    const counter = { n: 0 };
    let regional = 0;
    for (let k = 0; k < 12; k++) {
      const cmd = randomCommand(r, doc, counter);
      if (cmd.type === "updateScene") continue;
      doc = applyCommand(doc, cmd).doc;
      const res = await compiler.compile(doc);
      a.setProblem(res.problem);
      if (res.update.kind === "region") {
        regional++;
        b.updateRegion(res.problem, res.update.region);
      } else {
        b.setProblem(res.problem);
      }
      expect(b.dtPos).toBe(a.dtPos);
      expect(b.plan).toEqual(a.plan);
      expect(b.time).toBe(0);
      a.step(15);
      b.step(15);
      const [ta, tb] = await Promise.all([a.readTemperature(), b.readTemperature()]);
      expect(tb).toEqual(ta);
      const [ea, eb] = await Promise.all([a.readEnergy(), b.readEnergy()]);
      expect(eb).toEqual(ea);
    }
    expect(regional).toBeGreaterThan(4);
    a.destroy();
    b.destroy();
  });

  it("anderes Gitter ist ein Fehler (dafür gibt es setProblem)", async () => {
    const doc = sampleScene();
    const res = await new SceneCompiler(new CpuRasterBackend()).compile(doc);
    const s = GpuHeatSolver.create(device, res.problem, { tRef: res.tRef });
    const other = await new SceneCompiler(new CpuRasterBackend()).compile(
      applyCommand(doc, { type: "updateScene", changes: { grid: { nx: 20, ny: 10 } } }).doc,
    );
    expect(() => s.updateRegion(other.problem, { i0: 0, j0: 0, i1: 1, j1: 1 })).toThrow(RangeError);
    s.destroy();
  });
});
