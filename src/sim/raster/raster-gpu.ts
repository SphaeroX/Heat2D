// Rasterung auf der GPU (raster.wgsl): Formen als Storage-Buffer, ein Dispatch je Zeilenband, Ergebnis
// per asynchronem Readback in die f64-Felder (einmal je Szenenänderung, nie je Simulationsschritt).
// Implementiert RasterBackend für den SceneCompiler. Kein DOM.

import {
  bindGroupLayout,
  computePipeline,
  computeRecipe,
  pipelineLayout,
  STAGE,
  shaderModule,
} from "../gpu/pipelines";
import type { Grid } from "../ref/problem";
import type { RasterBackend } from "./compiler";
import { type CellRegion, FIELD_COUNT, type RasterFields } from "./fields";
import shaderCode from "./raster.wgsl?raw";
import { DEFAULT_SUBSAMPLES } from "./raster-cpu";
import type { RasterScene } from "./shapes";

const WG = 8;
/** Größe eines Ausgabebands (Bytes); bleibt unter maxStorageBufferBindingSize (128 MiB Mindestlimit). */
const MAX_BAND_BYTES = 32 * 1024 * 1024;

/** Gemeinsames Layout beider Raster-Pipelines (Parameter, Formen, Ecken, Ausgabe) */
const LAYOUT: GPUBindGroupLayoutDescriptor = {
  label: "raster",
  entries: [
    { binding: 0, visibility: STAGE.COMPUTE, buffer: { type: "uniform" } },
    { binding: 1, visibility: STAGE.COMPUTE, buffer: { type: "read-only-storage" } },
    { binding: 2, visibility: STAGE.COMPUTE, buffer: { type: "read-only-storage" } },
    { binding: 3, visibility: STAGE.COMPUTE, buffer: { type: "storage" } },
  ],
};

/**
 * Pipelines der GPU-Rasterung (Task_68: Rezepte für Vorbau und Ablage). Zwei Einstiegspunkte desselben Shaders –
 * Volumen-/Halbzellenwerte und offene Flächenanteile –, weil FXC zwei kleinere Pipelines parallel deutlich schneller
 * übersetzt als eine große (kritischer Pfad zum ersten Feldbild).
 */
const raster = (entryPoint: string) =>
  computeRecipe(`raster-${entryPoint}`, (device) => ({
    label: entryPoint,
    layout: pipelineLayout(device, [LAYOUT]),
    compute: { module: shaderModule(device, "raster.wgsl", shaderCode), entryPoint },
  }));
const RECIPES = [raster("raster"), raster("raster_open")] as const;
export const RASTER_PIPELINES = [...RECIPES];

export class GpuRasterizer implements RasterBackend {
  private readonly pipelines: GPUComputePipeline[];
  private readonly layout: GPUBindGroupLayout;
  private readonly uniform: GPUBuffer;

  private readonly subsamples: number;
  private readonly maxBandBytes: number;

  constructor(
    private readonly device: GPUDevice,
    opts: { subsamples?: number; maxBandBytes?: number } = {},
  ) {
    const subsamples = opts.subsamples ?? DEFAULT_SUBSAMPLES;
    this.subsamples = subsamples;
    this.maxBandBytes = opts.maxBandBytes ?? MAX_BAND_BYTES;
    if (!(Number.isInteger(subsamples) && subsamples >= 2 && subsamples % 2 === 0 && subsamples <= 8)) {
      throw new RangeError(`Teilzellen ${subsamples}: gerade Zahl 2…8 erwartet`);
    }
    this.pipelines = RECIPES.map((r) => computePipeline(device, r));
    this.layout = bindGroupLayout(device, LAYOUT);
    this.uniform = device.createBuffer({
      label: "raster-params",
      size: 64,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
  }

  async rasterize(scene: RasterScene, grid: Grid, region: CellRegion, out: RasterFields): Promise<void> {
    const dev = this.device;
    const ni = region.i1 - region.i0;
    const nj = region.j1 - region.j0;
    if (ni <= 0 || nj <= 0) return;
    const shapeData = new Float32Array(Math.max(1, scene.shapes.length));
    shapeData.set(scene.shapes);
    const vertData = new Float32Array(Math.max(2, scene.vertices.length));
    vertData.set(scene.vertices);
    const shapesBuf = dev.createBuffer({
      label: "raster-shapes",
      size: shapeData.byteLength,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    });
    dev.queue.writeBuffer(shapesBuf, 0, shapeData);
    const vertBuf = dev.createBuffer({
      label: "raster-verts",
      size: vertData.byteLength,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    });
    dev.queue.writeBuffer(vertBuf, 0, vertData);
    const rowBytes = ni * FIELD_COUNT * 4;
    const maxBytes = Math.min(this.maxBandBytes, dev.limits.maxStorageBufferBindingSize);
    const bandRows = Math.max(1, Math.min(nj, Math.floor(maxBytes / rowBytes)));
    const outBuf = dev.createBuffer({
      label: "raster-out",
      size: bandRows * rowBytes,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC,
    });
    const staging = dev.createBuffer({
      label: "raster-staging",
      size: bandRows * rowBytes,
      usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
    });
    const group = dev.createBindGroup({
      layout: this.layout,
      entries: [
        { binding: 0, resource: { buffer: this.uniform } },
        { binding: 1, resource: { buffer: shapesBuf } },
        { binding: 2, resource: { buffer: vertBuf } },
        { binding: 3, resource: { buffer: outBuf } },
      ],
    });
    const hx = grid.dx / this.subsamples;
    const hy = grid.dy / this.subsamples;
    try {
      for (let jb = region.j0; jb < region.j1; jb += bandRows) {
        const rows = Math.min(bandRows, region.j1 - jb);
        const params = new ArrayBuffer(64);
        const u = new Uint32Array(params);
        const f = new Float32Array(params);
        u.set([grid.nx, grid.ny, region.i0, jb, ni, rows, scene.count, this.subsamples]);
        f.set(
          [
            grid.dx,
            grid.dy,
            0.5 * (hx + hy) * (1 + 1e-6),
            scene.background.k,
            scene.background.rhoCp,
            scene.background.fluid,
            scene.background.t0,
          ],
          8,
        );
        dev.queue.writeBuffer(this.uniform, 0, params);
        const enc = dev.createCommandEncoder({ label: "raster" });
        const pass = enc.beginComputePass({ label: "raster" });
        pass.setBindGroup(0, group);
        for (const p of this.pipelines) {
          pass.setPipeline(p);
          pass.dispatchWorkgroups(Math.ceil(ni / WG), Math.ceil(rows / WG));
        }
        pass.end();
        enc.copyBufferToBuffer(outBuf, 0, staging, 0, rows * rowBytes);
        dev.queue.submit([enc.finish()]);
        await staging.mapAsync(GPUMapMode.READ, 0, rows * rowBytes);
        const band = new Float32Array(staging.getMappedRange(0, rows * rowBytes));
        const nx = out.grid.nx;
        for (let r = 0; r < rows; r++) {
          const dst = ((jb + r) * nx + region.i0) * FIELD_COUNT;
          const src = r * ni * FIELD_COUNT;
          for (let k = 0; k < ni * FIELD_COUNT; k++) out.data[dst + k] = band[src + k] as number;
        }
        staging.unmap();
      }
    } finally {
      shapesBuf.destroy();
      vertBuf.destroy();
      outBuf.destroy();
      staging.destroy();
    }
  }

  destroy(): void {
    this.uniform.destroy();
  }
}
