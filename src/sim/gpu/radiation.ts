// Dynamische Zellquellen der Leitung auf der GPU je Bild (Task_16/17): Flächenstrahlung (Sammeln →
// Radiosität per Jacobi, warm gestartet → Zellquellen A, B in einen dichten Zwischenpuffer), dazu die
// Sonnen-Deposition (je 1 W/m², skaliert mit der aktuellen G₂D) und die Regelkorrektur (u − 1)·q·V geregelter
// Wärmequellen; der Kernel `combine` schreibt alles je Zelle in den Strahlungsbereich des Randpuffers der
// Leitung. Kein Readback. Aufarbeitung: docs/research/Task_16-flaechenstrahlung.md, 4–5;
// docs/research/Task_17-sonne-thermostat.md, 8.

import type { RadiationModel } from "../radiation/model";
import type { GpuHeatSolver } from "./heat-solver";
import type { StateRegion } from "./history";
import { computePipeline, computeRecipe, shaderModule } from "./pipelines";
import shaderCode from "./radiation.wgsl?raw";

const WG = 64;
const KIND = { surface: 0, environment: 1, reflective: 2, exterior: 3 } as const;
const NO_HEATER = 0xffffffff;

type Pipe = "gather" | "jinit" | "jacobi" | "irradiance" | "patchcoef" | "cellsrc" | "combine";

/** Bindungen je Einstiegspunkt (Auto-Layout) */
const USES: Record<Pipe, number[]> = {
  gather: [0, 1, 2, 3, 4, 5, 6],
  jinit: [0, 6, 11],
  jacobi: [0, 1, 6, 7, 8, 9, 10, 11],
  irradiance: [0, 7, 8, 9, 10, 12],
  patchcoef: [0, 1, 6, 10, 12, 13],
  cellsrc: [0, 13, 14, 15, 17],
  combine: [0, 4, 5, 16, 17, 18, 19, 20, 21],
};

// Pipelines als Rezepte (Task_68: Vorbau mit create…PipelineAsync, danach aus der Ablage)
const RECIPES = Object.fromEntries(
  (Object.keys(USES) as Pipe[]).map((entryPoint) => [
    entryPoint,
    computeRecipe(`radiation-${entryPoint}`, (device) => ({
      label: `radiation-${entryPoint}`,
      layout: "auto",
      compute: { module: shaderModule(device, "radiation.wgsl", shaderCode), entryPoint },
    })),
  ]),
) as Record<Pipe, ReturnType<typeof computeRecipe>>;
/** Pipelines der Flächenstrahlung (Task_68: Vorbau) */
export const RADIATION_PIPELINES = Object.values(RECIPES);

export class GpuRadiation {
  private readonly device: GPUDevice;
  readonly heat: GpuHeatSolver;
  private readonly pipes: Record<Pipe, GPUComputePipeline>;
  /** Puffer des Strahlungsmodells (bei jedem Modellwechsel neu) */
  private bufs: GPUBuffer[] = [];
  private groups: {
    gather: GPUBindGroup[];
    jinit: GPUBindGroup;
    jacobi: [GPUBindGroup, GPUBindGroup];
    irradiance: GPUBindGroup;
    patchcoef: GPUBindGroup;
    cellsrc: GPUBindGroup;
  } | null = null;
  /** gitterweite Puffer (je Löser) */
  private readonly uni: GPUBuffer;
  private readonly rad: GPUBuffer;
  private readonly sunBuf: GPUBuffer;
  private readonly heatBuf: GPUBuffer;
  private uctl: GPUBuffer;
  private readonly brushBuf: GPUBuffer;
  /** je Wärmequelle: Stellgröße, Profilfaktor, α, T₀ (Task_17/35) */
  private ctlU = new Float64Array(0);
  private modScale: Float64Array | null = null;
  private modAlpha: Float64Array | null = null;
  private modRef: Float64Array | null = null;
  private brushOn = false;
  private combineGroups: GPUBindGroup[];
  private counts = { nVF: 0, nTot: 0, nCells: 0 };
  private sweeps = 8;
  private needInit = true;
  /** Radiosität J (warm gestartet, Zustand für den Verlauf, Task_26) */
  private ja: GPUBuffer | null = null;
  private destroyed = false;
  private model: RadiationModel | null = null;
  private longwave = false;
  private sunOn = false;
  private heatersOn = false;
  private readonly n: number;

  constructor(device: GPUDevice, heat: GpuHeatSolver) {
    this.device = device;
    this.heat = heat;
    const mk = (entryPoint: Pipe) => computePipeline(device, RECIPES[entryPoint]);
    this.pipes = {
      gather: mk("gather"),
      jinit: mk("jinit"),
      jacobi: mk("jacobi"),
      irradiance: mk("irradiance"),
      patchcoef: mk("patchcoef"),
      cellsrc: mk("cellsrc"),
      combine: mk("combine"),
    };
    this.n = heat.nx * heat.ny;
    const st = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC;
    this.uni = device.createBuffer({
      label: "radiation-u",
      size: 32,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    this.rad = device.createBuffer({ label: "radiation-cell-ab", size: Math.max(16, this.n * 8), usage: st });
    this.sunBuf = device.createBuffer({ label: "radiation-sun", size: Math.max(16, this.n * 4), usage: st });
    this.heatBuf = device.createBuffer({
      label: "radiation-heaters",
      size: Math.max(16, this.n * 8),
      usage: st,
    });
    this.uctl = device.createBuffer({ label: "radiation-u-ctl", size: 16, usage: st });
    this.brushBuf = device.createBuffer({
      label: "radiation-brush",
      size: Math.max(16, this.n * 4),
      usage: st,
    });
    const none = new Uint32Array(2 * this.n);
    for (let p = 0; p < this.n; p++) none[2 * p] = NO_HEATER;
    device.queue.writeBuffer(this.heatBuf, 0, none);
    this.writeUniform(0, 0, 0, 0);
    this.combineGroups = this.makeCombineGroups();
  }

  private makeCombineGroups(): GPUBindGroup[] {
    const T = this.heat.buffers;
    const lo = this.heat.sensorSource().lo;
    const target = this.heat.radiationTarget().buffer;
    return [0, 1].map((c) =>
      this.device.createBindGroup({
        label: "radiation-combine",
        layout: this.pipes.combine.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: { buffer: this.uni } },
          { binding: 4, resource: { buffer: T[c] as GPUBuffer } },
          { binding: 5, resource: { buffer: lo } },
          { binding: 16, resource: { buffer: target } },
          { binding: 17, resource: { buffer: this.rad } },
          { binding: 18, resource: { buffer: this.sunBuf } },
          { binding: 19, resource: { buffer: this.heatBuf } },
          { binding: 20, resource: { buffer: this.uctl } },
          { binding: 21, resource: { buffer: this.brushBuf } },
        ],
      }),
    );
  }

  private writeUniform(nVF: number, nTot: number, nCells: number, sunScale: number): void {
    const ub = new ArrayBuffer(32);
    new Uint32Array(ub, 0, 4).set([nVF, nTot, nCells, this.heat.radiationTarget().first]);
    new Float32Array(ub, 16, 2).set([this.heat.tRef, sunScale]);
    new Uint32Array(ub, 24, 2).set([this.n, 0]);
    this.device.queue.writeBuffer(this.uni, 0, ub);
  }

  /** Aktuelles Modell (null = keines). */
  get current(): RadiationModel | null {
    return this.model;
  }

  private syncActive(): void {
    this.heat.setRadiationActive(this.active);
  }

  /**
   * Modell laden (Gitter muss zum Wärmelöser passen); `sweeps` Jacobi-Schritte je Bild (gerade Zahl);
   * `longwave` = Flächenstrahlung rechnen (sonst dient das Modell nur der Sonne). null = kein Modell.
   */
  setModel(model: RadiationModel | null, sweeps = 8, longwave = true): void {
    this.freeBuffers();
    this.model = model;
    this.sweeps = Math.max(2, 2 * Math.ceil(sweeps / 2));
    this.needInit = true;
    this.longwave = false;
    const enc = this.device.createCommandEncoder();
    enc.clearBuffer(this.rad);
    this.device.queue.submit([enc.finish()]);
    this.counts = { nVF: 0, nTot: 0, nCells: 0 };
    this.writeUniform(0, 0, 0, 0);
    if (!model || !longwave || (model.patches.length === 0 && model.exterior.length === 0)) {
      this.syncActive();
      return;
    }
    if (model.nx !== this.heat.nx || model.ny !== this.heat.ny)
      throw new RangeError(
        `Strahlungsmodell ${model.nx}×${model.ny} passt nicht zum Gitter ${this.heat.nx}×${this.heat.ny}`,
      );
    const { device } = this;
    const nVF = model.patches.length;
    const nTot = nVF + model.exterior.length;
    const P = new Float32Array(4 * Math.max(1, nTot));
    const PC = new Uint32Array(2 * Math.max(1, nTot));
    const cw: number[] = [];
    const wf = new Float32Array(1);
    const wu = new Uint32Array(wf.buffer);
    const bits = (w: number) => {
      wf[0] = w;
      return wu[0] as number;
    };
    model.patches.forEach((p, i) => {
      P.set([p.eps, p.length, Number.isNaN(p.tFixed) ? 0 : p.tFixed, KIND[p.kind]], 4 * i);
      PC.set([cw.length / 2, p.cells.length], 2 * i);
      p.cells.forEach((c, k) => {
        cw.push(c, bits(p.weights[k] as number));
      });
    });
    model.exterior.forEach((e, x) => {
      const i = nVF + x;
      P.set([e.eps, e.length, e.tSur, KIND.exterior], 4 * i);
      PC.set([cw.length / 2, 1], 2 * i);
      cw.push(e.cell, bits(1));
    });
    const perCell = new Map<number, [number, number][]>();
    const add = (c: number, i: number, w: number) => {
      let l = perCell.get(c);
      if (!l) {
        l = [];
        perCell.set(c, l);
      }
      l.push([i, w]);
    };
    model.patches.forEach((p, i) => {
      if (p.kind !== "surface") return;
      p.cells.forEach((c, k) => {
        add(c, i, p.weights[k] as number);
      });
    });
    model.exterior.forEach((e, x) => {
      add(e.cell, nVF + x, 1);
    });
    const cellIds = [...perCell.keys()].sort((a, b) => a - b);
    const CELLS = new Uint32Array(2 * (cellIds.length + 1));
    const ent: number[] = [];
    cellIds.forEach((c, q) => {
      CELLS.set([c, ent.length / 2], 2 * q);
      for (const [i, w] of perCell.get(c) as [number, number][]) ent.push(i, bits(w));
    });
    CELLS.set([0, ent.length / 2], 2 * cellIds.length);
    const vf = model.vf;
    const storage = (label: string, data: ArrayBufferView, minBytes = 16) => {
      const b = device.createBuffer({
        label,
        size: Math.max(minBytes, Math.ceil(data.byteLength / 4) * 4),
        usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC,
      });
      device.queue.writeBuffer(b, 0, data as BufferSource);
      this.bufs.push(b);
      return b;
    };
    const empty = (label: string, bytes: number) => storage(label, new Uint8Array(Math.max(16, bytes)));
    const res: Record<number, GPUBuffer> = {
      0: this.uni,
      1: storage("radiation-patches", P),
      2: storage("radiation-patch-cells", PC),
      3: storage("radiation-cell-weights", Uint32Array.from(cw.length ? cw : [0, 0])),
      6: empty("radiation-tp", 4 * nTot),
      7: storage("radiation-row", vf.rowPtr),
      8: storage("radiation-col", vf.col.length ? vf.col : new Uint32Array(1)),
      9: storage("radiation-val", Float32Array.from(vf.val.length ? vf.val : [0])),
      12: empty("radiation-h", 4 * nVF),
      13: empty("radiation-pcoef", 8 * nTot),
      14: storage("radiation-cells", CELLS),
      15: storage("radiation-entries", Uint32Array.from(ent.length ? ent : [0, 0])),
      17: this.rad,
    };
    const JA = empty("radiation-ja", 4 * nVF);
    const JB = empty("radiation-jb", 4 * nVF);
    this.ja = JA;
    const lo = this.heat.sensorSource().lo;
    const T = this.heat.buffers;
    const group = (pipe: Pipe, extra: Record<number, GPUBuffer>) =>
      device.createBindGroup({
        label: `radiation-${pipe}`,
        layout: this.pipes[pipe].getBindGroupLayout(0),
        entries: USES[pipe].map((b) => ({
          binding: b,
          resource: { buffer: (extra[b] ?? res[b]) as GPUBuffer },
        })),
      });
    this.groups = {
      gather: [0, 1].map((c) => group("gather", { 4: T[c] as GPUBuffer, 5: lo })),
      jinit: group("jinit", { 11: JA }),
      jacobi: [group("jacobi", { 10: JA, 11: JB }), group("jacobi", { 10: JB, 11: JA })],
      irradiance: group("irradiance", { 10: JA }),
      patchcoef: group("patchcoef", { 10: JA }),
      cellsrc: group("cellsrc", {}),
    };
    this.counts = { nVF, nTot, nCells: cellIds.length };
    this.writeUniform(nVF, nTot, cellIds.length, 0);
    this.longwave = true;
    this.syncActive();
  }

  /** Sonnen-Deposition je Zelle bei 1 W/m² (W/m); null = keine Sonne. */
  setSun(S: ArrayLike<number> | null): void {
    if (!S) {
      if (this.sunOn) {
        const enc = this.device.createCommandEncoder();
        enc.clearBuffer(this.sunBuf);
        this.device.queue.submit([enc.finish()]);
      }
      this.sunOn = false;
    } else {
      this.device.queue.writeBuffer(this.sunBuf, 0, Float32Array.from(S));
      this.sunOn = true;
    }
    this.syncActive();
  }

  /** aktuelle G₂D (W/m²) als Faktor auf die Deposition */
  setSunScale(g: number): void {
    this.device.queue.writeBuffer(this.uni, 20, new Float32Array([g]));
  }

  /**
   * Wärmequellen je Zelle (Index in der Quellenliste oder −1) und q·V (W/m); null = keine geregelten Quellen.
   */
  setHeaters(cells: Int32Array | null, qV: ArrayLike<number> | null, count: number): void {
    const data = new Uint32Array(2 * this.n);
    const f = new Float32Array(1);
    const u = new Uint32Array(f.buffer);
    for (let p = 0; p < this.n; p++) {
      const h = cells ? (cells[p] as number) : -1;
      data[2 * p] = h >= 0 ? h : NO_HEATER;
      f[0] = qV ? (qV[p] as number) : 0;
      data[2 * p + 1] = u[0] as number;
    }
    this.device.queue.writeBuffer(this.heatBuf, 0, data);
    if (this.uctl.size < Math.max(16, 16 * count)) {
      this.uctl.destroy();
      this.uctl = this.device.createBuffer({
        label: "radiation-u-ctl",
        size: Math.max(16, 16 * count),
        usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
      });
      this.combineGroups = this.makeCombineGroups();
    }
    this.ctlU = new Float64Array(count).fill(1);
    this.modScale = this.modAlpha = this.modRef = null;
    this.writeCtl();
    this.heatersOn = !!cells && count > 0;
    this.syncActive();
  }

  private writeCtl(): void {
    const k = this.ctlU.length;
    const d = new Float32Array(Math.max(4, 4 * k));
    const tRef = this.heat.tRef;
    for (let i = 0; i < k; i++) {
      d[4 * i] = (this.ctlU[i] as number) * (this.modScale ? (this.modScale[i] as number) : 1);
      const a = this.modAlpha ? (this.modAlpha[i] as number) : 0;
      d[4 * i + 1] = a;
      d[4 * i + 2] = a !== 0 && this.modRef ? (this.modRef[i] as number) - tRef : 0;
    }
    this.device.queue.writeBuffer(this.uctl, 0, d);
  }

  /** Stellgrößen je Wärmequelle (1 = ungeregelt) */
  setControl(u: ArrayLike<number>): void {
    if (u.length === 0 || u.length !== this.ctlU.length) return;
    this.ctlU = Float64Array.from(u);
    this.writeCtl();
  }

  /** Thermistor und Zeitprofil je Wärmequelle (Task_35); null = keine. */
  setModulation(m: { scale: Float64Array; alpha: Float64Array; reference: Float64Array } | null): void {
    if (m && m.scale.length !== this.ctlU.length) return;
    this.modScale = m?.scale ?? null;
    this.modAlpha = m?.alpha ?? null;
    this.modRef = m?.reference ?? null;
    this.writeCtl();
  }

  /** Wärmetropfer je Zelle, W/m (Task_35); null = keiner. */
  setBrush(values: Float64Array | null): void {
    if (!values) {
      if (this.brushOn) {
        const enc = this.device.createCommandEncoder();
        enc.clearBuffer(this.brushBuf);
        this.device.queue.submit([enc.finish()]);
      }
      this.brushOn = false;
    } else {
      this.device.queue.writeBuffer(this.brushBuf, 0, Float32Array.from(values));
      this.brushOn = true;
    }
    this.syncActive();
  }

  get active(): boolean {
    return this.longwave || this.sunOn || this.heatersOn || this.brushOn;
  }

  /** Zellquellen für den Zustand nach allen bisher kodierten Schritten (vor den Schritten des Bilds). */
  encode(enc: GPUCommandEncoder): void {
    if (this.destroyed || !this.active) return;
    const { nVF, nTot, nCells } = this.counts;
    const cur = this.heat.currentIndex;
    const pass = enc.beginComputePass({ label: "radiation" });
    const run = (pipe: Pipe, group: GPUBindGroup, n: number) => {
      if (n === 0) return;
      pass.setPipeline(this.pipes[pipe]);
      pass.setBindGroup(0, group);
      pass.dispatchWorkgroups(Math.ceil(n / WG));
    };
    const g = this.groups;
    if (g && this.longwave) {
      run("gather", g.gather[cur] as GPUBindGroup, nTot);
      if (this.needInit) {
        run("jinit", g.jinit, nVF);
        this.needInit = false;
      }
      for (let s = 0; s < this.sweeps; s += 2) {
        run("jacobi", g.jacobi[0], nVF);
        run("jacobi", g.jacobi[1], nVF);
      }
      run("irradiance", g.irradiance, nVF);
      run("patchcoef", g.patchcoef, nTot);
      run("cellsrc", g.cellsrc, nCells);
    }
    run("combine", this.combineGroups[cur] as GPUBindGroup, this.n);
    pass.end();
  }

  /** Radiosität J je Flächenstück (Wärmestromsensoren, Task_37); null ohne langwelligen Austausch */
  get radiosity(): GPUBuffer | null {
    return this.ja && this.longwave && !this.needInit && this.counts.nVF > 0 ? this.ja : null;
  }

  /** Verlauf (Task_26): Radiosität J (nur mit langwelligem Austausch) */
  stateRegions(): StateRegion[] {
    const n = this.counts.nVF;
    return this.ja && this.longwave && n > 0 ? [{ buffer: this.ja, offset: 0, size: 4 * n }] : [];
  }

  /** CPU-Teil des Zustands: ob J beim nächsten Bild neu gestartet wird */
  get jInitPending(): boolean {
    return this.needInit;
  }
  set jInitPending(v: boolean) {
    this.needInit = v;
  }

  /** Nur für Tests: Strahlungsbereich (A, Tb, B) als f64 je Zelle lesen. */
  async readSourcesForTest(): Promise<{ A: Float64Array; Tb: Float64Array; B: Float64Array }> {
    const { buffer, first } = this.heat.radiationTarget();
    const n = this.n;
    const st = this.device.createBuffer({
      size: n * 16,
      usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
    });
    const enc = this.device.createCommandEncoder();
    enc.copyBufferToBuffer(buffer, first * 16, st, 0, n * 16);
    this.device.queue.submit([enc.finish()]);
    await st.mapAsync(GPUMapMode.READ);
    const d = new Float32Array(st.getMappedRange().slice(0));
    st.unmap();
    st.destroy();
    const A = new Float64Array(n);
    const Tb = new Float64Array(n);
    const B = new Float64Array(n);
    for (let p = 0; p < n; p++) {
      A[p] = d[4 * p] as number;
      Tb[p] = (d[4 * p + 1] as number) + this.heat.tRef;
      B[p] = d[4 * p + 2] as number;
    }
    return { A, Tb, B };
  }

  private freeBuffers(): void {
    for (const b of this.bufs) b.destroy();
    this.bufs = [];
    this.groups = null;
    this.ja = null;
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.freeBuffers();
    for (const b of [this.uni, this.rad, this.sunBuf, this.heatBuf, this.uctl, this.brushBuf]) b.destroy();
    this.heat.setRadiationActive(false);
  }
}
