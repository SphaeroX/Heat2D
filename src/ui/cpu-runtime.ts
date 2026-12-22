import { sceneSensors } from "../core/scene/sensors";
import type { SceneDocument } from "../core/scene/types";
import { buildLut, COLORMAPS, type ColormapName } from "../render/colormap";
import { drawOverlay2d, fieldToRgba } from "../render/field-2d";
import { type ArrowWindow, arrowMaxCssPx, arrowWindow, type FieldViewRect } from "../render/scale";
import { CpuClient } from "../sim/cpu/client";
import type { CpuFrame } from "../sim/cpu/engine";
import { type HeatBrush, steadyBlocked } from "../sim/dynamics";
import type { HistoryThumb } from "../sim/history/journal";
import { emptyHistoryInfo, type HistoryEntryInfo } from "../sim/history/ring";
import { type AccuracyMode, MODES, type ModeConfig } from "../sim/modes";
import type { HeaterReport } from "../sim/raster/assemble";
import { SensorLog } from "../sim/sensors/log";
import { logColumns, logRow } from "../sim/sensors/parts";
import type { SensorSpec } from "../sim/sensors/program";
import type { SteadyResult } from "../sim/solver";
import { adaptStepsPerFrame } from "./frame-budget";
import { HistoryController, type HistoryTarget } from "./history-control";
import type { FieldSnapshot, RadiationGeometry, Runtime, ViewData } from "./runtime";
import { FRAME_BUDGET_MS, type OverlayLayout, type RuntimeStats, type SensorReading } from "./sim-runtime";
import { SpeedGovernor, type SpeedSetting, type TimeMode } from "./time-control";
import { DEFAULT_VIEW_SETTINGS, type FieldStats, resolveVisual, type Visual } from "./view-settings";

const STATS_INTERVAL_MS = 500;
/** Standardbudget des Verlaufs im CPU-Modus (Task_26) */
export const CPU_HISTORY_BUDGET = 64 * 2 ** 20;

/**
 * Laufzeit des CPU-Modus (Task_12): Szene, Schritte, Sensoren, Bilanz und Feldstatistik rechnet der
 * f64-Referenzlöser im Web Worker (`CpuClient`); hier wird nur gezeichnet (Canvas 2D: Feld per
 * ImageData, Isothermen/Pfeile auf dem Overlay-Canvas). Höchstens ein Bild-Auftrag ist unterwegs; die
 * Schritte je Bild folgen dem Frame-Budget (gemessene Rechenzeit im Worker). Der Haupt-Thread rechnet
 * nie Schritte – die Oberfläche bleibt bedienbar. Gleiche öffentliche Methoden wie `SimRuntime`.
 */
export class CpuRuntime implements Runtime {
  readonly backend = "cpu" as const;
  readonly log = new SensorLog(4096);
  private readonly client: CpuClient;
  private readonly canvas: HTMLCanvasElement;
  private readonly overlayCanvas: HTMLCanvasElement | null;
  private scene: SceneDocument;
  private applied: SceneDocument | null = null;
  private resetPending: SceneDocument | null = null;
  private sending = false;
  private requestedAt = Number.NaN;
  private updates = 0;
  private latency = Number.NaN;
  private grid: { nx: number; ny: number } | null = null;
  private heaters: HeaterReport[] = [];
  private maxStepsPerFrame: number;
  private stepsPerFrame: number;
  private timeMode: TimeMode = "transient";
  private speed: SpeedSetting = "max";
  private readonly governor = new SpeedGovernor();
  private lastSendAt = Number.NaN;
  private running: boolean;
  private raf = 0;
  private frameNo = 0;
  private inflight: Promise<void> | null = null;
  private needData = true;
  private stepPending = 0;
  private latest: CpuFrame | null = null;
  private drawn: CpuFrame | null = null;
  private redraw = true;
  private overlayClear = false;
  private vis: Visual = resolveVisual(DEFAULT_VIEW_SETTINGS, "°C", null, null, 293.15);
  private layout: OverlayLayout | null = null;
  private modeCfg: ModeConfig = MODES.interactive;
  private pointer: [number, number] | null = null;
  private pointerT: number | null = null;
  private reading: SensorReading | null = null;
  private logRev = 0;
  private fieldStats: FieldStats | null = null;
  private steadyState: { progress: number; eta: number } | null = null;
  private steadyBusy = false;
  private brush: HeatBrush | null = null;
  private cancelRequested = false;
  private winStart = 0;
  private winSteps = 0;
  private winFrames = 0;
  private winSim = 0;
  private sps = Number.NaN;
  private rtf = Number.NaN;
  private fps = Number.NaN;
  private lag = Number.NaN;
  private image: ImageData | null = null;
  private lut: { name: ColormapName; data: Uint8Array } | null = null;
  private destroyed = false;
  private readonly history: HistoryController;
  onHistoryRewind: ((time: number) => void) | null = null;
  onSceneState: ((doc: SceneDocument) => void) | null = null;
  /** Szenen der Szenenstände (Task_43): Nummer aus dem Rechenkern → Dokument */
  private readonly sceneDocs = new Map<number, SceneDocument>();

  constructor(
    canvas: HTMLCanvasElement,
    opts: {
      scene: SceneDocument;
      stepsPerFrame: number;
      running: boolean;
      overlayCanvas?: HTMLCanvasElement | null;
      visual?: Visual;
      mode?: AccuracyMode;
      /** Speicherbudget des Verlaufs in Byte (Task_26; Standard 64 MiB, 0 = aus) */
      historyBudget?: number;
      /** Worker-Verbindung (Standard: neuer Modul-Worker) */
      client?: CpuClient;
    },
    private readonly onStats: (s: RuntimeStats) => void,
    private readonly onError: (e: Error) => void = (e) => console.error(e),
  ) {
    this.canvas = canvas;
    this.overlayCanvas = opts.overlayCanvas ?? null;
    this.scene = opts.scene;
    this.resetPending = opts.scene;
    this.maxStepsPerFrame = opts.stepsPerFrame;
    this.stepsPerFrame = opts.stepsPerFrame;
    this.running = opts.running;
    if (opts.visual) this.vis = opts.visual;
    if (opts.mode) this.modeCfg = MODES[opts.mode];
    this.client = opts.client ?? CpuClient.create();
    this.client.onError = (e) => this.onError(e);
    this.client.mode(this.modeCfg.mode);
    this.history = new HistoryController((op) => this.client.history(op), {
      onRewind: (t) => {
        this.log.truncateAfter(t);
        this.logRev++;
        this.onHistoryRewind?.(t);
      },
      onChange: () => this.emit(),
    });
    void this.history.init(opts.historyBudget ?? CPU_HISTORY_BUDGET).catch(() => undefined);
    this.sendProbe();
    this.resetWindow();
    void this.pump();
    this.emit();
    this.raf = requestAnimationFrame(this.frame);
  }

  get visual(): Visual {
    return this.vis;
  }
  get isRunning(): boolean {
    return this.running;
  }
  get mode(): AccuracyMode {
    return this.modeCfg.mode;
  }
  get steadyRunning(): boolean {
    return this.steadyBusy;
  }

  get settled(): boolean {
    return this.applied === this.scene && this.resetPending === null;
  }

  /** Übernimmt immer nur den neuesten Szenenstand (Zwischenstände während einer Rasterung entfallen). */
  private async pump(): Promise<void> {
    if (this.sending || this.steadyBusy || this.destroyed) return;
    this.sending = true;
    try {
      while (this.applied !== this.scene && !this.destroyed) {
        const doc = this.scene;
        const reset = this.resetPending === doc;
        const info = await this.client.scene(doc, reset);
        if (this.destroyed) return;
        this.applied = doc;
        if (reset) this.resetPending = null;
        if (this.grid?.nx !== info.grid.nx || this.grid?.ny !== info.grid.ny) this.fieldStats = null;
        this.grid = info.grid;
        this.heaters = info.heaters;
        const ids = logColumns(sceneSensors(doc));
        if (ids.join() !== this.log.columns.join()) this.log.setColumns(ids);
        this.sendProbe();
        this.sceneDocs.set(info.scene, doc);
        // Szenenstände (Task_43, Variante B): Laden leert; eine Bearbeitung legt einen Schlüssel mit der neuen
        // Szene an (ein neues Gitter hat der Rechenkern schon geleert)
        if (reset) void this.history.clear().catch(() => undefined);
        else if (info.physicsChanged) {
          if (this.history.info.entries.length > 0) void this.history.capture().catch(() => undefined);
          else void this.history.refresh().catch(() => undefined);
          this.pruneSceneDocs(info.scene);
        }
        if (info.physicsChanged) {
          this.updates++;
          if (Number.isFinite(this.requestedAt)) this.latency = performance.now() - this.requestedAt;
        }
        this.requestedAt = Number.NaN;
        this.needData = true;
        this.emit();
      }
    } catch (e) {
      if (!this.destroyed) this.onError(e as Error);
    } finally {
      this.sending = false;
    }
  }

  setScene(doc: SceneDocument): void {
    if (doc === this.scene) return;
    if (this.history.rewound) void this.history.resume();
    this.scene = doc;
    if (!Number.isFinite(this.requestedAt)) this.requestedAt = performance.now();
    void this.pump();
  }

  loadScene(doc: SceneDocument): void {
    this.resetPending = doc;
    if (doc === this.scene && this.applied === doc) {
      this.resetPending = null;
      this.reset();
      return;
    }
    this.setScene(doc);
  }

  /** Sensorprogramm: Szenensensoren und als letzter Eintrag der Fühler unter dem Zeiger. */
  private sendProbe(): void {
    const sensors = sceneSensors(this.applied ?? this.scene);
    const p = this.pointer;
    const specs: SensorSpec[] = [
      ...sensors,
      p
        ? { kind: "thermometer", x: p[0], y: p[1] }
        : { kind: "areaMean", x: -1e9, y: -1e9, width: 1, height: 1 },
    ];
    this.client.probe(specs);
    this.needData = true;
  }

  setPointer(p: [number, number] | null): void {
    const q = this.pointer;
    if (p === q || (p && q && p[0] === q[0] && p[1] === q[1])) return;
    this.pointer = p;
    if (!p) this.pointerT = null;
    this.sendProbe();
  }

  setVisual(v: Visual): void {
    const o = this.vis;
    this.vis = v;
    if (!!o.arrows !== !!v.arrows) this.needData = true;
    this.redraw = true;
  }

  setOverlayLayout(l: OverlayLayout): void {
    const o = this.layout;
    if (
      o &&
      o.width === l.width &&
      o.height === l.height &&
      o.dpr === l.dpr &&
      o.field.x === l.field.x &&
      o.field.y === l.field.y &&
      o.field.w === l.field.w &&
      o.field.h === l.field.h
    )
      return;
    this.layout = l;
    if (this.vis.arrows) this.needData = true;
    this.redraw = true;
  }

  /** Zeitgrenze des Planers (Task_18): der Rechenkern hält genau dort (letzter Schritt verkürzt). */
  setTimeLimit(t: number): void {
    this.client.limit(t);
  }

  setMode(mode: AccuracyMode): void {
    if (mode === this.modeCfg.mode) return;
    this.modeCfg = MODES[mode];
    this.client.mode(mode);
    void this.history.clear();
    this.needData = true;
    this.resetWindow();
    this.emit();
  }

  /** Zeit-Betriebsart (Task_15): ohne Strömung (CPU-Modus) wirkungsgleich, nur angezeigt. */
  setTimeMode(m: TimeMode): void {
    if (m === this.timeMode) return;
    this.timeMode = m;
    void this.history.clear();
    this.emit();
  }

  /** Ziel-Echtzeitfaktor (Task_15). */
  setSpeed(s: SpeedSetting): void {
    if (s === this.speed) return;
    this.speed = s;
    this.governor.reset();
    this.resetWindow();
    this.emit();
  }

  setRunning(running: boolean): void {
    if (running !== this.running) {
      if (running) void this.history.resume();
      else void this.history.pause();
    }
    this.running = running;
    this.lastSendAt = Number.NaN;
    this.resetWindow();
    this.emit();
  }

  setStepsPerFrame(k: number): void {
    this.maxStepsPerFrame = k;
    this.stepsPerFrame = k;
    this.resetWindow();
  }

  reset(): void {
    this.client.reset();
    void this.history.clear();
    this.needData = true;
    this.resetWindow();
  }

  stepOnce(): void {
    if (this.history.rewound) void this.history.resume();
    this.history.markDirty();
    this.stepPending++;
    this.needData = true;
  }

  async historySeek(target: HistoryTarget): Promise<HistoryEntryInfo | null> {
    if (this.running || this.steadyBusy) return null;
    await this.inflight;
    const e = await this.untilDestroyed(this.history.seek(target));
    if (e && !this.destroyed) this.arrived(e);
    return e;
  }

  async historyStep(direction: -1 | 1, big = false): Promise<HistoryEntryInfo | null> {
    if (this.running || this.steadyBusy) return null;
    await this.inflight;
    const e = await this.untilDestroyed(this.history.step(direction, big));
    if (e && !this.destroyed) this.arrived(e);
    return e;
  }

  historyThumb(entry: number, max = 64): Promise<HistoryThumb | null> {
    return this.untilDestroyed(this.history.thumb(entry, max));
  }

  /**
   * Verlaufsauftrag, den die Oberfläche ohne Fehlerbehandlung anstößt: Beenden lehnt laufende Aufträge ab
   * („CPU-Worker beendet“) – danach null statt Ablehnung (wie die GPU-Laufzeit). Andere Fehler bleiben.
   */
  private async untilDestroyed<T>(p: Promise<T | null>): Promise<T | null> {
    try {
      return await p;
    } catch (e) {
      if (this.destroyed) return null;
      throw e;
    }
  }

  /** nach dem Spulen: Szenenstand des Eintrags übernehmen (der Rechenkern rechnet schon damit) */
  private arrived(e: HistoryEntryInfo): void {
    this.needData = true;
    const d = e.scene !== undefined ? this.sceneDocs.get(e.scene) : undefined;
    if (d && d !== this.scene) {
      this.scene = d;
      this.applied = d;
      this.sendProbe();
      this.onSceneState?.(d);
    }
  }

  /** nur Szenen behalten, auf die noch ein Eintrag verweist (und die aktuelle) */
  private pruneSceneDocs(current: number): void {
    const used = new Set(this.history.info.entries.map((x) => x.scene));
    for (const k of [...this.sceneDocs.keys()]) if (k !== current && !used.has(k)) this.sceneDocs.delete(k);
  }

  setHistoryBudget(bytes: number): void {
    void this.history.setBudget(bytes);
  }

  injectBalanceErrorForTest(_rel: number): boolean {
    return false;
  }

  /** Overlay-Ziel in Gerätepixeln (wie `SimRuntime.applyLayout`). */
  private view(): FieldViewRect | null {
    const l = this.layout;
    if (!l) return null;
    const d = l.dpr;
    return {
      width: Math.max(1, Math.round(l.width * d)),
      height: Math.max(1, Math.round(l.height * d)),
      dpr: d,
      field: { x: l.field.x * d, y: l.field.y * d, w: l.field.w * d, h: l.field.h * d },
    };
  }

  private arrowRequest(): ArrowWindow | null {
    const v = this.view();
    const g = this.grid;
    if (!this.vis.arrows || !v || !g) return null;
    const w = arrowWindow(v, g.nx, g.ny);
    return w.na > 0 && w.nb > 0 ? w : null;
  }

  private resetWindow(): void {
    this.winStart = performance.now();
    this.winSteps = 0;
    this.winFrames = 0;
    this.winSim = this.latest?.time ?? 0;
    this.sps = Number.NaN;
    this.rtf = Number.NaN;
    this.fps = Number.NaN;
  }

  private frame = (): void => {
    if (this.destroyed) return;
    this.raf = requestAnimationFrame(this.frame);
    this.frameNo++;
    // Task_71: erst den nächsten Auftrag schicken, dann zeichnen – der Worker rechnet, während der Haupt-Thread
    // das vorige Bild zeichnet (256²: ≈ 8 ms Zeichnen + ≈ 12 ms Rechnen nacheinander passten nicht in 16,7 ms)
    this.request();
    if (this.latest && (this.latest !== this.drawn || this.redraw)) this.draw(this.latest);
  };

  /** Nächsten Bildauftrag an den Worker schicken, falls keiner unterwegs ist und etwas zu rechnen ist. */
  private request(): void {
    if (this.inflight || this.steadyBusy || !this.applied || this.applied !== this.scene) return;
    if (!this.running && !this.needData && this.stepPending === 0) return;
    let steps = this.stepPending;
    if (this.running) {
      // Zeitraffer (Task_15): Schritte nach Ziel-Echtzeitfaktor, höchstens das Bildbudget
      const now = performance.now();
      const wallDt = Number.isFinite(this.lastSendAt) ? (now - this.lastSendAt) / 1000 : 1 / 60;
      this.lastSendAt = now;
      steps = this.governor.steps(
        this.speed,
        wallDt,
        this.latest?.plan?.dt ?? Number.NaN,
        this.stepsPerFrame,
      );
      if (steps === 0 && !this.needData && this.stepPending === 0) return;
    }
    this.stepPending = 0;
    this.needData = false;
    const sentAt = this.frameNo;
    this.inflight = this.client
      .frame({ steps, arrows: this.arrowRequest(), brush: this.brush })
      .then((f) => {
        if (!f || this.destroyed) return;
        this.receive(f, steps, sentAt);
      })
      .catch((e) => {
        if (!this.destroyed) this.onError(e as Error);
      })
      .finally(() => {
        this.inflight = null;
      });
  }

  private receive(f: CpuFrame, steps: number, sentAt: number): void {
    this.latest = f;
    if (steps > 0 && steps >= this.stepsPerFrame && this.running)
      this.stepsPerFrame = adaptStepsPerFrame(steps, f.computeMs, FRAME_BUDGET_MS, this.maxStepsPerFrame);
    // Sensoren (letzter Eintrag: Fühler unter dem Zeiger)
    const doc = this.applied;
    if (doc) {
      const sensors = sceneSensors(doc);
      const ids = sensors.map((s) => s.id);
      if (f.sensors.length === ids.length + 1) {
        const values = f.sensors.slice(0, ids.length);
        const pt = f.sensors[ids.length] as number;
        this.pointerT = this.pointer && Number.isFinite(pt) ? pt : null;
        const parts = f.sensorParts?.slice(0, 3 * ids.length);
        this.reading = { time: f.time, ids, values, ...(parts ? { parts } : {}) };
        // neben der Gegenwart (gespult) bleibt der Sensorverlauf unverändert (Task_26)
        if (ids.length > 0 && !this.history.rewound) {
          this.log.push(f.time, logRow(sensors, Object.assign(values.slice(), { parts })));
          this.logRev++;
        }
      }
    }
    this.lag = this.frameNo - sentAt;
    if (steps > 0 && this.running)
      void this.history.afterFrame(Number.isFinite(this.fps) && this.fps > 0 ? 1 / this.fps : 1 / 60);
    this.fieldStats = { minK: f.field.minK, maxK: f.field.maxK, qMax: f.field.qMax };
    const now = performance.now();
    this.winSteps += steps;
    if (now - this.winStart >= STATS_INTERVAL_MS) {
      const dt = now - this.winStart;
      this.sps = this.running ? (this.winSteps * 1000) / dt : Number.NaN;
      this.rtf = this.running ? ((f.time - this.winSim) * 1000) / dt : Number.NaN;
      this.fps = this.running ? (this.winFrames * 1000) / dt : Number.NaN;
      this.winStart = now;
      this.winSteps = 0;
      this.winFrames = 0;
      this.winSim = f.time;
    }
    this.emit();
  }

  /** Temperaturfeld des zuletzt gezeichneten Bilds (Bildexport, Task_19). */
  async readField(): Promise<FieldSnapshot | null> {
    const f = this.drawn;
    return f ? { nx: f.nx, ny: f.ny, tRef: f.tRef, theta: f.theta.slice() } : null;
  }

  /** Zusatzansichten (Task_33): im CPU-Modus nur das Feld (kein ρc_p, keine Koeffizienten, keine Strömung). */
  async readViewData(_o: { flux: boolean; flow: boolean }): Promise<ViewData | null> {
    const f = await this.readField();
    if (!f) return null;
    const d = this.scene.domain;
    return { ...f, dx: d.width / f.nx, dy: d.height / f.ny, rhoCp: null, flux: null, flow: null };
  }

  radiationGeometry(): RadiationGeometry | null {
    return null;
  }

  private colorLut(name: ColormapName): Uint8Array {
    if (this.lut?.name !== name) this.lut = { name, data: buildLut(COLORMAPS[name]) };
    return this.lut.data;
  }

  /** Feld (ImageData in Gittergröße, CSS-skaliert) und Overlays zeichnen. */
  private draw(f: CpuFrame): void {
    if (f !== this.drawn) this.winFrames++;
    this.drawn = f;
    this.redraw = false;
    const cv = this.canvas;
    if (cv.width !== f.nx || cv.height !== f.ny) {
      cv.width = f.nx;
      cv.height = f.ny;
    }
    const ctx = cv.getContext("2d");
    if (ctx) {
      if (!this.image || this.image.width !== f.nx || this.image.height !== f.ny) {
        this.image = ctx.createImageData(f.nx, f.ny);
      }
      fieldToRgba(
        f.theta,
        f.nx,
        f.ny,
        f.tRef,
        this.vis.range,
        this.colorLut(this.vis.colormap),
        this.image.data,
      );
      ctx.putImageData(this.image, 0, 0);
    }
    this.drawOverlay(f);
  }

  private drawOverlay(f: CpuFrame): void {
    const oc = this.overlayCanvas;
    const v = this.view();
    if (!oc || !v) return;
    if (oc.width !== v.width || oc.height !== v.height) {
      oc.width = v.width;
      oc.height = v.height;
      this.overlayClear = false;
    }
    const ctx = oc.getContext("2d");
    if (!ctx) return;
    const iso = this.vis.isotherms;
    const ar = this.vis.arrows;
    if (!iso && !ar) {
      if (!this.overlayClear) ctx.clearRect(0, 0, oc.width, oc.height);
      this.overlayClear = true;
      return;
    }
    this.overlayClear = false;
    const style = getComputedStyle(oc);
    const token = (name: string, fallback: string) => style.getPropertyValue(name).trim() || fallback;
    const s = f.arrows ? arrowWindow(v, f.nx, f.ny).s : 1;
    drawOverlay2d(ctx, {
      theta: f.theta,
      nx: f.nx,
      ny: f.ny,
      tRef: f.tRef,
      view: v,
      isotherms: iso ? { ...iso, minK: f.field.minK, maxK: f.field.maxK } : null,
      arrows:
        ar && f.arrows
          ? { data: f.arrows, mode: ar.mode, qRef: ar.qRef, maxCssPx: arrowMaxCssPx(v, f.nx, s) }
          : null,
      ink: token("--overlay-ink", "#ffffff"),
      halo: token("--overlay-halo", "#000000"),
    });
  }

  /** Wärmetropfer (Task_35): gilt für die Schritte der folgenden Bilder; null = loslassen. */
  setBrush(b: HeatBrush | null): void {
    this.brush = b;
  }

  async solveSteady(): Promise<SteadyResult | null> {
    if (this.steadyBusy || this.sending || !this.applied || this.applied !== this.scene) return null;
    // wie auf der GPU: nur reine Leitung
    if (steadyBlocked(this.applied)) return null;
    this.steadyBusy = true;
    this.cancelRequested = false;
    this.steadyState = { progress: 0, eta: 1 };
    this.emit();
    try {
      await this.inflight;
      const r = await this.client.steady(this.modeCfg.linearTol, (progress, eta) => {
        this.steadyState = { progress, eta };
        this.emit();
      });
      if (this.cancelRequested) {
        // Abbruch erreichte den Worker erst nach dem Lösen: Ergebnis verwerfen, Feld wie vorher
        if (r.converged) this.client.restore();
        return { ...r, converged: false, cancelled: true };
      }
      this.resetWindow();
      if (r.converged) {
        void this.history.capture("steady");
        await this.readSteady();
      }
      return r;
    } finally {
      this.steadyBusy = false;
      this.steadyState = null;
      this.needData = true;
      this.emit();
      void this.pump();
    }
  }

  /**
   * Feld und Sensoren des stationären Zustands holen, bevor `solveSteady` antwortet: Die simulierte Zeit ändert
   * sich dabei nicht, eine Lesung von vorher wäre an ihr nicht als veraltet zu erkennen.
   */
  private async readSteady(): Promise<void> {
    try {
      const f = await this.client.frame({ steps: 0, arrows: this.arrowRequest(), brush: null });
      if (f && !this.destroyed) this.receive(f, 0, this.frameNo);
    } catch (e) {
      if (!this.destroyed) throw e;
    }
  }

  cancelSteady(): void {
    if (this.steadyBusy) this.cancelRequested = true;
  }

  private emit(): void {
    const f = this.latest;
    this.onStats({
      stepCount: f?.stepCount ?? 0,
      simTime: f?.time ?? 0,
      stepsPerSecond: this.sps,
      stepsPerFrame: this.stepsPerFrame,
      plan: f?.plan ?? null,
      energy: f?.energy ?? null,
      running: this.running,
      grid: this.grid,
      heaters: this.heaters,
      realtimeFactor: this.rtf,
      sceneUpdates: this.updates,
      editLatencyMs: this.latency,
      sensors: this.reading,
      pointerT: this.pointerT,
      sensorLagFrames: this.lag,
      logRevision: this.logRev,
      field: this.fieldStats,
      mode: this.modeCfg.mode,
      solver: null,
      steady: this.steadyState,
      framesPerSecond: this.fps,
      backend: "cpu",
      // Strömung rechnet nur die GPU (Task_13: f64-Referenz bei 128² ≈ 16 ms je Teilschritt > Bildbudget)
      flow: (this.applied ?? this.scene).flow
        ? {
            time: 0,
            coupled: false,
            dt: Number.NaN,
            substepsPerFrame: 0,
            maxSpeed: Number.NaN,
            maxVorticity: Number.NaN,
            failed: false,
            error: null,
            unsupported: true,
            frozen: false,
          }
        : null,
      timeMode: this.timeMode,
      speed: this.speed,
      radiation: f?.radiation
        ? { ...f.radiation, active: !!f.radiation.patches || !!f.radiation.exterior, computing: false }
        : null,
      sun: f?.sun ?? null,
      thermostats: f?.thermostats ?? [],
      history: this.history?.info ?? emptyHistoryInfo(),
      historyDiscarded: this.history?.discarded ?? 0,
      particles: f?.particles ?? null,
    });
  }

  destroy(): void {
    this.destroyed = true;
    cancelAnimationFrame(this.raf);
    this.client.destroy();
  }
}
