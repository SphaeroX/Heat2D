// Passive Skalare auf der GPU (Task_60): je Skalar Wert W, Stufe W1, Rate R0 (f32, Differenzform), gemeinsame
// Geometrie ε_eff und θ der Flächen aus der CPU-Geometrie der Strömung (`scalarGeometry`). Zwei Pässe je
// Teilschritt (Heun-Stufen) nach den Flächenflüssen der Konvektion. f64-Orakel: src/sim/ref/scalar.ts.

import { type Inflow, sideArray } from "../inflow";
import type { FlowGeometry, FlowProblem } from "../ref/flow";
import { scalarGeometry } from "../ref/scalar";
import type { StateRegion } from "./history";
import { computePipeline, computeRecipe, shaderModule } from "./pipelines";
import { markPhase } from "./profiler";
import shaderCode from "./scalar.wgsl?raw";
import massCode from "./scalar-mass.wgsl?raw";
import { StagingPool } from "./staging";

const WG2 = 16;
/** Platzhalter in Zellen ohne Fluid (scalar.wgsl SENT); Werte darunter gelten als „kein Fluid“. */
export const SCALAR_NO_FLUID = -1e30;

export interface GpuScalarSpec {
  /** Anfangsfeld je Zelle (Differenzform) */
  w: ArrayLike<number>;
  /** Diffusivität, m²/s */
  D: number;
  /**
   * Wert einströmenden Fluids: Zahl oder je Seite (Task_63). Neu geöffnete Zellen erhalten die Zahl, bei Werten je
   * Seite 0 (Umgebungszustand).
   */
  win: Inflow;
  /** Auftriebsanteil r (Task_61): Auftrieb mit T + r·w (Feuchte: β_q/β); nur der erste Skalar mit r ≠ 0 wirkt */
  buoyancy?: number;
}

interface Field {
  spec: { D: number; win: Inflow };
  w: GPUBuffer;
  w1: GPUBuffer;
  r0: GPUBuffer;
  prm: [GPUBuffer, GPUBuffer];
  /** je Heun-Stufe: (Gruppe 0, Gruppe 1) */
  pairs: [GPUBindGroup, GPUBindGroup][];
  /** Sanieren: (Gruppe 0, Gruppe 1 der Stufe 1) */
  fix: [GPUBindGroup, GPUBindGroup];
}

// Pipelines als Rezepte (Task_68: Vorbau mit create…PipelineAsync, danach aus der Ablage)
const RECIPES = {
  stage: computeRecipe("scalar-stage", (device) => ({
    label: "scalar-stage",
    layout: "auto",
    compute: { module: shaderModule(device, "scalar.wgsl", shaderCode), entryPoint: "stage" },
  })),
  sanitize: computeRecipe("scalar-sanitize", (device) => ({
    label: "scalar-sanitize",
    layout: "auto",
    compute: { module: shaderModule(device, "scalar.wgsl", shaderCode), entryPoint: "sanitize" },
  })),
  mass: computeRecipe("scalar-mass", (device) => ({
    label: "scalar-mass",
    layout: "auto",
    compute: { module: shaderModule(device, "scalar-mass.wgsl", massCode) },
  })),
};
/** Pipelines der passiven Skalare (Task_68: Vorbau) */
export const SCALAR_PIPELINES = Object.values(RECIPES);

export class GpuScalars {
  private readonly device: GPUDevice;
  private readonly pipe: GPUComputePipeline;
  private readonly fixPipe: GPUComputePipeline;
  /** Sanieren vor dem nächsten Teilschritt (nach Geometrie- oder Wertewechsel) */
  private fixPending = false;
  private readonly nx: number;
  private readonly ny: number;
  private readonly dx: number;
  private readonly dy: number;
  private readonly eps: GPUBuffer;
  private readonly theta: GPUBuffer;
  private readonly fl: GPUBuffer;
  private readonly clock: GPUBuffer;
  private fields: Field[] = [];
  /** ε_eff der aktuellen Geometrie (CPU-Kopie, für Mengen) */
  private epsCpu: Float64Array;
  /** Mengen-Reduktion auf der GPU (Task_66), bei Bedarf angelegt */
  private massRes: {
    pipe: GPUComputePipeline;
    prm: GPUBuffer;
    out: GPUBuffer;
    groups: number;
    binds: Map<GPUBuffer, GPUBindGroup>;
    pool: StagingPool;
  } | null = null;

  constructor(
    device: GPUDevice,
    grid: { nx: number; ny: number; dx: number; dy: number },
    faceFlux: GPUBuffer,
    clock: GPUBuffer,
  ) {
    this.device = device;
    ({ nx: this.nx, ny: this.ny, dx: this.dx, dy: this.dy } = grid);
    const n = this.nx * this.ny;
    const st = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST;
    this.eps = device.createBuffer({ label: "scalar-eps", size: n * 4, usage: st });
    this.theta = device.createBuffer({
      label: "scalar-theta",
      size: ((this.nx + 1) * this.ny + this.nx * (this.ny + 1)) * 4,
      usage: st,
    });
    this.epsCpu = new Float64Array(n);
    this.fl = faceFlux;
    this.clock = clock;
    this.pipe = computePipeline(device, RECIPES.stage);
    this.fixPipe = computePipeline(device, RECIPES.sanitize);
  }

  get count(): number {
    return this.fields.length;
  }

  /** ε_eff und θ aus der Geometrie der Strömung (nach jedem Neuaufbau der Strömung aufrufen). */
  setGeometry(pr: FlowProblem, geo: FlowGeometry): void {
    const sg = scalarGeometry(pr, geo);
    this.epsCpu = sg.eps;
    this.device.queue.writeBuffer(this.eps, 0, Float32Array.from(sg.eps));
    const th = new Float32Array(sg.tu.length + sg.tv.length);
    th.set(Float32Array.from(sg.tu), 0);
    th.set(Float32Array.from(sg.tv), sg.tu.length);
    this.device.queue.writeBuffer(this.theta, 0, th);
    this.fixPending = true;
  }

  /** Skalare neu anlegen (alte freigeben). */
  setFields(specs: readonly GpuScalarSpec[]): void {
    this.releaseFields();
    const n = this.nx * this.ny;
    const st = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC;
    for (const [k, s] of specs.entries()) {
      const mk = (label: string) =>
        this.device.createBuffer({ label: `scalar-${k}-${label}`, size: n * 4, usage: st });
      const ub = (label: string) =>
        this.device.createBuffer({
          label: `scalar-${k}-${label}`,
          size: 48,
          usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
        });
      const w = mk("w");
      const w1 = mk("w1");
      const r0 = mk("r0");
      const prm: [GPUBuffer, GPUBuffer] = [ub("prm1"), ub("prm2")];
      const g0 = this.device.createBindGroup({
        layout: this.pipe.getBindGroupLayout(0),
        entries: [this.fl, this.eps, this.theta, w, w1, r0, this.clock].map((b, binding) => ({
          binding,
          resource: { buffer: b },
        })),
      });
      const g1 = prm.map((b) =>
        this.device.createBindGroup({
          layout: this.pipe.getBindGroupLayout(1),
          entries: [{ binding: 0, resource: { buffer: b } }],
        }),
      );
      const f: Field = {
        spec: { D: s.D, win: s.win },
        w,
        w1,
        r0,
        prm,
        pairs: g1.map((g) => [g0, g] as [GPUBindGroup, GPUBindGroup]),
        fix: [
          this.device.createBindGroup({
            layout: this.fixPipe.getBindGroupLayout(0),
            entries: [
              { binding: 1, resource: { buffer: this.eps } },
              { binding: 3, resource: { buffer: w } },
            ],
          }),
          this.device.createBindGroup({
            layout: this.fixPipe.getBindGroupLayout(1),
            entries: [{ binding: 0, resource: { buffer: prm[0] } }],
          }),
        ],
      };
      this.fields.push(f);
      this.writeParams(f);
      this.setValues(k, s.w);
    }
  }

  private writeParams(f: Field): void {
    for (const stage of [1, 2] as const) {
      const buf = new ArrayBuffer(48);
      const u = new Uint32Array(buf);
      const fl = new Float32Array(buf);
      u[0] = this.nx;
      u[1] = this.ny;
      u[2] = stage === 1 ? 1 : 0;
      fl[4] = this.dx;
      fl[5] = this.dy;
      fl[6] = f.spec.D;
      fl[7] = typeof f.spec.win === "number" ? f.spec.win : 0;
      fl.set(sideArray(f.spec.win), 8);
      this.device.queue.writeBuffer(f.prm[stage - 1] as GPUBuffer, 0, buf);
    }
  }

  /** Einströmwert des Skalars k ändern, ohne das Feld anzufassen (Task_63). */
  setInflow(k: number, win: Inflow): void {
    const f = this.fields[k];
    if (!f) throw new Error(`kein Skalar ${k}`);
    f.spec = { ...f.spec, win };
    this.writeParams(f);
  }

  /** Feld k setzen (Differenzform). */
  setValues(k: number, w: ArrayLike<number>): void {
    const f = this.fields[k];
    if (!f) throw new Error(`kein Skalar ${k}`);
    this.device.queue.writeBuffer(f.w, 0, Float32Array.from(w));
    this.fixPending = true;
  }

  /** Zustandspuffer für den Verlauf (Task_26): die Werte aller Skalare. */
  stateRegions(): StateRegion[] {
    return this.fields.map((f) => ({ buffer: f.w, offset: 0, size: this.nx * this.ny * 4 }));
  }

  /** Puffer des Werts von Skalar k (für Ansicht, Sensoren, Verlauf). */
  buffer(k: number): GPUBuffer | null {
    return this.fields[k]?.w ?? null;
  }

  /** Beide Heun-Stufen aller Skalare (nach den Flächenflüssen des Teilschritts). */
  encode(pass: GPUComputePassEncoder): void {
    if (this.fields.length === 0) return;
    const cx = Math.ceil(this.nx / WG2);
    const cy = Math.ceil(this.ny / WG2);
    markPhase(pass, "skalare");
    if (this.fixPending) {
      this.encodeSanitize(pass);
      this.fixPending = false;
    }
    pass.setPipeline(this.pipe);
    for (const f of this.fields) {
      for (const [g0, g1] of f.pairs) {
        pass.setBindGroup(0, g0);
        pass.setBindGroup(1, g1);
        pass.dispatchWorkgroups(cx, cy);
      }
    }
  }

  /** Platzhalter setzen bzw. neu geöffnete Zellen füllen (sonst vor dem nächsten Teilschritt automatisch). */
  encodeSanitize(pass: GPUComputePassEncoder): void {
    pass.setPipeline(this.fixPipe);
    for (const f of this.fields) {
      pass.setBindGroup(0, f.fix[0]);
      pass.setBindGroup(1, f.fix[1]);
      pass.dispatchWorkgroups(Math.ceil(this.nx / WG2), Math.ceil(this.ny / WG2));
    }
  }

  /** Feld k zurücklesen (f64-Kopie; Zellen ohne Fluid ≤ SCALAR_NO_FLUID). */
  async read(k: number): Promise<Float64Array> {
    const f = this.fields[k];
    if (!f) throw new Error(`kein Skalar ${k}`);
    const n = this.nx * this.ny;
    const staging = this.device.createBuffer({
      size: n * 4,
      usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
    });
    const enc = this.device.createCommandEncoder();
    enc.copyBufferToBuffer(f.w, 0, staging, 0, n * 4);
    this.device.queue.submit([enc.finish()]);
    await staging.mapAsync(GPUMapMode.READ);
    const out = Float64Array.from(new Float32Array(staging.getMappedRange()));
    staging.unmap();
    staging.destroy();
    return out;
  }

  /**
   * Menge Σ ε_eff·V·(w + offset) je Meter Tiefe von Skalar k ohne Lesen des Felds (Task_66, Wasserbilanz):
   * Teilsummen Σ ε·w je 512 Zellen in f32 auf der GPU, Endsumme in f64 auf der CPU, offset·V·Σε in f64. Liest
   * nur ⌈n/512⌉ Werte über einen festen Staging-Ring.
   */
  async massGpu(k: number, offset = 0): Promise<number> {
    const f = this.fields[k];
    if (!f) throw new Error(`kein Skalar ${k}`);
    const n = this.nx * this.ny;
    let r = this.massRes;
    if (!r) {
      const groups = Math.ceil(n / 512);
      const prm = this.device.createBuffer({
        label: "scalar-mass-prm",
        size: 16,
        usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
      });
      this.device.queue.writeBuffer(prm, 0, new Uint32Array([n, 0, 0, 0]));
      r = {
        pipe: computePipeline(this.device, RECIPES.mass),
        prm,
        out: this.device.createBuffer({
          label: "scalar-mass-partials",
          size: Math.max(16, groups * 4),
          usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC,
        }),
        groups,
        binds: new Map(),
        pool: new StagingPool(this.device, "scalar-mass"),
      };
      this.massRes = r;
    }
    let bg = r.binds.get(f.w);
    if (!bg) {
      bg = this.device.createBindGroup({
        layout: r.pipe.getBindGroupLayout(0),
        entries: [r.prm, this.eps, f.w, r.out].map((b, binding) => ({ binding, resource: { buffer: b } })),
      });
      r.binds.set(f.w, bg);
    }
    const bytes = r.groups * 4;
    const st = r.pool.acquire(bytes);
    const enc = this.device.createCommandEncoder({ label: "scalar-mass" });
    const pass = enc.beginComputePass({ label: "scalar-mass" });
    pass.setPipeline(r.pipe);
    pass.setBindGroup(0, bg);
    pass.dispatchWorkgroups(r.groups);
    pass.end();
    enc.copyBufferToBuffer(r.out, 0, st, 0, bytes);
    this.device.queue.submit([enc.finish()]);
    const eps = this.epsCpu;
    const vol = this.dx * this.dy;
    let sum = 0;
    try {
      await st.mapAsync(GPUMapMode.READ, 0, bytes);
      const part = new Float32Array(st.getMappedRange(0, bytes));
      for (let g = 0; g < part.length; g++) sum += part[g] as number;
      st.unmap();
    } finally {
      r.pool.release(st);
    }
    let se = 0;
    if (offset !== 0) for (let p = 0; p < eps.length; p++) if ((eps[p] as number) > 0) se += eps[p] as number;
    return vol * sum + offset * vol * se;
  }

  /** Menge Σ ε_eff·V·w je Meter Tiefe aus einem gelesenen Feld. */
  mass(w: ArrayLike<number>): number {
    const vol = this.dx * this.dy;
    let m = 0;
    for (let p = 0; p < this.epsCpu.length; p++) {
      const e = this.epsCpu[p] as number;
      if (e > 0) m += e * vol * (w[p] as number);
    }
    return m;
  }

  private releaseFields(): void {
    this.massRes?.binds.clear();
    for (const f of this.fields) for (const b of [f.w, f.w1, f.r0, ...f.prm]) b.destroy();
    this.fields = [];
  }

  destroy(): void {
    this.releaseFields();
    if (this.massRes) {
      this.massRes.prm.destroy();
      this.massRes.out.destroy();
      this.massRes.pool.destroy();
      this.massRes = null;
    }
    this.eps.destroy();
    this.theta.destroy();
  }
}
