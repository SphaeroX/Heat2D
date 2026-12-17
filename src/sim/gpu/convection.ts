// Gekoppelte Teilschritte Strömung + Temperatur auf der GPU (Task_14). Ablauf je Teilschritt
// (Aufarbeitung docs/research/Task_14-konvektion-kopplung.md, 3.2/3.3):
//   Pass 1: Δt (CFL) → Kraftfeld (Auftrieb aus Tⁿ, Ventilatoren) → Strömungsstufen + Projektion + Uhr
//   Kopie Δt aus der Strömungsuhr in den τ-Puffer der Wärmestufen
//   Pass 2: Flächenflüsse aus uⁿ⁺¹ → A(Y₀) → Heun-Stufe 1 → A(Y₁) → Heun-Stufe 2
// f64-Orakel: src/sim/ref/convection.ts.

import { type SideValues, shiftInflow, sideArray } from "../inflow";
import { type BuoyancyGravity, type FanNodes, isDefaultBuoyancy } from "../ref/convection";
import { uIndex, vIndex } from "../ref/flow";
import shaderCode from "./convection.wgsl?raw";
import type { GpuFlowSolver } from "./flow";
import type { GpuHeatSolver } from "./heat-solver";
import { computePipeline, computeRecipe, shaderModule } from "./pipelines";
import { beginComputePass, type GpuProfiler, markPhase } from "./profiler";
import { type GpuScalarSpec, GpuScalars } from "./scalar";

const WG2 = 16;
/** Größe des Uniform-Puffers `Prm` (convection.wgsl) */
const PRM_BYTES = 80;

export interface ConvectionGpuParams {
  /** g β, m/(s²·K) */
  gBeta: number;
  /** Bezugstemperatur und Temperatur einströmenden Fluids, K */
  tb: number;
  /** Temperatur einströmenden Fluids je Seite (Task_63), K; fehlt: `tb` an allen Seiten */
  tin?: SideValues;
  /** ρ c_p des Fluids, J/(m³·K) */
  cf: number;
  /** Richtung der Schwerkraft (Task_32), wie im f64-Löser; fehlt: −y */
  gravity?: BuoyancyGravity;
}

type Pipe = "force_buoy" | "force" | "faceflux" | "advect";
const USES: Record<Pipe, number[]> = {
  force_buoy: [2, 3, 5, 14],
  force: [0, 1, 2, 3, 4, 6],
  faceflux: [0, 1, 2, 3, 7],
  advect: [7, 8, 9, 10, 11, 12, 13],
};

// Pipelines als Rezepte (Task_68: Vorbau mit create…PipelineAsync, danach aus der Ablage)
const RECIPES = Object.fromEntries(
  (Object.keys(USES) as Pipe[]).map((name) => [
    name,
    computeRecipe(`conv-${name}`, (device) => ({
      label: `conv-${name}`,
      layout: "auto",
      compute: { module: shaderModule(device, "convection.wgsl", shaderCode), entryPoint: name },
    })),
  ]),
) as Record<Pipe, ReturnType<typeof computeRecipe>>;
/** Pipelines der Kopplung Strömung ↔ Temperatur (Task_68: Vorbau) */
export const CONVECTION_PIPELINES = Object.values(RECIPES);

export class GpuConvection {
  private readonly device: GPUDevice;
  readonly heat: GpuHeatSolver;
  readonly flow: GpuFlowSolver;
  private readonly pipes: Record<Pipe, GPUComputePipeline>;
  /** groups[pipe][parität] (Gruppe 0) */
  private readonly groups: Record<Pipe, [GPUBindGroup, GPUBindGroup]>;
  private readonly prmGroups: {
    force_buoy: GPUBindGroup;
    force: GPUBindGroup;
    faceflux: GPUBindGroup;
    advect: [GPUBindGroup, GPUBindGroup];
  };
  private readonly prm: [GPUBuffer, GPUBuffer];
  private readonly fl: GPUBuffer;
  private fan: GPUBuffer;
  /** je Knoten (Ziel, Gewicht, Partikelkraft, –) */
  private fanData: Float32Array<ArrayBuffer>;
  private anyFan = false;
  private anyForce = false;
  private params: ConvectionGpuParams;
  private hasFans = false;
  private destroyed = false;
  /** passive Skalare (Task_60), angelegt beim ersten `setScalars` */
  private scalarSet: GpuScalars | null = null;
  /** Platzhalter für Bindung 14 ohne Skalar mit Auftriebsanteil */
  private readonly qDummy: GPUBuffer;
  /** Auftriebsanteil des gebundenen Skalars (Task_61), 0 = keiner */
  private qr = 0;
  private readonly resources: (c: 0 | 1) => Record<number, GPUBuffer>;
  /** Profiler (Task_64): null = aus (heutige Kodierung), sonst Pässe je Phase mit Zeitstempeln */
  profiler: GpuProfiler | null = null;

  private constructor(
    device: GPUDevice,
    heat: GpuHeatSolver,
    flow: GpuFlowSolver,
    params: ConvectionGpuParams,
  ) {
    if (heat.nx !== flow.nx || heat.ny !== flow.ny) throw new Error("Wärme- und Strömungsgitter verschieden");
    this.device = device;
    this.heat = heat;
    this.flow = flow;
    this.params = { ...params };
    const { nx, ny } = flow;
    const nU = (nx + 1) * ny;
    const nV = nx * (ny + 1);
    const st = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST;
    this.fl = device.createBuffer({ label: "conv-flux", size: (nU + nV) * 4, usage: st });
    this.fan = device.createBuffer({ label: "conv-fan", size: (nU + nV) * 16, usage: st });
    this.fanData = new Float32Array(4 * (nU + nV));
    this.qDummy = device.createBuffer({ label: "conv-q-dummy", size: 16, usage: st });
    const ub = (label: string) =>
      device.createBuffer({
        label,
        size: PRM_BYTES,
        usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
      });
    this.prm = [ub("conv-prm-1"), ub("conv-prm-2")];
    const fb = flow.buffers;
    const hb = heat.couplingBuffers();
    const T = heat.buffers;
    const res = (c: 0 | 1): Record<number, GPUBuffer> => ({
      0: fb.u,
      1: fb.v,
      2: fb.gu,
      3: fb.gv,
      4: fb.clock,
      5: T[c],
      6: this.fan,
      7: this.fl,
      8: T[c],
      9: hb.d1,
      10: hb.cell,
      11: hb.adv,
      12: hb.bnd,
      13: hb.m0,
      14: this.qDummy,
    });
    this.resources = res;
    this.pipes = {} as Record<Pipe, GPUComputePipeline>;
    this.groups = {} as Record<Pipe, [GPUBindGroup, GPUBindGroup]>;
    for (const name of Object.keys(USES) as Pipe[]) {
      const pipe = computePipeline(device, RECIPES[name]);
      this.pipes[name] = pipe;
      this.groups[name] = ([0, 1] as const).map((c) =>
        device.createBindGroup({
          layout: pipe.getBindGroupLayout(0),
          entries: USES[name].map((binding) => ({
            binding,
            resource: { buffer: res(c)[binding] as GPUBuffer },
          })),
        }),
      ) as [GPUBindGroup, GPUBindGroup];
    }
    const g1 = (pipe: Pipe, prm: GPUBuffer, tau: boolean) =>
      device.createBindGroup({
        layout: this.pipes[pipe].getBindGroupLayout(1),
        entries: [
          { binding: 0, resource: { buffer: prm } },
          ...(tau ? [{ binding: 1, resource: { buffer: hb.tau } }] : []),
        ],
      });
    this.prmGroups = {
      force_buoy: g1("force_buoy", this.prm[0], false),
      force: g1("force", this.prm[0], false),
      faceflux: g1("faceflux", this.prm[0], false),
      advect: [g1("advect", this.prm[0], true), g1("advect", this.prm[1], true)],
    };
    this.writeParams();
    heat.setExternalClock({ buffer: fb.clock, offset: 4 });
  }

  static create(
    device: GPUDevice,
    heat: GpuHeatSolver,
    flow: GpuFlowSolver,
    params: ConvectionGpuParams,
  ): GpuConvection {
    return new GpuConvection(device, heat, flow, params);
  }

  /**
   * Passive Skalare (Task_60) mit denselben Flächenflüssen und demselben Δt wie T; leere Liste schaltet ab.
   * Geometrie aus der aktuellen Strömung; nach `flow.setProblem` `refreshScalarGeometry` aufrufen.
   */
  setScalars(specs: readonly GpuScalarSpec[]): void {
    if (specs.length === 0 && !this.scalarSet) return;
    if (!this.scalarSet) {
      const { nx, ny } = this.flow;
      const { dx, dy } = this.flow.problem.grid;
      this.scalarSet = new GpuScalars(this.device, { nx, ny, dx, dy }, this.fl, this.flow.buffers.clock);
    }
    this.scalarSet.setGeometry(this.flow.problem, this.flow.geometry);
    this.scalarSet.setFields(specs);
    // Auftriebsanteil (Task_61): erster Skalar mit r ≠ 0 an Bindung 14 des Auftriebspasses
    const k = specs.findIndex((s) => s.buoyancy !== undefined && s.buoyancy !== 0);
    const wq = k >= 0 ? this.scalarSet.buffer(k) : null;
    this.qr = wq ? (specs[k]?.buoyancy as number) : 0;
    this.bindBuoyancy(wq ?? this.qDummy);
    this.writeParams();
  }

  private bindBuoyancy(wq: GPUBuffer): void {
    const pipe = this.pipes.force_buoy;
    this.groups.force_buoy = ([0, 1] as const).map((c) =>
      this.device.createBindGroup({
        layout: pipe.getBindGroupLayout(0),
        entries: USES.force_buoy.map((binding) => ({
          binding,
          resource: { buffer: binding === 14 ? wq : (this.resources(c)[binding] as GPUBuffer) },
        })),
      }),
    ) as [GPUBindGroup, GPUBindGroup];
  }

  /** ε_eff und θ der Skalare nach einem Neuaufbau der Strömung nachführen. */
  refreshScalarGeometry(): void {
    if (this.scalarSet && this.scalarSet.count > 0)
      this.scalarSet.setGeometry(this.flow.problem, this.flow.geometry);
  }

  /** Skalare (null, solange keine angelegt sind). */
  get scalars(): GpuScalars | null {
    return this.scalarSet && this.scalarSet.count > 0 ? this.scalarSet : null;
  }

  /** Volumenströme je MAC-Fläche aus dem letzten Teilschritt (erst u-, dann v-Flächen; Task_37) */
  get faceFluxes(): GPUBuffer {
    return this.fl;
  }

  get parameters(): ConvectionGpuParams {
    return { ...this.params };
  }

  setParams(p: ConvectionGpuParams): void {
    this.params = { ...p };
    this.writeParams();
  }

  private writeParams(): void {
    const { nx, ny } = this.flow;
    const { dx, dy } = this.flow.problem.grid;
    for (const stage of [1, 2] as const) {
      const buf = new ArrayBuffer(PRM_BYTES);
      const u = new Uint32Array(buf);
      const f = new Float32Array(buf);
      u[0] = nx;
      u[1] = ny;
      u[2] = stage === 1 ? 1 : 0;
      u[3] = this.hasFans ? 1 : 0;
      f[4] = dx;
      f[5] = dy;
      f[6] = this.params.gBeta;
      f[7] = this.params.tb - this.heat.tRef;
      f[8] = this.params.cf;
      f[9] = 0.5;
      const g = this.params.gravity;
      if (g && !isDefaultBuoyancy(g)) {
        u[12] = g.kind === "uniform" ? 1 : 2;
        f[10] = g.kind === "uniform" ? -this.params.gBeta * g.x : g.x;
        f[11] = g.kind === "uniform" ? -this.params.gBeta * g.y : g.y;
      }
      f[13] = this.qr;
      f.set(sideArray(shiftInflow(this.params.tin ?? this.params.tb, this.heat.tRef)), 16);
      this.device.queue.writeBuffer(this.prm[stage - 1] as GPUBuffer, 0, buf);
    }
  }

  /** Ventilator-Vorgaben je Knoten (Indizes wie ref/flow.ts); null = keine. */
  setFans(nodes: FanNodes | null): void {
    const { nx, ny } = this.flow;
    const nU = (nx + 1) * ny;
    const nV = nx * (ny + 1);
    const d = this.fanData;
    let any = false;
    for (let k = 0; k < nU + nV; k++) {
      d[4 * k] = 0;
      d[4 * k + 1] = 0;
    }
    if (nodes) {
      for (let k = 0; k < nU; k++) {
        d[4 * k] = nodes.uTarget[k] as number;
        d[4 * k + 1] = nodes.uWeight[k] as number;
        if (d[4 * k + 1] !== 0) any = true;
      }
      for (let k = 0; k < nV; k++) {
        d[4 * (nU + k)] = nodes.vTarget[k] as number;
        d[4 * (nU + k) + 1] = nodes.vWeight[k] as number;
        if (d[4 * (nU + k) + 1] !== 0) any = true;
      }
    }
    this.anyFan = any;
    this.flushFans();
  }

  /**
   * Volumenkraft der Partikel je Masse (m/s²) an den Knoten (Task_39, Indizes wie ref/flow.ts), konstant bis
   * zum nächsten Aufruf; null = keine.
   */
  setParticleForce(f: { u: ArrayLike<number>; v: ArrayLike<number> } | null): void {
    const { nx, ny } = this.flow;
    const nU = (nx + 1) * ny;
    const nV = nx * (ny + 1);
    if (!f && !this.anyForce) return;
    const d = this.fanData;
    let any = false;
    for (let k = 0; k < nU; k++) {
      d[4 * k + 2] = f ? (f.u[k] as number) : 0;
      if (d[4 * k + 2] !== 0) any = true;
    }
    for (let k = 0; k < nV; k++) {
      d[4 * (nU + k) + 2] = f ? (f.v[k] as number) : 0;
      if (d[4 * (nU + k) + 2] !== 0) any = true;
    }
    this.anyForce = any;
    this.flushFans();
  }

  private flushFans(): void {
    this.device.queue.writeBuffer(this.fan, 0, this.fanData);
    const on = this.anyFan || this.anyForce;
    if (on !== this.hasFans) {
      this.hasFans = on;
      this.writeParams();
    }
  }

  /** `n` gekoppelte Teilschritte (Δt je Teilschritt auf der GPU, kein Readback). */
  encodeSteps(encoder: GPUCommandEncoder, n: number): void {
    if (this.destroyed) return;
    const { nx, ny } = this.flow;
    const gx2 = Math.ceil((nx + 1) / WG2);
    const gy2 = Math.ceil((ny + 1) / WG2);
    const cx = Math.ceil(nx / WG2);
    const cy = Math.ceil(ny / WG2);
    const clock = this.flow.buffers.clock;
    const tau = this.heat.couplingBuffers().tau;
    for (let s = 0; s < n; s++) {
      const c = this.heat.currentIndex;
      const p1 = beginComputePass(encoder, "conv-flow", this.profiler);
      this.flow.encodeRebuildIfPending(p1);
      this.flow.encodeSubstep(
        p1,
        (pass) => {
          if (!this.hasFans) return;
          markPhase(pass, "kraft");
          pass.setPipeline(this.pipes.force);
          pass.setBindGroup(0, this.groups.force[c]);
          pass.setBindGroup(1, this.prmGroups.force);
          pass.dispatchWorkgroups(gx2, gy2);
        },
        (pass) => {
          markPhase(pass, "kraft");
          pass.setPipeline(this.pipes.force_buoy);
          pass.setBindGroup(0, this.groups.force_buoy[c]);
          pass.setBindGroup(1, this.prmGroups.force_buoy);
          pass.dispatchWorkgroups(gx2, gy2);
        },
      );
      p1.end();
      encoder.copyBufferToBuffer(clock, 0, tau, 0, 4);
      const p2 = beginComputePass(encoder, "conv-heat", this.profiler);
      markPhase(p2, "waerme");
      p2.setPipeline(this.pipes.faceflux);
      p2.setBindGroup(0, this.groups.faceflux[c]);
      p2.setBindGroup(1, this.prmGroups.faceflux);
      p2.dispatchWorkgroups(gx2, gy2);
      for (const stage of [1, 2] as const) {
        markPhase(p2, "waerme");
        p2.setPipeline(this.pipes.advect);
        p2.setBindGroup(0, this.groups.advect[c]);
        p2.setBindGroup(1, this.prmGroups.advect[stage - 1]);
        p2.dispatchWorkgroups(cx, cy);
        this.heat.encodeCoupledStage(p2, stage);
      }
      this.scalarSet?.encode(p2);
      p2.end();
      this.heat.finishCoupledStep();
    }
  }

  step(n: number): void {
    const enc = this.device.createCommandEncoder({ label: "conv-step" });
    this.encodeSteps(enc, n);
    this.device.queue.submit([enc.finish()]);
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.heat.setExternalClock(null);
    this.scalarSet?.destroy();
    for (const b of [this.fl, this.fan, this.qDummy, ...this.prm]) b.destroy();
  }
}

/** Ventilatorgebiet: Rahmenrechteck (Mittelpunkt, Breite quer, Länge entlang der Achse, Winkel), Geschwindigkeit, ab Task_30 Richtung und Form. */
export interface FanSpec {
  x: number;
  y: number;
  /** Abmessung quer zur Blasrichtung, m */
  width: number;
  /** Abmessung in Blasrichtung, m */
  length: number;
  /** Blasrichtung gegen +x, rad */
  angle: number;
  /** Zielgeschwindigkeit, m/s */
  speed: number;
  /** Blasrichtung gegen +x, rad (Task_30); fehlt: `angle` (bisheriges Verhalten) */
  direction?: number;
  /**
   * Tatsächliche Form im Rahmen (Task_30), Koordinaten l entlang und w quer zur Rahmenachse `angle`,
   * Ursprung Rahmenmitte; fehlt: das Rechteck length × width. `rings`: geschlossene Linienzüge
   * (l, w, l, w, …), gerade-ungerade.
   */
  region?: { kind: "ellipse" } | { kind: "rings"; rings: readonly Float64Array[] };
}

function inRings(rings: readonly Float64Array[], u: number, v: number): boolean {
  let inside = false;
  for (const l of rings) {
    const n = l.length / 2;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const xi = l[2 * i] as number;
      const yi = l[2 * i + 1] as number;
      const xj = l[2 * j] as number;
      const yj = l[2 * j + 1] as number;
      if (yi > v !== yj > v && u < ((xj - xi) * (v - yi)) / (yj - yi) + xi) inside = !inside;
    }
  }
  return inside;
}

/** Gewicht = Anteil des Knotens im Ventilatorgebiet (4×4-Abtastung der Knotenzelle gegen die echte Form). */
export function fanNodes(
  grid: { nx: number; ny: number; dx: number; dy: number },
  fans: readonly FanSpec[],
): FanNodes | null {
  if (fans.length === 0) return null;
  const { nx, ny, dx, dy } = grid;
  const nU = (nx + 1) * ny;
  const nV = nx * (ny + 1);
  const out: FanNodes = {
    uTarget: new Float64Array(nU),
    uWeight: new Float64Array(nU),
    vTarget: new Float64Array(nV),
    vWeight: new Float64Array(nV),
  };
  const S = 4;
  const cover = (f: FanSpec, x0: number, y0: number): number => {
    const c = Math.cos(f.angle);
    const s = Math.sin(f.angle);
    let hit = 0;
    for (let a = 0; a < S; a++) {
      for (let b = 0; b < S; b++) {
        const px = x0 + ((a + 0.5) / S - 0.5) * dx - f.x;
        const py = y0 + ((b + 0.5) / S - 0.5) * dy - f.y;
        const l = px * c + py * s;
        const w = -px * s + py * c;
        const reg = f.region;
        if (!reg) {
          if (Math.abs(l) <= f.length / 2 && Math.abs(w) <= f.width / 2) hit++;
        } else if (reg.kind === "ellipse") {
          if ((2 * l) ** 2 / f.length ** 2 + (2 * w) ** 2 / f.width ** 2 <= 1) hit++;
        } else if (inRings(reg.rings, l, w)) hit++;
      }
    }
    return hit / (S * S);
  };
  for (const f of fans) {
    const dir = f.direction ?? f.angle;
    const ux = f.speed * Math.cos(dir);
    const uy = f.speed * Math.sin(dir);
    const r = Math.hypot(f.length, f.width) / 2 + Math.max(dx, dy);
    const i0 = Math.max(0, Math.floor((f.x - r) / dx));
    const i1 = Math.min(nx, Math.ceil((f.x + r) / dx));
    const j0 = Math.max(0, Math.floor((f.y - r) / dy));
    const j1 = Math.min(ny, Math.ceil((f.y + r) / dy));
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        if (j < ny) {
          const w = cover(f, i * dx, (j + 0.5) * dy);
          const k = uIndex(nx, i, j);
          if (w > (out.uWeight[k] as number)) {
            out.uWeight[k] = w;
            out.uTarget[k] = ux;
          }
        }
        if (i < nx) {
          const w = cover(f, (i + 0.5) * dx, j * dy);
          const k = vIndex(nx, i, j);
          if (w > (out.vWeight[k] as number)) {
            out.vWeight[k] = w;
            out.vTarget[k] = uy;
          }
        }
      }
    }
  }
  return out;
}
