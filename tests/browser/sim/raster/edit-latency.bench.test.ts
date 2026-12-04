import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { applyCommand } from "../../../../src/core/scene/commands";
import exampleText from "../../../../src/core/scene/examples/kupferstab.json?raw";
import { toPath } from "../../../../src/core/scene/path";
import { parseScene } from "../../../../src/core/scene/serialize";
import type { SceneDocument } from "../../../../src/core/scene/types";
import { GpuHeatSolver } from "../../../../src/sim/gpu/heat-solver";
import { SceneCompiler } from "../../../../src/sim/raster/compiler";
import { GpuRasterizer } from "../../../../src/sim/raster/raster-gpu";
import { requireDevice } from "../../helpers/gpu";

// Latenz einer kleinen Szenenänderung (Live-Ziehen, Task_07): Rasterung des Änderungsbereichs auf der
// GPU, Zusammenbau und Übergabe an den Löser bis die GPU-Arbeit fertig ist. Ausgabe mit --silent=false.
// Grenze: Ziehen soll bei 512² flüssig bleiben (> 30 fps ⇒ eine Änderung deutlich unter 33 ms).

let device: GPUDevice;
let raster: GpuRasterizer;
beforeAll(async () => {
  ({ device } = await requireDevice());
  raster = new GpuRasterizer(device);
});
afterAll(() => {
  raster?.destroy();
  device?.destroy();
});

const example = parseScene(exampleText);

function withGrid(n: number): SceneDocument {
  return applyCommand(example, { type: "updateScene", changes: { grid: { nx: n, ny: n } } }).doc;
}

async function measure(n: number, moves: number, partial: boolean, asPath = false) {
  const compiler = new SceneCompiler(raster);
  let doc = withGrid(n);
  if (asPath) {
    // Task_23: dieselbe Scheibe als Pfadform (vier Bézierbögen)
    const g = doc.shapes.find((s) => s.id === "scheibe")?.geometry;
    if (g)
      doc = applyCommand(doc, { type: "updateShape", id: "scheibe", changes: { geometry: toPath(g) } }).doc;
  }
  const first = await compiler.compile(doc);
  const solver = GpuHeatSolver.create(device, first.problem, { tRef: first.tRef });
  solver.setTemperature(first.T0);
  solver.setTimeStep(solver.dtPos * 27);
  await device.queue.onSubmittedWorkDone();
  const times: number[] = [];
  const compileTimes: number[] = [];
  for (let k = 0; k < moves; k++) {
    doc = applyCommand(doc, {
      type: "transformShape",
      id: "scheibe",
      transform: { x: 0.3 + 0.002 * k },
    }).doc;
    const t0 = performance.now();
    const r = await compiler.compile(doc);
    const t1 = performance.now();
    if (partial && r.update.kind === "region") solver.updateRegion(r.problem, r.update.region);
    else solver.setProblem(r.problem);
    solver.setTimeStep(solver.dtPos * 27);
    await device.queue.onSubmittedWorkDone();
    times.push(performance.now() - t0);
    compileTimes.push(t1 - t0);
  }
  solver.destroy();
  const median = (a: number[]) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)] as number;
  return { total: median(times), compile: median(compileTimes) };
}

describe("Latenz einer Szenenänderung (Ziehen)", () => {
  it("misst 512² und 1024² (Median über 15 Verschiebungen)", async () => {
    const software = (await navigator.gpu.requestAdapter())?.info?.isFallbackAdapter ?? false;
    const sizes = software ? [512] : [512, 1024];
    for (const n of sizes) {
      for (const partial of [false, true]) {
        const m = await measure(n, 15, partial);
        console.log(
          `Änderung ${n}² ${partial ? "Teilaktualisierung" : "setProblem      "}: gesamt ${m.total.toFixed(1)} ms (Rasterung + Zusammenbau ${m.compile.toFixed(1)} ms)`,
        );
        expect(m.total).toBeGreaterThan(0);
        // Teilaktualisierung: flüssiges Ziehen bei 512² (deutlich unter einem 30-fps-Bild)
        if (partial && n === 512 && !software) expect(m.total).toBeLessThan(16);
      }
    }
  });

  it("Pfadform (Task_23): Ziehen bei 512² mit Teilaktualisierung im Budget", async () => {
    const software = (await navigator.gpu.requestAdapter())?.info?.isFallbackAdapter ?? false;
    const m = await measure(512, 15, true, true);
    console.log(
      `Änderung 512² Pfadform Teilaktualisierung: gesamt ${m.total.toFixed(1)} ms (Rasterung + Zusammenbau ${m.compile.toFixed(1)} ms)`,
    );
    expect(m.total).toBeGreaterThan(0);
    if (!software) expect(m.total).toBeLessThan(16);
  });
});
