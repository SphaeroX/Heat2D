// Flächenstrahlung auf der GPU je Bild (Task_16): lädt ein Strahlungsmodell (Stücke, Zellgewichte,
// Sichtfaktoren – gerechnet in TypeScript, siehe src/sim/radiation/) und kodiert vor den Leitungsschritten
// eines Bilds Sammeln → Radiosität (Jacobi, warm gestartet) → Zellquellen in den Randpuffer der Leitung.
// Kein Readback. Aufarbeitung: docs/research/Task_16-flaechenstrahlung.md, 4–5.

import type { RadiationModel } from "../radiation/model";
import type { GpuHeatSolver } from "./heat-solver";
import shaderCode from "./radiation.wgsl?raw";

const WG = 64;
const KIND = { surface: 0, environment: 1, reflective: 2, exterior: 3 } as const;

type Pipe = "gather" | "jinit" | "jacobi" | "irradiance" | "patchcoef" | "cellsrc";

/** Bindungen je Einstiegspunkt (Auto-Layout) */
const USES: Record<Pipe, number[]> = {
  gather: [0, 1, 2, 3, 4, 5, 6],
  jinit: [0, 6, 11],
  jacobi: [0, 1, 6, 7, 8, 9, 10, 11],
  irradiance: [0, 7, 8, 9, 10, 12],
  patchcoef: [0, 1, 6, 10, 12, 13],
  cellsrc: [0, 4, 5, 13, 14, 15, 16],
};

export class GpuRadiation {
  private readonly device: GPUDevice;
  readonly heat: GpuHeatSolver;
  private readonly pipes: Record<Pipe, GPUComputePipeline>;
  private bufs: GPUBuffer[] = [];
  private groups: {
    gather: GPUBindGroup[];
    jinit: GPUBindGroup;
    jacobi: [GPUBindGroup, GPUBindGroup];
    irradiance: GPUBindGroup;
    patchcoef: GPUBindGroup;
    cellsrc: GPUBindGroup[];
  } | null = null;
  private counts = { nVF: 0, nTot: 0, nCells: 0 };
  private sweeps = 8;
  private needInit = true;
  private destroyed = false;
  private model: RadiationModel | null = null;

  constructor(device: GPUDevice, heat: GpuHeatSolver) {
    this.device = device;
    this.heat = heat;
    const module = device.createShaderModule({ label: "radiation.wgsl", code: shaderCode });
    const mk = (entryPoint: Pipe) =>
      device.createComputePipeline({
        label: `radiation-${entryPoint}`,
        layout: "auto",
        compute: { module, entryPoint },
      });
    this.pipes = {
      gather: mk("gather"),
      jinit: mk("jinit"),
      jacobi: mk("jacobi"),
      irradiance: mk("irradiance"),
      patchcoef: mk("patchcoef"),
      cellsrc: mk("cellsrc"),
    };
  }

  /** Aktuelles Modell (null = keine Strahlung). */
  get current(): RadiationModel | null {
    return this.model;
  }

  /**
   * Modell laden (Gitter muss zum Wärmelöser passen); `sweeps` Jacobi-Schritte je Bild (gerade Zahl).
   * null schaltet die Strahlung ab.
   */
  setModel(model: RadiationModel | null, sweeps = 8): void {
    this.freeBuffers();
    this.model = model;
    this.sweeps = Math.max(2, 2 * Math.ceil(sweeps / 2));
    this.needInit = true;
    if (!model || (model.patches.length === 0 && model.exterior.length === 0)) {
      this.heat.setRadiationActive(false);
      return;
    }
    if (model.nx !== this.heat.nx || model.ny !== this.heat.ny)
      throw new RangeError(
        `Strahlungsmodell ${model.nx}×${model.ny} passt nicht zum Gitter ${this.heat.nx}×${this.heat.ny}`,
      );
    const { device } = this;
    const nVF = model.patches.length;
    const nTot = nVF + model.exterior.length;
    // Stücke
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
    // Zellen → Einträge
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
    const uni = device.createBuffer({
      label: "radiation-u",
      size: 32,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    this.bufs.push(uni);
    const ub = new ArrayBuffer(32);
    new Uint32Array(ub, 0, 4).set([nVF, nTot, cellIds.length, this.heat.radiationTarget().first]);
    new Float32Array(ub, 16, 4).set([this.heat.tRef, 0, 0, 0]);
    device.queue.writeBuffer(uni, 0, ub);
    const res: Record<number, GPUBuffer> = {
      0: uni,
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
    };
    const JA = empty("radiation-ja", 4 * nVF);
    const JB = empty("radiation-jb", 4 * nVF);
    const target = this.heat.radiationTarget().buffer;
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
      cellsrc: [0, 1].map((c) => group("cellsrc", { 4: T[c] as GPUBuffer, 5: lo, 16: target })),
    };
    this.counts = { nVF, nTot, nCells: cellIds.length };
    this.heat.setRadiationActive(true);
  }

  /** Strahlungsquellen für den Zustand nach allen bisher kodierten Schritten (vor den Schritten des Bilds). */
  encode(enc: GPUCommandEncoder): void {
    const g = this.groups;
    if (!g || this.destroyed) return;
    const { nVF, nTot, nCells } = this.counts;
    const cur = this.heat.currentIndex;
    const pass = enc.beginComputePass({ label: "radiation" });
    const run = (pipe: Pipe, group: GPUBindGroup, n: number) => {
      if (n === 0) return;
      pass.setPipeline(this.pipes[pipe]);
      pass.setBindGroup(0, group);
      pass.dispatchWorkgroups(Math.ceil(n / WG));
    };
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
    run("cellsrc", g.cellsrc[cur] as GPUBindGroup, nCells);
    pass.end();
  }

  /** Nur für Tests: Strahlungsbereich (A, Tb − T_ref, B) als f64 je Zelle lesen. */
  async readSourcesForTest(): Promise<{ A: Float64Array; Tb: Float64Array; B: Float64Array }> {
    const { buffer, first } = this.heat.radiationTarget();
    const n = this.heat.nx * this.heat.ny;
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
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.freeBuffers();
    if (this.model) this.heat.setRadiationActive(false);
  }
}
