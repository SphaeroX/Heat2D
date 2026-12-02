import { FieldRenderer } from "../render/field-renderer";
import { DiffusionField } from "../sim/gpu/diffusion-field";
import type { GpuContext } from "../sim/gpu/gpu-context";
import { hotSpotField } from "../sim/initial";

export interface RuntimeStats {
  stepCount: number;
  /** gemessene Teilschritte pro Sekunde im laufenden Betrieb, NaN solange keine Messung vorliegt */
  stepsPerSecond: number;
  running: boolean;
}

/** Übertemperatur des heißen Flecks in K (Anzeige: T_ref + ΔT). */
export const HOT_SPOT_DELTA_T = 50;
/** Platzhalter-Schrittweite α = D·Δt/Δx² des Durchstichs. */
const ALPHA = 0.2;
const STATS_INTERVAL_MS = 500;

/**
 * Verbindet GPU-Kontext, Feld, Renderer und Canvas mit einer requestAnimationFrame-Schleife.
 * Neue Arbeit wird erst übermittelt, wenn die vorige fertig ist (kein Aufstauen in der Queue).
 * Nach Geräteverlust werden alle GPU-Ressourcen mit dem neuen Device neu erzeugt.
 */
export class SimRuntime {
  private ctx: GpuContext;
  private canvas: HTMLCanvasElement;
  private format: GPUTextureFormat;
  private canvasCtx: GPUCanvasContext | null = null;
  private field: DiffusionField | null = null;
  private renderer: FieldRenderer | null = null;
  private n: number;
  private stepsPerFrame: number;
  private running: boolean;
  private raf = 0;
  private busy = false;
  private dirty = true;
  private winSteps = 0;
  private winStart = 0;
  private sps = Number.NaN;
  private readonly unsub: (() => void)[] = [];

  constructor(
    ctx: GpuContext,
    canvas: HTMLCanvasElement,
    format: GPUTextureFormat,
    opts: { n: number; stepsPerFrame: number; running: boolean },
    private readonly onStats: (s: RuntimeStats) => void,
  ) {
    this.ctx = ctx;
    this.canvas = canvas;
    this.format = format;
    this.n = opts.n;
    this.stepsPerFrame = opts.stepsPerFrame;
    this.running = opts.running;
    this.unsub.push(ctx.onLost(() => this.releaseGpu()));
    this.unsub.push(ctx.onRestored(() => this.build()));
    this.build();
    this.raf = requestAnimationFrame(this.frame);
  }

  private build(): void {
    const device = this.ctx.device;
    this.canvas.width = this.n;
    this.canvas.height = this.n;
    this.canvasCtx = this.canvas.getContext("webgpu");
    this.canvasCtx?.configure({ device, format: this.format, alphaMode: "opaque" });
    this.field = DiffusionField.create(device, { nx: this.n, ny: this.n, alpha: ALPHA });
    this.field.upload(this.initial());
    this.renderer = FieldRenderer.create(device, this.format);
    this.renderer.setField(this.field);
    this.renderer.setRange(0, HOT_SPOT_DELTA_T);
    this.busy = false;
    this.dirty = true;
    this.resetWindow();
    this.emit();
  }

  private releaseGpu(): void {
    this.field = null;
    this.renderer = null;
    this.canvasCtx = null;
  }

  private initial(): Float32Array {
    return hotSpotField(this.n, this.n, { radiusCells: this.n / 8, deltaT: HOT_SPOT_DELTA_T });
  }

  private resetWindow(): void {
    this.winSteps = 0;
    this.winStart = performance.now();
    this.sps = Number.NaN;
  }

  private emit(): void {
    this.onStats({ stepCount: this.field?.stepCount ?? 0, stepsPerSecond: this.sps, running: this.running });
  }

  private frame = (): void => {
    this.raf = requestAnimationFrame(this.frame);
    const field = this.field;
    const renderer = this.renderer;
    const cc = this.canvasCtx;
    if (!field || !renderer || !cc || this.busy) return;
    const steps = this.running ? this.stepsPerFrame : 0;
    if (steps === 0 && !this.dirty) return;
    const device = this.ctx.device;
    const enc = device.createCommandEncoder({ label: "frame" });
    field.encodeSteps(enc, steps);
    renderer.encode(enc, cc.getCurrentTexture().createView());
    device.queue.submit([enc.finish()]);
    this.dirty = false;
    this.busy = true;
    device.queue.onSubmittedWorkDone().then(() => {
      if (this.field !== field) return;
      this.busy = false;
      this.winSteps += steps;
      const now = performance.now();
      if (now - this.winStart >= STATS_INTERVAL_MS) {
        this.sps = this.running ? (this.winSteps * 1000) / (now - this.winStart) : Number.NaN;
        this.winSteps = 0;
        this.winStart = now;
      }
      this.emit();
    });
  };

  setRunning(running: boolean): void {
    this.running = running;
    this.resetWindow();
    this.emit();
  }

  setStepsPerFrame(k: number): void {
    this.stepsPerFrame = k;
    this.resetWindow();
  }

  setGridSize(n: number): void {
    if (n === this.n) return;
    this.n = n;
    this.disposeGpu();
    this.build();
  }

  reset(): void {
    this.field?.upload(this.initial());
    this.dirty = true;
    this.resetWindow();
    this.emit();
  }

  stepOnce(): void {
    if (!this.field) return;
    this.field.step(1);
    this.dirty = true;
    this.emit();
  }

  private disposeGpu(): void {
    this.field?.destroy();
    this.renderer?.destroy();
    this.canvasCtx?.unconfigure();
    this.releaseGpu();
  }

  destroy(): void {
    cancelAnimationFrame(this.raf);
    for (const u of this.unsub) u();
    this.disposeGpu();
  }
}
