// Strömungs-Overlays (Task_15): Tracer-Partikel und Stromlinien. Rechnen auf der GPU (flow-overlay.wgsl,
// Zeitschritt aus der Strömungsuhr ohne Readback), Zeichnen in den Overlay-Canvas über Isothermen/Pfeilen
// (Ladeoperation „load“). Kein DOM.

import {
  type ComputeRecipe,
  computePipeline,
  computeRecipe,
  type RenderRecipe,
  renderPipeline,
  renderRecipe,
  shaderModule,
} from "../sim/gpu/pipelines";
import shaderCode from "./flow-overlay.wgsl?raw";
import type { OverlayView } from "./overlay";

const WG = 64;
/** Partikelzahl (Standard) */
export const TRACER_COUNT = 6000;
/** Punkte je Stromlinie */
export const STREAM_POINTS = 64;
/** Saatpunkte auf der längeren Gebietsseite */
export const STREAM_SEEDS = 22;

/** Strömungsquelle: MAC-Geschwindigkeiten, Fluidanteile je Zelle und Uhr (thi, tlo an Index 1, 2). */
export interface FlowOverlaySource {
  nx: number;
  ny: number;
  dx: number;
  dy: number;
  u: GPUBuffer;
  v: GPUBuffer;
  clock: GPUBuffer;
}

export interface FlowOverlayOptions {
  tracers: boolean;
  streamlines: boolean;
}

interface FlowOverlayRecipes {
  tracers: ComputeRecipe;
  time: ComputeRecipe;
  lines: ComputeRecipe;
  dots: RenderRecipe;
  segs: RenderRecipe;
}
const recipeCache = new Map<GPUTextureFormat, FlowOverlayRecipes>();
function flowOverlayRecipes(format: GPUTextureFormat): FlowOverlayRecipes {
  let r = recipeCache.get(format);
  if (r) return r;
  const comp = (entryPoint: string) =>
    computeRecipe(`flow-ov-${entryPoint}`, (device) => ({
      label: `flow-ov-${entryPoint}`,
      layout: "auto",
      compute: { module: shaderModule(device, "flow-overlay.wgsl", shaderCode), entryPoint },
    }));
  const blend: GPUBlendState = {
    color: { srcFactor: "one", dstFactor: "one-minus-src-alpha", operation: "add" },
    alpha: { srcFactor: "one", dstFactor: "one-minus-src-alpha", operation: "add" },
  };
  const render = (vs: string, fs: string) =>
    renderRecipe(`flow-ov-${vs}|${format}`, (device) => {
      const module = shaderModule(device, "flow-overlay.wgsl", shaderCode);
      return {
        label: `flow-ov-${vs}`,
        layout: "auto",
        vertex: { module, entryPoint: vs },
        fragment: { module, entryPoint: fs, targets: [{ format, blend }] },
        primitive: { topology: "triangle-list" },
      };
    });
  r = {
    tracers: comp("tracers"),
    time: comp("tracers_time"),
    lines: comp("streamlines"),
    dots: render("vs_dot", "fs_dot"),
    segs: render("vs_seg", "fs_seg"),
  };
  recipeCache.set(format, r);
  return r;
}

/** Pipelines der Strömungs-Overlays (Task_68: Vorbau) je Zielformat */
export function flowOverlayPipelines(format: GPUTextureFormat): (ComputeRecipe | RenderRecipe)[] {
  return Object.values(flowOverlayRecipes(format));
}

export class FlowOverlay {
  private readonly device: GPUDevice;
  private readonly pipes: {
    tracers: GPUComputePipeline;
    time: GPUComputePipeline;
    lines: GPUComputePipeline;
    dots: GPURenderPipeline;
    segs: GPURenderPipeline;
  };
  private readonly cbuf: GPUBuffer;
  private readonly rbuf: GPUBuffer;
  private particles: GPUBuffer;
  private readonly ts: GPUBuffer;
  private lines: GPUBuffer;
  private fluid: GPUBuffer | null = null;
  private src: FlowOverlaySource | null = null;
  private groups: { c: GPUBindGroup; r: GPUBindGroup } | null = null;
  private opts: FlowOverlayOptions = { tracers: false, streamlines: false };
  private view: OverlayView | null = null;
  private seeds: [number, number] = [1, 1];
  private frame = 0;
  private life = 4;
  private frozen = false;
  private destroyed = false;
  readonly count: number;

  constructor(device: GPUDevice, format: GPUTextureFormat, count = TRACER_COUNT) {
    this.device = device;
    this.count = count;
    const r = flowOverlayRecipes(format);
    this.pipes = {
      tracers: computePipeline(device, r.tracers),
      time: computePipeline(device, r.time),
      lines: computePipeline(device, r.lines),
      dots: renderPipeline(device, r.dots),
      segs: renderPipeline(device, r.segs),
    };
    const st = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC;
    this.cbuf = device.createBuffer({
      label: "flow-ov-c",
      size: 48,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    this.rbuf = device.createBuffer({
      label: "flow-ov-r",
      size: 48,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    this.particles = device.createBuffer({
      label: "flow-ov-particles",
      size: Math.max(16, count * 16),
      usage: st,
    });
    this.ts = device.createBuffer({ label: "flow-ov-time", size: 16, usage: st });
    this.lines = device.createBuffer({ label: "flow-ov-lines", size: 16, usage: st });
  }

  /** Strömungsquelle und Fluidanteile je Zelle (0…1). Setzt die Partikel zurück. */
  setSource(src: FlowOverlaySource, fluid: ArrayLike<number>): void {
    const sameGrid = this.src && this.src.nx === src.nx && this.src.ny === src.ny;
    this.src = src;
    if (!sameGrid || !this.fluid) {
      this.fluid?.destroy();
      this.fluid = this.device.createBuffer({
        label: "flow-ov-fluid",
        size: Math.max(16, src.nx * src.ny * 4),
        usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
      });
      const L = Math.max(src.nx * src.dx, src.ny * src.dy);
      const sx = Math.max(2, Math.round((STREAM_SEEDS * src.nx * src.dx) / L));
      const sy = Math.max(2, Math.round((STREAM_SEEDS * src.ny * src.dy) / L));
      this.seeds = [sx, sy];
      this.lines.destroy();
      this.lines = this.device.createBuffer({
        label: "flow-ov-lines",
        size: sx * sy * STREAM_POINTS * 8,
        usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC,
      });
    }
    this.device.queue.writeBuffer(this.fluid, 0, Float32Array.from(fluid));
    this.resetParticles();
    this.groups = null;
  }

  /** Partikel beim nächsten Bild neu verteilen (Reset, neue Szene). */
  resetParticles(): void {
    this.device.queue.writeBuffer(this.ts, 0, new Float32Array([0, 0, 0, 0]));
  }

  /** Basislebensdauer der Partikel in s (aus Gebietsgröße und Geschwindigkeit). */
  setLifetime(seconds: number): void {
    if (Number.isFinite(seconds) && seconds > 0) this.life = seconds;
  }

  setOptions(o: FlowOverlayOptions): void {
    this.opts = { ...o };
  }

  get options(): FlowOverlayOptions {
    return { ...this.opts };
  }

  setView(v: OverlayView): void {
    this.view = v;
  }

  /** Nur für Tests: Partikel setzen (x, y in Zellkoordinaten, Alter, Lebensdauer) und Neusetzen abschalten. */
  setParticlesForTest(data: Float32Array, frozen = true): void {
    this.device.queue.writeBuffer(this.particles, 0, data);
    this.frozen = frozen;
  }

  /** Nur für Tests: Zeitbezug setzen (gültig, letzte Strömungszeit t). */
  setTimeForTest(t: number): void {
    this.device.queue.writeBuffer(this.ts, 0, new Float32Array([t, 1, 0, 0]));
  }

  async readParticles(): Promise<Float32Array> {
    return this.read(this.particles, this.count * 16);
  }

  async readLines(): Promise<{ data: Float32Array; seeds: [number, number]; k: number }> {
    const [sx, sy] = this.seeds;
    return {
      data: await this.read(this.lines, sx * sy * STREAM_POINTS * 8),
      seeds: this.seeds,
      k: STREAM_POINTS,
    };
  }

  private async read(src: GPUBuffer, bytes: number): Promise<Float32Array> {
    const st = this.device.createBuffer({
      size: bytes,
      usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
    });
    const enc = this.device.createCommandEncoder();
    enc.copyBufferToBuffer(src, 0, st, 0, bytes);
    this.device.queue.submit([enc.finish()]);
    await st.mapAsync(GPUMapMode.READ);
    const d = new Float32Array(st.getMappedRange().slice(0));
    st.unmap();
    st.destroy();
    return d;
  }

  private bindGroups(): { c: GPUBindGroup; r: GPUBindGroup } {
    if (this.groups) return this.groups;
    const src = this.src as FlowOverlaySource;
    const res: Record<number, GPUBuffer> = {
      0: this.cbuf,
      1: src.u,
      2: src.v,
      3: this.fluid as GPUBuffer,
      4: src.clock,
      5: this.particles,
      6: this.ts,
      7: this.lines,
    };
    // Rechengruppe: alle Bindungen, die irgendein Rechen-Einstiegspunkt nutzt – je Pipeline eigenes Layout
    const mk = (pipe: GPUComputePipeline, used: number[]) =>
      this.device.createBindGroup({
        layout: pipe.getBindGroupLayout(0),
        entries: used.map((b) => ({ binding: b, resource: { buffer: res[b] as GPUBuffer } })),
      });
    const c = {
      tracers: mk(this.pipes.tracers, [0, 1, 2, 3, 4, 5, 6]),
      time: mk(this.pipes.time, [4, 6]),
      lines: mk(this.pipes.lines, [0, 1, 2, 3, 7]),
    };
    const rg = (pipe: GPURenderPipeline, used: number[]) =>
      this.device.createBindGroup({
        layout: pipe.getBindGroupLayout(1),
        entries: used.map((b) => ({
          binding: b,
          resource: { buffer: b === 0 ? this.rbuf : b === 1 ? this.particles : this.lines },
        })),
      });
    const r = { dots: rg(this.pipes.dots, [0, 1]), segs: rg(this.pipes.segs, [0, 2]) };
    this.groups = { c: c as unknown as GPUBindGroup, r: r as unknown as GPUBindGroup };
    return this.groups;
  }

  /** Rechnet Partikel/Stromlinien (nach den Strömungsschritten) und zeichnet sie in `target` (Laden, nicht Löschen). */
  encode(enc: GPUCommandEncoder, target: GPUTextureView | null): void {
    const src = this.src;
    const o = this.opts;
    if (!src || this.destroyed || (!o.tracers && !o.streamlines)) return;
    const [sx, sy] = this.seeds;
    const cb = new ArrayBuffer(48);
    const u = new Uint32Array(cb);
    const f = new Float32Array(cb);
    u[0] = src.nx;
    u[1] = src.ny;
    u[2] = this.count;
    u[3] = STREAM_POINTS;
    f[4] = src.dx;
    f[5] = src.dy;
    f[6] = this.life;
    u[7] = this.frame++;
    u[8] = sx;
    u[9] = sy;
    u[10] = this.frozen ? 1 : 0;
    this.device.queue.writeBuffer(this.cbuf, 0, cb);
    const g = this.bindGroups() as unknown as {
      c: { tracers: GPUBindGroup; time: GPUBindGroup; lines: GPUBindGroup };
      r: { dots: GPUBindGroup; segs: GPUBindGroup };
    };
    const pass = enc.beginComputePass({ label: "flow-overlay-compute" });
    if (o.tracers) {
      pass.setPipeline(this.pipes.tracers);
      pass.setBindGroup(0, g.c.tracers);
      pass.dispatchWorkgroups(Math.ceil(this.count / WG));
      pass.setPipeline(this.pipes.time);
      pass.setBindGroup(0, g.c.time);
      pass.dispatchWorkgroups(1);
    }
    if (o.streamlines) {
      pass.setPipeline(this.pipes.lines);
      pass.setBindGroup(0, g.c.lines);
      pass.dispatchWorkgroups(Math.ceil((sx * sy) / WG));
    }
    pass.end();
    const v = this.view;
    if (!target || !v) return;
    const rb = new ArrayBuffer(48);
    const rf = new Float32Array(rb);
    const ru = new Uint32Array(rb);
    rf.set([v.field.x, v.field.y, v.field.w, v.field.h, v.width, v.height, v.dpr, 0]);
    ru[8] = src.nx;
    ru[9] = src.ny;
    ru[10] = STREAM_POINTS;
    this.device.queue.writeBuffer(this.rbuf, 0, rb);
    const rp = enc.beginRenderPass({
      label: "flow-overlay-render",
      colorAttachments: [{ view: target, loadOp: "load", storeOp: "store" }],
    });
    if (o.streamlines) {
      rp.setPipeline(this.pipes.segs);
      rp.setBindGroup(1, g.r.segs);
      rp.draw(6, sx * sy * (STREAM_POINTS - 1));
    }
    if (o.tracers) {
      rp.setPipeline(this.pipes.dots);
      rp.setBindGroup(1, g.r.dots);
      rp.draw(6, this.count);
    }
    rp.end();
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    for (const b of [this.cbuf, this.rbuf, this.particles, this.ts, this.lines]) b.destroy();
    this.fluid?.destroy();
  }
}
