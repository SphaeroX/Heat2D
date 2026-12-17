import { type RenderRecipe, renderPipeline, renderRecipe, shaderModule } from "../sim/gpu/pipelines";
import { buildLut, COLORMAPS, type ColormapName } from "./colormap";
import shaderCode from "./field.wgsl?raw";

const recipes = new Map<GPUTextureFormat, RenderRecipe>();
/** Pipeline der Feldfarben (Task_68: Rezept für Vorbau und Ablage) je Zielformat */
export function fieldRendererPipelines(format: GPUTextureFormat): RenderRecipe[] {
  let r = recipes.get(format);
  if (!r) {
    r = renderRecipe(`field-render|${format}`, (device) => {
      const module = shaderModule(device, "field.wgsl", shaderCode);
      return {
        label: "field-render",
        layout: "auto",
        vertex: { module, entryPoint: "vs" },
        fragment: { module, entryPoint: "fs", targets: [{ format }] },
        primitive: { topology: "triangle-list" },
      };
    });
    recipes.set(format, r);
  }
  return [r];
}

/** Feld als Ping-Pong-Paar von f32-Storage-Buffern (zeilenweise j·nx + i, j = 0 unten). */
export interface FieldSource {
  readonly nx: number;
  readonly ny: number;
  readonly buffers: readonly [GPUBuffer, GPUBuffer];
  /** Index des Buffers mit dem aktuellen Zustand */
  readonly currentIndex: 0 | 1;
}

/**
 * Zeichnet ein Feld (f32-Storage-Buffer) mit einer Farbskala in ein Render-Target.
 * Liest den Buffer direkt, ohne Kopie; die Bind-Gruppe folgt dem Ping-Pong-Zustand des Feldes.
 */
export class FieldRenderer {
  private readonly device: GPUDevice;
  private readonly pipeline: GPURenderPipeline;
  private readonly params: GPUBuffer;
  private readonly lut: GPUTexture;
  private field: FieldSource | null = null;
  private bindGroups: GPUBindGroup[] = [];
  private range: [number, number] = [0, 1];
  private colormap: ColormapName | null = null;
  private scale: GPUBuffer;
  private energy: { shift: number } | null = null;

  private constructor(device: GPUDevice, format: GPUTextureFormat, colormap: ColormapName) {
    this.device = device;
    this.pipeline = renderPipeline(device, fieldRendererPipelines(format)[0] as RenderRecipe);
    this.params = device.createBuffer({
      label: "field-render-params",
      size: 32,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    this.scale = device.createBuffer({
      label: "field-render-scale",
      size: 16,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    });
    this.lut = device.createTexture({
      label: "field-lut",
      size: [256, 1],
      format: "rgba8unorm",
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    });
    this.setColormap(colormap);
  }

  /** Farbskala wechseln (LUT-Textur neu beschreiben; Bind-Gruppen bleiben gültig). */
  setColormap(name: ColormapName): void {
    if (name === this.colormap) return;
    this.colormap = name;
    this.device.queue.writeTexture(
      { texture: this.lut },
      buildLut(COLORMAPS[name], 256),
      { bytesPerRow: 1024 },
      [256, 1],
    );
  }

  static create(device: GPUDevice, format: GPUTextureFormat, colormap: ColormapName = "inferno") {
    return new FieldRenderer(device, format, colormap);
  }

  /**
   * Wärmeenergie (Task_33): Farbe aus (Feld − shift)·ρc_p je Zelle statt aus dem Feld; null schaltet zurück.
   * `rhoCp` zeilenweise wie das Feld.
   */
  setEnergy(e: { rhoCp: ArrayLike<number>; shift: number } | null): void {
    if (e) {
      const n = Math.max(4, e.rhoCp.length);
      if (this.scale.size < n * 4) {
        this.scale.destroy();
        this.scale = this.device.createBuffer({
          label: "field-render-scale",
          size: n * 4,
          usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
        });
        if (this.field) this.rebind(this.field);
      }
      this.device.queue.writeBuffer(this.scale, 0, Float32Array.from(e.rhoCp));
    }
    this.energy = e ? { shift: e.shift } : null;
    this.writeParams();
  }

  setField(field: FieldSource): void {
    this.rebind(field);
  }

  private rebind(field: FieldSource): void {
    this.field = field;
    const layout = this.pipeline.getBindGroupLayout(0);
    this.bindGroups = field.buffers.map((buffer) =>
      this.device.createBindGroup({
        layout,
        entries: [
          { binding: 0, resource: { buffer: this.params } },
          { binding: 1, resource: { buffer } },
          { binding: 2, resource: this.lut.createView() },
          { binding: 3, resource: { buffer: this.scale } },
        ],
      }),
    );
    this.writeParams();
  }

  /** Wertebereich der Farbskala in der Einheit des Feldes (Differenzform, K). */
  setRange(min: number, max: number): void {
    this.range = [min, max];
    this.writeParams();
  }

  private writeParams(): void {
    if (!this.field) return;
    const p = new ArrayBuffer(32);
    new Uint32Array(p, 0, 2).set([this.field.nx, this.field.ny]);
    new Float32Array(p, 8, 2).set(this.range);
    new Uint32Array(p, 16, 1).set([this.energy ? 1 : 0]);
    new Float32Array(p, 20, 1).set([this.energy?.shift ?? 0]);
    this.device.queue.writeBuffer(this.params, 0, p);
  }

  encode(encoder: GPUCommandEncoder, target: GPUTextureView): void {
    const bg = this.field ? this.bindGroups[this.field.currentIndex] : undefined;
    if (!bg) return;
    const pass = encoder.beginRenderPass({
      label: "field-render",
      colorAttachments: [{ view: target, loadOp: "clear", storeOp: "store", clearValue: [0, 0, 0, 1] }],
    });
    pass.setPipeline(this.pipeline);
    pass.setBindGroup(0, bg);
    pass.draw(3);
    pass.end();
  }

  destroy(): void {
    this.params.destroy();
    this.lut.destroy();
    this.scale.destroy();
  }
}
