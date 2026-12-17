// GPU-Strömungslöser (Task_13, f32): MAC-Gitter, Heun-Stufen, inkrementelle Projektion mit dem generischen
// Mehrgitter-PCG (Task_11), Zeitschritt aus einer CFL-Reduktion auf der GPU (kein Readback je Teilschritt),
// NaN-Sperre über das ganze Feld. Schema: docs/research/Task_13-stroemung-projektion.md, Abschnitt 3;
// f64-Orakel und Geometrie-Vorbereitung: src/sim/ref/flow.ts (`buildFlowGeometry`).

import type { FieldSource } from "../../render/field-renderer";
import { buildFlowGeometry, type FlowGeometry, type FlowProblem, VISCOUS_DT_FACTOR } from "../ref/flow";
import shaderCode from "./flow.wgsl?raw";
import type { StateRegion } from "./history";
import { GpuMultigrid, type MgStats } from "./multigrid";
import { computePipeline, computeRecipe, shaderModule } from "./pipelines";
import { beginComputePass, type GpuProfiler, markPhase } from "./profiler";
import { StagingPool } from "./staging";

const WG2 = 16;
const WG1 = 256;
const PER_GROUP = 2 * WG1;
const NODE_FLOATS = 12;
const CLOCK_FLOATS = 8;
/** Plätze in CLK (siehe flow.wgsl) */
const C = { dt: 0, thi: 1, tlo: 2, rate: 3, status: 4, steps: 5, fmax: 7 } as const;
const C_PART = 16;

/** Druckzuwachs-Toleranz (Energienorm, relativ) und Iterationsbudget je Teilschritt. */
export interface PressureSolverConfig {
  tol: number;
  iterations: number;
}
export const DEFAULT_PRESSURE: PressureSolverConfig = { tol: 1e-4, iterations: 10 };
/** Gauß-Seidel-Durchläufe je Seite des V-Zyklus im Druckmehrgitter */
export const PRESSURE_SWEEPS = 2;

export interface FlowSolverOptions {
  /** Glättungsdurchläufe des Druckmehrgitters (Standard PRESSURE_SWEEPS) */
  sweeps?: number;
}

/** Zeitschrittsteuerung: CFL-Zahl, Obergrenze, oder fester Schritt (Tests). */
export interface FlowTimeControl {
  cfl: number;
  dtMax?: number;
  /** fester Zeitschritt, s (überschreibt CFL; die NaN-Sperre bleibt aktiv) */
  dtFixed?: number;
}

export interface FlowClock {
  /** simulierte Strömungszeit, s */
  time: number;
  /** letzter Teilschritt, s */
  dt: number;
  /** größtes |u|/Δx + |v|/Δy beim letzten Teilschritt, 1/s */
  maxRate: number;
  steps: number;
  /** NaN/Inf im Feld erkannt: Simulation angehalten */
  failed: boolean;
  /** größter Betrag des zuletzt berechneten Darstellungsfelds (|u| in m/s bzw. |ω| in 1/s), 0 ohne */
  fieldMax: number;
}

/** Darstellungsfeld der Strömung (Task_13/15) */
export type FlowDisplayField = "speed" | "vorticity";

type Pipe =
  | "cfl_partial"
  | "cfl_final"
  | "clock"
  | "stage1"
  | "stage2"
  | "apply_bc"
  | "divergence"
  | "correct"
  | "sum_x"
  | "mean_final"
  | "sub_b"
  | "speed"
  | "vorticity"
  | "fmax_partial"
  | "fmax_final";

/** Benutzte Bindungen je Einstiegspunkt (auto-Layout, flow.wgsl) */
const USES: Record<Pipe, number[]> = {
  cfl_partial: [0, 1, 5, 6, 7],
  cfl_final: [7],
  clock: [7],
  stage1: [0, 1, 2, 3, 4, 5, 6, 7],
  stage2: [0, 1, 2, 3, 4, 5, 6, 7],
  apply_bc: [0, 1, 5, 6],
  divergence: [0, 1, 4, 5, 6, 7, 8, 10],
  correct: [0, 1, 4, 5, 6, 7, 8, 10],
  sum_x: [7, 8, 10],
  mean_final: [7],
  sub_b: [7, 8, 10],
  speed: [0, 1, 9],
  vorticity: [0, 1, 9],
  fmax_partial: [7, 9],
  fmax_final: [7],
};

function packNodes(
  count: number,
  theta: Float64Array,
  kind: Uint8Array,
  fix: Float64Array,
  c: Float64Array,
  e: Float64Array,
) {
  const d = new Float32Array(count * NODE_FLOATS);
  for (let k = 0; k < count; k++) {
    const o = k * NODE_FLOATS;
    for (let s = 0; s < 4; s++) {
      d[o + s] = c[4 * k + s] as number;
      d[o + 4 + s] = e[4 * k + s] as number;
    }
    d[o + 8] = theta[k] as number;
    d[o + 9] = kind[k] as number;
    d[o + 10] = fix[k] as number;
  }
  return d;
}

// Pipelines als Rezepte (Task_68: Vorbau mit create…PipelineAsync, danach aus der Ablage)
const RECIPES = Object.fromEntries(
  (Object.keys(USES) as Pipe[]).map((name) => [
    name,
    computeRecipe(`flow-${name}`, (device) => ({
      label: `flow-${name}`,
      layout: "auto",
      compute: { module: shaderModule(device, "flow.wgsl", shaderCode), entryPoint: name },
    })),
  ]),
) as Record<Pipe, ReturnType<typeof computeRecipe>>;
/** Pipelines des Strömungslösers ohne Mehrgitter (Task_68: Vorbau) */
export const FLOW_PIPELINES = Object.values(RECIPES);

export class GpuFlowSolver {
  readonly nx: number;
  readonly ny: number;
  private readonly device: GPUDevice;
  private _problem: FlowProblem;
  private _geo: FlowGeometry;
  private readonly mg: GpuMultigrid;
  /** Aktivität der Druckzellen (s0 bzw. −1) für den Mittelwertabzug (Task_70) */
  private readonly act: GPUBuffer;
  private readonly bufs: GPUBuffer[] = [];
  private readonly u: GPUBuffer;
  private readonly v: GPUBuffer;
  private readonly p: GPUBuffer;
  private readonly gu: GPUBuffer;
  private readonly gv: GPUBuffer;
  private readonly clk: GPUBuffer;
  private readonly spd: GPUBuffer;
  private readonly prm: GPUBuffer;
  private readonly pipes: Record<Pipe, GPUComputePipeline>;
  private readonly groups: Record<Pipe, [GPUBindGroup, GPUBindGroup]>;
  private readonly nGroups: number;
  private time: FlowTimeControl = { cfl: 0.5 };
  private tEnd = Number.POSITIVE_INFINITY;
  private pressure: PressureSolverConfig = { ...DEFAULT_PRESSURE };
  private rebuildPending = true;
  /** fester Ring der Staging-Puffer für Rücklesungen (Task_66) */
  private readonly staging: StagingPool;
  /** Feld des Geschwindigkeitsbetrags (Zellmitten, m/s) für den Renderer; nach `encodeSpeed` aktuell */
  readonly speedSource: FieldSource;
  /** Profiler (Task_64): null = aus (heutige Kodierung), sonst Pässe je Phase mit Zeitstempeln */
  profiler: GpuProfiler | null = null;

  private constructor(device: GPUDevice, problem: FlowProblem, opts: FlowSolverOptions) {
    this.device = device;
    const { nx, ny } = problem.grid;
    this.nx = nx;
    this.ny = ny;
    this._problem = problem;
    this._geo = buildFlowGeometry(problem);
    this.staging = new StagingPool(device, "flow-read");
    const n = nx * ny;
    const nU = (nx + 1) * ny;
    const nV = nx * (ny + 1);
    const m = 2 * nx + 2 * ny;
    this.nGroups = Math.ceil(n / PER_GROUP);
    const st = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST;
    const mk = (label: string, bytes: number, usage = st) => {
      const b = device.createBuffer({ label, size: Math.max(16, bytes), usage });
      this.bufs.push(b);
      return b;
    };
    this.u = mk("flow-u", nU * 4);
    this.v = mk("flow-v", nV * 4);
    const u1 = mk("flow-u1", nU * 4);
    const v1 = mk("flow-v1", nV * 4);
    this.p = mk("flow-p", (n + 3 * m) * 4);
    this.gu = mk("flow-gu", nU * NODE_FLOATS * 4);
    this.gv = mk("flow-gv", nV * NODE_FLOATS * 4);
    this.clk = mk("flow-clock", (C_PART + this.nGroups + 4) * 4);
    this.spd = mk("flow-speed", n * 4);
    this.act = mk("flow-active", n * 4);
    this.prm = mk("flow-params", 80, GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST);
    this.mg = new GpuMultigrid(device, nx, ny, { sweeps: opts.sweeps ?? PRESSURE_SWEEPS });
    const resources: Record<number, GPUBuffer> = {
      0: this.u,
      1: this.v,
      2: u1,
      3: v1,
      4: this.p,
      5: this.gu,
      6: this.gv,
      7: this.clk,
      8: this.mg.vBuffer,
      9: this.spd,
      10: this.act,
    };
    const names = Object.keys(USES) as Pipe[];
    this.pipes = {} as Record<Pipe, GPUComputePipeline>;
    this.groups = {} as Record<Pipe, [GPUBindGroup, GPUBindGroup]>;
    for (const name of names) {
      const pipe = computePipeline(device, RECIPES[name]);
      this.pipes[name] = pipe;
      this.groups[name] = [
        device.createBindGroup({
          layout: pipe.getBindGroupLayout(0),
          entries: USES[name].map((binding) => ({
            binding,
            resource: { buffer: resources[binding] as GPUBuffer },
          })),
        }),
        device.createBindGroup({
          layout: pipe.getBindGroupLayout(1),
          entries: [{ binding: 0, resource: { buffer: this.prm } }],
        }),
      ];
    }
    this.speedSource = { nx, ny, buffers: [this.spd, this.spd], currentIndex: 0 };
    this.uploadGeometry();
    this.writeParams();
    this.mg.setParams(0, 0, this.pressure.tol);
    const enc = device.createCommandEncoder({ label: "flow-init" });
    for (const b of [this.u, this.v, u1, v1, this.p, this.clk, this.spd]) enc.clearBuffer(b);
    device.queue.submit([enc.finish()]);
    this.applyBoundaryValues();
  }

  static create(device: GPUDevice, problem: FlowProblem, opts: FlowSolverOptions = {}): GpuFlowSolver {
    return new GpuFlowSolver(device, problem, opts);
  }

  get problem(): FlowProblem {
    return this._problem;
  }

  /** Geometrie (f64-Vorbereitung, identisch zur Referenz). */
  get geometry(): FlowGeometry {
    return this._geo;
  }

  private uploadGeometry(): void {
    const g = this._geo;
    const q = this.device.queue;
    q.writeBuffer(this.gu, 0, packNodes(g.tu.length, g.tu, g.uKind, g.uFix, g.guC, g.guE));
    q.writeBuffer(this.gv, 0, packNodes(g.tv.length, g.tv, g.vKind, g.vFix, g.gvC, g.gvE));
    const L = g.level;
    const n = this.nx * this.ny;
    const ops = new Float32Array(4 * n);
    for (let p = 0; p < n; p++) {
      if (L.active[p]) ops.set([0, L.s0[p] as number, L.wx[p] as number, L.wy[p] as number], 4 * p);
      else ops.set([0, -1, 0, 0], 4 * p);
    }
    q.writeBuffer(this.mg.opsBuffer, 0, ops);
    const act = new Float32Array(n);
    for (let p = 0; p < n; p++) act[p] = ops[4 * p + 1] as number;
    q.writeBuffer(this.act, 0, act);
    this.rebuildPending = true;
  }

  private writeParams(): void {
    const { dx, dy } = this._problem.grid;
    const nu = this._problem.mu / this._problem.rho;
    const h = Math.min(dx, dy);
    const dtv = nu > 0 ? (VISCOUS_DT_FACTOR * h * h) / nu : 3e38;
    const g = this._geo;
    const outlets =
      (g.outlet.west ? 1 : 0) | (g.outlet.east ? 2 : 0) | (g.outlet.south ? 4 : 0) | (g.outlet.north ? 8 : 0);
    let nActive = 0;
    for (let p = 0; p < g.level.active.length; p++) nActive += g.level.active[p] as number;
    const buf = new ArrayBuffer(80);
    const u32 = new Uint32Array(buf);
    const f32 = new Float32Array(buf);
    u32[0] = this.nx;
    u32[1] = this.ny;
    u32[2] = g.singular ? 1 : 0;
    u32[3] = outlets;
    f32[4] = dx;
    f32[5] = dy;
    f32[6] = this._problem.rho;
    f32[7] = nu;
    f32[8] = this.time.cfl;
    f32[9] = Math.min(dtv, 3e38);
    f32[10] = Math.min(this.time.dtMax ?? 3e38, 3e38);
    f32[11] = this.time.dtFixed ?? 0;
    f32[12] = 1;
    u32[13] = this.nGroups;
    u32[14] = nActive;
    u32[15] = this.mg.seg.B;
    const tEnd = Number.isFinite(this.tEnd) ? this.tEnd : 3e38;
    const hi = Math.fround(tEnd);
    f32[16] = hi;
    f32[17] = Number.isFinite(this.tEnd) ? tEnd - hi : 0;
    this.device.queue.writeBuffer(this.prm, 0, buf);
  }

  /** Neue Geometrie bzw. neue Randbedingungen (gleiches Gitter); u, v, p bleiben, Randwerte werden gesetzt. */
  setProblem(problem: FlowProblem): void {
    if (problem.grid.nx !== this.nx || problem.grid.ny !== this.ny)
      throw new Error("Gitter geändert: neuen Löser erzeugen");
    this._problem = problem;
    this._geo = buildFlowGeometry(problem);
    this.uploadGeometry();
    this.writeParams();
    this.applyBoundaryValues();
  }

  /**
   * Zeitgrenze des Planers (Task_18) in der Zeit dieser Uhr: der letzte Teilschritt endet genau dort, danach
   * ist Δt = 0 (Feld und Uhr stehen); ∞ = keine Grenze.
   */
  setTimeLimit(t: number): void {
    const v = Number.isNaN(t) ? Number.POSITIVE_INFINITY : t;
    if (v === this.tEnd) return;
    this.tEnd = v;
    this.writeParams();
  }

  setTimeControl(t: FlowTimeControl): void {
    this.time = { ...t };
    this.writeParams();
  }

  get timeControl(): FlowTimeControl {
    return { ...this.time };
  }

  setPressureSolver(c: PressureSolverConfig): void {
    this.pressure = { ...c };
    this.mg.setParams(0, 0, c.tol);
  }

  private disp(pass: GPUComputePassEncoder, name: Pipe, gx: number, gy = 1): void {
    const [g0, g1] = this.groups[name];
    pass.setPipeline(this.pipes[name]);
    pass.setBindGroup(0, g0);
    pass.setBindGroup(1, g1);
    pass.dispatchWorkgroups(gx, gy);
  }

  private applyBoundaryValues(): void {
    const enc = this.device.createCommandEncoder({ label: "flow-bc" });
    const pass = enc.beginComputePass();
    this.disp(pass, "apply_bc", Math.ceil((this.nx + 1) / WG2), Math.ceil((this.ny + 1) / WG2));
    pass.end();
    this.device.queue.submit([enc.finish()]);
  }

  /** Zustand setzen (Tests, Laden): u, v (und p) in den Indizes von ref/flow.ts; Uhr auf 0. */
  setState(u: ArrayLike<number>, v: ArrayLike<number>, p?: ArrayLike<number>): void {
    const q = this.device.queue;
    q.writeBuffer(this.u, 0, Float32Array.from(u));
    q.writeBuffer(this.v, 0, Float32Array.from(v));
    const enc = this.device.createCommandEncoder({ label: "flow-state" });
    enc.clearBuffer(this.p);
    enc.clearBuffer(this.clk);
    q.submit([enc.finish()]);
    if (p) q.writeBuffer(this.p, 0, Float32Array.from(p));
    this.applyBoundaryValues();
  }

  /** Ruhezustand (u = v = p = 0, Randwerte gesetzt), Uhr und Sperre zurück. */
  reset(): void {
    const enc = this.device.createCommandEncoder({ label: "flow-reset" });
    for (const b of [this.u, this.v, this.p, this.clk]) enc.clearBuffer(b);
    this.device.queue.submit([enc.finish()]);
    this.applyBoundaryValues();
  }

  /** `n` Teilschritte in einem Compute-Pass (Δt je Teilschritt auf der GPU). */
  encodeSteps(encoder: GPUCommandEncoder, n: number): void {
    if (n <= 0 && !this.rebuildPending) return;
    const pass = beginComputePass(encoder, "flow-steps", this.profiler);
    this.encodeRebuildIfPending(pass);
    for (let s = 0; s < n; s++) this.encodeSubstep(pass);
    pass.end();
  }

  /** Grobe Druckebenen neu aufbauen, falls die Geometrie sich geändert hat (vor dem ersten Teilschritt). */
  encodeRebuildIfPending(pass: GPUComputePassEncoder): void {
    if (this.rebuildPending) {
      this.mg.encodeRebuild(pass);
      this.rebuildPending = false;
    }
  }

  /**
   * Ein Teilschritt in einen offenen Pass. `beforeDt` läuft vor der Δt-Bestimmung (Task_17: Auftrieb in die
   * Knoten, die CFL-Reduktion berücksichtigt die Beschleunigung), `afterDt` danach und vor den Stufen
   * (Task_14: Ventilatoren).
   */
  encodeSubstep(
    pass: GPUComputePassEncoder,
    afterDt?: (pass: GPUComputePassEncoder) => void,
    beforeDt?: (pass: GPUComputePassEncoder) => void,
  ): void {
    const gx2 = Math.ceil((this.nx + 1) / WG2);
    const gy2 = Math.ceil((this.ny + 1) / WG2);
    const n1 = Math.ceil((this.nx * this.ny) / WG1);
    const singular = this._geo.singular;
    beforeDt?.(pass);
    markPhase(pass, "dt");
    this.disp(pass, "cfl_partial", this.nGroups);
    this.disp(pass, "cfl_final", 1);
    afterDt?.(pass);
    markPhase(pass, "stufen");
    this.disp(pass, "stage1", gx2, gy2);
    this.disp(pass, "stage2", gx2, gy2);
    markPhase(pass, "divergenz");
    // b samt Teilsummen über aktive Zellen (singulär) in einem Dispatch, 512 Zellen je Workgroup (Task_70)
    this.disp(pass, "divergence", this.nGroups);
    if (singular) {
      this.disp(pass, "mean_final", 1);
      this.disp(pass, "sub_b", n1);
    }
    this.mg.encodeSolve(pass, 0, this.pressure.iterations);
    markPhase(pass, "korrektur");
    if (singular) {
      this.disp(pass, "sum_x", this.nGroups);
      this.disp(pass, "mean_final", 1);
      // φ − φ̄ rechnet `correct` selbst (Task_70)
    }
    this.disp(pass, "correct", gx2, gy2);
    this.disp(pass, "clock", 1);
  }

  /** Puffer für die Kopplung (Task_14): Geschwindigkeiten, Knotendaten (mit Kraftfeld) und Uhr. */
  get buffers(): { u: GPUBuffer; v: GPUBuffer; gu: GPUBuffer; gv: GPUBuffer; clock: GPUBuffer } {
    return { u: this.u, v: this.v, gu: this.gu, gv: this.gv, clock: this.clk };
  }

  /** Geschwindigkeitsbetrag in den Zellmitten berechnen (für `speedSource`). */
  encodeSpeed(encoder: GPUCommandEncoder): void {
    this.encodeField(encoder, "speed");
  }

  /**
   * Darstellungsfeld in die Zellmitten (`speedSource`): |u| (m/s) oder Wirbelstärke ω (1/s), samt
   * Betragsmaximum in der Uhr (`FlowClock.fieldMax`, Task_15).
   */
  encodeField(encoder: GPUCommandEncoder, field: FlowDisplayField): void {
    const pass = encoder.beginComputePass({ label: `flow-${field}` });
    this.disp(pass, field, Math.ceil(this.nx / WG2), Math.ceil(this.ny / WG2));
    this.disp(pass, "fmax_partial", this.nGroups);
    this.disp(pass, "fmax_final", 1);
    pass.end();
  }

  step(n: number): void {
    const enc = this.device.createCommandEncoder({ label: "flow-step" });
    this.encodeSteps(enc, n);
    this.device.queue.submit([enc.finish()]);
  }

  /** Verlauf (Task_26): Zustandspuffer – u, v, Druck samt Randdruck, Uhr (Plätze 0–7) */
  stateRegions(): StateRegion[] {
    const { nx, ny } = this;
    const n = nx * ny;
    const m = 2 * nx + 2 * ny;
    return [
      { buffer: this.u, offset: 0, size: (nx + 1) * ny * 4 },
      { buffer: this.v, offset: 0, size: nx * (ny + 1) * 4 },
      { buffer: this.p, offset: 0, size: (n + 3 * m) * 4 },
      { buffer: this.clk, offset: 0, size: CLOCK_FLOATS * 4 },
    ];
  }

  stateBytes(): number {
    return this.stateRegions().reduce((s, r) => s + r.size, 0);
  }

  /** Kopiert die Uhr (8 Floats) nach `dst` ab `offset` (Bildschleife, Readback-Ring). */
  copyClock(encoder: GPUCommandEncoder, dst: GPUBuffer, offset: number): void {
    encoder.copyBufferToBuffer(this.clk, 0, dst, offset, CLOCK_FLOATS * 4);
  }

  static parseClock(d: Float32Array, o = 0): FlowClock {
    return {
      time: (d[o + C.thi] as number) + (d[o + C.tlo] as number),
      dt: d[o + C.dt] as number,
      maxRate: d[o + C.rate] as number,
      steps: d[o + C.steps] as number,
      failed: (d[o + C.status] as number) !== 0,
      fieldMax: d[o + C.fmax] as number,
    };
  }

  private read(src: GPUBuffer, floats: number, offset = 0): Promise<Float32Array> {
    return this.staging.read(
      [{ src, offset: offset * 4, bytes: floats * 4 }],
      (d) => new Float32Array(d.slice(0, floats * 4)),
    );
  }

  async readClock(): Promise<FlowClock> {
    return GpuFlowSolver.parseClock(await this.read(this.clk, CLOCK_FLOATS));
  }

  /** u, v, p (Zellen) als f64-Kopien (Tests, Auswertung). */
  async readState(): Promise<{ u: Float64Array; v: Float64Array; p: Float64Array }> {
    const nU = (this.nx + 1) * this.ny;
    const nV = this.nx * (this.ny + 1);
    const [u, v, p] = await Promise.all([
      this.read(this.u, nU),
      this.read(this.v, nV),
      this.read(this.p, this.nx * this.ny),
    ]);
    return { u: Float64Array.from(u), v: Float64Array.from(v), p: Float64Array.from(p) };
  }

  /**
   * u und v (MAC-Flächen) in f32 für die Partikel (Task_66): ein Auftrag, ein Staging-Puffer aus dem festen Ring,
   * ohne Druck und ohne f64-Kopie. `out` (passende Länge) wird gefüllt statt neu angelegt.
   */
  readVelocity(out?: { u: Float32Array; v: Float32Array }): Promise<{ u: Float32Array; v: Float32Array }> {
    const nU = (this.nx + 1) * this.ny;
    const nV = this.nx * (this.ny + 1);
    this.staging.reserve((nU + nV) * 4, 2);
    return this.staging.read(
      [
        { src: this.u, bytes: nU * 4 },
        { src: this.v, bytes: nV * 4 },
      ],
      (d, o) => {
        const u = out?.u.length === nU ? out.u : new Float32Array(nU);
        const v = out?.v.length === nV ? out.v : new Float32Array(nV);
        u.set(new Float32Array(d, o[0], nU));
        v.set(new Float32Array(d, o[1], nV));
        return { u, v };
      },
    );
  }

  /**
   * Zeilen [j0, j1) von u (Knoten j), v (Knoten j0…j1) und p als f64 (Kraftauswertung ohne Volltransfer).
   * Rückgabe in Gitterindizes relativ zu j0.
   */
  async readRows(j0: number, j1: number): Promise<{ u: Float64Array; v: Float64Array; p: Float64Array }> {
    const nx = this.nx;
    const [u, v, p] = await Promise.all([
      this.read(this.u, (j1 - j0) * (nx + 1), j0 * (nx + 1)),
      this.read(this.v, (j1 - j0 + 1) * nx, j0 * nx),
      this.read(this.p, (j1 - j0) * nx, j0 * nx),
    ]);
    return { u: Float64Array.from(u), v: Float64Array.from(v), p: Float64Array.from(p) };
  }

  /** Statistik des Druckmehrgitters seit dem letzten Aufruf (liest asynchron). */
  async readPressureStats(): Promise<MgStats> {
    const st = this.staging.acquire(32);
    const enc = this.device.createCommandEncoder({ label: "flow-mgstats" });
    this.mg.copyAndClearStats(enc, st, 0);
    this.device.queue.submit([enc.finish()]);
    try {
      await st.mapAsync(GPUMapMode.READ);
      const d = new Float32Array(st.getMappedRange().slice(0));
      st.unmap();
      return GpuMultigrid.parseStats(d, 0);
    } finally {
      this.staging.release(st);
    }
  }

  destroy(): void {
    for (const b of this.bufs) b.destroy();
    this.staging.destroy();
    this.mg.destroy();
  }
}
