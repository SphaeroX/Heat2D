import {
  bindGroupLayout,
  computePipeline,
  computeRecipe,
  pipelineLayout,
  STAGE,
  shaderModule,
} from "./pipelines";
import shaderCode from "./reduce.wgsl?raw";

const LAYOUT: GPUBindGroupLayoutDescriptor = {
  label: "reduce",
  entries: [
    { binding: 0, visibility: STAGE.COMPUTE, buffer: { type: "uniform", hasDynamicOffset: true } },
    { binding: 1, visibility: STAGE.COMPUTE, buffer: { type: "read-only-storage" } },
    { binding: 2, visibility: STAGE.COMPUTE, buffer: { type: "read-only-storage" } },
    { binding: 3, visibility: STAGE.COMPUTE, buffer: { type: "storage" } },
    { binding: 4, visibility: STAGE.COMPUTE, buffer: { type: "read-only-storage" } },
  ],
};
const RECIPE = computeRecipe("reduce", (device) => ({
  label: "reduce",
  layout: pipelineLayout(device, [LAYOUT]),
  compute: { module: shaderModule(device, "reduce.wgsl", shaderCode) },
}));
/** Pipeline der Reduktionen (Task_68: Vorbau) */
export const REDUCE_PIPELINES = [RECIPE];

/** Quelle einer Summe (Elementanzahl `length`, ab Element `offset`). */
export type ReduceSource =
  | { kind: "f32"; src: GPUBuffer; length: number; offset?: number }
  /** Summe der .w-Komponenten eines vec4-Arrays */
  | { kind: "vec4w"; src: GPUBuffer; length: number; offset?: number }
  /** Σ (θ_p + lo_p) / invCap_p über Zellen mit invCap ≠ 0 (gespeicherte Energie, J/m relativ T_ref) */
  | { kind: "energy"; theta: GPUBuffer; lo: GPUBuffer; cell: GPUBuffer; length: number }
  /** Σ src_p über Zellen mit invCap = 0 (feste Zellen) */
  | { kind: "fixedOnly"; src: GPUBuffer; cell: GPUBuffer; length: number };

const PER_GROUP = 512;
const UNIFORM_STRIDE = 256;

export interface ReduceJob {
  /** Kodiert alle Ebenen in einen laufenden Compute-Pass. */
  encode(pass: GPUComputePassEncoder): void;
  destroy(): void;
}

/**
 * Paarweise Pyramiden-Reduktion in f32 (Aufarbeitung Task_05, 4.3). Ein Job summiert eine Quelle
 * in `dst[dstIndex]`; Zwischenstufen liegen in eigenen kleinen Buffern. Kein Readback.
 */
export class GpuReducer {
  private readonly device: GPUDevice;
  private readonly pipeline: GPUComputePipeline;
  private readonly layout: GPUBindGroupLayout;
  private readonly dummyF32: GPUBuffer;
  private readonly dummyVec4: GPUBuffer;

  constructor(device: GPUDevice) {
    this.device = device;
    this.layout = bindGroupLayout(device, LAYOUT);
    this.pipeline = computePipeline(device, RECIPE);
    this.dummyF32 = device.createBuffer({
      label: "reduce-dummy-f32",
      size: 16,
      usage: GPUBufferUsage.STORAGE,
    });
    this.dummyVec4 = device.createBuffer({
      label: "reduce-dummy-vec4",
      size: 16,
      usage: GPUBufferUsage.STORAGE,
    });
  }

  createJob(source: ReduceSource, dst: GPUBuffer, dstIndex: number): ReduceJob {
    const { device } = this;
    if (!(source.length >= 1)) throw new RangeError("Reduktion über 0 Elemente");
    // Ebenen: Anzahl Ausgaben je Ebene bis 1
    const levels: { n: number; groups: number }[] = [];
    let n = source.length;
    for (;;) {
      const groups = Math.ceil(n / PER_GROUP);
      levels.push({ n, groups });
      if (groups === 1) break;
      n = groups;
    }
    const partials = [0, 1].map((k) =>
      device.createBuffer({
        label: `reduce-partial-${k}`,
        size: Math.max(16, Math.ceil(source.length / PER_GROUP) * 4),
        usage: GPUBufferUsage.STORAGE,
      }),
    );
    const uniform = device.createBuffer({
      label: "reduce-params",
      size: levels.length * UNIFORM_STRIDE,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    const u = new Uint32Array((levels.length * UNIFORM_STRIDE) / 4);
    const mode = { f32: 0, vec4w: 1, energy: 2, fixedOnly: 3 }[source.kind];
    const offset = source.kind === "f32" || source.kind === "vec4w" ? (source.offset ?? 0) : 0;
    const bindGroups: GPUBindGroup[] = [];
    levels.forEach((lv, l) => {
      const last = l === levels.length - 1;
      const o = (l * UNIFORM_STRIDE) / 4;
      u[o] = lv.n;
      u[o + 1] = l === 0 ? offset : 0;
      u[o + 2] = l === 0 ? mode : 0;
      u[o + 3] = last ? dstIndex : 0;
      let a: GPUBuffer;
      let v: GPUBuffer = this.dummyVec4;
      let b: GPUBuffer = this.dummyF32;
      if (l === 0) {
        if (source.kind === "f32") a = source.src;
        else if (source.kind === "vec4w") {
          a = this.dummyF32;
          v = source.src;
        } else if (source.kind === "energy") {
          a = source.theta;
          b = source.lo;
          v = source.cell;
        } else {
          a = source.src;
          v = source.cell;
        }
      } else {
        a = partials[(l - 1) % 2] as GPUBuffer;
      }
      const out = last ? dst : (partials[l % 2] as GPUBuffer);
      bindGroups.push(
        device.createBindGroup({
          layout: this.layout,
          entries: [
            { binding: 0, resource: { buffer: uniform, size: 16 } },
            { binding: 1, resource: { buffer: a } },
            { binding: 2, resource: { buffer: v } },
            { binding: 3, resource: { buffer: out } },
            { binding: 4, resource: { buffer: b } },
          ],
        }),
      );
    });
    device.queue.writeBuffer(uniform, 0, u);
    const pipeline = this.pipeline;
    return {
      encode(pass) {
        pass.setPipeline(pipeline);
        levels.forEach((lv, l) => {
          pass.setBindGroup(0, bindGroups[l] as GPUBindGroup, [l * UNIFORM_STRIDE]);
          pass.dispatchWorkgroups(lv.groups);
        });
      },
      destroy() {
        uniform.destroy();
        for (const b of partials) b.destroy();
      },
    };
  }

  destroy(): void {
    this.dummyF32.destroy();
    this.dummyVec4.destroy();
  }
}
