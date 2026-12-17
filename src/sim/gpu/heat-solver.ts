// GPU-Implementierung der Löserschnittstelle Wärmeleitung (WGSL, f32, Differenzform).
// Aufbau: docs/research/Task_05-gpu-waermeleitung-rkl2.md, Abschnitt 4. Kein DOM.

import type { FieldSource } from "../../render/field-renderer";
import {
  buildCoefficients,
  type Coefficients,
  type CoefRegion,
  updateCoefficientsRegion,
} from "../ref/coefficients";
import { rowStableDt } from "../ref/explicit";
import { isAnchored, SingularProblemError } from "../ref/implicit";
import { type ConductionProblem, type Grid, SIDES } from "../ref/problem";
import { rkl2Coefficients } from "../ref/rkl2";
import {
  DEFAULT_LINEAR_TOL,
  DEFAULT_T_REF,
  type EnergyReport,
  emptySupplied,
  type HeatSolver,
  type HeatSolverOptions,
  planTimeStep,
  type SteadyOptions,
  type SteadyResult,
  type StepPlan,
  type SuppliedEnergy,
  steadyProgress,
  type TimeScheme,
} from "../solver";
import shaderCode from "./heat.wgsl?raw";
import type { StateRegion } from "./history";
import implicitCode from "./implicit.wgsl?raw";
import { GpuMultigrid, type MgStats } from "./multigrid";
import {
  bindGroupLayout,
  computePipeline,
  computeRecipe,
  pipelineLayout,
  STAGE,
  shaderModule,
} from "./pipelines";
import { beginComputePass, type GpuProfiler, markPhase } from "./profiler";
import { GpuReducer, type ReduceJob } from "./reduce";
import type { SensorSource } from "./sensor-probe";

/** GPU-spezifische Optionen (Task_70: Experiment f16-Gewichte im Mehrgitter, Standard aus) */
export interface GpuHeatSolverOptions extends HeatSolverOptions {
  multigridF16?: boolean;
}

const WG = 16;
/**
 * Workgroup des Stufenkerns (`stage` in heat.wgsl, WG_X × WG_Y). Gemessen (Task_70, RTX 4080 Laptop, RKL2-Schritt
 * Leitung): 1024² 16 × 16 0,288 ms, 32 × 8 0,265 ms, 64 × 4 0,258 ms; 512² 0,080 → 0,078 ms; 2048² unverändert.
 */
const STAGE_WGX = 64;
const STAGE_WGY = 4;
const UNIFORM_STRIDE = 256;
/** Obergrenze der Stufenzahl je Superschritt (Genauigkeit, Aufarbeitung Abschnitt 7). */
export const MAX_STAGES = 1000;
/** Anzahl Staging-Buffer im Readback-Ring. */
const RING = 3;
/** Diagnosepuffer: 0 E, 1 West, 2 Ost, 3 Süd, 4 Nord, 5 feste Zellen, 6 Strahlung (Task_16), 7 Tiefe (Task_36). */
const DIAG_FLOATS = 8;
/** Staging je Diagnose: Diagnosepuffer, danach die Löserstatistik des Mehrgitters (ab Float 8). */
const STAGING_FLOATS = 20;
/** Platz der externen Uhr (thi, tlo) im Staging-Puffer (Kopplung, Task_14) */
const EXT_CLOCK_AT = 16;
/** Standard: CG-Iterationen je implizitem Schritt (eingefroren nach Konvergenz; Aufarbeitung Task_11, 4.1). */
export const IMPLICIT_ITERATIONS = 16;
/** CG-Iterationen je Auftrag beim stationären Lösen (dazwischen Fortschritt und Abbruch). */
const STEADY_BATCH = 4;
type ImpPipe = "build_fine" | "rhs" | "apply_delta" | "accumulate";
const IMPLICIT_ENTRIES: readonly ImpPipe[] = ["build_fine", "rhs", "apply_delta", "accumulate"];

// Pipelines als Rezepte (Task_68: Vorbau mit create…PipelineAsync, danach aus der Ablage)
const storageEntry = (type: GPUBufferBindingType, binding: number): GPUBindGroupLayoutEntry => ({
  binding,
  visibility: STAGE.COMPUTE,
  buffer: { type },
});
const STATIC_LAYOUT: GPUBindGroupLayoutDescriptor = {
  label: "heat-static",
  entries: [storageEntry("read-only-storage", 0), storageEntry("storage", 1)],
};
const STATE_LAYOUT: GPUBindGroupLayoutDescriptor = {
  label: "heat-state",
  entries: [
    storageEntry("read-only-storage", 0),
    storageEntry("read-only-storage", 1),
    storageEntry("read-only-storage", 2),
    storageEntry("storage", 3),
    storageEntry("storage", 4),
    storageEntry("storage", 5),
  ],
};
const UNIFORM_LAYOUT: GPUBindGroupLayoutDescriptor = {
  label: "heat-stage",
  entries: [
    { binding: 0, visibility: STAGE.COMPUTE, buffer: { type: "uniform", hasDynamicOffset: true } },
    { binding: 1, visibility: STAGE.COMPUTE, buffer: { type: "uniform" } },
  ],
};
const IMPLICIT_LAYOUT: GPUBindGroupLayoutDescriptor = {
  label: "implicit",
  entries: [
    storageEntry("read-only-storage", 0),
    storageEntry("storage", 1),
    storageEntry("storage", 2),
    storageEntry("storage", 3),
    storageEntry("storage", 4),
    storageEntry("storage", 5),
    storageEntry("storage", 6),
  ],
};
const IMPLICIT_UNIFORM_LAYOUT: GPUBindGroupLayoutDescriptor = {
  label: "implicit-uniform",
  entries: [{ binding: 0, visibility: STAGE.COMPUTE, buffer: { type: "uniform", hasDynamicOffset: true } }],
};
const RAD_LOAD_CODE = `@group(0) @binding(0) var<storage, read> src: array<vec4f>;
@group(0) @binding(1) var<storage, read_write> bnd: array<vec4f>;
struct P { first: u32, n: u32, _a: u32, _b: u32 }
@group(0) @binding(2) var<uniform> prm: P;
@compute @workgroup_size(256)
fn load(@builtin(global_invocation_id) gid: vec3u) {
  let p = gid.x;
  if (p >= prm.n) { return; }
  let k = prm.first + p;
  bnd[k] = vec4f(src[p].xyz, bnd[k].w);
}`;
const RECIPES = {
  stage: computeRecipe("heat-stage", (device) => ({
    label: "heat-stage",
    layout: pipelineLayout(device, [STATIC_LAYOUT, STATE_LAYOUT, UNIFORM_LAYOUT]),
    compute: { module: shaderModule(device, "heat.wgsl", shaderCode), entryPoint: "stage" },
  })),
  clear: computeRecipe("heat-clear-acc", (device) => ({
    label: "heat-clear-acc",
    layout: pipelineLayout(device, [STATIC_LAYOUT, STATE_LAYOUT]),
    compute: { module: shaderModule(device, "heat.wgsl", shaderCode), entryPoint: "clear_acc" },
  })),
  radLoad: computeRecipe("heat-rad-load", (device) => ({
    label: "heat-rad-load",
    layout: "auto",
    compute: { module: shaderModule(device, "heat-rad-load", RAD_LOAD_CODE), entryPoint: "load" },
  })),
};
const IMPLICIT_RECIPES = Object.fromEntries(
  IMPLICIT_ENTRIES.map((entryPoint) => [
    entryPoint,
    computeRecipe(`implicit-${entryPoint}`, (device) => ({
      label: `implicit-${entryPoint}`,
      layout: pipelineLayout(device, [IMPLICIT_LAYOUT, IMPLICIT_UNIFORM_LAYOUT]),
      compute: { module: shaderModule(device, "implicit.wgsl", implicitCode), entryPoint },
    })),
  ]),
) as Record<ImpPipe, ReturnType<typeof computeRecipe>>;
/** Pipelines des expliziten Leitungsschritts (Start) */
export const HEAT_PIPELINES = [RECIPES.stage, RECIPES.clear];
/** Pipelines für implizit/stationär und Strahlungsquellen (Leerlauf-Vorbau) */
export const HEAT_EXTRA_PIPELINES = [RECIPES.radLoad, ...Object.values(IMPLICIT_RECIPES)];

/**
 * Leitungslöser auf der GPU: explizit oder RKL2, ein Dispatch je Stufe, alle Schritte in einem
 * Compute-Pass; Energiebilanz über Flussakkumulatoren, paarweise Reduktion und einen Ring aus
 * Staging-Buffern (kein Readback pro Teilschritt).
 */
/** CPU-seitiger Löserzustand für den Verlauf (Task_26) */
export interface GpuHeatCpuState {
  time: number;
  steps: number;
  requested: { dt: number; scheme: TimeScheme } | null;
}

/** Bilanzstand am Sicherungspunkt (Task_26): Akkumulatoren sind dort per Diagnose geleert */
export interface GpuBalanceState {
  e0: number | null;
  sup: SuppliedEnergy;
  latest: { seq: number; stored: number; time: number; steps: number };
  extT0: number;
  stats: MgStats;
}

export class GpuHeatSolver implements HeatSolver, FieldSource {
  readonly backend = "gpu" as const;
  readonly tRef: number;
  /** Profiler (Task_64): null = aus (heutige Kodierung), sonst Pässe je Phase mit Zeitstempeln */
  profiler: GpuProfiler | null = null;
  private readonly device: GPUDevice;
  private c: Coefficients;
  private _dtPos = 0;
  private _plan: StepPlan | null = null;
  private requested: { dt: number; scheme: TimeScheme } | null = null;
  private _time = 0;
  private _steps = 0;
  private cur: 0 | 1 = 0;
  private sourcePower = 0;
  /** je Gitterzeile: explizite Grenze und Quellleistung der freien Zellen (für Teilaktualisierungen) */
  private rowDt = new Float64Array(0);
  private rowSource = new Float64Array(0);

  private readonly stagePipeline: GPUComputePipeline;
  private readonly clearPipeline: GPUComputePipeline;
  private readonly staticLayout: GPUBindGroupLayout;
  private readonly stateLayout: GPUBindGroupLayout;
  private readonly uniformLayout: GPUBindGroupLayout;
  private readonly reducer: GpuReducer;

  // gitterabhängige Ressourcen
  private res!: {
    nx: number;
    ny: number;
    T: [GPUBuffer, GPUBuffer];
    D: [GPUBuffer, GPUBuffer, GPUBuffer];
    m0: GPUBuffer;
    lo: GPUBuffer;
    cell: GPUBuffer;
    bnd: GPUBuffer;
    diag: GPUBuffer;
    staticGroup: GPUBindGroup;
    /** stateGroups[cur][j % 3][last ? 1 : 0] */
    stateGroups: GPUBindGroup[][][];
    /** advektive Netto-Zufuhr je Zelle (W/m) für die gekoppelten Stufen (Task_14) */
    adv: GPUBuffer;
    /** coupledGroups[cur][stage − 1] */
    coupledGroups: GPUBindGroup[][];
    reduceJobs: { energy: [ReduceJob, ReduceJob]; others: ReduceJob[] };
  };
  private uniform: GPUBuffer | null = null;
  /** Faktor 1 auf die Stufenwerte (Normalbetrieb) */
  private readonly tauOne: GPUBuffer;
  /** Stufenwerte je Sekunde und τ aus der Strömungsuhr (Kopplung, Task_14) */
  private readonly coupledUniform: GPUBuffer;
  private readonly tauCoupled: GPUBuffer;
  private readonly coupledUniformGroup: GPUBindGroup;
  private coupledWritten = "";
  /** externe GPU-Uhr für die Bilanzzeit (Kopplung): Puffer und Byte-Offset von (thi, tlo) */
  private extClock: { buffer: GPUBuffer; offset: number } | null = null;
  private extT0 = 0;
  private uniformGroup: GPUBindGroup | null = null;
  private uniformSlots = 0;

  private readonly ring: { buf: GPUBuffer; busy: boolean }[] = [];
  private readonly pendingReads = new Set<Promise<void>>();
  private e0: number | null = null;
  private epoch = 0;
  private latest: { seq: number; stored: number; time: number; steps: number } = {
    seq: -1,
    stored: 0,
    time: 0,
    steps: 0,
  };
  private seq = 0;
  private sup: SuppliedEnergy = emptySupplied();
  /** Wärmetropfer (Task_35): Leistung ab Fensterzeit t, W/m (stückweise konstant) */
  private brushSeg: { t: number; P: number }[] = [];
  /** Partikel (Task_39): Wärmeaustausch und Stoßwärme als Leistungsabschnitte wie der Tropfer */
  private partSeg: { t: number; P: number }[] = [];
  private mechSeg: { t: number; P: number }[] = [];
  /** Einträge des Tiefenverlusts stehen im Puffer (Task_36) */
  private depthWritten = false;
  private destroyed = false;
  /** Strahlungsquellen aktiv (Task_16): Stufen lesen die Zelleinträge hinter den Randflächen in `bnd` */
  private radOn = false;
  private radLoad: { pipe: GPUComputePipeline; src: GPUBuffer | null; group: GPUBindGroup | null } | null =
    null;

  // implizit/stationär (Task_11): Mehrgitter wird erst bei Bedarf angelegt
  private mg: GpuMultigrid | null = null;
  /** Experiment Task_70: f16-Gewichte im V-Zyklus (Standard aus) */
  private readonly multigridF16: boolean;
  private mgDirty = true;
  private imp: {
    layout: GPUBindGroupLayout;
    pipes: Record<ImpPipe, GPUComputePipeline>;
    uniform: GPUBuffer;
    uniGroup: GPUBindGroup;
  } | null = null;
  private impGroups: [GPUBindGroup, GPUBindGroup] | null = null;
  private tol = DEFAULT_LINEAR_TOL;
  private _implicitIterations = IMPLICIT_ITERATIONS;
  private stats: MgStats = { worstEta: 0, failed: 0, maxDelta: 0, iterations: 0, solves: 0 };
  private steadyRunning = false;

  private constructor(device: GPUDevice, problem: ConductionProblem, opts: GpuHeatSolverOptions) {
    this.device = device;
    this.multigridF16 = opts.multigridF16 ?? false;
    this.tRef = opts.tRef ?? DEFAULT_T_REF;
    this.staticLayout = bindGroupLayout(device, STATIC_LAYOUT);
    this.stateLayout = bindGroupLayout(device, STATE_LAYOUT);
    this.uniformLayout = bindGroupLayout(device, UNIFORM_LAYOUT);
    const ubuf = (label: string, size: number) =>
      device.createBuffer({ label, size, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.tauOne = ubuf("heat-tau-one", 16);
    device.queue.writeBuffer(this.tauOne, 0, new Float32Array([1, 0, 0, 0]));
    this.tauCoupled = ubuf("heat-tau-coupled", 16);
    device.queue.writeBuffer(this.tauCoupled, 0, new Float32Array([0, 0, 0, 0]));
    this.coupledUniform = ubuf("heat-coupled-stages", 2 * UNIFORM_STRIDE);
    this.coupledUniformGroup = device.createBindGroup({
      layout: this.uniformLayout,
      entries: [
        { binding: 0, resource: { buffer: this.coupledUniform, size: 48 } },
        { binding: 1, resource: { buffer: this.tauCoupled } },
      ],
    });
    this.stagePipeline = computePipeline(device, RECIPES.stage);
    this.clearPipeline = computePipeline(device, RECIPES.clear);
    this.reducer = new GpuReducer(device);
    for (let k = 0; k < RING; k++) this.ring.push({ buf: this.createStaging(), busy: false });
    this.c = buildCoefficients(problem);
    this.allocate();
    this.uploadCoefficients();
    this.uploadTheta(new Float32Array(this.c.cap.length));
    this.resetBalance();
  }

  static create(
    device: GPUDevice,
    problem: ConductionProblem,
    opts: GpuHeatSolverOptions = {},
  ): GpuHeatSolver {
    return new GpuHeatSolver(device, problem, opts);
  }

  get grid(): Grid {
    return this.c.grid;
  }
  get nx(): number {
    return this.c.grid.nx;
  }
  get ny(): number {
    return this.c.grid.ny;
  }
  get dtPos(): number {
    return this._dtPos;
  }
  get plan(): StepPlan | null {
    return this._plan;
  }
  get time(): number {
    return this._time;
  }
  get stepCount(): number {
    return this._steps;
  }
  get buffers(): readonly [GPUBuffer, GPUBuffer] {
    return this.res.T;
  }
  get currentIndex(): 0 | 1 {
    return this.cur;
  }

  /**
   * Eingänge der Sensorauswertung (Task_09) für den Zustand nach allen bisher kodierten Schritten.
   * Nur in derselben bzw. einer späteren Übermittlung als die kodierten Schritte verwenden.
   */
  sensorSource(): SensorSource {
    const r = this.res;
    const { nx, ny, dx, dy } = this.c.grid;
    return { nx, ny, dx, dy, tRef: this.tRef, theta: r.T[this.cur], lo: r.lo, cell: r.cell, bnd: r.bnd };
  }

  /**
   * Nur für Tests der Genauigkeitsampel (Task_09): zieht `energy` (J/m) von der verbuchten Zufuhr am
   * Westrand ab, ohne das Feld zu ändern – die Bilanz bekommt einen künstlichen Fehler dieser Größe.
   */
  injectBalanceErrorForTest(energy: number): void {
    this.sup.west -= energy;
  }

  private createStaging(): GPUBuffer {
    return this.device.createBuffer({
      label: "heat-diag-staging",
      size: STAGING_FLOATS * 4,
      usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
    });
  }

  private allocate(): void {
    const { device } = this;
    const { nx, ny } = this.c.grid;
    const n = nx * ny;
    const nb = 2 * (nx + ny);
    const usage = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST;
    const buf = (label: string, size: number) => device.createBuffer({ label, size, usage });
    const T: [GPUBuffer, GPUBuffer] = [buf("theta-a", n * 4), buf("theta-b", n * 4)];
    const D: [GPUBuffer, GPUBuffer, GPUBuffer] = [
      buf("rkl-d0", n * 4),
      buf("rkl-d1", n * 4),
      buf("rkl-d2", n * 4),
    ];
    const m0 = buf("rkl-m0", n * 4);
    const lo = buf("theta-lo", n * 4);
    const cell = buf("cell-coef", n * 16);
    // Randflächen, danach je Zelle die Strahlungsquelle (Task_16) und der Tiefenverlust (Task_36)
    const bnd = buf("boundary", (nb + 2 * n) * 16);
    const diag = buf("diag", DIAG_FLOATS * 4);
    const adv = buf("heat-adv", n * 4);
    const staticGroup = device.createBindGroup({
      layout: this.staticLayout,
      entries: [
        { binding: 0, resource: { buffer: cell } },
        { binding: 1, resource: { buffer: bnd } },
      ],
    });
    const stateGroups: GPUBindGroup[][][] = [0, 1].map((c) =>
      [0, 1, 2].map((r) =>
        [false, true].map((last) => {
          const out = last ? T[1 - c] : D[r];
          return device.createBindGroup({
            layout: this.stateLayout,
            entries: [
              { binding: 0, resource: { buffer: T[c] as GPUBuffer } },
              { binding: 1, resource: { buffer: D[(r + 2) % 3] as GPUBuffer } },
              { binding: 2, resource: { buffer: D[(r + 1) % 3] as GPUBuffer } },
              { binding: 3, resource: { buffer: m0 } },
              { binding: 4, resource: { buffer: out as GPUBuffer } },
              { binding: 5, resource: { buffer: lo } },
            ],
          });
        }),
      ),
    );
    // Kopplung (Task_14): Heun-Stufe 1 schreibt d₁ nach D[1], Stufe 2 liest d₁ und schreibt T[1 − c];
    // Bindung 2 trägt A_p (MODE_ADV)
    const coupledGroups = [0, 1].map((c) =>
      [1, 2].map((stage) =>
        device.createBindGroup({
          layout: this.stateLayout,
          entries: [
            { binding: 0, resource: { buffer: T[c] as GPUBuffer } },
            { binding: 1, resource: { buffer: (stage === 1 ? D[0] : D[1]) as GPUBuffer } },
            { binding: 2, resource: { buffer: adv } },
            { binding: 3, resource: { buffer: m0 } },
            { binding: 4, resource: { buffer: (stage === 1 ? D[1] : T[1 - c]) as GPUBuffer } },
            { binding: 5, resource: { buffer: lo } },
          ],
        }),
      ),
    );
    const red = this.reducer;
    const reduceJobs = {
      energy: [0, 1].map((k) =>
        red.createJob({ kind: "energy", theta: T[k] as GPUBuffer, lo, cell, length: n }, diag, 0),
      ) as [ReduceJob, ReduceJob],
      others: [
        red.createJob({ kind: "vec4w", src: bnd, offset: 0, length: ny }, diag, 1),
        red.createJob({ kind: "vec4w", src: bnd, offset: ny, length: ny }, diag, 2),
        red.createJob({ kind: "vec4w", src: bnd, offset: 2 * ny, length: nx }, diag, 3),
        red.createJob({ kind: "vec4w", src: bnd, offset: 2 * ny + nx, length: nx }, diag, 4),
        red.createJob({ kind: "fixedOnly", src: m0, cell, length: n }, diag, 5),
        red.createJob({ kind: "vec4w", src: bnd, offset: nb, length: n }, diag, 6),
        red.createJob({ kind: "vec4w", src: bnd, offset: nb + n, length: n }, diag, 7),
      ],
    };
    this.res = {
      nx,
      ny,
      T,
      D,
      m0,
      lo,
      cell,
      bnd,
      diag,
      staticGroup,
      stateGroups,
      adv,
      coupledGroups,
      reduceJobs,
    };
    this.coupledWritten = "";
    if (this.radLoad) {
      this.radLoad.src?.destroy();
      this.radLoad.src = null;
      this.radLoad.group = null;
    }
  }

  /** Strahlungsbereich in `bnd` (Task_16): Puffer und Index des ersten Zelleintrags (vec4 je Zelle). */
  radiationTarget(): { buffer: GPUBuffer; first: number } {
    const { nx, ny } = this.c.grid;
    return { buffer: this.res.bnd, first: 2 * (nx + ny) };
  }

  /** Strahlungsquellen in den Stufen lesen (true) oder ignorieren (false). */
  setRadiationActive(on: boolean): void {
    if (on === this.radOn) return;
    this.radOn = on;
    this.coupledWritten = "";
    if (this._plan && this._plan.scheme !== "implicit") this.writeStageUniforms(this._plan);
  }

  get radiationActive(): boolean {
    return this.radOn;
  }

  /**
   * Linearisierte Strahlungsquellen von der CPU (Tests, CPU-gestützte Modelle): Q = A (Tb − T) + B in
   * W/m je Zelle; null schaltet ab. Die Akkumulatoren der Bilanz bleiben erhalten (Kopie nur von A, Tb, B).
   */
  setRadiationSources(
    rad: { A: ArrayLike<number>; Tb: ArrayLike<number>; B: ArrayLike<number> } | null,
  ): void {
    if (!rad) {
      this.setRadiationActive(false);
      return;
    }
    const { device } = this;
    const { nx, ny } = this.c.grid;
    const n = nx * ny;
    if (!this.radLoad) {
      this.radLoad = {
        pipe: computePipeline(device, RECIPES.radLoad),
        src: null,
        group: null,
      };
    }
    const rl = this.radLoad;
    if (!rl.src || rl.src.size !== n * 16) {
      rl.src?.destroy();
      rl.src = device.createBuffer({
        label: "heat-rad-src",
        size: n * 16,
        usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
      });
      const prm = device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
      device.queue.writeBuffer(prm, 0, new Uint32Array([2 * (nx + ny), n, 0, 0]));
      rl.group = device.createBindGroup({
        layout: rl.pipe.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: { buffer: rl.src } },
          { binding: 1, resource: { buffer: this.res.bnd } },
          { binding: 2, resource: { buffer: prm } },
        ],
      });
    }
    const data = new Float32Array(4 * n);
    for (let p = 0; p < n; p++) {
      data[4 * p] = rad.A[p] as number;
      data[4 * p + 1] = (rad.Tb[p] as number) - this.tRef;
      data[4 * p + 2] = rad.B[p] as number;
    }
    device.queue.writeBuffer(rl.src, 0, data);
    const enc = device.createCommandEncoder({ label: "heat-rad-load" });
    const pass = enc.beginComputePass();
    pass.setPipeline(rl.pipe);
    pass.setBindGroup(0, rl.group as GPUBindGroup);
    pass.dispatchWorkgroups(Math.ceil(n / 256));
    pass.end();
    device.queue.submit([enc.finish()]);
    this.setRadiationActive(true);
  }

  private freeGridResources(): void {
    this.mg?.destroy();
    this.mg = null;
    this.impGroups = null;
    const r = this.res;
    for (const b of [...r.T, ...r.D, r.m0, r.lo, r.cell, r.bnd, r.diag, r.adv]) b.destroy();
    for (const j of [...r.reduceJobs.energy, ...r.reduceJobs.others]) j.destroy();
  }

  /** Koeffizienten der Zelle (i, j) als f32 in `out` ab `o` (1/Cap bzw. 0 bei fester Zelle, q·V, gx, gy). */
  private cellData(out: Float32Array, o: number, i: number, j: number): void {
    const c = this.c;
    const { nx, ny } = c.grid;
    const p = j * nx + i;
    out[o] = c.fixed[p] === 1 ? 0 : 1 / (c.cap[p] as number);
    out[o + 1] = c.source[p] as number;
    out[o + 2] = i < nx - 1 ? (c.gx[j * (nx - 1) + i] as number) : 0;
    out[o + 3] = j < ny - 1 ? (c.gy[p] as number) : 0;
  }

  /** Zeilenwerte (explizite Grenze, Quellleistung) der Zeilen [j0, j1) neu berechnen. */
  private updateRows(j0: number, j1: number): void {
    const c = this.c;
    const { nx } = c.grid;
    for (let j = j0; j < j1; j++) {
      this.rowDt[j] = rowStableDt(c, j);
      let qv = 0;
      for (let i = 0; i < nx; i++) {
        const p = j * nx + i;
        if (c.fixed[p] !== 1) qv += c.source[p] as number;
      }
      this.rowSource[j] = qv;
    }
    let dt = Number.POSITIVE_INFINITY;
    let qv = 0;
    for (let j = 0; j < c.grid.ny; j++) {
      dt = Math.min(dt, this.rowDt[j] as number);
      qv += this.rowSource[j] as number;
    }
    this._dtPos = dt;
    this.sourcePower = qv;
  }

  private boundaryData(): Float32Array {
    const c = this.c;
    const bnd = new Float32Array(8 * (c.grid.nx + c.grid.ny));
    let f = 0;
    for (const side of SIDES) {
      const { A, Tb, B } = c.sides[side];
      for (let s = 0; s < A.length; s++, f++) {
        bnd[4 * f] = A[s] as number;
        bnd[4 * f + 1] = (Tb[s] as number) - this.tRef;
        bnd[4 * f + 2] = B[s] as number;
        bnd[4 * f + 3] = 0;
      }
    }
    return bnd;
  }

  /** Koeffizienten als f32 hochladen (Differenzform: Tb − T_ref; A, B, Leitwerte, q·V unverändert). */
  private uploadCoefficients(): void {
    const c = this.c;
    const { nx, ny } = c.grid;
    const n = nx * ny;
    const cell = new Float32Array(4 * n);
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) this.cellData(cell, 4 * (j * nx + i), i, j);
    }
    this.rowDt = new Float64Array(ny);
    this.rowSource = new Float64Array(ny);
    this.updateRows(0, ny);
    const q = this.device.queue;
    q.writeBuffer(this.res.cell, 0, cell);
    q.writeBuffer(this.res.bnd, 0, this.boundaryData());
    this.uploadDepth();
    const enc = this.device.createCommandEncoder({ label: "heat-clear" });
    enc.clearBuffer(this.res.m0); // Akkumulator der festen Zellen
    q.submit([enc.finish()]);
  }

  /**
   * Einträge des Tiefenverlusts (Task_36): (A, T_∞ − T_ref, 0, 0) je Zelle, gleich für alle Zellen (feste
   * Zellen lesen sie nie); ohne Tiefenverlust Nullen, geschrieben nur, wenn vorher etwas stand.
   */
  private uploadDepth(): void {
    const d = this.c.depth;
    const n = this.c.cap.length;
    const on = !!d;
    if (!on && !this.depthWritten) return;
    const data = new Float32Array(4 * n);
    if (d) {
      const tb = d.Tb - this.tRef;
      for (let p = 0; p < n; p++) {
        data[4 * p] = d.A;
        data[4 * p + 1] = tb;
      }
    }
    this.device.queue.writeBuffer(this.res.bnd, (2 * (this.c.grid.nx + this.c.grid.ny) + n) * 16, data);
    this.depthWritten = on;
    if (this._plan && this._plan.scheme !== "implicit") this.writeStageUniforms(this._plan);
    this.coupledWritten = "";
  }

  private uploadTheta(theta: Float32Array): void {
    const c = this.c;
    for (let p = 0; p < theta.length; p++) {
      if (c.fixed[p] === 1) theta[p] = (c.fixedT[p] as number) - this.tRef;
    }
    this.cur = 0;
    this.device.queue.writeBuffer(this.res.T[0], 0, theta);
    const enc = this.device.createCommandEncoder({ label: "theta-lo-clear" });
    enc.clearBuffer(this.res.lo);
    this.device.queue.submit([enc.finish()]);
  }

  /** Zeit, Schritte und Bilanz zurücksetzen; Bezugsenergie per GPU-Reduktion (gleiche Rundung wie später). */
  private resetBalance(): void {
    // Wärmetropfer (Task_35): laufende Leistung gilt ab t = 0 des neuen Fensters weiter
    const keep = (seg: { t: number; P: number }[]) => {
      const P = seg[seg.length - 1]?.P ?? 0;
      return P !== 0 ? [{ t: 0, P }] : [];
    };
    this.brushSeg = keep(this.brushSeg);
    this.partSeg = keep(this.partSeg);
    this.mechSeg = keep(this.mechSeg);
    this._time = 0;
    this._steps = 0;
    this.epoch++;
    this.sup = emptySupplied();
    if (this.c.depth) this.sup.depth = 0;
    this.e0 = null;
    this.latest = { seq: -1, stored: 0, time: 0, steps: 0 };
    this.stats = { worstEta: 0, failed: 0, maxDelta: 0, iterations: 0, solves: 0 };
    this.requestDiagnostics(true);
  }

  setProblem(problem: ConductionProblem): void {
    const same = problem.grid.nx === this.c.grid.nx && problem.grid.ny === this.c.grid.ny;
    this.c = buildCoefficients(problem);
    if (same) {
      // feste Zellen im aktuellen Zustand setzen (ohne Readback): ganzes Feld über eine Maske neu schreiben
      // wäre ein Readback – stattdessen nur die festen Zellen einzeln schreiben.
      this.uploadCoefficients();
      this.writeFixedCells(0, this.c.fixed.length);
    } else {
      this.freeGridResources();
      this.allocate();
      this.uploadCoefficients();
      this.uploadTheta(new Float32Array(problem.grid.nx * problem.grid.ny));
    }
    this.mgDirty = true;
    this.resetBalance();
    if (this.requested) this.setTimeStep(this.requested.dt, this.requested.scheme);
  }

  /**
   * Wie `setProblem`, wenn sich das Problem gegenüber dem zuletzt gesetzten nur in den Zellen von
   * `region` geändert hat (gleiches Gitter, gleiche Randbedingungen; null = unverändert): Koeffizienten
   * werden nur dort neu berechnet und nur die betroffenen Zeilenabschnitte hochgeladen (Live-Ziehen,
   * Task_07). Ergebnis bitgleich zu `setProblem`; Zeit, Schrittzahl und Bilanz werden ebenso zurückgesetzt.
   */
  updateRegion(problem: ConductionProblem, region: CoefRegion | null): void {
    const { nx, ny } = this.c.grid;
    if (problem.grid.nx !== nx || problem.grid.ny !== ny) {
      throw new RangeError(
        `Gitter ${problem.grid.nx}×${problem.grid.ny} statt ${nx}×${ny}: setProblem nutzen`,
      );
    }
    if (region) {
      const { i0, j0, i1, j1 } = region;
      updateCoefficientsRegion(this.c, problem, region);
      this.updateRows(Math.max(0, j0 - 1), Math.min(ny, j1 + 1));
      const q = this.device.queue;
      const ia = Math.max(0, i0 - 1);
      const w = i1 - ia;
      const row = new Float32Array(4 * w);
      for (let j = Math.max(0, j0 - 1); j < j1; j++) {
        for (let i = ia; i < i1; i++) this.cellData(row, 4 * (i - ia), i, j);
        q.writeBuffer(this.res.cell, (j * nx + ia) * 16, row);
      }
      q.writeBuffer(this.res.bnd, 0, this.boundaryData());
      for (let j = j0; j < j1; j++) this.writeFixedCells(j * nx + i0, j * nx + i1);
      this.mgDirty = true;
    }
    this.resetBalance();
    if (this.requested) this.setTimeStep(this.requested.dt, this.requested.scheme);
  }

  /**
   * Setzt im aktuellen Zustand die festen Zellen im Indexbereich [p0, p1) auf T_fix (und ihren
   * Kompensationsterm auf 0), ohne Readback: je zusammenhängendem Lauf fester Zellen ein Schreibbefehl.
   */
  private writeFixedCells(p0: number, p1: number): void {
    const { fixed, fixedT } = this.c;
    const buf = this.res.T[this.cur];
    const q = this.device.queue;
    let p = p0;
    while (p < p1) {
      if (fixed[p] !== 1) {
        p++;
        continue;
      }
      let e = p;
      while (e < p1 && fixed[e] === 1) e++;
      const run = new Float32Array(e - p);
      for (let k = p; k < e; k++) run[k - p] = (fixedT[k] as number) - this.tRef;
      q.writeBuffer(buf, p * 4, run);
      q.writeBuffer(this.res.lo, p * 4, new Float32Array(e - p));
      p = e;
    }
  }

  setTemperature(T: ArrayLike<number>): void {
    const n = this.c.cap.length;
    if (T.length !== n) throw new RangeError(`Feldlänge ${T.length}, erwartet ${n}`);
    const theta = new Float32Array(n);
    for (let p = 0; p < n; p++) theta[p] = (T[p] as number) - this.tRef;
    this.uploadTheta(theta);
    this.resetBalance();
  }

  setTimeStep(dt: number, scheme: TimeScheme = "auto"): StepPlan {
    const plan = planTimeStep(dt, this._dtPos, scheme);
    if (plan.stages > MAX_STAGES) {
      throw new RangeError(`RKL2 bräuchte ${plan.stages} Stufen (> ${MAX_STAGES}); Δt verkleinern`);
    }
    if (plan.scheme === "implicit") {
      const mg = this.ensureMultigrid();
      mg.setParams(0, 1 / plan.dt, this.tol);
      this.writeImpUniform(0, plan.dt);
    } else {
      this.writeStageUniforms(plan);
    }
    this._plan = plan;
    this.requested = { dt, scheme };
    return plan;
  }

  get linearTolerance(): number {
    return this.tol;
  }

  setLinearTolerance(tol: number): void {
    if (!(tol > 0 && tol < 1)) throw new RangeError(`Toleranz ${tol} muss in (0, 1) liegen`);
    this.tol = tol;
    if (this._plan?.scheme === "implicit") this.mg?.setParams(0, 1 / this._plan.dt, tol);
  }

  /** CG-Iterationen je implizitem Schritt (nach Konvergenz eingefroren; reicht es nicht, meldet die Statistik das). */
  get implicitIterations(): number {
    return this._implicitIterations;
  }
  set implicitIterations(n: number) {
    if (!(Number.isInteger(n) && n >= 1)) throw new RangeError(`Iterationen ${n} ungültig`);
    this._implicitIterations = n;
  }

  /** Löserstatistik der impliziten Schritte seit dem letzten Zurücksetzen der Bilanz (Ampel, Task_11). */
  latestSolverStats(): MgStats {
    return { ...this.stats };
  }

  private ensureImp() {
    if (this.imp) return this.imp;
    const { device } = this;
    const layout = bindGroupLayout(device, IMPLICIT_LAYOUT);
    const uniLayout = bindGroupLayout(device, IMPLICIT_UNIFORM_LAYOUT);
    const pipes = Object.fromEntries(
      IMPLICIT_ENTRIES.map((entryPoint) => [
        entryPoint,
        computePipeline(device, IMPLICIT_RECIPES[entryPoint]),
      ]),
    ) as Record<ImpPipe, GPUComputePipeline>;
    const uniform = device.createBuffer({
      label: "implicit-params",
      size: 2 * UNIFORM_STRIDE,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    const uniGroup = device.createBindGroup({
      layout: uniLayout,
      entries: [{ binding: 0, resource: { buffer: uniform, size: 16 } }],
    });
    this.imp = { layout, pipes, uniform, uniGroup };
    return this.imp;
  }

  /** Slot 0: Zeitschritte (Bilanzgewicht Δt), Slot 1: stationär (keine Bilanz). */
  private writeImpUniform(slot: 0 | 1, dt: number): void {
    const imp = this.ensureImp();
    const data = new ArrayBuffer(16);
    new Uint32Array(data, 0, 2).set([this.c.grid.nx, this.c.grid.ny]);
    new Float32Array(data, 8, 2).set([dt, 1]);
    this.device.queue.writeBuffer(imp.uniform, slot * UNIFORM_STRIDE, data);
  }

  private ensureMultigrid(): GpuMultigrid {
    if (this.mg && this.impGroups) return this.mg;
    const imp = this.ensureImp();
    const { nx, ny } = this.c.grid;
    const mg = new GpuMultigrid(this.device, nx, ny, { f16Weights: this.multigridF16 });
    const r = this.res;
    this.impGroups = [0, 1].map((k) =>
      this.device.createBindGroup({
        layout: imp.layout,
        entries: [
          { binding: 0, resource: { buffer: r.cell } },
          { binding: 1, resource: { buffer: r.bnd } },
          { binding: 2, resource: { buffer: r.T[k] as GPUBuffer } },
          { binding: 3, resource: { buffer: r.lo } },
          { binding: 4, resource: { buffer: r.m0 } },
          { binding: 5, resource: { buffer: mg.opsBuffer } },
          { binding: 6, resource: { buffer: mg.vBuffer } },
        ],
      }),
    ) as [GPUBindGroup, GPUBindGroup];
    this.mg = mg;
    this.mgDirty = true;
    this.writeImpUniform(1, 0);
    return mg;
  }

  private impDispatch(pass: GPUComputePassEncoder, pipe: ImpPipe, slot: 0 | 1): void {
    const imp = this.ensureImp();
    markPhase(pass, pipe === "build_fine" ? "mg-aufbau" : "waerme");
    pass.setPipeline(imp.pipes[pipe]);
    pass.setBindGroup(0, this.impGroups?.[this.cur] as GPUBindGroup);
    pass.setBindGroup(1, imp.uniGroup, [slot * UNIFORM_STRIDE]);
    pass.dispatchWorkgroups(Math.ceil(this.c.grid.nx / WG), Math.ceil(this.c.grid.ny / WG));
  }

  /** Feinste Ebene aus den Leitungskoeffizienten und grobe Ebenen neu aufbauen, falls das Problem neu ist. */
  private encodeRebuildIfDirty(pass: GPUComputePassEncoder, mg: GpuMultigrid): void {
    if (!this.mgDirty) return;
    this.impDispatch(pass, "build_fine", 1);
    mg.encodeRebuild(pass);
    this.mgDirty = false;
  }

  private writeStageUniforms(plan: StepPlan): void {
    const s = plan.stages;
    if (!this.uniform || this.uniformSlots < s) {
      this.uniform?.destroy();
      this.uniformSlots = Math.max(s, 16);
      this.uniform = this.device.createBuffer({
        label: "heat-stage-params",
        size: this.uniformSlots * UNIFORM_STRIDE,
        usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
      });
      this.uniformGroup = this.device.createBindGroup({
        layout: this.uniformLayout,
        entries: [
          { binding: 0, resource: { buffer: this.uniform, size: 48 } },
          { binding: 1, resource: { buffer: this.tauOne } },
        ],
      });
    }
    const k = rkl2Coefficients(s);
    const tau = plan.dt;
    const data = new ArrayBuffer(s * UNIFORM_STRIDE);
    for (let j = 1; j <= s; j++) {
      const o = (j - 1) * UNIFORM_STRIDE;
      const mode = (j === 1 ? 1 : 0) | (j === s ? 2 : 0);
      new Uint32Array(data, o, 4).set([this.c.grid.nx, this.c.grid.ny, mode, this.radOn ? 1 : 0]);
      // Bit-Layout: Feld `depth` (u32) an Float-Stelle 6 nach μ, ν, μ̃τ, γ̃τ, βτ, one
      new Float32Array(data, o + 16, 8).set([
        j >= 2 ? (k.mu[j] as number) : 0,
        j >= 3 ? (k.nu[j] as number) : 0, // d_0 = 0
        (k.muTilde[j] as number) * tau,
        j >= 2 ? (k.gammaTilde[j] as number) * tau : 0,
        (k.beta[j - 1] as number) * tau,
        1, // one
        0,
        0,
      ]);
      new Uint32Array(data, o + 40, 1).set([this.c.depth ? 1 : 0]);
    }
    this.device.queue.writeBuffer(this.uniform, 0, data);
  }

  /** Kodiert `count` Schritte in einen Compute-Pass (ein Dispatch je Stufe, kein Readback). */
  encodeSteps(encoder: GPUCommandEncoder, count: number): void {
    const plan = this._plan;
    if (!plan) throw new Error("Kein Zeitschritt gesetzt (setTimeStep aufrufen)");
    if (count <= 0) return;
    if (plan.scheme === "implicit") {
      const mg = this.ensureMultigrid();
      const pass = beginComputePass(encoder, "heat-implicit", this.profiler);
      for (let n = 0; n < count; n++) {
        this.encodeRebuildIfDirty(pass, mg);
        this.impDispatch(pass, "rhs", 0);
        mg.encodeSolve(pass, 0, this._implicitIterations);
        this.impDispatch(pass, "apply_delta", 0);
        this.impDispatch(pass, "accumulate", 0);
      }
      pass.end();
      this._steps += count;
      this._time += count * plan.dt;
      return;
    }
    const { nx, ny, staticGroup, stateGroups } = this.res;
    const pass = beginComputePass(encoder, "heat-steps", this.profiler);
    markPhase(pass, "waerme");
    pass.setPipeline(this.stagePipeline);
    pass.setBindGroup(0, staticGroup);
    const gx = Math.ceil(nx / STAGE_WGX);
    const gy = Math.ceil(ny / STAGE_WGY);
    const s = plan.stages;
    const ug = this.uniformGroup as GPUBindGroup;
    for (let n = 0; n < count; n++) {
      for (let j = 1; j <= s; j++) {
        pass.setBindGroup(1, stateGroups[this.cur]?.[j % 3]?.[j === s ? 1 : 0] as GPUBindGroup);
        pass.setBindGroup(2, ug, [(j - 1) * UNIFORM_STRIDE]);
        pass.dispatchWorkgroups(gx, gy);
      }
      this.cur = this.cur === 0 ? 1 : 0;
    }
    pass.end();
    this._steps += count;
    this._time += count * plan.dt;
  }

  /**
   * Puffer für die Kopplung mit der Strömung (Task_14): aktueller Zustand θ, Zuwachs d₁ der Heun-Stufe 1,
   * advektive Zufuhr A_p, Bilanzpuffer (m0 fester Zellen, Randflächen), Zellkoeffizienten und τ-Ziel.
   * Gilt bis zum nächsten `finishCoupledStep` bzw. Gitterwechsel.
   */
  couplingBuffers(): {
    theta: GPUBuffer;
    d1: GPUBuffer;
    adv: GPUBuffer;
    m0: GPUBuffer;
    bnd: GPUBuffer;
    cell: GPUBuffer;
    tau: GPUBuffer;
  } {
    const r = this.res;
    return {
      theta: r.T[this.cur],
      d1: r.D[1],
      adv: r.adv,
      m0: r.m0,
      bnd: r.bnd,
      cell: r.cell,
      tau: this.tauCoupled,
    };
  }

  /**
   * Eine Heun-Stufe des gekoppelten Schritts (Aufarbeitung Task_14, 3.2): Leitung + A_p aus `adv`, τ aus
   * dem τ-Puffer (vorher aus der Strömungsuhr kopiert). Stufe 1: Y₁ = Y₀ + τ M(Y₀); Stufe 2:
   * Yⁿ⁺¹ = ½(Y₀ + Y₁) + ½τ M(Y₁). Bilanzgewichte je ½τ.
   */
  encodeCoupledStage(pass: GPUComputePassEncoder, stage: 1 | 2): void {
    const { nx, ny, staticGroup, coupledGroups } = this.res;
    this.writeCoupledUniforms();
    markPhase(pass, "waerme");
    pass.setPipeline(this.stagePipeline);
    pass.setBindGroup(0, staticGroup);
    pass.setBindGroup(1, coupledGroups[this.cur]?.[stage - 1] as GPUBindGroup);
    pass.setBindGroup(2, this.coupledUniformGroup, [(stage - 1) * UNIFORM_STRIDE]);
    pass.dispatchWorkgroups(Math.ceil(nx / STAGE_WGX), Math.ceil(ny / STAGE_WGY));
  }

  private writeCoupledUniforms(): void {
    const key = `${this.c.grid.nx}x${this.c.grid.ny}:${this.radOn}:${!!this.c.depth}`;
    if (key === this.coupledWritten) return;
    const rad = this.radOn ? 1 : 0;
    this.coupledWritten = key;
    const data = new ArrayBuffer(2 * UNIFORM_STRIDE);
    const MODE_ADV = 4;
    new Uint32Array(data, 0, 4).set([this.c.grid.nx, this.c.grid.ny, 1 | MODE_ADV, rad]);
    // μ, ν, μ̃ (je s), γ̃, β (je s), one
    new Float32Array(data, 16, 8).set([0, 0, 1, 0, 0.5, 1, 0, 0]);
    new Uint32Array(data, UNIFORM_STRIDE, 4).set([this.c.grid.nx, this.c.grid.ny, 2 | MODE_ADV, rad]);
    new Float32Array(data, UNIFORM_STRIDE + 16, 8).set([0.5, 0, 0.5, 0, 0.5, 1, 0, 0]);
    const depth = this.c.depth ? 1 : 0;
    new Uint32Array(data, 40, 1).set([depth]);
    new Uint32Array(data, UNIFORM_STRIDE + 40, 1).set([depth]);
    this.device.queue.writeBuffer(this.coupledUniform, 0, data);
  }

  /** Abschluss eines gekoppelten Schritts (Zustand wechselt den Puffer). Die Zeit führt die externe Uhr. */
  finishCoupledStep(): void {
    this.cur = this.cur === 0 ? 1 : 0;
    this._steps++;
  }

  /**
   * Externe GPU-Uhr für die Bilanzzeit (Kopplung): bei jeder Diagnose wird (thi, tlo) ab `offset` (Byte)
   * mitkopiert; die Bilanz (Quellenergie, Zeit) nutzt dann diese Zeit. null = CPU-Zeit wie bisher.
   */
  setExternalClock(clock: { buffer: GPUBuffer; offset: number } | null): void {
    if (this.destroyed) return;
    if (clock?.buffer === this.extClock?.buffer && clock?.offset === this.extClock?.offset) return;
    this.extClock = clock;
    this.resetBalance();
  }

  get externalClock(): boolean {
    return this.extClock !== null;
  }

  /**
   * Stationären Zustand lösen (MGPCG ab dem aktuellen Feld, Aufarbeitung Task_11, Abschnitt 5) und bei
   * Konvergenz übernehmen; Zeit, Schritte und Bilanz werden dann zurückgesetzt. In Aufträgen zu je
   * STEADY_BATCH Iterationen mit Statusabfrage (Fortschritt, Abbruch).
   */
  async solveSteady(opts: SteadyOptions = {}): Promise<SteadyResult> {
    const t0 = performance.now();
    if (!isAnchored(this.c)) throw new SingularProblemError();
    if (this.steadyRunning) throw new Error("Stationär lösen läuft bereits");
    this.steadyRunning = true;
    try {
      const tol = opts.tol ?? this.tol;
      const maxIt = opts.maxIterations ?? 200;
      const ms = () => performance.now() - t0;
      const mg = this.ensureMultigrid();
      mg.setParams(1, 0, tol);
      const submit = (fn: (pass: GPUComputePassEncoder) => void) => {
        const enc = this.device.createCommandEncoder({ label: "heat-steady" });
        const pass = enc.beginComputePass({ label: "heat-steady" });
        fn(pass);
        pass.end();
        this.device.queue.submit([enc.finish()]);
      };
      if (opts.signal?.aborted) return { converged: false, cancelled: true, iterations: 0, eta: 1, ms: ms() };
      submit((pass) => {
        this.encodeRebuildIfDirty(pass, mg);
        this.impDispatch(pass, "rhs", 1);
        mg.encodeBegin(pass, 1);
      });
      let st = await mg.readStatus();
      for (;;) {
        if (this.destroyed) {
          return { converged: false, cancelled: true, iterations: st.iterations, eta: st.eta, ms: ms() };
        }
        if (st.done) {
          submit((pass) => mg.encodeFinish(pass, 1));
          st = await mg.readStatus();
          if (st.status === 1) break;
        }
        opts.onProgress?.(steadyProgress(st.eta, tol), st.eta);
        if (opts.signal?.aborted) {
          return { converged: false, cancelled: true, iterations: st.iterations, eta: st.eta, ms: ms() };
        }
        if (st.iterations >= maxIt) {
          return { converged: false, cancelled: false, iterations: st.iterations, eta: st.eta, ms: ms() };
        }
        const restart = st.status === 2;
        submit((pass) => {
          if (restart) mg.encodeRestart(pass, 1);
          mg.encodeIterations(pass, 1, STEADY_BATCH);
        });
        st = await mg.readStatus();
      }
      // Deflation (Σ r = 0), Feld übernehmen, Bilanz neu beginnen (Sprung ins Gleichgewicht)
      submit((pass) => {
        mg.encodeDeflate(pass, 1);
        this.impDispatch(pass, "apply_delta", 1);
      });
      this.resetBalance();
      opts.onProgress?.(1, st.etaTrue);
      return { converged: true, cancelled: false, iterations: st.iterations, eta: st.etaTrue, ms: ms() };
    } finally {
      this.steadyRunning = false;
    }
  }

  step(count = 1): void {
    if (!this._plan) throw new Error("Kein Zeitschritt gesetzt (setTimeStep aufrufen)");
    const enc = this.device.createCommandEncoder({ label: "heat-steps" });
    this.encodeSteps(enc, count);
    this.device.queue.submit([enc.finish()]);
  }

  /**
   * Plant eine Diagnose (Reduktion von E und Akkumulatoren, Kopie in einen freien Staging-Buffer,
   * Akkumulatoren nullen). Ohne freien Staging-Buffer wird übersprungen (Akkumulatoren laufen weiter),
   * außer `force` – dann entsteht ein zusätzlicher Staging-Buffer. Gibt ein Promise auf das Ergebnis zurück.
   */
  requestDiagnostics(force = false): Promise<void> | null {
    let slot = this.ring.find((r) => !r.busy);
    if (!slot) {
      if (!force) return null;
      slot = { buf: this.createStaging(), busy: false };
      this.ring.push(slot);
    }
    slot.busy = true;
    const { device } = this;
    const r = this.res;
    const enc = device.createCommandEncoder({ label: "heat-diag" });
    const pass = enc.beginComputePass({ label: "heat-reduce" });
    r.reduceJobs.energy[this.cur].encode(pass);
    for (const j of r.reduceJobs.others) j.encode(pass);
    pass.setPipeline(this.clearPipeline);
    pass.setBindGroup(0, r.staticGroup);
    pass.setBindGroup(1, r.stateGroups[this.cur]?.[1]?.[0] as GPUBindGroup);
    pass.dispatchWorkgroups(Math.ceil((2 * r.nx * r.ny + 2 * (r.nx + r.ny)) / 256));
    pass.end();
    enc.copyBufferToBuffer(r.diag, 0, slot.buf, 0, DIAG_FLOATS * 4);
    if (this.extClock)
      enc.copyBufferToBuffer(this.extClock.buffer, this.extClock.offset, slot.buf, EXT_CLOCK_AT * 4, 8);
    if (this.mg) this.mg.copyAndClearStats(enc, slot.buf, DIAG_FLOATS * 4);
    device.queue.submit([enc.finish()]);
    const seq = this.seq++;
    const epoch = this.epoch;
    const time = this._time;
    const steps = this._steps;
    const buf = slot.buf;
    const s = slot;
    const p = buf.mapAsync(GPUMapMode.READ).then(
      () => {
        const d = new Float32Array(buf.getMappedRange().slice(0));
        buf.unmap();
        s.busy = false;
        if (epoch !== this.epoch || this.destroyed) return;
        this.consume(seq, time, steps, d);
      },
      () => {
        s.busy = false;
      },
    );
    this.pendingReads.add(p);
    p.then(() => this.pendingReads.delete(p));
    return p;
  }

  private consume(seq: number, time: number, steps: number, d: Float32Array): void {
    const stored = d[0] as number;
    if (this.extClock) {
      const t = (d[EXT_CLOCK_AT] as number) + (d[EXT_CLOCK_AT + 1] as number);
      if (this.e0 === null) this.extT0 = t;
      time = t - this.extT0;
    }
    if (this.e0 === null) {
      this.e0 = stored;
    } else {
      const sup = this.sup;
      sup.west += d[1] as number;
      sup.east += d[2] as number;
      sup.south += d[3] as number;
      sup.north += d[4] as number;
      sup.fixed += d[5] as number;
      sup.radiation = (sup.radiation ?? 0) + (d[6] as number);
      if (this.c.depth) sup.depth = (sup.depth ?? 0) + (d[7] as number);
    }
    if (this.mg && d.length >= STAGING_FLOATS) {
      const m = GpuMultigrid.parseStats(d, DIAG_FLOATS);
      const s = this.stats;
      s.worstEta = Math.max(s.worstEta, m.worstEta);
      s.failed += m.failed;
      s.maxDelta = Math.max(s.maxDelta, m.maxDelta);
      s.iterations += m.iterations;
      s.solves += m.solves;
    }
    if (seq > this.latest.seq) this.latest = { seq, stored, time, steps };
  }

  /** Verlauf (Task_26): Zustandspuffer – aktuelles θ und Kompensationsterm `lo` */
  stateRegions(): StateRegion[] {
    const b = this.res.nx * this.res.ny * 4;
    return [
      { buffer: this.res.T[this.cur], offset: 0, size: b },
      { buffer: this.res.lo, offset: 0, size: b },
    ];
  }

  /** Größe des GPU-Zustands in Byte (8 B je Zelle) */
  stateBytes(): number {
    return this.res.nx * this.res.ny * 8;
  }

  captureCpuState(): GpuHeatCpuState {
    return {
      time: this._time,
      steps: this._steps,
      requested: this.requested ? { ...this.requested } : null,
    };
  }

  /**
   * Bilanz am Sicherungspunkt: plant eine Diagnose (leert die Akkumulatoren im selben Auftrag) und liefert
   * den Bilanzstand, sobald ihre Rücklesung eingerechnet ist. Muss direkt nach dem Sichern gerufen werden.
   */
  captureBalance(): Promise<GpuBalanceState> {
    const p = this.requestDiagnostics(true) as Promise<void>;
    return p.then(() => ({
      e0: this.e0,
      sup: { ...this.sup },
      latest: { ...this.latest },
      extT0: this.extT0,
      stats: { ...this.stats },
    }));
  }

  /**
   * Zustand einsetzen (nach `encodeRestore` der Puffer): Zeit, Schritte, Zeitschrittplan, Bilanzstand;
   * laufende Rücklesungen werden verworfen (`epoch`), die Akkumulatoren genullt.
   */
  restoreState(cpu: GpuHeatCpuState, bal: GpuBalanceState): void {
    this._time = cpu.time;
    this._steps = cpu.steps;
    if (cpu.requested) this.setTimeStep(cpu.requested.dt, cpu.requested.scheme);
    this.epoch++;
    this.e0 = bal.e0;
    this.sup = { ...bal.sup };
    this.latest = { ...bal.latest };
    this.extT0 = bal.extT0;
    this.stats = { ...bal.stats };
    const r = this.res;
    const enc = this.device.createCommandEncoder({ label: "heat-clear-acc" });
    const pass = enc.beginComputePass({ label: "heat-clear-acc" });
    pass.setPipeline(this.clearPipeline);
    pass.setBindGroup(0, r.staticGroup);
    pass.setBindGroup(1, r.stateGroups[this.cur]?.[1]?.[0] as GPUBindGroup);
    pass.dispatchWorkgroups(Math.ceil((2 * r.nx * r.ny + 2 * (r.nx + r.ny)) / 256));
    pass.end();
    this.device.queue.submit([enc.finish()]);
  }

  async readTemperature(): Promise<Float64Array> {
    const n = this.c.cap.length;
    const staging = this.device.createBuffer({
      label: "theta-readback",
      size: n * 4,
      usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
    });
    const enc = this.device.createCommandEncoder();
    const staging2 = this.device.createBuffer({
      label: "theta-lo-readback",
      size: n * 4,
      usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
    });
    enc.copyBufferToBuffer(this.res.T[this.cur], 0, staging, 0, n * 4);
    enc.copyBufferToBuffer(this.res.lo, 0, staging2, 0, n * 4);
    this.device.queue.submit([enc.finish()]);
    await Promise.all([staging.mapAsync(GPUMapMode.READ), staging2.mapAsync(GPUMapMode.READ)]);
    const theta = new Float32Array(staging.getMappedRange().slice(0));
    const lo = new Float32Array(staging2.getMappedRange().slice(0));
    staging.unmap();
    staging.destroy();
    staging2.unmap();
    staging2.destroy();
    const out = new Float64Array(n);
    for (let p = 0; p < n; p++) out[p] = (theta[p] as number) + (lo[p] as number) + this.tRef;
    return out;
  }

  /** Letzter bekannter Bericht (ohne neue Diagnose; null, solange keine vorliegt). */
  latestEnergy(): EnergyReport | null {
    if (this.e0 === null || this.latest.seq < 0) return null;
    return this.report(this.latest.stored, this.latest.time, this.latest.steps);
  }

  /** Leistung des Wärmetropfers in den Zellquellen, W/m (Task_35): eigener Bilanzposten, 0 = keiner. */
  setBrushPower(P: number): void {
    this.pushSeg(this.brushSeg, P);
  }

  /** Leistungen der Partikel in den Zellquellen, W/m (Task_39): eigene Bilanzposten wie der Tropfer. */
  setParticlePower(heat: number, mech: number): void {
    this.pushSeg(this.partSeg, heat);
    this.pushSeg(this.mechSeg, mech);
  }

  private pushSeg(seg: { t: number; P: number }[], P: number): void {
    const last = seg[seg.length - 1];
    if ((last?.P ?? 0) === P) return;
    seg.push({ t: this._time, P });
  }

  private brushEnergy(time: number, s = this.brushSeg): number {
    let e = 0;
    for (let i = 0; i < s.length; i++) {
      const a = s[i] as { t: number; P: number };
      const end = Math.min(time, s[i + 1]?.t ?? Number.POSITIVE_INFINITY);
      if (end > a.t) e += a.P * (end - a.t);
    }
    return e;
  }

  /** Feste Temperaturen einzelner Zellen neu setzen (Zeitprofil, Task_35), ohne Readback; Zellen aufsteigend. */
  setFixedTemperatures(cells: ArrayLike<number>, values: ArrayLike<number>): void {
    const q = this.device.queue;
    const buf = this.res.T[this.cur] as GPUBuffer;
    let k = 0;
    while (k < cells.length) {
      let e = k + 1;
      while (e < cells.length && (cells[e] as number) === (cells[e - 1] as number) + 1) e++;
      const run = new Float32Array(e - k);
      for (let m = k; m < e; m++) {
        const p = cells[m] as number;
        this.c.fixedT[p] = values[m] as number;
        run[m - k] = (values[m] as number) - this.tRef;
      }
      q.writeBuffer(buf, (cells[k] as number) * 4, run);
      q.writeBuffer(this.res.lo, (cells[k] as number) * 4, new Float32Array(e - k));
      k = e;
    }
  }

  private report(stored: number, time: number, steps: number): EnergyReport {
    const supplied = { ...this.sup };
    supplied.source = time * this.sourcePower;
    if (this.brushSeg.length > 0) {
      const b = this.brushEnergy(time);
      supplied.brush = b;
      supplied.radiation = (supplied.radiation ?? 0) - b;
    }
    if (this.partSeg.length > 0 || this.mechSeg.length > 0) {
      const a = this.brushEnergy(time, this.partSeg);
      const b = this.brushEnergy(time, this.mechSeg);
      supplied.particles = a;
      supplied.mechanical = b;
      supplied.radiation = (supplied.radiation ?? 0) - a - b;
    }
    supplied.total =
      supplied.west +
      supplied.east +
      supplied.south +
      supplied.north +
      supplied.fixed +
      supplied.source +
      (supplied.radiation ?? 0) +
      (supplied.brush ?? 0) +
      (supplied.depth ?? 0) +
      (supplied.particles ?? 0) +
      (supplied.mechanical ?? 0);
    const storedChange = stored - (this.e0 ?? stored);
    return { time, steps, stored, storedChange, supplied, imbalance: storedChange - supplied.total };
  }

  async readEnergy(): Promise<EnergyReport> {
    this.requestDiagnostics(true);
    await Promise.all([...this.pendingReads]);
    return this.report(this.latest.stored, this.latest.time, this.latest.steps);
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.freeGridResources();
    this.uniform?.destroy();
    this.tauOne.destroy();
    this.tauCoupled.destroy();
    this.coupledUniform.destroy();
    this.imp?.uniform.destroy();
    this.mg?.destroy();
    this.reducer.destroy();
    for (const r of this.ring) if (!r.busy) r.buf.destroy();
  }
}
