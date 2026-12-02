import { FieldRenderer } from "../render/field-renderer";
import type { GpuContext } from "../sim/gpu/gpu-context";
import { GpuHeatSolver } from "../sim/gpu/heat-solver";
import { TWO_MATERIAL_SCENE, twoMaterialScene } from "../sim/scenes";
import type { EnergyReport, StepPlan } from "../sim/solver";
import { adaptStepsPerFrame } from "./frame-budget";

export interface RuntimeStats {
  stepCount: number;
  /** simulierte Zeit, s */
  simTime: number;
  /** gemessene (Super-)Schritte pro Sekunde im laufenden Betrieb, NaN solange keine Messung vorliegt */
  stepsPerSecond: number;
  /** aktuell ausgeführte Schritte je Bild (nach Frame-Budget) */
  stepsPerFrame: number;
  plan: StepPlan | null;
  /** letzte asynchron gelesene Energiebilanz (null, solange keine vorliegt) */
  energy: EnergyReport | null;
  running: boolean;
}

/** Übertemperatur des Heizkörpers in K (Anzeigebereich T_ref … T_ref + ΔT). */
export const HOT_SPOT_DELTA_T = TWO_MATERIAL_SCENE.heater - TWO_MATERIAL_SCENE.ambient;
/** Superschritt als Vielfaches von Δt_pos: 27 = RKL2 mit s = 10 (Aufarbeitung Task_05, 2.3). */
export const SUPERSTEP_FACTOR = 27;
/** GPU-Zeit je Bild, auf die die Schrittzahl geregelt wird, ms. */
export const FRAME_BUDGET_MS = 12;
const STATS_INTERVAL_MS = 500;

/**
 * Verbindet GPU-Kontext, Leitungslöser, Renderer und Canvas mit einer requestAnimationFrame-Schleife.
 * Neue Arbeit wird erst übermittelt, wenn die vorige fertig ist (kein Aufstauen in der Queue); die
 * Schritte je Bild folgen dem Frame-Budget (höchstens der eingestellte Wert). Kein Readback je Schritt:
 * nur eine asynchrone Energiediagnose je Statistikintervall. Nach Geräteverlust Neuaufbau.
 */
export class SimRuntime {
  private ctx: GpuContext;
  private canvas: HTMLCanvasElement;
  private format: GPUTextureFormat;
  private canvasCtx: GPUCanvasContext | null = null;
  private solver: GpuHeatSolver | null = null;
  private renderer: FieldRenderer | null = null;
  private n: number;
  private maxStepsPerFrame: number;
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
    this.maxStepsPerFrame = opts.stepsPerFrame;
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
    const scene = twoMaterialScene(this.n);
    this.solver = GpuHeatSolver.create(device, scene.problem, { tRef: scene.tRef });
    this.solver.setTemperature(scene.T0);
    this.solver.setTimeStep(this.solver.dtPos * SUPERSTEP_FACTOR);
    this.renderer = FieldRenderer.create(device, this.format);
    this.renderer.setField(this.solver);
    this.renderer.setRange(0, HOT_SPOT_DELTA_T);
    this.busy = false;
    this.dirty = true;
    this.resetWindow();
    this.emit();
  }

  private releaseGpu(): void {
    this.solver = null;
    this.renderer = null;
    this.canvasCtx = null;
  }

  private resetWindow(): void {
    this.winSteps = 0;
    this.winStart = performance.now();
    this.sps = Number.NaN;
  }

  private emit(): void {
    const s = this.solver;
    this.onStats({
      stepCount: s?.stepCount ?? 0,
      simTime: s?.time ?? 0,
      stepsPerSecond: this.sps,
      stepsPerFrame: this.stepsPerFrame,
      plan: s?.plan ?? null,
      energy: s?.latestEnergy() ?? null,
      running: this.running,
    });
  }

  private frame = (): void => {
    this.raf = requestAnimationFrame(this.frame);
    const solver = this.solver;
    const renderer = this.renderer;
    const cc = this.canvasCtx;
    if (!solver || !renderer || !cc || this.busy) return;
    const steps = this.running ? this.stepsPerFrame : 0;
    if (steps === 0 && !this.dirty) return;
    const device = this.ctx.device;
    const enc = device.createCommandEncoder({ label: "frame" });
    solver.encodeSteps(enc, steps);
    renderer.encode(enc, cc.getCurrentTexture().createView());
    const t0 = performance.now();
    device.queue.submit([enc.finish()]);
    this.dirty = false;
    this.busy = true;
    device.queue.onSubmittedWorkDone().then(() => {
      if (this.solver !== solver) return;
      this.busy = false;
      const now = performance.now();
      if (steps > 0)
        this.stepsPerFrame = adaptStepsPerFrame(steps, now - t0, FRAME_BUDGET_MS, this.maxStepsPerFrame);
      this.winSteps += steps;
      if (now - this.winStart >= STATS_INTERVAL_MS) {
        this.sps = this.running ? (this.winSteps * 1000) / (now - this.winStart) : Number.NaN;
        this.winSteps = 0;
        this.winStart = now;
        // Energiediagnose asynchron (Ring aus Staging-Buffern; bei vollem Ring übersprungen)
        solver.requestDiagnostics()?.then(() => this.emit());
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
    this.maxStepsPerFrame = k;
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
    if (!this.solver) return;
    this.solver.setTemperature(twoMaterialScene(this.n).T0);
    this.dirty = true;
    this.resetWindow();
    this.emit();
  }

  stepOnce(): void {
    if (!this.solver) return;
    this.solver.step(1);
    this.dirty = true;
    this.emit();
  }

  private disposeGpu(): void {
    this.solver?.destroy();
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
