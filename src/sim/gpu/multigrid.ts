// Mehrgitter-vorkonditioniertes CG (MGPCG) auf der GPU, f32, generisch für symmetrische 5-Punkt-
// Operatoren mit variablen Koeffizienten (Wärmeleitung Task_11, Druck-Poisson Task_13).
// Aufbau: docs/research/Task_11-mehrgitter-stationaer.md, Abschnitte 3–4; Orakel src/sim/ref/multigrid.ts.
//
// Der Erzeuger schreibt den Operator der feinsten Ebene (`opsBuffer` ab Element 0, vec4 je Zelle:
// cap, s0 (< 0 = inaktiv), w Ost, w Nord) und die rechte Seite (`vBuffer` ab Element `seg.B`); die
// Lösung steht danach ab `seg.X`. CG-Skalare werden auf der GPU berechnet (kein Readback je Iteration);
// nach Konvergenz friert ein Kennzeichen die Iteration ein, überzählige Iterationen sind wirkungslos.

import { COARSE_WEIGHT_SCALE, MG_SWEEPS } from "../ref/multigrid";
import shaderCode from "./multigrid.wgsl?raw";
import {
  bindGroupLayout,
  computePipeline,
  computeRecipe,
  pipelineLayout,
  STAGE,
  shaderModule,
} from "./pipelines";
import { markPhase } from "./profiler";

const WG2 = 16;
const WG1 = 256;
/**
 * Ebenen mit beiden Seiten ≤ COARSE rechnet ein einziger Dispatch (eine Workgroup WG2 × WG2, Task_65). Gemessen
 * (RTX 4080, Hohlraum Interaktiv): 32 schneller als 16 (512²: GPU 1,14 → 1,11 ms je Teilschritt) und als 64
 * (1,31 ms – die serielle Arbeit der 64²-Ebene in einer Workgroup überwiegt die gesparten Dispatches).
 */
const COARSE = 32;
const PER_GROUP = 2 * WG1;
const STRIDE = 256;
/** Platz in `sc` vor den Teilsummen (siehe multigrid.wgsl). */
const PART = 64;
/** Skalarplätze (siehe multigrid.wgsl) */
const SC = {
  done: 3,
  eta: 5,
  it: 6,
  status: 8,
  etaTrue: 9,
  floor: 10,
  stats: 24,
} as const;
const STATUS_BYTES = 16 * 4;
const STATS_FLOATS = 5;

export interface MultigridOptions {
  /** Gauß-Seidel-Durchläufe je Seite des V-Zyklus (Standard 2) */
  sweeps?: number;
  /** Überkorrektur der groben Flächengewichte (Standard ½) */
  weightScale?: number;
}

/** Zustand des laufenden Lösevorgangs (aus `readStatus`). */
export interface MgSolveStatus {
  /** CG-Iterationen dieses Lösevorgangs */
  iterations: number;
  /** Rückwärtsfehler η des rekursiven Residuums */
  eta: number;
  /** η des wahren Residuums nach `encodeFinish` (sonst 0) */
  etaTrue: number;
  /** f32-Darstellungsgrenze des wahren η, nach `encodeFinish` */
  floor: number;
  /** rekursives Kriterium erfüllt (Iteration eingefroren) */
  done: boolean;
  /** 0 offen, 1 konvergiert (wahres Residuum), 2 nicht konvergiert */
  status: 0 | 1 | 2;
}

/** Statistik über alle Lösevorgänge seit dem letzten Zurücksetzen (Ampel). */
export interface MgStats {
  /** größter Rückwärtsfehler des wahren Residuums */
  worstEta: number;
  /** Lösevorgänge, deren wahres Residuum die Toleranz verfehlte */
  failed: number;
  /** größter Betrag der Lösung (Zuwachs δ), Einheit des Erzeugers */
  maxDelta: number;
  iterations: number;
  solves: number;
}

interface Level {
  nx: number;
  ny: number;
  op: number;
  b: number;
  x: number;
}

interface LvData {
  nx?: number;
  ny?: number;
  nxc?: number;
  nyc?: number;
  op?: number;
  opc?: number;
  b?: number;
  x?: number;
  bc?: number;
  xc?: number;
  mode?: number;
  n?: number;
  slot?: number;
  /** 1 = Dispatch einer CG-Iteration, nach Konvergenz wirkungslos übersprungen (Task_65) */
  skip?: number;
}

type Pipe =
  | "coarsen"
  | "zero"
  | "rbgs"
  | "rbgs_first"
  | "coarse_vcycle"
  | "restrict_res"
  | "prolong"
  | "cg_apply"
  | "cg_residual"
  | "cg_xr"
  | "cg_p"
  | "cg_deflate"
  | "red_partial"
  | "red_final"
  | "scalars";

/** Parametersatz (Uniform-Slot): 0 = Zeitschritte, 1 = stationär (eigene σ und Toleranz). */
export type ParamSlot = 0 | 1;

// Pipelines als Rezepte (Task_68: Vorbau mit create…PipelineAsync, danach aus der Ablage)
const MAIN_LAYOUT: GPUBindGroupLayoutDescriptor = {
  label: "mg-main",
  entries: [0, 1, 2].map((binding) => ({
    binding,
    visibility: STAGE.COMPUTE,
    buffer: { type: "storage" as const },
  })),
};
const UNI_LAYOUT: GPUBindGroupLayoutDescriptor = {
  label: "mg-uniform",
  entries: [0, 1].map((binding) => ({
    binding,
    visibility: STAGE.COMPUTE,
    buffer: { type: "uniform" as const, hasDynamicOffset: true },
  })),
};
const PIPE_NAMES: readonly Pipe[] = [
  "coarsen",
  "zero",
  "rbgs",
  "rbgs_first",
  "coarse_vcycle",
  "restrict_res",
  "prolong",
  "cg_apply",
  "cg_residual",
  "cg_xr",
  "cg_p",
  "cg_deflate",
  "red_partial",
  "red_final",
  "scalars",
];
const RECIPES = Object.fromEntries(
  PIPE_NAMES.map((entryPoint) => [
    entryPoint,
    computeRecipe(`mg-${entryPoint}`, (device) => ({
      label: `mg-${entryPoint}`,
      layout: pipelineLayout(device, [MAIN_LAYOUT, UNI_LAYOUT]),
      compute: { module: shaderModule(device, "multigrid.wgsl", shaderCode), entryPoint },
    })),
  ]),
) as Record<Pipe, ReturnType<typeof computeRecipe>>;
/** Pipelines des Mehrgitter-PCG (Task_68: Vorbau) */
export const MULTIGRID_PIPELINES = Object.values(RECIPES);

export class GpuMultigrid {
  readonly nx: number;
  readonly ny: number;
  readonly n: number;
  /** Segmente der feinsten Ebene in `vBuffer` (Elemente) */
  readonly seg: { X: number; R: number; P: number; Q: number; B: number; Z: number };
  readonly levels: readonly Level[];
  readonly sweeps: number;
  readonly opsBuffer: GPUBuffer;
  readonly vBuffer: GPUBuffer;
  private readonly sc: GPUBuffer;
  private readonly lvBuf: GPUBuffer;
  private readonly prmBuf: GPUBuffer;
  private readonly device: GPUDevice;
  private readonly pipes: Record<Pipe, GPUComputePipeline>;
  private readonly mainGroup: GPUBindGroup;
  private readonly uniGroup: GPUBindGroup;
  private readonly slots = new Map<string, number>();
  private readonly slotData: LvData[] = [];
  private readonly weightScale: number;
  private staging: GPUBuffer | null = null;
  /** Profiler-Phase je Uniform-Slot (Task_64): V-Zyklus je Ebene, CG-Vektorkerne, Reduktionen */
  private readonly slotPhase: string[] = [];

  constructor(device: GPUDevice, nx: number, ny: number, opts: MultigridOptions = {}) {
    this.device = device;
    this.nx = nx;
    this.ny = ny;
    const n = nx * ny;
    this.n = n;
    this.sweeps = opts.sweeps ?? MG_SWEEPS;
    // der erste Halbschritt ersetzt das Nullsetzen des V-Zyklus (Task_65): mindestens ein Durchlauf
    if (!(this.sweeps >= 1)) throw new Error(`Mehrgitter: sweeps muss ≥ 1 sein (${this.sweeps})`);
    this.weightScale = opts.weightScale ?? COARSE_WEIGHT_SCALE;
    this.seg = { X: 0, R: n, P: 2 * n, Q: 3 * n, B: 4 * n, Z: 5 * n };
    const levels: Level[] = [{ nx, ny, op: 0, b: n, x: 5 * n }];
    let opOff = n;
    let vOff = 6 * n;
    let L = levels[0] as Level;
    while (L.nx > 1 || L.ny > 1) {
      const cx = Math.ceil(L.nx / 2);
      const cy = Math.ceil(L.ny / 2);
      const m = cx * cy;
      L = { nx: cx, ny: cy, op: opOff, b: vOff, x: vOff + m };
      levels.push(L);
      opOff += m;
      vOff += 2 * m;
    }
    this.levels = levels;
    const usage = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST;
    this.opsBuffer = device.createBuffer({ label: "mg-ops", size: opOff * 16, usage });
    this.vBuffer = device.createBuffer({ label: "mg-v", size: vOff * 4, usage });
    this.sc = device.createBuffer({
      label: "mg-scalars",
      size: (PART + Math.ceil(n / PER_GROUP) + 4) * 4,
      usage,
    });

    const mainLayout = bindGroupLayout(device, MAIN_LAYOUT);
    const uniLayout = bindGroupLayout(device, UNI_LAYOUT);
    this.pipes = Object.fromEntries(
      PIPE_NAMES.map((entryPoint) => [entryPoint, computePipeline(device, RECIPES[entryPoint])]),
    ) as Record<Pipe, GPUComputePipeline>;
    this.mainGroup = device.createBindGroup({
      layout: mainLayout,
      entries: [
        { binding: 0, resource: { buffer: this.opsBuffer } },
        { binding: 1, resource: { buffer: this.vBuffer } },
        { binding: 2, resource: { buffer: this.sc } },
      ],
    });
    this.coarseLevel = levels.findIndex((L) => L.nx <= COARSE && L.ny <= COARSE);
    this.registerSlots();
    this.lvBuf = device.createBuffer({
      label: "mg-levels",
      size: Math.max(1, this.slotData.length) * STRIDE,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    const data = new Uint32Array((this.slotData.length * STRIDE) / 4);
    const fields: (keyof LvData)[] = [
      "nx",
      "ny",
      "nxc",
      "nyc",
      "op",
      "opc",
      "b",
      "x",
      "bc",
      "xc",
      "mode",
      "n",
      "slot",
      "skip",
    ];
    this.slotData.forEach((d, k) => {
      fields.forEach((f, o) => {
        data[(k * STRIDE) / 4 + o] = d[f] ?? 0;
      });
    });
    device.queue.writeBuffer(this.lvBuf, 0, data);
    this.prmBuf = device.createBuffer({
      label: "mg-params",
      size: 2 * STRIDE,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    this.setParams(0, 0, 1e-4);
    this.setParams(1, 0, 1e-4);
    this.uniGroup = device.createBindGroup({
      layout: uniLayout,
      entries: [
        { binding: 0, resource: { buffer: this.lvBuf, size: 64 } },
        { binding: 1, resource: { buffer: this.prmBuf, size: 16 } },
      ],
    });
    const enc = device.createCommandEncoder({ label: "mg-clear" });
    enc.clearBuffer(this.sc);
    enc.clearBuffer(this.vBuffer);
    device.queue.submit([enc.finish()]);
  }

  /** σ (Faktor vor cap) und Toleranz des Rückwärtsfehlers für einen Parametersatz. */
  setParams(slot: ParamSlot, sigma: number, tol: number): void {
    this.device.queue.writeBuffer(
      this.prmBuf,
      slot * STRIDE,
      new Float32Array([sigma, tol, this.weightScale, 0]),
    );
  }

  private key(d: LvData): number {
    const k = JSON.stringify(d);
    let s = this.slots.get(k);
    if (s === undefined) {
      s = this.slotData.length;
      this.slots.set(k, s);
      this.slotData.push(d);
    }
    return s;
  }

  // Uniform-Slots der Dispatches (alle beim Bau bekannt); Index [skip]: 0 = immer, 1 = in einer CG-Iteration
  // (nach Konvergenz übersprungen, Task_65)
  private sl!: {
    level: { color: [number, number]; down: number; prolong: number; coarse: number }[][];
    cg: [number, number];
    cg1: [number, number];
    red: Record<"rz" | "pq" | "dx" | "sumr" | "sink" | "maxx" | "bb", [number, number][]>;
    scalars: number[];
    zeroX: number;
    groups: number;
  };
  /** erste Ebene mit beiden Seiten ≤ COARSE: ab hier ein Dispatch je V-Zyklus (Task_65) */
  readonly coarseLevel: number;

  private registerSlots(): void {
    const { n, seg } = this;
    const lvls = this.levels;
    const levelSlots = (skip: number) =>
      lvls.map((L, l) => {
        const C = lvls[l + 1];
        const base = { nx: L.nx, ny: L.ny, op: L.op, b: L.b, x: L.x, skip };
        const coarse = C ? { nxc: C.nx, nyc: C.ny, opc: C.op, bc: C.b, xc: C.x } : {};
        return {
          color: [this.key({ ...base, mode: 0 }), this.key({ ...base, mode: 1 })] as [number, number],
          down: this.key({ ...base, ...coarse, mode: 10 }),
          prolong: this.key({ ...base, ...coarse, mode: 11 }),
          coarse: this.key({ ...base, n: this.sweeps, mode: 12 }),
        };
      });
    const level = [levelSlots(0), levelSlots(1)];
    const groups = Math.ceil(n / PER_GROUP);
    const red = (mode: number, b: number, x: number, slot: number): [number, number][] =>
      [0, 1].map((skip) => [
        this.key({ nx: this.nx, ny: this.ny, mode, b, x, n, slot: 100 + slot, skip }),
        this.key({ mode: mode === 2 ? 2 : 0, n: groups, slot, skip }),
      ]);
    const two = (d: LvData): [number, number] => [this.key({ ...d, skip: 0 }), this.key({ ...d, skip: 1 })];
    this.sl = {
      level,
      cg: two({ nx: this.nx, ny: this.ny, n, mode: 20 }),
      cg1: two({ n, mode: 21 }),
      red: {
        rz: red(0, seg.R, seg.Z, 16),
        pq: red(0, seg.P, seg.Q, 17),
        dx: red(1, 0, seg.X, 19),
        sumr: red(3, 0, seg.R, 20),
        sink: red(4, 0, 0, 21),
        maxx: red(2, 0, seg.X, 22),
        bb: red(0, seg.B, seg.B, 23),
      },
      scalars: [0, 1, 2, 3, 4, 5, 6, 7].map((mode) => this.key({ mode, slot: 999 })),
      zeroX: this.key({ x: seg.X, n, mode: 9 }),
      groups,
    };
    const ph = this.slotPhase;
    for (const k of [...this.sl.cg, ...this.sl.cg1, this.sl.zeroX]) ph[k] = "cg-vektor";
    for (const pairs of Object.values(this.sl.red)) for (const [a, b] of pairs) ph[a] = ph[b] = "reduktion";
    for (const k of this.sl.scalars) ph[k] = "reduktion";
    for (const set of level)
      set.forEach((s, l) => {
        const name = `mg-L${l}`;
        for (const k of [s.color[0], s.color[1], s.down, s.prolong, s.coarse]) ph[k] = name;
      });
  }

  private disp(
    pass: GPUComputePassEncoder,
    pipe: Pipe,
    slot: number,
    prm: ParamSlot,
    gx: number,
    gy = 1,
  ): void {
    markPhase(pass, pipe === "coarsen" ? "mg-aufbau" : (this.slotPhase[slot] ?? "mg"));
    pass.setPipeline(this.pipes[pipe]);
    pass.setBindGroup(0, this.mainGroup);
    pass.setBindGroup(1, this.uniGroup, [slot * STRIDE, prm * STRIDE]);
    pass.dispatchWorkgroups(gx, gy);
  }

  private grid2(nx: number, ny: number): [number, number] {
    return [Math.ceil(nx / WG2), Math.ceil(ny / WG2)];
  }

  /** Workgroups eines Farb-Halbschritts: nur die Zellen einer Farbe (⌈nx/2⌉ je Zeile, Task_65) */
  private gridColor(nx: number, ny: number): [number, number] {
    return [Math.ceil(Math.ceil(nx / 2) / WG2), Math.ceil(ny / WG2)];
  }

  /** Grobe Ebenen aus dem Operator der feinsten Ebene neu aufbauen (nur bei Problemänderung). */
  encodeRebuild(pass: GPUComputePassEncoder): void {
    for (let l = 0; l + 1 < this.levels.length; l++) {
      const C = this.levels[l + 1] as Level;
      const s = this.sl.level[0]?.[l]?.down as number;
      this.disp(pass, "coarsen", s, 0, ...this.grid2(C.nx, C.ny));
    }
  }

  /**
   * z = B r: ein V-Zyklus (Startwert 0, symmetrisch). Der erste Halbschritt je Ebene liest x nicht (ersetzt das
   * Nullsetzen), die Ebenen ab `coarseLevel` (Seiten ≤ 32) rechnet ein Dispatch (Task_65). `skip` = 1: Teil einer
   * CG-Iteration, nach Konvergenz übersprungen.
   */
  encodeVCycle(pass: GPUComputePassEncoder, prm: ParamSlot, skip: 0 | 1 = 0, l = 0): void {
    const s = this.sl.level[skip]?.[l] as (typeof this.sl.level)[number][number];
    if (l === this.coarseLevel) {
      this.disp(pass, "coarse_vcycle", s.coarse, prm, 1);
      return;
    }
    const L = this.levels[l] as Level;
    const [gx, gy] = this.gridColor(L.nx, L.ny);
    for (let k = 0; k < this.sweeps; k++) {
      this.disp(pass, k === 0 ? "rbgs_first" : "rbgs", s.color[0], prm, gx, gy);
      this.disp(pass, "rbgs", s.color[1], prm, gx, gy);
    }
    // die gröbste Ebene (1 × 1) liegt immer in den Grobebenen: es gibt eine gröbere Ebene
    const C = this.levels[l + 1] as Level;
    this.disp(pass, "restrict_res", s.down, prm, ...this.grid2(C.nx, C.ny));
    this.encodeVCycle(pass, prm, skip, l + 1);
    this.disp(pass, "prolong", s.prolong, prm, ...this.grid2(L.nx, L.ny));
    for (let k = 0; k < this.sweeps; k++) {
      this.disp(pass, "rbgs", s.color[1], prm, gx, gy);
      this.disp(pass, "rbgs", s.color[0], prm, gx, gy);
    }
  }

  private reduce(
    pass: GPUComputePassEncoder,
    which: keyof typeof this.sl.red,
    prm: ParamSlot,
    skip: 0 | 1 = 0,
  ): void {
    const [a, b] = this.sl.red[which][skip] as [number, number];
    this.disp(pass, "red_partial", a, prm, this.sl.groups);
    this.disp(pass, "red_final", b, prm, 1);
  }

  private scal(pass: GPUComputePassEncoder, mode: number, prm: ParamSlot): void {
    this.disp(pass, "scalars", this.sl.scalars[mode] as number, prm, 1);
  }

  private cg2(pass: GPUComputePassEncoder, pipe: Pipe, prm: ParamSlot, skip: 0 | 1 = 0): void {
    this.disp(pass, pipe, this.sl.cg[skip], prm, ...this.grid2(this.nx, this.ny));
  }
  private cg1(pass: GPUComputePassEncoder, pipe: Pipe, prm: ParamSlot, skip: 0 | 1 = 0): void {
    this.disp(pass, pipe, this.sl.cg1[skip], prm, Math.ceil(this.n / WG1));
  }

  /** Beginn: x = 0, r = b, ‖b‖, z = B r, p = z. */
  encodeBegin(pass: GPUComputePassEncoder, prm: ParamSlot): void {
    this.disp(pass, "zero", this.sl.zeroX, prm, Math.ceil(this.n / WG1));
    this.cg2(pass, "cg_residual", prm);
    this.reduce(pass, "bb", prm);
    this.encodeVCycle(pass, prm);
    this.reduce(pass, "rz", prm);
    this.scal(pass, 0, prm);
    this.cg1(pass, "cg_p", prm);
  }

  /**
   * `count` CG-Iterationen (nach Konvergenz wirkungslos: α = β = 0; die Vektor-, Glätter- und Reduktionskerne
   * kehren dann sofort zurück, Task_65 – ihr Ergebnis würde nicht verwendet).
   */
  encodeIterations(pass: GPUComputePassEncoder, prm: ParamSlot, count: number): void {
    for (let k = 0; k < count; k++) {
      this.cg2(pass, "cg_apply", prm, 1);
      this.reduce(pass, "pq", prm, 1);
      this.scal(pass, 1, prm);
      this.cg1(pass, "cg_xr", prm, 1);
      this.encodeVCycle(pass, prm, 1);
      this.reduce(pass, "rz", prm, 1);
      this.scal(pass, 3, prm);
      this.cg1(pass, "cg_p", prm, 1);
    }
  }

  /**
   * Wahres Residuum r = b − A x, z = B r und Status (1 konvergiert, 2 nicht – dann ist ein Neustart
   * mit diesem r, z möglich).
   */
  encodeFinish(pass: GPUComputePassEncoder, prm: ParamSlot): void {
    this.cg2(pass, "cg_residual", prm);
    this.encodeVCycle(pass, prm);
    this.reduce(pass, "rz", prm);
    this.reduce(pass, "dx", prm);
    this.scal(pass, 4, prm);
  }

  /** Neustart mit dem wahren Residuum (nach `encodeFinish` mit Status 2). */
  encodeRestart(pass: GPUComputePassEncoder, prm: ParamSlot): void {
    this.scal(pass, 6, prm);
    this.cg1(pass, "cg_p", prm);
  }

  /** Grobkorrektur entlang der Konstanten: Σ r = 0 auf aktiven Zellen (exakte Bilanz, Abschnitt 3.4). */
  encodeDeflate(pass: GPUComputePassEncoder, prm: ParamSlot): void {
    this.reduce(pass, "sumr", prm);
    this.reduce(pass, "sink", prm);
    this.scal(pass, 5, prm);
    this.cg1(pass, "cg_deflate", prm);
  }

  /** Statistik für die Ampel: max |x|, Status, Iterationen (nach encodeFinish). */
  encodeStats(pass: GPUComputePassEncoder, prm: ParamSlot): void {
    this.reduce(pass, "maxx", prm);
    this.scal(pass, 7, prm);
  }

  /** Vollständiger Lösevorgang mit fester Iterationszahl in einem Pass (Zeitschritte ohne Readback). */
  encodeSolve(pass: GPUComputePassEncoder, prm: ParamSlot, iterations: number): void {
    this.encodeBegin(pass, prm);
    this.encodeIterations(pass, prm, iterations);
    this.encodeFinish(pass, prm);
    this.encodeDeflate(pass, prm);
    this.encodeStats(pass, prm);
  }

  /** Kopiert den Status (16 Floats ab 0) nach `dst` ab `offset`. */
  copyStatus(encoder: GPUCommandEncoder, dst: GPUBuffer, offset: number): void {
    encoder.copyBufferToBuffer(this.sc, 0, dst, offset, STATUS_BYTES);
  }

  /** Kopiert die Statistik (5 Floats) nach `dst` ab `offset` und setzt sie zurück. */
  copyAndClearStats(encoder: GPUCommandEncoder, dst: GPUBuffer, offset: number): void {
    encoder.copyBufferToBuffer(this.sc, SC.stats * 4, dst, offset, STATS_FLOATS * 4 + 12);
    encoder.clearBuffer(this.sc, SC.stats * 4, 8 * 4);
  }

  static parseStats(d: Float32Array, o: number): MgStats {
    return {
      worstEta: d[o] as number,
      failed: d[o + 1] as number,
      maxDelta: d[o + 2] as number,
      iterations: d[o + 3] as number,
      solves: d[o + 4] as number,
    };
  }

  /** Liest den Status asynchron (nach der Übermittlung der kodierten Arbeit). */
  async readStatus(): Promise<MgSolveStatus> {
    const st =
      this.staging ??
      this.device.createBuffer({
        label: "mg-status",
        size: STATUS_BYTES,
        usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
      });
    this.staging = null;
    const enc = this.device.createCommandEncoder({ label: "mg-status" });
    this.copyStatus(enc, st, 0);
    this.device.queue.submit([enc.finish()]);
    await st.mapAsync(GPUMapMode.READ);
    const d = new Float32Array(st.getMappedRange().slice(0));
    st.unmap();
    this.staging = st;
    const status = d[SC.status] as number;
    return {
      iterations: d[SC.it] as number,
      eta: d[SC.eta] as number,
      etaTrue: d[SC.etaTrue] as number,
      floor: d[SC.floor] as number,
      done: (d[SC.done] as number) !== 0,
      status: status === 1 ? 1 : status === 2 ? 2 : 0,
    };
  }

  destroy(): void {
    for (const b of [this.opsBuffer, this.vBuffer, this.sc, this.lvBuf, this.prmBuf]) b.destroy();
    this.staging?.destroy();
  }
}
