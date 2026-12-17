// Feld-Overlays (Task_10): Isothermen und Wärmestrompfeile in Bildschirmauflösung plus Feldstatistik
// (Min/Max für automatische Skalengrenzen, größter Pfeilbetrag für die Pfeilreferenz). Rechnen und
// Zeichnen im selben Auftrag wie die Löserschritte; Statistik über einen Ring aus Staging-Buffern
// asynchron gelesen (kein Readback je Schritt, kein Stocken). Kein DOM.

import faceFlux from "../sim/gpu/face-flux.wgsl?raw";
import {
  bindGroupLayout,
  type ComputeRecipe,
  computePipeline,
  computeRecipe,
  pipelineLayout,
  type RenderRecipe,
  renderPipeline,
  renderRecipe,
  STAGE,
  shaderModule,
} from "../sim/gpu/pipelines";
import type { SensorSource } from "../sim/gpu/sensor-probe";
import renderCode from "./overlay.wgsl?raw";
import computeCode from "./overlay-compute.wgsl?raw";
import { ARROW_DECADES, type ArrowMode, type ArrowWindow, arrowMaxCssPx, arrowWindow } from "./scale";

const e = (binding: number, type: GPUBufferBindingType, vis: number = STAGE.COMPUTE) => ({
  binding,
  visibility: vis,
  buffer: { type },
});
const COMPUTE_LAYOUT: GPUBindGroupLayoutDescriptor = {
  label: "overlay-compute",
  entries: [
    e(0, "uniform"),
    e(1, "read-only-storage"),
    e(2, "read-only-storage"),
    e(3, "read-only-storage"),
    e(4, "read-only-storage"),
    e(5, "storage"),
    e(6, "storage"),
  ],
};
const VF = STAGE.VERTEX | STAGE.FRAGMENT;
const RENDER_LAYOUT: GPUBindGroupLayoutDescriptor = {
  label: "overlay-render",
  entries: [e(0, "uniform", VF), e(1, "read-only-storage", VF), e(2, "read-only-storage", VF)],
};

interface OverlayRecipes {
  minmax: ComputeRecipe;
  arrows: ComputeRecipe;
  iso: RenderRecipe;
  arrow: RenderRecipe;
}
const recipeCache = new Map<GPUTextureFormat, OverlayRecipes>();
function overlayRecipes(format: GPUTextureFormat): OverlayRecipes {
  let r = recipeCache.get(format);
  if (r) return r;
  const comp = (key: string, entryPoint: string) =>
    computeRecipe(key, (device) => ({
      label: key,
      layout: pipelineLayout(device, [COMPUTE_LAYOUT]),
      compute: {
        module: shaderModule(device, "overlay-compute.wgsl", `${faceFlux}\n${computeCode}`),
        entryPoint,
      },
    }));
  const blend: GPUBlendState = {
    color: { srcFactor: "one", dstFactor: "one-minus-src-alpha" },
    alpha: { srcFactor: "one", dstFactor: "one-minus-src-alpha" },
  };
  const render = (key: string, vs: string, fs: string) =>
    renderRecipe(`${key}|${format}`, (device) => {
      const module = shaderModule(device, "overlay.wgsl", renderCode);
      return {
        label: key,
        layout: pipelineLayout(device, [RENDER_LAYOUT]),
        vertex: { module, entryPoint: vs },
        fragment: { module, entryPoint: fs, targets: [{ format, blend }] },
        primitive: { topology: "triangle-list" },
      };
    });
  r = {
    minmax: comp("overlay-minmax", "minmax"),
    arrows: comp("overlay-arrows", "arrows_main"),
    iso: render("overlay-iso", "vs_full", "fs_iso"),
    arrow: render("overlay-arrows", "vs_arrow", "fs_arrow"),
  };
  recipeCache.set(format, r);
  return r;
}

/** Pipelines der Feld-Overlays (Task_68: Vorbau) je Zielformat */
export function overlayPipelines(format: GPUTextureFormat): (ComputeRecipe | RenderRecipe)[] {
  return Object.values(overlayRecipes(format));
}

/** Eingänge aus dem Leitungslöser (gleich der Sensorquelle). */
export type OverlaySource = SensorSource;

/** Ziel und Lage des Felds darin, in Gerätepixeln (y nach unten). */
export interface OverlayView {
  width: number;
  height: number;
  /** Gerätepixel je CSS-Pixel */
  dpr: number;
  field: { x: number; y: number; w: number; h: number };
}

export interface OverlayOptions {
  /** Isothermen, wo (T − offsetK)/stepK ganzzahlig ist (offsetK = 273,15 für °C-Niveaus); null = aus */
  isotherms: { stepK: number; offsetK: number } | null;
  /** Wärmestrompfeile mit Referenzbetrag qRef (W/m², volle Länge); null = aus */
  arrows: { mode: ArrowMode; qRef: number } | null;
  /** Feldminimum/-maximum ermitteln (automatische Skala) */
  stats: boolean;
}

export interface OverlayStats {
  /** kleinste/größte Temperatur im Feld, K */
  minK: number;
  maxK: number;
  /** größter Wärmestrombetrag an den sichtbaren Pfeilorten, W/m² (NaN ohne Pfeile) */
  qMax: number;
}

export interface OverlayTicket {
  readonly slot: number;
  readonly tRef: number;
  readonly arrows: boolean;
}

/** Anzahl Staging-Buffer im Ring. */
export const OVERLAY_RING = 3;
const MAX_MINMAX_GROUPS = 1024;

interface Slot {
  buf: GPUBuffer;
  busy: boolean;
}

function decodeKey(k: number): number {
  const bits = k & 0x80000000 ? k & 0x7fffffff : ~k >>> 0;
  const f = new Float32Array(new Uint32Array([bits >>> 0]).buffer);
  return f[0] as number;
}

export class FieldOverlay {
  private readonly device: GPUDevice;
  private readonly computeLayout: GPUBindGroupLayout;
  private readonly minmaxPipe: GPUComputePipeline;
  private readonly arrowsPipe: GPUComputePipeline;
  private readonly renderLayout: GPUBindGroupLayout;
  private readonly isoPipe: GPURenderPipeline;
  private readonly arrowPipe: GPURenderPipeline;
  private readonly cparams: GPUBuffer;
  private readonly rparams: GPUBuffer;
  private readonly stats: GPUBuffer;
  private arrowBuf: GPUBuffer;
  private arrowCap = 0;
  private src: OverlaySource | null = null;
  private view: OverlayView | null = null;
  private opts: OverlayOptions = { isotherms: null, arrows: null, stats: false };
  private ring: Slot[] = [];
  private groups = new Map<GPUBuffer, { c: GPUBindGroup; r: GPUBindGroup }>();
  private groupKey: readonly GPUBuffer[] = [];
  /** aktueller Pfeilausschnitt */
  private grid: ArrowWindow = { s: 1, a0: 0, b0: 0, na: 0, nb: 0 };
  private destroyed = false;

  constructor(device: GPUDevice, format: GPUTextureFormat) {
    this.device = device;
    this.computeLayout = bindGroupLayout(device, COMPUTE_LAYOUT);
    this.renderLayout = bindGroupLayout(device, RENDER_LAYOUT);
    const r = overlayRecipes(format);
    this.minmaxPipe = computePipeline(device, r.minmax);
    this.arrowsPipe = computePipeline(device, r.arrows);
    this.isoPipe = renderPipeline(device, r.iso);
    this.arrowPipe = renderPipeline(device, r.arrow);
    this.cparams = device.createBuffer({
      label: "overlay-cparams",
      size: 48,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    this.rparams = device.createBuffer({
      label: "overlay-rparams",
      size: 64,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    this.stats = device.createBuffer({
      label: "overlay-stats",
      size: 16,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST,
    });
    this.arrowBuf = this.makeArrowBuf(64);
    for (let i = 0; i < OVERLAY_RING; i++) {
      this.ring.push({
        buf: device.createBuffer({
          label: `overlay-stats-read-${i}`,
          size: 16,
          usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
        }),
        busy: false,
      });
    }
  }

  private makeArrowBuf(n: number): GPUBuffer {
    this.arrowCap = n;
    return this.device.createBuffer({
      label: "overlay-arrows",
      size: n * 16,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC,
    });
  }

  setSource(src: OverlaySource): void {
    this.src = src;
    this.updateGrid();
  }

  setView(v: OverlayView): void {
    this.view = v;
    this.updateGrid();
  }

  setOptions(o: OverlayOptions): void {
    this.opts = o;
  }

  /** Pfeilabstand in Zellen (für Tests und die Legende). */
  get arrowSpacing(): number {
    return this.grid.s;
  }

  /** Anzahl Pfeilorte im sichtbaren Ausschnitt. */
  get arrowCount(): number {
    return this.grid.na * this.grid.nb;
  }

  /** größte Pfeillänge in CSS-Pixeln (Legende) */
  get arrowMaxCssPx(): number {
    const v = this.view;
    const src = this.src;
    if (!v || !src) return 0;
    return arrowMaxCssPx(v, src.nx, this.grid.s);
  }

  /** sichtbaren Pfeilausschnitt aus Ansicht und Gitter bestimmen */
  private updateGrid(): void {
    const v = this.view;
    const src = this.src;
    this.grid = v && src ? arrowWindow(v, src.nx, src.ny) : { s: 1, a0: 0, b0: 0, na: 0, nb: 0 };
  }

  private bindGroups(src: OverlaySource): { c: GPUBindGroup; r: GPUBindGroup } {
    const key = [src.lo, src.cell, src.bnd, this.arrowBuf];
    if (key.some((b, i) => b !== this.groupKey[i])) {
      this.groups.clear();
      this.groupKey = key;
    }
    let g = this.groups.get(src.theta);
    if (!g) {
      const buf = (b: GPUBuffer) => ({ buffer: b });
      g = {
        c: this.device.createBindGroup({
          layout: this.computeLayout,
          entries: [
            { binding: 0, resource: buf(this.cparams) },
            { binding: 1, resource: buf(src.cell) },
            { binding: 2, resource: buf(src.bnd) },
            { binding: 3, resource: buf(src.theta) },
            { binding: 4, resource: buf(src.lo) },
            { binding: 5, resource: buf(this.arrowBuf) },
            { binding: 6, resource: buf(this.stats) },
          ],
        }),
        r: this.device.createBindGroup({
          layout: this.renderLayout,
          entries: [
            { binding: 0, resource: buf(this.rparams) },
            { binding: 1, resource: buf(src.theta) },
            { binding: 2, resource: buf(this.arrowBuf) },
          ],
        }),
      };
      this.groups.set(src.theta, g);
    }
    return g;
  }

  /** Quelle für den aktuellen Zustand (Ping-Pong) übernehmen, ohne den Ausschnitt neu zu rechnen. */
  updateSource(src: OverlaySource): void {
    const old = this.src;
    this.src = src;
    if (!old || old.nx !== src.nx || old.ny !== src.ny) this.updateGrid();
  }

  /**
   * Kodiert Rechnung und (mit `target`) Zeichnung. `stats: false` lässt die Min/Max-Statistik in diesem Auftrag
   * aus, obwohl sie eingeschaltet ist (Task_67: die Laufzeit fordert sie im Lauf nur mit 15 Hz an).
   * @returns Auftrag zur Statistik (oder null, wenn keine angefordert ist bzw. der Ring voll ist)
   */
  encode(
    enc: GPUCommandEncoder,
    target: GPUTextureView | null,
    opts: { load?: boolean; stats?: boolean } = {},
  ): OverlayTicket | null {
    const src = this.src;
    if (!src || this.destroyed) return null;
    const o = this.opts;
    const arrowsOn = !!o.arrows && this.view !== null && this.arrowCount > 0;
    const slotIdx = o.stats && opts.stats !== false ? this.ring.findIndex((s) => !s.busy) : -1;
    const wantStats = slotIdx >= 0;
    if (arrowsOn && this.arrowCount > this.arrowCap) {
      this.arrowBuf.destroy();
      this.arrowBuf = this.makeArrowBuf(Math.max(this.arrowCount, this.arrowCap * 2));
    }
    const g = this.bindGroups(src);
    if (wantStats || arrowsOn) {
      const { s, a0, b0, na, nb } = this.grid;
      const cp = new ArrayBuffer(48);
      new Uint32Array(cp, 0, 4).set([src.nx, src.ny, src.nx * src.ny, s]);
      new Float32Array(cp, 16, 4).set([src.dx, src.dy, 0, 0]);
      new Uint32Array(cp, 32, 4).set([a0, b0, arrowsOn ? na : 0, arrowsOn ? nb : 0]);
      this.device.queue.writeBuffer(this.cparams, 0, cp);
      this.device.queue.writeBuffer(this.stats, 0, new Uint32Array([0xffffffff, 0, 0, 0]));
      const pass = enc.beginComputePass({ label: "overlay-compute" });
      pass.setBindGroup(0, g.c);
      if (wantStats) {
        pass.setPipeline(this.minmaxPipe);
        pass.dispatchWorkgroups(Math.min(MAX_MINMAX_GROUPS, Math.ceil((src.nx * src.ny) / 256)));
      }
      if (arrowsOn) {
        pass.setPipeline(this.arrowsPipe);
        pass.dispatchWorkgroups(Math.ceil((na * nb) / 64));
      }
      pass.end();
    }
    let ticket: OverlayTicket | null = null;
    if (wantStats) {
      const slot = this.ring[slotIdx] as Slot;
      slot.busy = true;
      enc.copyBufferToBuffer(this.stats, 0, slot.buf, 0, 16);
      ticket = { slot: slotIdx, tRef: src.tRef, arrows: arrowsOn };
    }
    if (target) this.encodeRender(enc, target, g.r, arrowsOn, opts.load ?? false);
    return ticket;
  }

  private encodeRender(
    enc: GPUCommandEncoder,
    target: GPUTextureView,
    bg: GPUBindGroup,
    arrowsOn: boolean,
    load: boolean,
  ): void {
    const src = this.src as OverlaySource;
    const v = this.view;
    const iso = this.opts.isotherms;
    const pass = enc.beginRenderPass({
      label: "overlay-render",
      colorAttachments: [
        { view: target, loadOp: load ? "load" : "clear", storeOp: "store", clearValue: [0, 0, 0, 0] },
      ],
    });
    if (v && (iso || arrowsOn)) {
      const rp = new ArrayBuffer(64);
      const f = new Float32Array(rp);
      const u = new Uint32Array(rp);
      f.set([
        v.field.x,
        v.field.y,
        v.field.w,
        v.field.h,
        v.width,
        v.height,
        v.dpr,
        this.arrowMaxCssPx * v.dpr,
      ]);
      u.set([src.nx, src.ny, this.opts.arrows?.mode === "log" ? 1 : 0, 0], 8);
      f.set(
        [iso?.stepK ?? 1, src.tRef - (iso?.offsetK ?? 0), this.opts.arrows?.qRef ?? 1, ARROW_DECADES],
        12,
      );
      this.device.queue.writeBuffer(this.rparams, 0, rp);
      pass.setBindGroup(0, bg);
      if (iso && iso.stepK > 0) {
        pass.setPipeline(this.isoPipe);
        pass.draw(3);
      }
      if (arrowsOn) {
        pass.setPipeline(this.arrowPipe);
        pass.draw(6, this.arrowCount);
      }
    }
    pass.end();
  }

  /** Liest die Statistik eines Auftrags (nach dem Übermitteln). */
  async collect(ticket: OverlayTicket): Promise<OverlayStats | null> {
    const slot = this.ring[ticket.slot];
    if (!slot) return null;
    try {
      await slot.buf.mapAsync(GPUMapMode.READ);
    } catch {
      slot.busy = false;
      return null;
    }
    if (this.destroyed) return null;
    const u = new Uint32Array(slot.buf.getMappedRange().slice(0));
    slot.buf.unmap();
    slot.busy = false;
    if ((u[0] as number) === 0xffffffff) return null;
    const qm = new Float32Array(u.buffer)[2] as number;
    return {
      minK: decodeKey(u[0] as number) + ticket.tRef,
      maxK: decodeKey(u[1] as number) + ticket.tRef,
      qMax: ticket.arrows ? qm : Number.NaN,
    };
  }

  /** Nur für Tests: Pfeildaten (x, y, q_x, q_y je Pfeil) des letzten Auftrags. */
  async readArrowsForTest(): Promise<Float32Array> {
    const n = this.arrowCount;
    const buf = this.device.createBuffer({
      size: Math.max(16, n * 16),
      usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
    });
    const enc = this.device.createCommandEncoder();
    enc.copyBufferToBuffer(this.arrowBuf, 0, buf, 0, n * 16);
    this.device.queue.submit([enc.finish()]);
    await buf.mapAsync(GPUMapMode.READ);
    const out = new Float32Array(buf.getMappedRange().slice(0, n * 16));
    buf.unmap();
    buf.destroy();
    return out;
  }

  destroy(): void {
    this.destroyed = true;
    this.cparams.destroy();
    this.rparams.destroy();
    this.stats.destroy();
    this.arrowBuf.destroy();
    for (const s of this.ring) s.buf.destroy();
  }
}
