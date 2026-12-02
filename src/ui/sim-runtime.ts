import type { SceneDocument } from "../core/scene/types";
import { FieldRenderer } from "../render/field-renderer";
import type { GpuContext } from "../sim/gpu/gpu-context";
import { GpuHeatSolver } from "../sim/gpu/heat-solver";
import type { HeaterReport } from "../sim/raster/assemble";
import { SceneCompiler } from "../sim/raster/compiler";
import { GpuRasterizer } from "../sim/raster/raster-gpu";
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
  /** Gitter der aktuell simulierten Szene (null, solange die erste Rasterung läuft) */
  grid: { nx: number; ny: number } | null;
  /** Bericht über die Wärmequellen der Szene (eingespeiste Leistung) */
  heaters: HeaterReport[];
  /** simulierte Sekunden je Sekunde Wanduhr im laufenden Betrieb (NaN ohne Messung) */
  realtimeFactor: number;
  /** übernommene Szenenänderungen seit dem Start (Neu-Rasterungen) */
  sceneUpdates: number;
  /** Dauer der letzten Szenenübernahme (setScene → Löser aktualisiert), ms; NaN vor der ersten */
  editLatencyMs: number;
}

/** Anzeigebereich T_ref … T_ref + ΔT in K (feste Legende bis Task_10). */
export const HOT_SPOT_DELTA_T = 50;
/** Superschritt als Vielfaches von Δt_pos: 27 = RKL2 mit s = 10 (Aufarbeitung Task_05, 2.3). */
export const SUPERSTEP_FACTOR = 27;
/** GPU-Zeit je Bild, auf die die Schrittzahl geregelt wird, ms. */
export const FRAME_BUDGET_MS = 12;
const STATS_INTERVAL_MS = 500;

/**
 * Verbindet GPU-Kontext, Szenen-Rasterung (GPU), Leitungslöser, Renderer und Canvas mit einer
 * requestAnimationFrame-Schleife. Eine geänderte Szene wird asynchron (nur im geänderten Bereich) neu
 * gerastert und per `setProblem` übernommen – das Temperaturfeld bleibt bei gleichem Gitter erhalten.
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
  private compiler: SceneCompiler | null = null;
  private rasterizer: GpuRasterizer | null = null;
  private scene: SceneDocument;
  /** Anfangsfeld der aktuellen Szene (für „Reset auf t = 0“) */
  private T0: Float64Array | null = null;
  private heaters: HeaterReport[] = [];
  /** wird bei jedem GPU-Neuaufbau erhöht; veraltete asynchrone Rasterungen verwerfen sich selbst */
  private generation = 0;
  private maxStepsPerFrame: number;
  private stepsPerFrame: number;
  private running: boolean;
  private raf = 0;
  private busy = false;
  private dirty = true;
  private winSteps = 0;
  private winStart = 0;
  private sps = Number.NaN;
  private rtf = Number.NaN;
  private winSim = 0;
  /** Zeit/Schritte vor dem letzten Problemwechsel (der Löser zählt ab jedem setProblem neu) */
  private timeBase = 0;
  private stepBase = 0;
  private applied: SceneDocument | null = null;
  private resetPending: SceneDocument | null = null;
  private pumping = false;
  private requestedAt = Number.NaN;
  private updates = 0;
  private latency = Number.NaN;
  private readonly unsub: (() => void)[] = [];

  constructor(
    ctx: GpuContext,
    canvas: HTMLCanvasElement,
    format: GPUTextureFormat,
    opts: { scene: SceneDocument; stepsPerFrame: number; running: boolean },
    private readonly onStats: (s: RuntimeStats) => void,
  ) {
    this.ctx = ctx;
    this.canvas = canvas;
    this.format = format;
    this.scene = opts.scene;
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
    this.generation++;
    this.canvasCtx = this.canvas.getContext("webgpu");
    this.canvasCtx?.configure({ device, format: this.format, alphaMode: "opaque" });
    this.renderer = FieldRenderer.create(device, this.format);
    this.renderer.setRange(0, HOT_SPOT_DELTA_T);
    this.rasterizer = new GpuRasterizer(device);
    this.compiler = new SceneCompiler(this.rasterizer);
    this.busy = false;
    this.dirty = true;
    this.applied = null;
    this.timeBase = 0;
    this.stepBase = 0;
    this.resetWindow();
    void this.pump();
    this.emit();
  }

  /** Übernimmt immer nur den neuesten Szenenstand; Zwischenstände während einer Rasterung entfallen. */
  private async pump(): Promise<void> {
    if (this.pumping) return;
    this.pumping = true;
    try {
      while (this.compiler && this.applied !== this.scene) {
        const doc = this.scene;
        const ok = await this.applyScene(doc);
        if (!ok) break;
      }
    } finally {
      this.pumping = false;
    }
  }

  /**
   * Rastert die Szene (asynchron, nur Änderungen) und übergibt sie dem Löser: bei gleichem Gitter nur den
   * Änderungsbereich (`updateRegion`), sonst vollständig. @returns false, wenn abgebrochen
   */
  private async applyScene(doc: SceneDocument): Promise<boolean> {
    const gen = this.generation;
    const compiler = this.compiler;
    if (!compiler) return false;
    let r: Awaited<ReturnType<SceneCompiler["compile"]>>;
    try {
      r = await compiler.compile(doc);
    } catch (e) {
      // Geräteverlust während der Rasterung: der Neuaufbau rastert erneut
      if (gen === this.generation) console.error("Rasterung fehlgeschlagen", e);
      return false;
    }
    if (gen !== this.generation) return false;
    this.applied = doc;
    const device = this.ctx.device;
    const { nx, ny } = r.problem.grid;
    const s = this.solver;
    if (s && s.nx === nx && s.ny === ny && s.tRef === r.tRef) {
      this.timeBase += s.time;
      this.stepBase += s.stepCount;
      if (r.update.kind === "region") s.updateRegion(r.problem, r.update.region);
      else s.setProblem(r.problem);
    } else {
      this.timeBase = 0;
      this.stepBase = 0;
      this.busy = false; // ausstehende Bild-Rückmeldung gehört zum alten Löser
      s?.destroy();
      this.canvas.width = nx;
      this.canvas.height = ny;
      const solver = GpuHeatSolver.create(device, r.problem, { tRef: r.tRef });
      solver.setTemperature(r.T0);
      this.solver = solver;
      this.renderer?.setField(solver);
    }
    const solver = this.solver as GpuHeatSolver;
    solver.setTimeStep(solver.dtPos * SUPERSTEP_FACTOR);
    // Anfangsfeld der aktuellen Szene (der Compiler hält es bei Teiländerungen an Ort und Stelle aktuell)
    this.T0 = r.T0;
    this.heaters = r.heaters;
    this.dirty = true;
    this.updates++;
    if (Number.isFinite(this.requestedAt)) this.latency = performance.now() - this.requestedAt;
    this.requestedAt = Number.NaN;
    this.applyPendingReset();
    this.emit();
    return true;
  }

  /** Geladene Szene: übernehmen und danach auf ihr Anfangsfeld zurücksetzen (t = 0). */
  loadScene(doc: SceneDocument): void {
    this.resetPending = doc;
    this.setScene(doc);
    if (this.applied === doc) this.applyPendingReset();
  }

  private applyPendingReset(): void {
    if (this.resetPending && this.applied === this.resetPending) {
      this.resetPending = null;
      this.reset();
    }
  }

  /** Neue Szene übernehmen (Kommando, Undo/Redo, Laden oder Zwischenstand beim Ziehen). */
  setScene(doc: SceneDocument): void {
    if (doc === this.scene) return;
    this.scene = doc;
    if (!Number.isFinite(this.requestedAt)) this.requestedAt = performance.now();
    void this.pump();
  }

  private releaseGpu(): void {
    this.generation++;
    this.solver = null;
    this.renderer = null;
    this.canvasCtx = null;
    this.compiler = null;
    this.rasterizer = null;
  }

  private resetWindow(): void {
    this.winSteps = 0;
    this.winStart = performance.now();
    this.winSim = this.simTime;
    this.sps = Number.NaN;
    this.rtf = Number.NaN;
  }

  /** simulierte Zeit seit dem letzten Reset bzw. Gitterwechsel, s */
  get simTime(): number {
    return this.timeBase + (this.solver?.time ?? 0);
  }

  private emit(): void {
    const s = this.solver;
    this.onStats({
      stepCount: this.stepBase + (s?.stepCount ?? 0),
      simTime: this.simTime,
      stepsPerSecond: this.sps,
      stepsPerFrame: this.stepsPerFrame,
      plan: s?.plan ?? null,
      energy: s?.latestEnergy() ?? null,
      running: this.running,
      grid: s ? { nx: s.nx, ny: s.ny } : null,
      heaters: this.heaters,
      realtimeFactor: this.rtf,
      sceneUpdates: this.updates,
      editLatencyMs: this.latency,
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
        this.rtf = this.running ? ((this.simTime - this.winSim) * 1000) / (now - this.winStart) : Number.NaN;
        this.winSteps = 0;
        this.winStart = now;
        this.winSim = this.simTime;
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

  /** „Reset auf t = 0“: Anfangsfeld der aktuellen Szene (gehört nicht zur Undo-Historie). */
  reset(): void {
    if (!this.solver || !this.T0) return;
    this.solver.setTemperature(this.T0);
    this.timeBase = 0;
    this.stepBase = 0;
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
    this.rasterizer?.destroy();
    this.canvasCtx?.unconfigure();
    this.releaseGpu();
  }

  destroy(): void {
    cancelAnimationFrame(this.raf);
    for (const u of this.unsub) u();
    this.disposeGpu();
  }
}
