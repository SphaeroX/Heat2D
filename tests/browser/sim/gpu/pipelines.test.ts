import { describe, expect, it } from "vitest";
import {
  bindGroupLayout,
  computePipeline,
  computeRecipe,
  pipelineLayout,
  pipelineStats,
  pipelinesReady,
  prewarmPipelines,
  shaderModule,
} from "../../../../src/sim/gpu/pipelines";

// Task_68: Pipeline-Ablage je Device. Vorbau asynchron (create…PipelineAsync), Abholen synchron ohne neue
// Pipeline; gleiche Layout-Objekte für Bind-Gruppen; Fehler im Vorbau werfen nicht, der synchrone Weg meldet sie
// wie bisher; neues Device = leere Ablage.

const LAYOUT: GPUBindGroupLayoutDescriptor = {
  label: "test-pipelines",
  entries: [{ binding: 0, visibility: GPUShaderStage.COMPUTE, buffer: { type: "storage" } }],
};
const CODE = `@group(0) @binding(0) var<storage, read_write> out: array<f32>;
@compute @workgroup_size(64)
fn fill(@builtin(global_invocation_id) g: vec3u) {
  if (g.x < arrayLength(&out)) { out[g.x] = f32(g.x) * 0.5 + 1.0; }
}`;
const recipe = (key = "test-fill") =>
  computeRecipe(key, (d) => ({
    label: key,
    layout: pipelineLayout(d, [LAYOUT]),
    compute: { module: shaderModule(d, "test.wgsl", CODE), entryPoint: "fill" },
  }));
const broken = computeRecipe("test-broken", (d) => ({
  label: "test-broken",
  layout: "auto",
  compute: {
    module: shaderModule(d, "broken.wgsl", "@compute @workgroup_size(1) fn main() { let x: u32 = 1.5; }"),
    entryPoint: "main",
  },
}));

async function device(): Promise<GPUDevice> {
  const a = await navigator.gpu.requestAdapter({ powerPreference: "high-performance" });
  if (!a) throw new Error("kein Adapter");
  return a.requestDevice();
}

async function run(d: GPUDevice, pipe: GPUComputePipeline): Promise<Float32Array> {
  const n = 256;
  const buf = d.createBuffer({ size: n * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
  const rd = d.createBuffer({ size: n * 4, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
  const bg = d.createBindGroup({
    layout: bindGroupLayout(d, LAYOUT),
    entries: [{ binding: 0, resource: { buffer: buf } }],
  });
  const enc = d.createCommandEncoder();
  const pass = enc.beginComputePass();
  pass.setPipeline(pipe);
  pass.setBindGroup(0, bg);
  pass.dispatchWorkgroups(n / 64);
  pass.end();
  enc.copyBufferToBuffer(buf, 0, rd, 0, n * 4);
  d.queue.submit([enc.finish()]);
  await rd.mapAsync(GPUMapMode.READ);
  return new Float32Array(rd.getMappedRange().slice(0));
}

describe("Pipeline-Ablage (Task_68)", () => {
  it("synchron: zweites Abholen liefert dieselbe Pipeline ohne Neubau", async () => {
    const d = await device();
    const a = computePipeline(d, recipe());
    const b = computePipeline(d, recipe());
    expect(b).toBe(a);
    expect(pipelineStats(d)).toMatchObject({ sync: 1, async: 0, hits: 1 });
    d.destroy();
  });

  it("Vorbau asynchron, danach Abholen ohne synchronen Bau; Bind-Gruppe aus der Ablage passt und rechnet", async () => {
    const d = await device();
    expect(pipelinesReady(d, [recipe()])).toBe(false);
    const r = await prewarmPipelines(d, [recipe()]);
    expect(r).toEqual({ built: 1, cached: 0, failed: [] });
    expect(pipelinesReady(d, [recipe()])).toBe(true);
    const p = computePipeline(d, recipe());
    expect(pipelineStats(d)).toMatchObject({ sync: 0, async: 1, hits: 1 });
    d.pushErrorScope("validation");
    const out = await run(d, p);
    expect(await d.popErrorScope()).toBeNull();
    expect(out[0]).toBe(1);
    expect(out[255]).toBe(255 * 0.5 + 1);
    // zweiter Vorbau: schon vorhanden
    expect(await prewarmPipelines(d, [recipe()])).toEqual({ built: 0, cached: 1, failed: [] });
    d.destroy();
  });

  it("gleichzeitige Vorbauten desselben Schlüssels bauen einmal", async () => {
    const d = await device();
    const [a, b] = await Promise.all([prewarmPipelines(d, [recipe()]), prewarmPipelines(d, [recipe()])]);
    expect(a.failed).toEqual([]);
    expect(b.failed).toEqual([]);
    expect(pipelineStats(d).async).toBe(1);
    d.destroy();
  });

  it("Übersetzungsfehler im Vorbau wirft nicht; der synchrone Weg meldet ihn wie bisher", async () => {
    const d = await device();
    const r = await prewarmPipelines(d, [broken, recipe()]);
    expect(r.failed).toEqual(["test-broken"]);
    expect(r.built).toBe(1);
    d.pushErrorScope("validation");
    computePipeline(d, broken);
    expect(await d.popErrorScope()).not.toBeNull();
    d.destroy();
  });

  it("neues Device: eigene, leere Ablage", async () => {
    const d1 = await device();
    await prewarmPipelines(d1, [recipe()]);
    const d2 = await device();
    expect(pipelinesReady(d2, [recipe()])).toBe(false);
    const p = computePipeline(d2, recipe());
    expect(pipelineStats(d2)).toMatchObject({ sync: 1, async: 0 });
    expect((await run(d2, p))[3]).toBe(2.5);
    d1.destroy();
    d2.destroy();
  });

  it("Vorbau auf einem verlorenen Device endet (kein Hängen)", async () => {
    const d = await device();
    d.destroy();
    const r = await prewarmPipelines(d, [recipe("test-lost")]);
    expect(r.built + r.failed.length).toBe(1);
  });
});
