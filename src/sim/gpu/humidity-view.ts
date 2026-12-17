// Feuchte-Ansichten auf der GPU (Task_61): schreibt aus Temperatur und Feuchte-Skalar ein Ansichtsfeld (φ, x oder
// Taupunkt samt Markierungen), das der Feld-Renderer wie ein Temperaturfeld zeichnet. Referenz:
// `humidityViewField` (src/sim/humidity-view.ts).

import shaderCode from "./humidity-view.wgsl?raw";
import { computePipeline, computeRecipe, shaderModule } from "./pipelines";

const RECIPE = computeRecipe("humidity-view", (device) => ({
  label: "humidity-view",
  layout: "auto",
  compute: { module: shaderModule(device, "humidity-view.wgsl", shaderCode), entryPoint: "main" },
}));
/** Pipeline der Feuchte-Ansicht (Task_68: Vorbau) */
export const HUMIDITY_VIEW_PIPELINES = [RECIPE];

const WG2 = 16;

export interface HumidityViewParams {
  mode: number;
  /** Bezugstemperatur des Temperaturpuffers (θ = T − tRef), K */
  tRef: number;
  /** spezifische Feuchte der Umgebung, kg/kg */
  qb: number;
  /** Gesamtdruck, Pa */
  pressure: number;
}

export class GpuHumidityView {
  readonly nx: number;
  readonly ny: number;
  readonly output: GPUBuffer;
  private readonly device: GPUDevice;
  private readonly pipe: GPUComputePipeline;
  private readonly prm: GPUBuffer;
  private groups = new Map<string, GPUBindGroup>();
  private ids = new WeakMap<GPUBuffer, number>();
  private nextId = 0;

  constructor(device: GPUDevice, nx: number, ny: number) {
    this.device = device;
    this.nx = nx;
    this.ny = ny;
    this.pipe = computePipeline(device, RECIPE);
    this.prm = device.createBuffer({
      label: "humidity-view-prm",
      size: 32,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    this.output = device.createBuffer({
      label: "humidity-view-out",
      size: Math.max(4, nx * ny * 4),
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC,
    });
  }

  setParams(p: HumidityViewParams): void {
    const buf = new ArrayBuffer(32);
    const u = new Uint32Array(buf);
    const f = new Float32Array(buf);
    u[0] = this.nx;
    u[1] = this.ny;
    u[2] = p.mode;
    f[4] = p.tRef;
    f[5] = p.qb;
    f[6] = p.pressure;
    this.device.queue.writeBuffer(this.prm, 0, buf);
  }

  private id(b: GPUBuffer): number {
    let k = this.ids.get(b);
    if (k === undefined) {
      k = this.nextId++;
      this.ids.set(b, k);
    }
    return k;
  }

  /** Ansichtsfeld aus dem Temperaturpuffer `theta` und dem Feuchte-Skalar `w` berechnen. */
  encode(encoder: GPUCommandEncoder, theta: GPUBuffer, w: GPUBuffer): void {
    const key = `${this.id(theta)}|${this.id(w)}`;
    let g = this.groups.get(key);
    if (!g) {
      if (this.groups.size > 8) this.groups.clear();
      g = this.device.createBindGroup({
        layout: this.pipe.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: { buffer: this.prm } },
          { binding: 1, resource: { buffer: theta } },
          { binding: 2, resource: { buffer: w } },
          { binding: 3, resource: { buffer: this.output } },
        ],
      });
      this.groups.set(key, g);
    }
    const pass = encoder.beginComputePass({ label: "humidity-view" });
    pass.setPipeline(this.pipe);
    pass.setBindGroup(0, g);
    pass.dispatchWorkgroups(Math.ceil(this.nx / WG2), Math.ceil(this.ny / WG2));
    pass.end();
  }

  destroy(): void {
    this.prm.destroy();
    this.output.destroy();
  }
}
