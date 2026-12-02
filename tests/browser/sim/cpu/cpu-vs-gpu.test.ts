import { afterAll, beforeAll, describe, expect, it } from "vitest";
import exampleScene from "../../../../src/core/scene/examples/kupferstab.json?raw";
import { parseScene } from "../../../../src/core/scene/serialize";
import type { SceneDocument, Sensor } from "../../../../src/core/scene/types";
import { CpuClient } from "../../../../src/sim/cpu/client";
import { GpuHeatSolver } from "../../../../src/sim/gpu/heat-solver";
import { GpuSensorProbe } from "../../../../src/sim/gpu/sensor-probe";
import { MODES } from "../../../../src/sim/modes";
import { SceneCompiler } from "../../../../src/sim/raster/compiler";
import { GpuRasterizer } from "../../../../src/sim/raster/raster-gpu";
import { compileSensors } from "../../../../src/sim/sensors/program";
import { requireDevice } from "../../helpers/gpu";

// Task_12: Gleiche Szene im CPU- und GPU-Modus bei gleicher Auflösung liefert innerhalb der
// dokumentierten Toleranz gleiche Sensorwerte. CPU = echter Modul-Worker (f64-Referenzlöser, CPU-Rasterung),
// GPU = GpuRasterizer + GpuHeatSolver (f32) + GpuSensorProbe – genau die Pfade der beiden Modi.
// Toleranzen (docs/testing.md, Task_12), Temperaturen relativ zu ΔT_max, Wärmeströme relativ zum größten
// Betrag: instationär (gleiche Schrittfolge) 1·10⁻⁴ – gemessen ≤ 1,4·10⁻⁶ (Sensoren) bzw. 5,5·10⁻⁵ (Feld),
// Ursache f32 auf der GPU und f32-Rasterung (Task_05/06); stationär 2·10⁻³ – gemessen ≤ 5,7·10⁻⁴, Ursache
// die Löser-Toleranz η = 10⁻⁶ (Energienorm, Task_11), die beide Löser unabhängig voneinander erreichen.

let device: GPUDevice;
let cpu: CpuClient;
beforeAll(async () => {
  ({ device } = await requireDevice());
  cpu = CpuClient.create();
});
afterAll(() => {
  cpu?.destroy();
  device?.destroy();
});

const sensors: Sensor[] = [
  { id: "T1", name: "", kind: "thermometer", x: 0.1, y: 0.25 },
  { id: "T2", name: "", kind: "thermometer", x: 0.31, y: 0.2 },
  { id: "T3", name: "", kind: "thermometer", x: 0.45, y: 0.45 },
  { id: "Q1", name: "", kind: "heatFlux", x: 0.25, y: 0.25, length: 0.3, angle: 0 },
  { id: "Q2", name: "", kind: "heatFlux", x: 0.25, y: 0.1, length: 0.4, angle: Math.PI / 2 },
  { id: "M1", name: "", kind: "areaMean", x: 0.3, y: 0.3, width: 0.1, height: 0.08 },
];

function scene(n: number): SceneDocument {
  return { ...parseScene(exampleScene), grid: { nx: n, ny: n }, sensors };
}

async function gpuRun(doc: SceneDocument, steps: number, steady: boolean) {
  const r = await new SceneCompiler(new GpuRasterizer(device)).compile(doc);
  const solver = GpuHeatSolver.create(device, r.problem, { tRef: r.tRef });
  solver.setTemperature(r.T0);
  solver.setTimeStep(solver.dtPos * MODES.interactive.stepFactor);
  if (steady) await solver.solveSteady({ tol: 1e-6 });
  else for (let k = 0; k < steps; k += 50) solver.step(Math.min(50, steps - k));
  const probe = new GpuSensorProbe(device);
  probe.setProgram(compileSensors(sensors, r.problem.grid));
  const enc = device.createCommandEncoder();
  const ticket = probe.encode(enc, solver.sensorSource());
  device.queue.submit([enc.finish()]);
  if (!ticket) throw new Error("kein Auftrag");
  const vals = await probe.collect(ticket);
  const T = await solver.readTemperature();
  probe.destroy();
  solver.destroy();
  if (!vals) throw new Error("keine Sensorwerte");
  return { vals: Float64Array.from(vals), T };
}

async function cpuRun(doc: SceneDocument, steps: number, steady: boolean) {
  cpu.mode("interactive");
  cpu.probe(sensors);
  await cpu.scene(doc, true);
  if (steady) expect((await cpu.steady(1e-6)).converged).toBe(true);
  const f = await cpu.frame({ steps: steady ? 0 : steps, arrows: null });
  if (!f) throw new Error("kein Bild");
  return f;
}

function compare(label: string, g: Float64Array, c: Float64Array, dTmax: number, tol: number) {
  const qMax = Math.max(...sensors.map((s, k) => (s.kind === "heatFlux" ? Math.abs(c[k] as number) : 0)));
  const rows = sensors.map((s, k) => {
    const d = Math.abs((g[k] as number) - (c[k] as number));
    const rel = s.kind === "heatFlux" ? d / qMax : d / dTmax;
    return { id: s.id, gpu: g[k], cpu: c[k], rel };
  });
  console.log(label, JSON.stringify(rows));
  for (const r of rows) expect(r.rel, r.id).toBeLessThan(tol);
}

describe("CPU-Modus gegen GPU-Modus (gleiche Szene, gleiche Auflösung)", () => {
  it("Beispielszene 128², 300 Superschritte RKL2 (Modus Interaktiv): Sensorwerte gleich", async () => {
    const doc = scene(128);
    const g = await gpuRun(doc, 300, false);
    const c = await cpuRun(doc, 300, false);
    // ΔT_max der Szene: Heizkörper 70 °C gegen 20 °C Umgebung
    const dTmax = 50;
    compare("instationär", g.vals, c.sensors, dTmax, 1e-4);
    let maxDiff = 0;
    for (let p = 0; p < g.T.length; p++) {
      maxDiff = Math.max(maxDiff, Math.abs((g.T[p] as number) - ((c.theta[p] as number) + c.tRef)));
    }
    console.log("Feld max |T_gpu − T_cpu| / ΔT_max", maxDiff / dTmax);
    expect(maxDiff / dTmax).toBeLessThan(1e-4);
  });

  it("stationär lösen 128²: Sensorwerte gleich", async () => {
    const doc = scene(128);
    const g = await gpuRun(doc, 0, true);
    const c = await cpuRun(doc, 0, true);
    compare("stationär", g.vals, c.sensors, 50, 2e-3);
  });
});
