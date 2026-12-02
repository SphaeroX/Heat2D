import shaderCode from "./diffusion.wgsl?raw";

export interface DiffusionFieldOptions {
  nx: number;
  ny: number;
  /** α = D·Δt/Δx² (dimensionslos); explizites Verfahren stabil für α ≤ 1/4. */
  alpha: number;
}

const WG = 16;
/** Obergrenze stabiler Schrittweite des expliziten 5-Punkt-Verfahrens in 2D. */
export const ALPHA_MAX = 0.25;

/**
 * Temperaturfeld als Ping-Pong-Paar von f32-Storage-Buffern mit naivem explizitem
 * 5-Punkt-Diffusionskernel (Platzhalter bis Task_05). Kein DOM.
 *
 * Buffer-Layout: zeilenweise, Index j·nx + i, ohne Halo; Ränder adiabat im Kernel.
 */
export class DiffusionField {
  readonly nx: number;
  readonly ny: number;
  readonly alpha: number;
  readonly buffers: readonly [GPUBuffer, GPUBuffer];
  /** Anzahl ausgeführter Teilschritte seit dem letzten Upload. */
  stepCount = 0;
  private readonly device: GPUDevice;
  private readonly pipeline: GPUComputePipeline;
  private readonly params: GPUBuffer;
  /** bindGroups[p]: liest buffers[p], schreibt buffers[1 − p]. */
  private readonly bindGroups: readonly [GPUBindGroup, GPUBindGroup];
  private cur: 0 | 1 = 0;

  private constructor(device: GPUDevice, opts: DiffusionFieldOptions) {
    this.device = device;
    this.nx = opts.nx;
    this.ny = opts.ny;
    this.alpha = opts.alpha;
    const bytes = opts.nx * opts.ny * 4;
    const usage = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST;
    this.buffers = [
      device.createBuffer({ label: "field-a", size: bytes, usage }),
      device.createBuffer({ label: "field-b", size: bytes, usage }),
    ];
    this.params = device.createBuffer({
      label: "diffusion-params",
      size: 16,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    const p = new ArrayBuffer(16);
    new Uint32Array(p, 0, 2).set([opts.nx, opts.ny]);
    new Float32Array(p, 8, 1)[0] = opts.alpha;
    device.queue.writeBuffer(this.params, 0, p);

    this.pipeline = device.createComputePipeline({
      label: "diffusion",
      layout: "auto",
      compute: { module: device.createShaderModule({ label: "diffusion.wgsl", code: shaderCode }) },
    });
    const layout = this.pipeline.getBindGroupLayout(0);
    const bg = (from: GPUBuffer, to: GPUBuffer) =>
      device.createBindGroup({
        layout,
        entries: [
          { binding: 0, resource: { buffer: this.params } },
          { binding: 1, resource: { buffer: from } },
          { binding: 2, resource: { buffer: to } },
        ],
      });
    this.bindGroups = [bg(this.buffers[0], this.buffers[1]), bg(this.buffers[1], this.buffers[0])];
  }

  static create(device: GPUDevice, opts: DiffusionFieldOptions): DiffusionField {
    if (!(opts.alpha > 0 && opts.alpha <= ALPHA_MAX)) {
      throw new RangeError(`alpha muss in (0, ${ALPHA_MAX}] liegen, ist ${opts.alpha}`);
    }
    if (!Number.isInteger(opts.nx) || !Number.isInteger(opts.ny) || opts.nx < 1 || opts.ny < 1) {
      throw new RangeError(`ungültige Gittergröße ${opts.nx} × ${opts.ny}`);
    }
    return new DiffusionField(device, opts);
  }

  /** Index (0/1) des Buffers mit dem aktuellen Zustand. */
  get currentIndex(): 0 | 1 {
    return this.cur;
  }

  get current(): GPUBuffer {
    return this.buffers[this.cur];
  }

  /** Setzt den Zustand (Differenzform T − T_ref in K, Länge nx·ny). */
  upload(data: Float32Array): void {
    if (data.length !== this.nx * this.ny) throw new RangeError("Feldgröße passt nicht");
    this.cur = 0;
    this.stepCount = 0;
    this.device.queue.writeBuffer(this.buffers[0], 0, data.buffer, data.byteOffset, data.byteLength);
  }

  /** Kodiert `count` Teilschritte in einen Compute-Pass (ein Dispatch je Schritt). */
  encodeSteps(encoder: GPUCommandEncoder, count: number): void {
    if (count <= 0) return;
    const pass = encoder.beginComputePass({ label: "diffusion" });
    pass.setPipeline(this.pipeline);
    const gx = Math.ceil(this.nx / WG);
    const gy = Math.ceil(this.ny / WG);
    for (let s = 0; s < count; s++) {
      pass.setBindGroup(0, this.bindGroups[this.cur]);
      pass.dispatchWorkgroups(gx, gy);
      this.cur = this.cur === 0 ? 1 : 0;
    }
    pass.end();
    this.stepCount += count;
  }

  /** Führt `count` Teilschritte aus (eigene Übermittlung). */
  step(count: number): void {
    const enc = this.device.createCommandEncoder({ label: "diffusion-steps" });
    this.encodeSteps(enc, count);
    this.device.queue.submit([enc.finish()]);
  }

  /** Liest den aktuellen Zustand zurück (asynchron; nur für Tests/Diagnose, nie pro Teilschritt). */
  async read(): Promise<Float32Array> {
    const bytes = this.nx * this.ny * 4;
    const staging = this.device.createBuffer({
      label: "field-readback",
      size: bytes,
      usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
    });
    const enc = this.device.createCommandEncoder();
    enc.copyBufferToBuffer(this.current, 0, staging, 0, bytes);
    this.device.queue.submit([enc.finish()]);
    await staging.mapAsync(GPUMapMode.READ);
    const out = new Float32Array(staging.getMappedRange().slice(0));
    staging.unmap();
    staging.destroy();
    return out;
  }

  destroy(): void {
    this.buffers[0].destroy();
    this.buffers[1].destroy();
    this.params.destroy();
  }
}
