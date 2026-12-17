// Task_68: Vorgebaute (asynchron erzeugte) Pipelines rechnen bitgleich zum synchronen Weg. (1) Nach dem Vorbau
// aller Rezepte (Start- und Leerlaufsatz) holen alle GPU-Module ihre Pipelines aus der Ablage – kein synchroner
// Bau mehr (Vollständigkeit der Rezeptlisten). (2) Felder der Bitgleich-Szenen nach 40 Teilschritten gleich den
// Hashes in __fixtures__/profile-fields.json (Stand vor Task_68, synchron erzeugt; nur gelesen). Software-Adapter:
// Beträge < 10⁻¹² zählen als 0 (wie im Fixture-Test, Task_64).
import { describe, expect, it } from "vitest";
import { commands } from "vitest/browser";
import { FieldRenderer } from "../../../../src/render/field-renderer";
import { FlowOverlay } from "../../../../src/render/flow-overlay";
import { FieldOverlay } from "../../../../src/render/overlay";
import { summarizeAdapter } from "../../../../src/sim/gpu/detect";
import { GpuHumidityView } from "../../../../src/sim/gpu/humidity-view";
import { pipelineStats, prewarmPipelines } from "../../../../src/sim/gpu/pipelines";
import { GpuRadiation } from "../../../../src/sim/gpu/radiation";
import { GpuSensorProbe } from "../../../../src/sim/gpu/sensor-probe";
import { GpuRasterizer } from "../../../../src/sim/raster/raster-gpu";
import { laterPipelines, startupPipelines } from "../../../../src/ui/pipeline-warmup";
import { BITGLEICH_SCENES, buildProfileRig, hashFields } from "../../helpers/profile-scenes";

const FIXTURE = "tests/browser/sim/gpu/__fixtures__/profile-fields.json";
const NX = 80;
const NY = 64;
const STEPS = 40;

async function freshDevice() {
  const adapter = await navigator.gpu.requestAdapter({ powerPreference: "high-performance" });
  if (!adapter) throw new Error("kein Adapter");
  return { adapter, device: await adapter.requestDevice() };
}

describe("Vorgebaute Pipelines (Task_68)", () => {
  it("nach dem Vorbau bauen die Module keine Pipeline mehr synchron", async () => {
    const { device } = await freshDevice();
    const format = navigator.gpu.getPreferredCanvasFormat();
    const r = await prewarmPipelines(device, [...startupPipelines(format), ...laterPipelines(format)]);
    expect(r.failed).toEqual([]);
    expect(r.built).toBeGreaterThan(40);
    const before = pipelineStats(device);
    expect(before.sync).toBe(0);
    // Darstellung, Rasterung, Sensoren
    FieldRenderer.create(device, format);
    new FieldOverlay(device, format).destroy();
    new FlowOverlay(device, format).destroy();
    new GpuRasterizer(device);
    new GpuSensorProbe(device).destroy();
    new GpuHumidityView(device, 16, 16).destroy();
    // Löser aller Bitgleich-Szenen (Leitung, implizit, Strömung, gekoppelt, Skalare inkl. Mengen-Reduktion)
    for (const [kind, mode] of BITGLEICH_SCENES) {
      const rig = buildProfileRig(device, kind, 32, 32, mode);
      const enc = device.createCommandEncoder();
      rig.encode(enc, 2);
      device.queue.submit([enc.finish()]);
      await rig.read();
      rig.destroy();
    }
    expect(pipelineStats(device).sync).toBe(0);
    device.destroy();
  }, 120_000);

  it("Strahlung und Strahlungsquellen der Leitung kommen aus der Ablage", async () => {
    const { device } = await freshDevice();
    const format = navigator.gpu.getPreferredCanvasFormat();
    await prewarmPipelines(device, [...startupPipelines(format), ...laterPipelines(format)]);
    const { GpuHeatSolver } = await import("../../../../src/sim/gpu/heat-solver");
    const { createProblem } = await import("../../../../src/sim/ref/problem");
    const n = 16 * 16;
    const pr = createProblem({
      nx: 16,
      ny: 16,
      dx: 0.01,
      dy: 0.01,
      k: 1,
      rhoCp: 1e6,
      q: new Float64Array(n),
    } as unknown as Parameters<typeof createProblem>[0]);
    const heat = GpuHeatSolver.create(device, pr);
    new GpuRadiation(device, heat).destroy();
    heat.setRadiationSources({ A: new Float64Array(n), Tb: new Float64Array(n), B: new Float64Array(n) });
    expect(pipelineStats(device).sync).toBe(0);
    heat.destroy();
    device.destroy();
  });

  it("Felder nach 40 Teilschritten bitgleich zum synchronen Stand (Fixture vor Task_68)", async () => {
    const { device, adapter } = await freshDevice();
    const s = summarizeAdapter(adapter);
    const key = `${s.vendor}/${s.architecture}/${s.description}`;
    const floor = s.isFallback ? 1e-12 : 0;
    let fixture: Record<string, Record<string, string>> = {};
    try {
      fixture = JSON.parse(await commands.readFile(FIXTURE));
    } catch {
      // kein Fixture: unten übersprungen
    }
    const ref = fixture[key];
    if (!ref) {
      console.warn(`kein Bitgleich-Fixture für „${key}“ – profile-bitgleich.test.ts legt es an`);
      device.destroy();
      return;
    }
    const format = navigator.gpu.getPreferredCanvasFormat();
    await prewarmPipelines(device, [...startupPipelines(format), ...laterPipelines(format)]);
    const hashes: Record<string, string> = {};
    for (const [kind, mode] of BITGLEICH_SCENES) {
      const rig = buildProfileRig(device, kind, NX, NY, mode);
      for (let done = 0; done < STEPS; done += 10) {
        const enc = device.createCommandEncoder();
        rig.encode(enc, 10);
        device.queue.submit([enc.finish()]);
      }
      hashes[`${kind}-${mode}`] = await hashFields(await rig.read(), floor);
      rig.destroy();
    }
    expect(pipelineStats(device).sync).toBe(0);
    expect(pipelineStats(device).async).toBeGreaterThan(0);
    device.destroy();
    expect(hashes).toEqual(ref);
  }, 120_000);
});
