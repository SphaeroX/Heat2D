// GPU-Sensorauswertung (Task_09): ein Dispatch (eine Arbeitsgruppe je Sensor) schreibt alle Werte in
// einen kleinen Buffer; die Kopie geht in einen freien Staging-Buffer eines Rings und wird asynchron
// gelesen (kein Stocken, kein Readback pro Teilschritt). Formeln: `src/sim/sensors/program.ts`. Kein DOM.

import { type Inflow, shiftInflow, sideArray } from "../inflow";
import {
  hygrometerValue,
  SENSOR_KIND,
  SENSOR_PARAMS,
  type SensorProgram,
  type SensorValues,
} from "../sensors/program";
import faceFlux from "./face-flux.wgsl?raw";
import {
  bindGroupLayout,
  computePipeline,
  computeRecipe,
  pipelineLayout,
  STAGE,
  shaderModule,
} from "./pipelines";
import markerCode from "./sensor-marker.wgsl?raw";
import partsCode from "./sensor-parts.wgsl?raw";
import sensorsCode from "./sensors.wgsl?raw";

const shaderCode = `${faceFlux}\n${sensorsCode}`;

const entry = (binding: number, type: GPUBufferBindingType): GPUBindGroupLayoutEntry => ({
  binding,
  visibility: STAGE.COMPUTE,
  buffer: { type },
});
const SENSORS_LAYOUT: GPUBindGroupLayoutDescriptor = {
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
};
const PARTS_LAYOUT: GPUBindGroupLayoutDescriptor = {
  label: "sensor-parts",
  entries: [
    entry(0, "uniform"),
    ...[1, 2, 3, 4, 5, 6].map((b) => entry(b, "read-only-storage")),
    entry(7, "storage"),
  ],
};
const RECIPES = {
  sensors: computeRecipe("sensors", (device) => ({
    label: "sensors",
    layout: pipelineLayout(device, [SENSORS_LAYOUT]),
    compute: { module: shaderModule(device, "sensors.wgsl", shaderCode), entryPoint: "main" },
  })),
  parts: computeRecipe("sensor-parts", (device) => ({
    label: "sensor-parts",
    layout: pipelineLayout(device, [PARTS_LAYOUT]),
    compute: { module: shaderModule(device, "sensor-parts.wgsl", partsCode), entryPoint: "parts" },
  })),
  marker: computeRecipe("sensor-marker", (device) => ({
    label: "sensor-marker",
    layout: "auto",
    compute: { module: shaderModule(device, "sensor-marker.wgsl", markerCode), entryPoint: "marker" },
  })),
  humidity: computeRecipe("sensor-humidity", (device) => ({
    label: "sensor-humidity",
    layout: "auto",
    compute: { module: shaderModule(device, "sensor-marker.wgsl", markerCode), entryPoint: "humidity" },
  })),
};
/** Pipelines der Sensorauswertung (Task_68: Vorbau) */
export const SENSOR_PIPELINES = Object.values(RECIPES);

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
  /**
   * Enthalpiestrom der Wärmestromsensoren (Task_37): Volumenströme der Kopplung (erst u-, dann v-Flächen),
   * ρc_p des Fluids und Temperatur einströmenden Fluids (K; Zahl oder je Seite, Task_63). Fehlt: kein Enthalpiestrom.
   */
  advection?: { fl: GPUBuffer; cf: number; tin: Inflow };
  /** Radiosität je Flächenstück (Reihenfolge des Modells, mit dem das Programm übersetzt wurde) */
  radiosity?: GPUBuffer;
  /** Markierungsanteil je Zelle (Task_60, `GpuScalars`); Zellen ohne Fluid tragen `SCALAR_NO_FLUID` */
  marker?: GPUBuffer;
  /** Feuchte (Task_61): Skalar w = q − q_b (`GpuScalars`), q_b und Gesamtdruck in Pa – für Hygrometer */
  humidity?: { buffer: GPUBuffer; qb: number; pressure: number };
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
  /** Anteile gerechnet (Bit 0 Enthalpiestrom, Bit 1 Strahlung, Bit 2 Markierung, Bit 3 Feuchte) */
  readonly flags: number;
  /** Parameter des Programms (Messgröße der Hygrometer) */
  readonly params: Float64Array;
  /** Feuchte-Bezug (Task_61), null ohne Feuchte */
  readonly humidity: { qb: number; pressure: number } | null;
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
  private readonly partsPipeline: GPUComputePipeline;
  private readonly partsLayout: GPUBindGroupLayout;
  private readonly partsUniform: GPUBuffer;
  private parts: GPUBuffer | null = null;
  private radW: GPUBuffer | null = null;
  private partsGroup: { key: readonly GPUBuffer[]; bg: GPUBindGroup } | null = null;
  private readonly markerPipeline: GPUComputePipeline;
  private markerGroup: { marker: GPUBuffer; desc: GPUBuffer; parts: GPUBuffer; bg: GPUBindGroup } | null =
    null;
  private readonly humidityPipeline: GPUComputePipeline;
  private humidityGroup: { marker: GPUBuffer; desc: GPUBuffer; parts: GPUBuffer; bg: GPUBindGroup } | null =
    null;
  private destroyed = false;

  constructor(device: GPUDevice) {
    this.device = device;
    this.layout = bindGroupLayout(device, SENSORS_LAYOUT);
    this.zero = device.createBuffer({
      label: "sensors-zero-velocity",
      size: 16,
      usage: GPUBufferUsage.STORAGE,
    });
    this.pipeline = computePipeline(device, RECIPES.sensors);
    this.uniform = device.createBuffer({
      label: "sensors-params",
      size: 32,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    this.partsLayout = bindGroupLayout(device, PARTS_LAYOUT);
    this.partsPipeline = computePipeline(device, RECIPES.parts);
    this.markerPipeline = computePipeline(device, RECIPES.marker);
    this.humidityPipeline = computePipeline(device, RECIPES.humidity);
    this.partsUniform = device.createBuffer({
      label: "sensor-parts-params",
      size: 48,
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
      this.writeRadWeights(prog);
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
    this.parts?.destroy();
    this.parts = this.device.createBuffer({
      label: "sensor-parts-out",
      size: n * 8,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC,
    });
    this.device.queue.writeBuffer(this.desc, 0, this.descriptors(prog, n));
    this.writeRadWeights(prog);
    // Staging-Buffer passender Größe; belegte werden nach dem Lesen verworfen (gen veraltet)
    for (const s of this.ring) if (!s.busy) s.buf.destroy();
    this.ring = [];
    for (let r = 0; r < SENSOR_RING; r++) this.ring.push(this.createSlot(n));
    this.group = null;
  }

  /** Strahlungsgewichte (Paare Stück/Gewicht) in einen eigenen Buffer; ohne Gewichte ein Platzhalter. */
  private writeRadWeights(prog: SensorProgram): void {
    const r = prog.rad;
    const m = Math.max(1, r?.patch.length ?? 0);
    const data = new ArrayBuffer(m * 8);
    if (r) {
      const u = new Uint32Array(data);
      const f = new Float32Array(data);
      for (let e = 0; e < r.patch.length; e++) {
        u[2 * e] = r.patch[e] as number;
        f[2 * e + 1] = r.weight[e] as number;
      }
    }
    if (!this.radW || this.radW.size < data.byteLength) {
      this.radW?.destroy();
      this.radW = this.device.createBuffer({
        label: "sensor-parts-radw",
        size: data.byteLength,
        usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
      });
      this.partsGroup = null;
    }
    this.device.queue.writeBuffer(this.radW, 0, data);
  }

  private descriptors(prog: SensorProgram, n: number): ArrayBuffer {
    const data = new ArrayBuffer(n * DESC_BYTES);
    for (let k = 0; k < prog.count; k++) {
      // _pad0/_pad1 von sensors.wgsl tragen hier den Bereich der Strahlungsgewichte (sensor-parts.wgsl)
      new Uint32Array(data, k * DESC_BYTES, 4).set([
        prog.kinds[k] as number,
        prog.samples[k] as number,
        prog.rad?.start[k] ?? 0,
        prog.rad?.start[k + 1] ?? 0,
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
        size: n * 16,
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

  private markerBindGroup(marker: GPUBuffer, hum = false): GPUBindGroup {
    const g = hum ? this.humidityGroup : this.markerGroup;
    if (g && g.marker === marker && g.desc === this.desc && g.parts === this.parts) return g.bg;
    const bg = this.device.createBindGroup({
      layout: (hum ? this.humidityPipeline : this.markerPipeline).getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: this.uniform } },
        { binding: 1, resource: { buffer: this.desc as GPUBuffer } },
        { binding: 2, resource: { buffer: marker } },
        { binding: 3, resource: { buffer: this.parts as GPUBuffer } },
      ],
    });
    const entry = { marker, desc: this.desc as GPUBuffer, parts: this.parts as GPUBuffer, bg };
    if (hum) this.humidityGroup = entry;
    else this.markerGroup = entry;
    return bg;
  }

  private partsBindGroup(src: SensorSource): GPUBindGroup {
    const key = [
      this.desc as GPUBuffer,
      src.theta,
      src.lo,
      src.advection?.fl ?? this.zero,
      this.radW as GPUBuffer,
      src.radiosity ?? this.zero,
      this.parts as GPUBuffer,
    ];
    const g = this.partsGroup;
    if (g?.key.every((b, i) => b === key[i])) return g.bg;
    const bg = this.device.createBindGroup({
      layout: this.partsLayout,
      entries: [
        { binding: 0, resource: { buffer: this.partsUniform } },
        ...key.map((buffer, i) => ({ binding: i + 1, resource: { buffer } })),
      ],
    });
    this.partsGroup = { key, bg };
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
    // Anteile der Wärmestromsensoren (Task_37)
    const partFlags = (src.advection ? 1 : 0) | (src.radiosity && prog.rad ? 2 : 0);
    const marker = src.marker && prog.kinds.includes(SENSOR_KIND.markerMean) ? src.marker : null;
    const hum = src.humidity && prog.kinds.includes(SENSOR_KIND.hygrometer) ? src.humidity : null;
    const flags = partFlags | (marker ? 4 : 0) | (hum ? 8 : 0);
    if (partFlags !== 0) {
      const pu = new ArrayBuffer(48);
      new Uint32Array(pu, 0, 4).set([src.nx, src.ny, prog.count, flags]);
      new Float32Array(pu, 16, 4).set([src.dx, src.dy, src.advection?.cf ?? 0, 0]);
      new Float32Array(pu, 32, 4).set(sideArray(shiftInflow(src.advection?.tin ?? src.tRef, src.tRef)));
      this.device.queue.writeBuffer(this.partsUniform, 0, pu);
      const pp = encoder.beginComputePass({ label: "sensor-parts" });
      pp.setPipeline(this.partsPipeline);
      pp.setBindGroup(0, this.partsBindGroup(src));
      pp.dispatchWorkgroups(prog.count);
      pp.end();
    }
    // Markierungs-Mittel (Task_60): (Σ w·c, Σ w) in den Anteil-Puffer, nach den Wärmestrom-Anteilen
    if (marker) {
      const mp = encoder.beginComputePass({ label: "sensor-marker" });
      mp.setPipeline(this.markerPipeline);
      mp.setBindGroup(0, this.markerBindGroup(marker));
      mp.dispatchWorkgroups(prog.count);
      mp.end();
    }
    // Feuchte-Mittel der Hygrometer (Task_61): (Σ w·w_q, Σ w) in den Anteil-Puffer
    if (hum) {
      const hp = encoder.beginComputePass({ label: "sensor-humidity" });
      hp.setPipeline(this.humidityPipeline);
      hp.setBindGroup(0, this.markerBindGroup(hum.buffer, true));
      hp.dispatchWorkgroups(prog.count);
      hp.end();
    }
    if (flags !== 0)
      encoder.copyBufferToBuffer(this.parts as GPUBuffer, 0, s.buf, prog.count * 8, prog.count * 8);
    return {
      slot,
      gen: this.gen,
      count: prog.count,
      kinds: prog.kinds,
      tRef: src.tRef,
      flags,
      params: prog.params,
      humidity: hum ? { qb: hum.qb, pressure: hum.pressure } : null,
    };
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
    const raw = new Float32Array(s.buf.getMappedRange(0, t.count * 16).slice(0));
    s.buf.unmap();
    s.busy = false;
    if (t.gen !== this.gen || this.destroyed) {
      if (!ring.includes(s) || this.destroyed) s.buf.destroy();
      return null;
    }
    const out: SensorValues = new Float64Array(t.count);
    const aux = new Float64Array(t.count).fill(Number.NaN);
    out.aux = aux;
    const parts = new Float64Array(3 * t.count).fill(Number.NaN);
    out.parts = parts;
    for (let k = 0; k < t.count; k++) {
      const v = raw[2 * k] as number;
      const w = raw[2 * k + 1] as number;
      if (t.kinds[k] === SENSOR_KIND.anemometer) {
        out[k] = v;
        aux[k] = w - DIR_SHIFT;
        continue;
      }
      if (t.kinds[k] === SENSOR_KIND.volumeFlow) {
        // Q und Q⁺ in m²/s; Linien ganz außerhalb liefern 0 (die f64-Auswertung NaN)
        out[k] = v;
        aux[k] = w;
        continue;
      }
      if (t.kinds[k] === SENSOR_KIND.hygrometer) {
        const sc = raw[2 * t.count + 2 * k] as number;
        const sw = raw[2 * t.count + 2 * k + 1] as number;
        const h = t.humidity;
        out[k] =
          t.flags & 8 && h && sw > 0 && w > 0
            ? hygrometerValue(
                t.params[k * SENSOR_PARAMS + 4] as number,
                v + t.tRef,
                h.qb + sc / sw,
                h.pressure,
              )
            : Number.NaN;
        continue;
      }
      if (t.kinds[k] === SENSOR_KIND.markerMean) {
        const sc = raw[2 * t.count + 2 * k] as number;
        const sw = raw[2 * t.count + 2 * k + 1] as number;
        out[k] = t.flags & 4 && sw > 0 ? sc / sw : Number.NaN;
        continue;
      }
      if (t.kinds[k] === SENSOR_KIND.heatFlux && w > 0) {
        const adv = t.flags & 1 ? (raw[2 * t.count + 2 * k] as number) : 0;
        const rad = t.flags & 2 ? (raw[2 * t.count + 2 * k + 1] as number) : 0;
        parts.set([v, adv, rad], 3 * k);
        out[k] = t.flags !== 0 ? v + adv + rad : v;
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
    this.partsUniform.destroy();
    this.parts?.destroy();
    this.radW?.destroy();
    this.zero.destroy();
    this.desc?.destroy();
    this.out?.destroy();
    for (const s of this.ring) if (!s.busy) s.buf.destroy();
  }
}
