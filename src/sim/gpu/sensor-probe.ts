// GPU-Sensorauswertung (Task_09): ein Dispatch (eine Arbeitsgruppe je Sensor) schreibt alle Werte in
// einen kleinen Buffer; die Kopie geht in einen freien Staging-Buffer eines Rings und wird asynchron
// gelesen (kein Stocken, kein Readback pro Teilschritt). Formeln: `src/sim/sensors/program.ts`. Kein DOM.

import { SENSOR_KIND, SENSOR_PARAMS, type SensorProgram, type SensorValues } from "../sensors/program";
import faceFlux from "./face-flux.wgsl?raw";
import sensorsCode from "./sensors.wgsl?raw";

const shaderCode = `${faceFlux}\n${sensorsCode}`;

/** Eingänge der Auswertung aus dem Leitungslöser (aktueller Zustand). */
export interface SensorSource {
  nx: number;
  ny: number;
  dx: number;
  dy: number;
  /** Bezugstemperatur T_ref, K */
  tRef: number;
  theta: GPUBuffer;
  lo: GPUBuffer;
  cell: GPUBuffer;
  bnd: GPUBuffer;
  /** MAC-Geschwindigkeiten der Strömung (Anemometer, Task_15); fehlen sie, ruht das Fluid */
  u?: GPUBuffer;
  v?: GPUBuffer;
}

/** Verschiebung der Anemometer-Richtung im Gewichtskanal (sensors.wgsl DIR_SHIFT) */
const DIR_SHIFT = 4;

/** Anzahl Staging-Buffer im Ring (Werte laufen höchstens so viele Bilder nach). */
export const SENSOR_RING = 3;
const DESC_BYTES = 48;

interface Slot {
  buf: GPUBuffer;
  busy: boolean;
  /** Programmstand, zu dem der Buffer gehört */
  gen: number;
}

/** Ein kodierter, noch nicht gelesener Auswertungsauftrag. */
export interface SensorTicket {
  readonly slot: number;
  readonly gen: number;
  readonly count: number;
  readonly kinds: Uint32Array;
  readonly tRef: number;
}

export class GpuSensorProbe {
  private readonly device: GPUDevice;
  private readonly pipeline: GPUComputePipeline;
  private readonly layout: GPUBindGroupLayout;
  private readonly uniform: GPUBuffer;
  /** Platzhalter für u/v ohne Strömung */
  private readonly zero: GPUBuffer;
  private desc: GPUBuffer | null = null;
  private out: GPUBuffer | null = null;
  private prog: SensorProgram | null = null;
  private gen = 0;
  private ring: Slot[] = [];
  private group: { key: readonly GPUBuffer[]; bg: GPUBindGroup } | null = null;
  private destroyed = false;

  constructor(device: GPUDevice) {
    this.device = device;
    const entry = (binding: number, type: GPUBufferBindingType): GPUBindGroupLayoutEntry => ({
      binding,
      visibility: GPUShaderStage.COMPUTE,
      buffer: { type },
    });
    this.layout = device.createBindGroupLayout({
      label: "sensors",
      entries: [
        entry(0, "uniform"),
        entry(1, "read-only-storage"),
        entry(2, "read-only-storage"),
        entry(3, "read-only-storage"),
        entry(4, "read-only-storage"),
        entry(5, "read-only-storage"),
        entry(6, "storage"),
        entry(7, "read-only-storage"),
        entry(8, "read-only-storage"),
      ],
    });
    this.zero = device.createBuffer({
      label: "sensors-zero-velocity",
      size: 16,
      usage: GPUBufferUsage.STORAGE,
    });
    this.pipeline = device.createComputePipeline({
      label: "sensors",
      layout: device.createPipelineLayout({ bindGroupLayouts: [this.layout] }),
      compute: {
        module: device.createShaderModule({ label: "sensors.wgsl", code: shaderCode }),
        entryPoint: "main",
      },
    });
    this.uniform = device.createBuffer({
      label: "sensors-params",
      size: 32,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
  }

  get count(): number {
    return this.prog?.count ?? 0;
  }

  /** Neues Programm (Sensoren geändert oder anderes Gitter); laufende Lesevorgänge werden verworfen. */
  setProgram(prog: SensorProgram): void {
    const old = this.prog;
    const n = Math.max(1, prog.count);
    if (
      old &&
      this.desc &&
      old.count === prog.count &&
      old.grid.nx === prog.grid.nx &&
      old.grid.ny === prog.grid.ny &&
      old.kinds.every((k, i) => k === prog.kinds[i] && old.samples[i] === prog.samples[i])
    ) {
      // gleiche Struktur (z. B. Sensor verschoben, Zeiger bewegt): nur die Parameter neu schreiben
      this.prog = prog;
      this.device.queue.writeBuffer(this.desc, 0, this.descriptors(prog, n));
      return;
    }
    this.prog = prog;
    this.gen++;
    this.desc?.destroy();
    this.out?.destroy();
    this.desc = this.device.createBuffer({
      label: "sensors-desc",
      size: n * DESC_BYTES,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    });
    this.out = this.device.createBuffer({
      label: "sensors-out",
      size: n * 8,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC,
    });
    this.device.queue.writeBuffer(this.desc, 0, this.descriptors(prog, n));
    // Staging-Buffer passender Größe; belegte werden nach dem Lesen verworfen (gen veraltet)
    for (const s of this.ring) if (!s.busy) s.buf.destroy();
    this.ring = [];
    for (let r = 0; r < SENSOR_RING; r++) this.ring.push(this.createSlot(n));
    this.group = null;
  }

  private descriptors(prog: SensorProgram, n: number): ArrayBuffer {
    const data = new ArrayBuffer(n * DESC_BYTES);
    for (let k = 0; k < prog.count; k++) {
      new Uint32Array(data, k * DESC_BYTES, 4).set([
        prog.kinds[k] as number,
        prog.samples[k] as number,
        0,
        0,
      ]);
      const f = new Float32Array(data, k * DESC_BYTES + 16, SENSOR_PARAMS);
      for (let d = 0; d < SENSOR_PARAMS; d++) f[d] = prog.params[k * SENSOR_PARAMS + d] as number;
    }
    return data;
  }

  private createSlot(n: number): Slot {
    return {
      buf: this.device.createBuffer({
        label: "sensors-staging",
        size: n * 8,
        usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
      }),
      busy: false,
      gen: this.gen,
    };
  }

  private bindGroup(src: SensorSource): GPUBindGroup {
    const key = [
      src.cell,
      src.bnd,
      src.theta,
      src.lo,
      this.desc as GPUBuffer,
      this.out as GPUBuffer,
      src.u ?? this.zero,
      src.v ?? this.zero,
    ];
    const g = this.group;
    if (g?.key.every((b, i) => b === key[i])) return g.bg;
    const bg = this.device.createBindGroup({
      layout: this.layout,
      entries: [
        { binding: 0, resource: { buffer: this.uniform } },
        ...key.map((buffer, i) => ({ binding: i + 1, resource: { buffer } })),
      ],
    });
    this.group = { key, bg };
    return bg;
  }

  /**
   * Kodiert die Auswertung des aktuellen Zustands und die Kopie in einen freien Staging-Buffer.
   * @returns Auftrag zum späteren `collect` (nach dem Übermitteln), null ohne Sensoren oder bei vollem Ring
   */
  encode(encoder: GPUCommandEncoder, src: SensorSource): SensorTicket | null {
    const prog = this.prog;
    if (!prog || prog.count === 0 || this.destroyed) return null;
    if (prog.grid.nx !== src.nx || prog.grid.ny !== src.ny) return null;
    const slot = this.ring.findIndex((s) => !s.busy);
    if (slot < 0) return null;
    const s = this.ring[slot] as Slot;
    s.busy = true;
    const u = new ArrayBuffer(32);
    new Uint32Array(u, 0, 4).set([src.nx, src.ny, prog.count, src.u && src.v ? 1 : 0]);
    new Float32Array(u, 16, 4).set([src.dx, src.dy, 0, 0]);
    this.device.queue.writeBuffer(this.uniform, 0, u);
    const pass = encoder.beginComputePass({ label: "sensors" });
    pass.setPipeline(this.pipeline);
    pass.setBindGroup(0, this.bindGroup(src));
    pass.dispatchWorkgroups(prog.count);
    pass.end();
    encoder.copyBufferToBuffer(this.out as GPUBuffer, 0, s.buf, 0, prog.count * 8);
    return { slot, gen: this.gen, count: prog.count, kinds: prog.kinds, tRef: src.tRef };
  }

  /**
   * Liest einen übermittelten Auftrag asynchron. Thermometer/Bereichsmittel in K (absolut), Wärmestrom
   * in W/m; NaN, wenn der Sensor ganz außerhalb liegt. null, wenn das Programm inzwischen gewechselt hat.
   */
  async collect(t: SensorTicket): Promise<SensorValues | null> {
    const ring = this.ring;
    const s = t.gen === this.gen ? ring[t.slot] : undefined;
    if (!s) return null;
    try {
      await s.buf.mapAsync(GPUMapMode.READ);
    } catch {
      s.busy = false;
      return null;
    }
    const raw = new Float32Array(s.buf.getMappedRange(0, t.count * 8).slice(0));
    s.buf.unmap();
    s.busy = false;
    if (t.gen !== this.gen || this.destroyed) {
      if (!ring.includes(s) || this.destroyed) s.buf.destroy();
      return null;
    }
    const out: SensorValues = new Float64Array(t.count);
    const aux = new Float64Array(t.count).fill(Number.NaN);
    out.aux = aux;
    for (let k = 0; k < t.count; k++) {
      const v = raw[2 * k] as number;
      const w = raw[2 * k + 1] as number;
      if (t.kinds[k] === SENSOR_KIND.anemometer) {
        out[k] = v;
        aux[k] = w - DIR_SHIFT;
        continue;
      }
      out[k] = !(w > 0) ? Number.NaN : t.kinds[k] === 1 ? v : v + t.tRef;
    }
    return out;
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.uniform.destroy();
    this.zero.destroy();
    this.desc?.destroy();
    this.out?.destroy();
    for (const s of this.ring) if (!s.busy) s.buf.destroy();
  }
}
