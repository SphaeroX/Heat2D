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
import { type ConductionProblem, type Grid, SIDES } from "../ref/problem";
import { rkl2Coefficients } from "../ref/rkl2";
import {
  DEFAULT_T_REF,
  type EnergyReport,
  emptySupplied,
  type HeatSolver,
  type HeatSolverOptions,
  planTimeStep,
  type StepPlan,
  type SuppliedEnergy,
  type TimeScheme,
} from "../solver";
import shaderCode from "./heat.wgsl?raw";
import { GpuReducer, type ReduceJob } from "./reduce";
import type { SensorSource } from "./sensor-probe";

const WG = 16;
const UNIFORM_STRIDE = 256;
/** Obergrenze der Stufenzahl je Superschritt (Genauigkeit, Aufarbeitung Abschnitt 7). */
export const MAX_STAGES = 1000;
/** Anzahl Staging-Buffer im Readback-Ring. */
const RING = 3;
/** Diagnosepuffer: 0 E, 1 West, 2 Ost, 3 Süd, 4 Nord, 5 feste Zellen. */
const DIAG_FLOATS = 8;

/**
 * Leitungslöser auf der GPU: explizit oder RKL2, ein Dispatch je Stufe, alle Schritte in einem
 * Compute-Pass; Energiebilanz über Flussakkumulatoren, paarweise Reduktion und einen Ring aus
 * Staging-Buffern (kein Readback pro Teilschritt).
 */
export class GpuHeatSolver implements HeatSolver, FieldSource {
  readonly backend = "gpu" as const;
  readonly tRef: number;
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
    reduceJobs: { energy: [ReduceJob, ReduceJob]; others: ReduceJob[] };
  };
  private uniform: GPUBuffer | null = null;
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
  private destroyed = false;

  private constructor(device: GPUDevice, problem: ConductionProblem, opts: HeatSolverOptions) {
    this.device = device;
    this.tRef = opts.tRef ?? DEFAULT_T_REF;
    const storage = (type: GPUBufferBindingType, binding: number): GPUBindGroupLayoutEntry => ({
      binding,
      visibility: GPUShaderStage.COMPUTE,
      buffer: { type },
    });
    this.staticLayout = device.createBindGroupLayout({
      label: "heat-static",
      entries: [storage("read-only-storage", 0), storage("storage", 1)],
    });
    this.stateLayout = device.createBindGroupLayout({
      label: "heat-state",
      entries: [
        storage("read-only-storage", 0),
        storage("read-only-storage", 1),
        storage("read-only-storage", 2),
        storage("storage", 3),
        storage("storage", 4),
        storage("storage", 5),
      ],
    });
    this.uniformLayout = device.createBindGroupLayout({
      label: "heat-stage",
      entries: [
        {
          binding: 0,
          visibility: GPUShaderStage.COMPUTE,
          buffer: { type: "uniform", hasDynamicOffset: true },
        },
      ],
    });
    const module = device.createShaderModule({ label: "heat.wgsl", code: shaderCode });
    this.stagePipeline = device.createComputePipeline({
      label: "heat-stage",
      layout: device.createPipelineLayout({
        bindGroupLayouts: [this.staticLayout, this.stateLayout, this.uniformLayout],
      }),
      compute: { module, entryPoint: "stage" },
    });
    this.clearPipeline = device.createComputePipeline({
      label: "heat-clear-acc",
      layout: device.createPipelineLayout({ bindGroupLayouts: [this.staticLayout, this.stateLayout] }),
      compute: { module, entryPoint: "clear_acc" },
    });
    this.reducer = new GpuReducer(device);
    for (let k = 0; k < RING; k++) this.ring.push({ buf: this.createStaging(), busy: false });
    this.c = buildCoefficients(problem);
    this.allocate();
    this.uploadCoefficients();
    this.uploadTheta(new Float32Array(this.c.cap.length));
    this.resetBalance();
  }

  static create(device: GPUDevice, problem: ConductionProblem, opts: HeatSolverOptions = {}): GpuHeatSolver {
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
      size: DIAG_FLOATS * 4,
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
    const bnd = buf("boundary", nb * 16);
    const diag = buf("diag", DIAG_FLOATS * 4);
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
      ],
    };
    this.res = { nx, ny, T, D, m0, lo, cell, bnd, diag, staticGroup, stateGroups, reduceJobs };
  }

  private freeGridResources(): void {
    const r = this.res;
    for (const b of [...r.T, ...r.D, r.m0, r.lo, r.cell, r.bnd, r.diag]) b.destroy();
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
    const enc = this.device.createCommandEncoder({ label: "heat-clear" });
    enc.clearBuffer(this.res.m0); // Akkumulator der festen Zellen
    q.submit([enc.finish()]);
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
    this._time = 0;
    this._steps = 0;
    this.epoch++;
    this.sup = emptySupplied();
    this.e0 = null;
    this.latest = { seq: -1, stored: 0, time: 0, steps: 0 };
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
    this.writeStageUniforms(plan);
    this._plan = plan;
    this.requested = { dt, scheme };
    return plan;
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
        entries: [{ binding: 0, resource: { buffer: this.uniform, size: 48 } }],
      });
    }
    const k = rkl2Coefficients(s);
    const tau = plan.dt;
    const data = new ArrayBuffer(s * UNIFORM_STRIDE);
    for (let j = 1; j <= s; j++) {
      const o = (j - 1) * UNIFORM_STRIDE;
      const mode = (j === 1 ? 1 : 0) | (j === s ? 2 : 0);
      new Uint32Array(data, o, 4).set([this.c.grid.nx, this.c.grid.ny, mode, 0]);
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
    }
    this.device.queue.writeBuffer(this.uniform, 0, data);
  }

  /** Kodiert `count` Schritte in einen Compute-Pass (ein Dispatch je Stufe, kein Readback). */
  encodeSteps(encoder: GPUCommandEncoder, count: number): void {
    const plan = this._plan;
    if (!plan) throw new Error("Kein Zeitschritt gesetzt (setTimeStep aufrufen)");
    if (count <= 0) return;
    const { nx, ny, staticGroup, stateGroups } = this.res;
    const pass = encoder.beginComputePass({ label: "heat-steps" });
    pass.setPipeline(this.stagePipeline);
    pass.setBindGroup(0, staticGroup);
    const gx = Math.ceil(nx / WG);
    const gy = Math.ceil(ny / WG);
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
    pass.dispatchWorkgroups(Math.ceil(Math.max(r.nx * r.ny, 2 * (r.nx + r.ny)) / 256));
    pass.end();
    enc.copyBufferToBuffer(r.diag, 0, slot.buf, 0, DIAG_FLOATS * 4);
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
    if (this.e0 === null) {
      this.e0 = stored;
    } else {
      const sup = this.sup;
      sup.west += d[1] as number;
      sup.east += d[2] as number;
      sup.south += d[3] as number;
      sup.north += d[4] as number;
      sup.fixed += d[5] as number;
    }
    if (seq > this.latest.seq) this.latest = { seq, stored, time, steps };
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

  private report(stored: number, time: number, steps: number): EnergyReport {
    const supplied = { ...this.sup };
    supplied.source = time * this.sourcePower;
    supplied.total =
      supplied.west + supplied.east + supplied.south + supplied.north + supplied.fixed + supplied.source;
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
    this.reducer.destroy();
    for (const r of this.ring) if (!r.busy) r.buf.destroy();
  }
}
