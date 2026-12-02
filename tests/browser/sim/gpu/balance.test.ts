import { afterAll, beforeAll, describe, expect, it } from "vitest";
import exampleScene from "../../../../src/core/scene/examples/kupferstab.json?raw";
import { parseScene } from "../../../../src/core/scene/serialize";
import { accuracyVerdict, minCellsAcrossBodies, summarizeBalance } from "../../../../src/sim/balance";
import { GpuHeatSolver } from "../../../../src/sim/gpu/heat-solver";
import { CpuRasterBackend, SceneCompiler } from "../../../../src/sim/raster/compiler";
import { requireDevice } from "../../helpers/gpu";

// Task_09: Energiebilanz der korrekten Beispielszene über den App-Pfad (Rasterung → GPU-Löser mit
// RKL2-Superschritten 27·Δt_pos wie in der App) – relativer Bilanzfehler < 1e-5, Ampel „gut“.
// Orakel: Energieerhaltung des konservativen FV-Schemas (Aufarbeitung Task_05, 2.5).

let device: GPUDevice;
beforeAll(async () => {
  ({ device } = await requireDevice());
});
afterAll(() => device?.destroy());

describe("Energiebilanz der Beispielszene", () => {
  it("Bilanzfehler < 1e-5 relativ nach 400 Superschritten, auch nach einer Teiländerung; Ampel gut", async () => {
    const doc = parseScene(exampleScene);
    const compiler = new SceneCompiler(new CpuRasterBackend());
    const r = await compiler.compile(doc);
    const solver = GpuHeatSolver.create(device, r.problem, { tRef: r.tRef });
    solver.setTemperature(r.T0);
    const plan = solver.setTimeStep(solver.dtPos * 27);
    solver.step(400);
    const e1 = summarizeBalance(await solver.readEnergy());
    console.log(
      `Beispielszene: Umsatz ${e1.turnover.toExponential(3)} J/m, rel. Bilanzfehler ${e1.relError.toExponential(2)} (Messgrenze ${e1.floor.toExponential(2)})`,
    );
    expect(e1.turnover).toBeGreaterThan(0);
    expect(e1.relError).toBeLessThan(1e-5);
    const v = accuracyVerdict({
      balance: e1,
      dtRatio: plan.dt / plan.dtPos,
      minCells: minCellsAcrossBodies(doc),
    });
    expect(v.level).toBe("ok");

    // Kupferstab verschieben (Teilaktualisierung): Bilanz beginnt neu und bleibt geschlossen
    const moved = {
      ...doc,
      shapes: doc.shapes.map((s, i) =>
        i === 1 ? { ...s, transform: { ...s.transform, y: s.transform.y + 0.02 } } : s,
      ),
    };
    const r2 = await compiler.compile(moved);
    if (r2.update.kind === "region") solver.updateRegion(r2.problem, r2.update.region);
    else solver.setProblem(r2.problem);
    solver.setTimeStep(solver.dtPos * 27);
    solver.step(400);
    const e2 = summarizeBalance(await solver.readEnergy());
    console.log(
      `nach Änderung: rel. Bilanzfehler ${e2.relError.toExponential(2)} (Messgrenze ${e2.floor.toExponential(2)})`,
    );
    expect(e2.relError).toBeLessThan(1e-5);
    solver.destroy();
  });

  it("künstlicher Bilanzfehler (Test-Hook) wird als relativer Fehler sichtbar und schaltet die Ampel auf Warnung", async () => {
    const doc = parseScene(exampleScene);
    const r = await new SceneCompiler(new CpuRasterBackend()).compile(doc);
    const solver = GpuHeatSolver.create(device, r.problem, { tRef: r.tRef });
    solver.setTemperature(r.T0);
    const plan = solver.setTimeStep(solver.dtPos * 27);
    solver.step(200);
    const before = summarizeBalance(await solver.readEnergy());
    solver.injectBalanceErrorForTest(1e-3 * before.turnover);
    const after = summarizeBalance(await solver.readEnergy());
    expect(after.relError).toBeGreaterThan(5e-4);
    expect(after.relError).toBeLessThan(2e-3);
    const v = accuracyVerdict({
      balance: after,
      dtRatio: plan.dt / plan.dtPos,
      minCells: minCellsAcrossBodies(doc),
    });
    expect(v.level).toBe("warn");
    expect(v.checks.find((c) => c.key === "balance")?.level).toBe("warn");
    solver.destroy();
  });
});
