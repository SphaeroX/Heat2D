import { physicsUnchanged, sceneSensors } from "../core/scene/sensors";
import type { SceneDocument } from "../core/scene/types";
import { FieldRenderer } from "../render/field-renderer";
import { FlowOverlay } from "../render/flow-overlay";
import { FieldOverlay, type OverlayTicket } from "../render/overlay";
import { summarizeBalance } from "../sim/balance";
import {
  limitedStep,
  needsRadiationModel,
  radiationModelDoc,
  SUN_RECOMPUTE,
  splitToLimit,
  sunFrameLimit,
  sunNow,
  ThermostatBank,
  timeLimitTolerance,
} from "../sim/dynamics";
import { FlowSceneError, flowProblemFromScene, sceneFans, sceneFluid } from "../sim/flow-scene";
import { type ConvectionGpuParams, fanNodes, GpuConvection } from "../sim/gpu/convection";
import { type FlowClock, GpuFlowSolver } from "../sim/gpu/flow";
import type { GpuContext } from "../sim/gpu/gpu-context";
import { GpuHeatSolver } from "../sim/gpu/heat-solver";
import type { MgStats } from "../sim/gpu/multigrid";
import { GpuRadiation } from "../sim/gpu/radiation";
import { GpuSensorProbe, type SensorSource, type SensorTicket } from "../sim/gpu/sensor-probe";
import { type AccuracyMode, MODES, type ModeConfig } from "../sim/modes";
import { RadiationClient, radiationKey } from "../sim/radiation/client";
import {
  RADIATION_MODES,
  type RadiationModel,
  radiationDtLimitAt,
  sceneMaxTemperature,
} from "../sim/radiation/model";
import type { RadiationResponse } from "../sim/radiation/protocol";
import type { HeaterReport } from "../sim/raster/assemble";
import { SceneCompiler } from "../sim/raster/compiler";
import { GpuRasterizer } from "../sim/raster/raster-gpu";
import { COUPLED_DT_FACTOR, GRAVITY } from "../sim/ref/convection";
import { SensorLog } from "../sim/sensors/log";
import { compileSensors, type SensorSpec } from "../sim/sensors/program";
import type { EnergyReport, SteadyResult, StepPlan } from "../sim/solver";
import { THERMOSTAT_FRAME_DT } from "../sim/thermostat";
import { adaptStepsPerFrame } from "./frame-budget";
import type { Backend, FieldSnapshot, Runtime } from "./runtime";
import { SpeedGovernor, type SpeedSetting, type TimeMode } from "./time-control";
import { DEFAULT_VIEW_SETTINGS, type FieldStats, resolveVisual, type Visual } from "./view-settings";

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
  /** letzte Sensorwerte der Szene (Reihenfolge wie `doc.sensors`; K bzw. W/m) */
  sensors: SensorReading | null;
  /** Temperatur unter dem Zeiger, K (null ohne Zeiger bzw. Wert) */
  pointerT: number | null;
  /** größte Verzögerung Auswertung → Anzeige im letzten Statistikintervall, Bilder (NaN ohne Messung) */
  sensorLagFrames: number;
  /** wird bei jeder neuen Zeile im Sensorverlauf erhöht (Anstoß zum Neuzeichnen des Graphen) */
  logRevision: number;
  /** Feldstatistik (Min/Max in K, größter sichtbarer Pfeilbetrag in W/m²), null bis zur ersten Messung */
  field: FieldStats | null;
  /** Genauigkeitsmodus (Task_11) */
  mode: AccuracyMode;
  /** Statistik der impliziten Lösevorgänge seit der letzten Problemänderung (null ohne Löser) */
  solver: MgStats | null;
  /** „Stationär lösen“ läuft: Fortschritt 0…1 und aktueller Rückwärtsfehler (sonst null) */
  steady: { progress: number; eta: number } | null;
  /** sichtbare Bilder mit neuem Zustand je Sekunde im laufenden Betrieb (NaN ohne Messung), Task_12 */
  framesPerSecond: number;
  /** Rechenwerk: WebGPU oder CPU-Modus (Task_12) */
  backend: Backend;
  /** Strömung der Szene (Task_13); null, wenn die Szene keine Strömung hat */
  flow: FlowRuntimeStats | null;
  /** Zeit-Betriebsart (Task_15): transient oder Leitungs-Zeitraffer */
  timeMode: TimeMode;
  /** Ziel-Echtzeitfaktor (Task_15) */
  speed: SpeedSetting;
  /** Flächenstrahlung (Task_16); null ohne Strahlung in der Szene */
  radiation: RadiationRuntimeStats | null;
  /** Sonne (Task_17): Profilwinkel (rad) und G₂D (W/m²) zur aktuellen simulierten Zeit; null ohne Sonne */
  sun: { beta: number; irradiance: number; ready: boolean } | null;
  /** Thermostate (Task_17): Wärmequelle (Form-ID), Sensor, Stellgröße 0…1 */
  thermostats: { shape: string; sensor: string; output: number }[];
}

/** Zustand der Flächenstrahlung (Task_16). */
export interface RadiationRuntimeStats {
  /** Modell geladen und wirksam */
  active: boolean;
  /** Sichtfaktoren werden gerade (neu) gerechnet */
  computing: boolean;
  /** Flächenstücke (mit Sichtfaktorzeile) und Außenflächen */
  patches: number;
  exterior: number;
  /** Rechenzeit der letzten Sichtfaktoren, ms (NaN vor der ersten) */
  viewFactorMs: number;
  /** größte simulierte Zeit je Bild (Stabilität der verzögerten Einstrahlung), s */
  frameDtLimit: number;
  /** Fehler beim Aufbau (Szene ungültig o. Ä.) */
  error: string | null;
}

/** Zustand der Strömung (Task_13). */
export interface FlowRuntimeStats {
  /** simulierte Strömungszeit, s (Uhr der Strömung; seit Task_14 auch die Uhr der gekoppelten Wärme) */
  time: number;
  /** Strömung und Temperatur gekoppelt (Auftrieb, Advektion; Task_14) */
  coupled: boolean;
  /** letzter CFL-Teilschritt, s */
  dt: number;
  /** Strömungsteilschritte je Bild (Frame-Budget, höchstens die Obergrenze des Modus) */
  substepsPerFrame: number;
  /** |u|max, m/s: exakt bei dargestelltem Geschwindigkeitsfeld, sonst obere Schranke aus der CFL-Reduktion */
  maxSpeed: number;
  /** |ω|max, 1/s, nur bei dargestellter Wirbelstärke (sonst NaN) */
  maxVorticity: number;
  /** NaN/Inf im Feld erkannt: Strömung angehalten (Reset setzt zurück) */
  failed: boolean;
  /** Szene ungültig für die Strömung (z. B. Fluid ohne μ) */
  error: string | null;
  /** Rechenwerk kann keine Strömung (CPU-Modus) */
  unsupported: boolean;
  /** Leitungs-Zeitraffer (Task_15): Strömung angehalten, Feld eingefroren, transportiert keine Wärme */
  frozen: boolean;
}

/** Lage des Overlay-Canvas und des Felds darin, CSS-Pixel (y nach unten). */
export interface OverlayLayout {
  width: number;
  height: number;
  dpr: number;
  field: { x: number; y: number; w: number; h: number };
}

export interface SensorReading {
  /** simulierte Zeit der Auswertung, s */
  time: number;
  ids: readonly string[];
  values: Float64Array;
  /** Richtung je Sensor in rad (Anemometer, Task_15), sonst NaN; fehlt ohne Anemometer-Auswertung */
  directions?: Float64Array;
}

/** Superschritt als Vielfaches von Δt_pos im Modus Interaktiv: 27 = RKL2 mit s = 10 (Aufarbeitung Task_05, 2.3). */
export const SUPERSTEP_FACTOR = MODES.interactive.stepFactor;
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
export class SimRuntime implements Runtime {
  readonly backend = "gpu" as const;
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
  private winFrames = 0;
  private fps = Number.NaN;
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
  private probe: GpuSensorProbe | null = null;
  private probeKey = "";
  private pointer: [number, number] | null = null;
  private frameNo = 0;
  private lagMax = Number.NaN;
  private lagShown = Number.NaN;
  private reading: SensorReading | null = null;
  private pointerT: number | null = null;
  private logRev = 0;
  /** Sensorverlauf der Szene (simulierte Zeit; beginnt nach Reset/Laden neu) */
  readonly log = new SensorLog(4096);
  private overlay: FieldOverlay | null = null;
  private overlayCanvas: HTMLCanvasElement | null = null;
  private overlayCtx: GPUCanvasContext | null = null;
  private layout: OverlayLayout | null = null;
  private vis: Visual = resolveVisual(DEFAULT_VIEW_SETTINGS, "°C", null, null, 293.15);
  private fieldStats: FieldStats | null = null;
  /** Overlay-Canvas ist leer (nichts mehr zu zeichnen, solange keine Overlays an sind) */
  private overlayClear = false;
  private modeCfg: ModeConfig = MODES.interactive;
  private steadyCtl: AbortController | null = null;
  private steadyState: { progress: number; eta: number } | null = null;
  private flow: GpuFlowSolver | null = null;
  private flowSub = 4;
  private flowClock: FlowClock | null = null;
  private flowError: string | null = null;
  private flowStaging: GPUBuffer | null = null;
  private flowReading = false;
  /** Kopplung Strömung ↔ Temperatur (Task_14), solange Strömung und Wärmelöser existieren */
  private conv: GpuConvection | null = null;
  /** Strömungszeit beim Einschalten der Kopplung (Zeitbuchhaltung) */
  private convFlowT0 = 0;
  /** Zeitgrenze des Planers (Task_18), simulierte Zeit */
  private timeLimit = Number.POSITIVE_INFINITY;
  /** Feld, das der Renderer gerade zeichnet, und der Renderer, an dem es gesetzt ist */
  private rendered: "temperature" | "speed" | "vorticity" = "temperature";
  private renderedBy: FieldRenderer | null = null;
  /** Tracer/Stromlinien (Task_15) */
  private flowOverlay: FlowOverlay | null = null;
  private flowOverlaySrc: GpuFlowSolver | null = null;
  private timeMode: TimeMode = "transient";
  private speed: SpeedSetting = "max";
  private readonly governor = new SpeedGovernor();
  private lastFrameAt = Number.NaN;
  /** Flächenstrahlung (Task_16): Sichtfaktoren im Worker, Radiosität je Bild auf der GPU */
  private radiation: GpuRadiation | null = null;
  private readonly radClient: RadiationClient;
  private radKey = "";
  private radModel: RadiationModel | null = null;
  private radModelKey = "";
  private radMs = Number.NaN;
  private radError: string | null = null;
  private radDtLimit = Number.POSITIVE_INFINITY;
  private rhoCp: Float64Array | null = null;
  private radiationLongwave = false;
  /** Sonne (Task_17): Deposition je 1 W/m² für `sunBeta` */
  private sunBeta = Number.NaN;
  private sunRequested = Number.NaN;
  private sunState: { beta: number; irradiance: number } | null = null;
  /** Thermostate (Task_17) */
  private readonly bank = new ThermostatBank();
  private heaterIds: string[] = [];
  private ctlTime = Number.NaN;

  constructor(
    ctx: GpuContext,
    canvas: HTMLCanvasElement,
    format: GPUTextureFormat,
    opts: {
      scene: SceneDocument;
      stepsPerFrame: number;
      running: boolean;
      /** Canvas für Isothermen/Pfeile in Bildschirmauflösung (Task_10) */
      overlayCanvas?: HTMLCanvasElement | null;
      visual?: Visual;
      /** Genauigkeitsmodus (Task_11), Standard Interaktiv */
      mode?: AccuracyMode;
    },
    private readonly onStats: (s: RuntimeStats) => void,
  ) {
    this.ctx = ctx;
    this.canvas = canvas;
    this.format = format;
    this.scene = opts.scene;
    this.maxStepsPerFrame = opts.stepsPerFrame;
    this.stepsPerFrame = opts.stepsPerFrame;
    this.running = opts.running;
    this.overlayCanvas = opts.overlayCanvas ?? null;
    if (opts.visual) this.vis = opts.visual;
    if (opts.mode) this.modeCfg = MODES[opts.mode];
    this.radClient = new RadiationClient((r) => this.receiveRadiation(r));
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
    this.renderer = FieldRenderer.create(device, this.format, this.vis.colormap);
    this.overlay = new FieldOverlay(device, this.format);
    this.overlay.setOptions({
      isotherms: this.vis.isotherms,
      arrows: this.vis.arrows,
      stats: this.vis.stats,
    });
    this.flowOverlay = new FlowOverlay(device, this.format);
    this.flowOverlay.setOptions(this.vis.flowOverlay);
    this.flowOverlaySrc = null;
    this.overlayCtx = this.overlayCanvas?.getContext("webgpu") ?? null;
    this.overlayCtx?.configure({ device, format: this.format, alphaMode: "premultiplied" });
    this.overlayClear = false;
    this.applyLayout();
    this.rasterizer = new GpuRasterizer(device);
    this.compiler = new SceneCompiler(this.rasterizer);
    this.probe = new GpuSensorProbe(device);
    this.probeKey = "";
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
    if (this.pumping || this.steadyCtl) return;
    this.pumping = true;
    try {
      while (this.compiler && this.applied !== this.scene) {
        const doc = this.scene;
        if (this.applied && this.solver && physicsUnchanged(this.applied, doc)) {
          // nur Sensoren/Name/Tiefe geändert (oder inhaltsgleich): Löser und Bilanz bleiben unberührt,
          // keine Übernahme im Sinne der Latenzmessung
          this.applied = doc;
          this.requestedAt = Number.NaN;
          this.updateProbe();
          this.emit();
          continue;
        }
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
      this.disposeConv(false);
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
      this.rendered = "temperature";
      this.overlay?.setSource(solver.sensorSource());
      this.fieldStats = null;
    }
    this.updateFlow(doc);
    this.rhoCp = r.problem.rhoCp;
    if (this.radiation && this.radiation.heat !== this.solver) {
      this.radiation.destroy();
      this.radiation = null;
      this.radModelKey = "";
      this.sunBeta = Number.NaN;
    }
    this.updateThermostats(doc, r.heaterCells, r.problem.q, r.problem.grid.dx * r.problem.grid.dy, r.heaters);
    this.updateRadiation(doc);
    this.applyRange();
    const solver = this.solver as GpuHeatSolver;
    solver.setLinearTolerance(this.modeCfg.linearTol);
    solver.setTimeStep(solver.dtPos * this.modeCfg.stepFactor);
    if (this.timeMode === "transient") this.updateConvection(doc);
    else this.disposeConv(true);
    this.applyFlowMode();
    // Anfangsfeld der aktuellen Szene (der Compiler hält es bei Teiländerungen an Ort und Stelle aktuell)
    this.T0 = r.T0;
    this.heaters = r.heaters;
    this.dirty = true;
    this.updateProbe();
    this.updates++;
    if (Number.isFinite(this.requestedAt)) this.latency = performance.now() - this.requestedAt;
    this.requestedAt = Number.NaN;
    this.applyPendingReset();
    this.emit();
    return true;
  }

  /**
   * Strömung der Szene übernehmen (Task_13): Problem aus den Rasterfeldern, Löser bei gleichem Gitter
   * behalten (u, v, p bleiben), sonst neu. Ohne Strömung bzw. bei ungültiger Szene kein Löser.
   */
  private updateFlow(doc: SceneDocument): void {
    let pr: ReturnType<typeof flowProblemFromScene> = null;
    this.flowError = null;
    try {
      const fields = this.compiler?.fields;
      pr = fields ? flowProblemFromScene(doc, fields) : null;
    } catch (e) {
      if (!(e instanceof FlowSceneError)) throw e;
      this.flowError = e.message;
    }
    const f = this.flow;
    if (!pr) {
      this.disposeFlow();
    } else if (f && f.nx === pr.grid.nx && f.ny === pr.grid.ny) {
      f.setProblem(pr);
    } else {
      this.disposeFlow();
      this.flow = GpuFlowSolver.create(this.ctx.device, pr);
      this.flowStaging = this.ctx.device.createBuffer({
        label: "flow-clock-staging",
        size: 32,
        usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
      });
      this.flowSub = Math.min(4, this.modeCfg.flow.maxSubsteps);
    }
    this.applyFlowMode();
    this.syncRenderedField();
    this.syncFlowOverlay();
  }

  private ensureDynamics(): GpuRadiation | null {
    if (this.solver && !this.radiation) this.radiation = new GpuRadiation(this.ctx.device, this.solver);
    return this.radiation;
  }

  /** Thermostate der Szene (Task_17): Reglerbank, Zellzuordnung der geregelten Quellen. */
  private updateThermostats(
    doc: SceneDocument,
    cells: Int32Array,
    q: Float64Array,
    V: number,
    heaters: { id: string }[],
  ): void {
    this.bank.sync(doc);
    this.heaterIds = heaters.map((h) => h.id);
    if (!this.bank.active) {
      this.radiation?.setHeaters(null, null, 0);
      return;
    }
    const qV = Float64Array.from(q, (v) => v * V);
    this.ensureDynamics()?.setHeaters(cells, qV, heaters.length);
    this.radiation?.setControl(this.bank.outputs);
  }

  /** Strahlungsmodell (Flächenstrahlung oder Sonne) der Szene anfordern bzw. abschalten (Task_16/17). */
  private updateRadiation(doc: SceneDocument): void {
    const mdoc = needsRadiationModel(doc) ? radiationModelDoc(doc) : null;
    const key = mdoc ? radiationKey(mdoc, this.modeCfg.mode) : "";
    if (!key || !mdoc) {
      this.radKey = "";
      this.radModel = null;
      this.radModelKey = "";
      this.radError = null;
      this.radDtLimit = Number.POSITIVE_INFINITY;
      this.radiation?.setModel(null);
      this.radiation?.setSun(null);
      this.sunBeta = Number.NaN;
      this.sunRequested = Number.NaN;
      this.sunState = null;
      return;
    }
    this.ensureDynamics();
    this.sunState = sunNow(doc, this.simTime);
    if (!doc.sun) {
      this.radiation?.setSun(null);
      this.sunBeta = Number.NaN;
    }
    if (key === this.radKey) {
      // Modell schon da (z. B. nach GPU-Neuaufbau oder Wechsel der Strahlung an/aus): erneut laden
      if (this.radModel && this.radModelKey === key) this.loadRadiation();
      if (doc.sun && this.sunBeta !== this.sunState?.beta) this.requestSun(mdoc, key);
      return;
    }
    this.radKey = key;
    this.sunBeta = Number.NaN;
    this.sunRequested = this.sunState?.beta ?? Number.NaN;
    this.radClient.request(mdoc, this.modeCfg.mode, key, this.sunState?.beta ?? null);
  }

  private requestSun(mdoc: SceneDocument, key: string): void {
    const b = this.sunState?.beta;
    if (b === undefined || this.radClient.busy) return;
    this.sunRequested = b;
    this.radClient.request(mdoc, this.modeCfg.mode, key, b);
  }

  private receiveRadiation(r: RadiationResponse): void {
    if (r.key !== this.radKey) return; // veraltet
    if (r.model !== undefined) {
      this.radMs = r.modelMs;
      this.radModel = r.model;
      this.radModelKey = r.key;
      this.radError = r.error ?? null;
      this.loadRadiation();
    } else if (r.error) this.radError = r.error;
    if (r.sun && this.applied?.sun) {
      this.radiation?.setSun(r.sun.S);
      this.sunBeta = r.sun.beta;
      this.dirty = true;
    }
    this.emit();
  }

  private loadRadiation(): void {
    const m = this.radModel;
    const s = this.solver;
    const doc = this.applied;
    if (!this.radiation || !s || !m || !doc || m.nx !== s.nx || m.ny !== s.ny) return;
    if (this.radiation.current !== m || !doc.radiation !== !this.radiationLongwave)
      this.radiation.setModel(m, RADIATION_MODES[this.modeCfg.mode].sweeps, !!doc.radiation);
    this.radiationLongwave = !!doc.radiation;
    if (!doc.radiation) {
      this.radDtLimit = Number.POSITIVE_INFINITY;
      this.dirty = true;
      return;
    }
    this.radDtLimit = this.rhoCp
      ? radiationDtLimitAt(
          m,
          this.rhoCp,
          Math.max(sceneMaxTemperature(doc), this.fieldStats?.maxK ?? 0) * 1.1,
        )
      : Number.POSITIVE_INFINITY;
    this.dirty = true;
  }

  private radiationStats(): RadiationRuntimeStats | null {
    if (!this.radKey || !this.applied?.radiation) return null;
    const m = this.radiation?.current ?? null;
    return {
      active: !!m && this.radModelKey === this.radKey,
      computing: this.radModelKey !== this.radKey,
      patches: m?.patches.length ?? 0,
      exterior: m?.exterior.length ?? 0,
      viewFactorMs: this.radMs,
      frameDtLimit: this.radDtLimit,
      error: this.radError,
    };
  }

  /** Sonne nachführen und Thermostate abtasten (je Bild vor den Schritten). */
  private updateDynamicsForFrame(rad: GpuRadiation): void {
    const doc = this.applied;
    if (!doc) return;
    const t = this.simTime;
    if (doc.sun) {
      this.sunState = sunNow(doc, t);
      rad.setSunScale(Number.isFinite(this.sunBeta) ? (this.sunState?.irradiance ?? 0) : 0);
      const b = this.sunState?.beta ?? Number.NaN;
      const tol = SUN_RECOMPUTE[this.modeCfg.mode];
      const ref = Number.isFinite(this.sunRequested) ? this.sunRequested : this.sunBeta;
      if (Number.isFinite(b) && !(Math.abs(b - ref) < tol) && this.radKey)
        this.requestSun(radiationModelDoc(doc), this.radKey);
    }
    if (this.bank.active) {
      const h = Number.isFinite(this.ctlTime) ? Math.max(0, t - this.ctlTime) : 0;
      this.ctlTime = t;
      const reading = this.reading;
      const read = (id: string) => {
        if (!reading) return undefined;
        const k = reading.ids.indexOf(id);
        return k >= 0 ? (reading.values[k] as number) : undefined;
      };
      rad.setControl(this.bank.update(read, h));
    }
  }

  /** Strömungsquelle der Tracer/Stromlinien (Task_15): MAC-Geschwindigkeiten, Uhr und Fluidanteile. */
  private syncFlowOverlay(): void {
    const ov = this.flowOverlay;
    const f = this.flow;
    if (!ov || !f) {
      this.flowOverlaySrc = null;
      return;
    }
    const g = f.problem.grid;
    const b = f.buffers;
    // bei jeder Strömungsänderung (Geometrie kann sich geändert haben) Fluidmaske neu laden
    ov.setSource({ nx: g.nx, ny: g.ny, dx: g.dx, dy: g.dy, u: b.u, v: b.v, clock: b.clock }, f.problem.fluid);
    this.flowOverlaySrc = f;
    this.applyTracerLife();
  }

  /** Lebensdauer der Tracer: ein Fünftel der Gebietsquerung bei |u|max (2…20 s), ohne Messung 4 s. */
  private applyTracerLife(): void {
    const f = this.flow;
    const c = this.flowClock;
    if (!f || !this.flowOverlay) return;
    const g = f.problem.grid;
    const L = Math.max(g.nx * g.dx, g.ny * g.dy);
    const u = c ? c.maxRate * Math.max(g.dx, g.dy) : Number.NaN;
    this.flowOverlay.setLifetime(u > 0 ? Math.min(20, Math.max(2, (0.2 * L) / u)) : 4);
  }

  /**
   * Kopplung an Strömung und Wärmelöser anpassen (Task_14): neu bei neuem Löser, sonst nur Parameter und
   * Ventilatoren. Ohne Strömung keine Kopplung.
   */
  private updateConvection(doc: SceneDocument): void {
    const s = this.solver;
    const f = this.flow;
    if (!s || !f) {
      this.disposeConv(true);
      return;
    }
    const fl = sceneFluid(doc);
    const params: ConvectionGpuParams = {
      cf: fl.rho * fl.cp,
      gBeta: GRAVITY * fl.beta,
      tb: doc.initialTemperature,
    };
    if (!this.conv || this.conv.heat !== s || this.conv.flow !== f) {
      this.disposeConv(true);
      this.conv = GpuConvection.create(this.ctx.device, s, f, params);
      this.convFlowT0 = this.flowClock?.time ?? 0;
    } else {
      this.conv.setParams(params);
    }
    this.conv.setFans(fanNodes(f.problem.grid, sceneFans(doc)));
  }

  /** Kopplung beenden; `keepTime`: bisher gekoppelt verstrichene Zeit in die Zeitbasis übernehmen. */
  private disposeConv(keepTime: boolean): void {
    if (!this.conv) return;
    if (keepTime) this.timeBase += Math.max(0, (this.flowClock?.time ?? this.convFlowT0) - this.convFlowT0);
    this.conv.destroy();
    this.conv = null;
  }

  private applyFlowMode(): void {
    const c = this.modeCfg.flow;
    // gekoppelt: expliziter Leitungsschritt je Strömungsteilschritt → Δt ≤ 0,8·Δt_pos (Aufarbeitung Task_14, 3.2)
    const dtMax = this.solver ? COUPLED_DT_FACTOR * this.solver.dtPos : undefined;
    this.flow?.setTimeControl(dtMax !== undefined ? { cfl: c.cfl, dtMax } : { cfl: c.cfl });
    this.flow?.setPressureSolver({ tol: c.pressureTol, iterations: c.pressureIterations });
  }

  private disposeFlow(): void {
    this.disposeConv(true);
    this.flow?.destroy();
    if (!this.flowReading) this.flowStaging?.destroy();
    this.flow = null;
    this.flowStaging = null;
    this.flowClock = null;
    this.syncRenderedField();
  }

  /** Renderer auf Temperatur oder Geschwindigkeitsbetrag umstellen (nur bei Wechsel). */
  private syncRenderedField(): void {
    const r = this.renderer;
    if (!r) return;
    const want = this.vis.field !== "temperature" && this.flow ? this.vis.field : "temperature";
    if (want !== "temperature" && this.flow) {
      if (this.rendered === "temperature" || r !== this.renderedBy) r.setField(this.flow.speedSource);
    } else if (this.solver && (this.rendered !== "temperature" || r !== this.renderedBy)) {
      r.setField(this.solver);
    }
    this.rendered = want;
    this.renderedBy = r;
    this.applyRange();
    this.dirty = true;
  }

  /** Uhr der Strömung asynchron lesen (höchstens ein Auftrag unterwegs, 32 B). */
  private readFlowClock(enc: GPUCommandEncoder): (() => void) | null {
    const f = this.flow;
    const st = this.flowStaging;
    if (!f || !st || this.flowReading) return null;
    f.copyClock(enc, st, 0);
    this.flowReading = true;
    return () => {
      st.mapAsync(GPUMapMode.READ).then(
        () => {
          const d = new Float32Array(st.getMappedRange().slice(0));
          st.unmap();
          this.flowReading = false;
          if (f !== this.flow) {
            if (st !== this.flowStaging) st.destroy();
            return;
          }
          this.flowClock = GpuFlowSolver.parseClock(d);
          this.applyTracerLife();
          this.emit();
        },
        () => {
          this.flowReading = false;
        },
      );
    };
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

  /** Sensorprogramm (Szenensensoren + Fühler unter dem Zeiger) an Gitter und Szene anpassen. */
  private updateProbe(): void {
    const probe = this.probe;
    const solver = this.solver;
    const doc = this.applied;
    if (!probe || !solver || !doc) return;
    const sensors = sceneSensors(doc);
    const p = this.pointer;
    // Zeiger-Fühler immer als letzter Eintrag; ohne Zeiger außerhalb des Gebiets (→ kein Wert)
    const specs: SensorSpec[] = [...sensors, { kind: "areaMean", x: -1e9, y: -1e9, width: 1, height: 1 }];
    if (p) specs[specs.length - 1] = { kind: "thermometer", x: p[0], y: p[1] };
    const key = `${JSON.stringify(specs)}|${solver.nx}x${solver.ny}`;
    if (key === this.probeKey) return;
    this.probeKey = key;
    probe.setProgram(compileSensors(specs, solver.grid));
    const ids = sensors.map((s) => s.id);
    if (ids.join() !== this.log.columns.join()) this.log.setColumns(ids);
    this.dirty = true;
  }

  /** Weltposition (m) für „T unter dem Zeiger“ (null = kein Zeiger über dem Feld). */
  setPointer(p: [number, number] | null): void {
    const q = this.pointer;
    if (p === q || (p && q && p[0] === q[0] && p[1] === q[1])) return;
    this.pointer = p;
    if (!p) this.pointerT = null;
    this.updateProbe();
  }

  /**
   * Nur für Tests der Ampel: künstlicher Bilanzfehler vom Anteil `rel` des bisherigen Umsatz
   * (GpuHeatSolver.injectBalanceErrorForTest). @returns false, solange keine Bilanz vorliegt
   */
  injectBalanceErrorForTest(rel: number): boolean {
    const e = this.solver?.latestEnergy();
    if (!this.solver || !e) return false;
    const b = summarizeBalance(e);
    if (!(b.turnover > 0)) return false;
    this.solver.injectBalanceErrorForTest(rel * b.turnover);
    this.emit();
    return true;
  }

  /** Eingänge der Sensorauswertung: Wärme-Zustand und – mit Strömung – die MAC-Geschwindigkeiten (Anemometer). */
  private probeSource(solver: GpuHeatSolver): SensorSource {
    const src = solver.sensorSource();
    const f = this.flow;
    if (!f || f.nx !== solver.nx || f.ny !== solver.ny) return src;
    const b = f.buffers;
    return { ...src, u: b.u, v: b.v };
  }

  private collect(ticket: SensorTicket, time: number, frame: number, doc: SceneDocument): void {
    const probe = this.probe;
    probe?.collect(ticket).then((vals) => {
      if (!vals || probe !== this.probe || doc !== this.applied) return;
      const ids = sceneSensors(doc).map((s) => s.id);
      const values = vals.slice(0, ids.length);
      const pt = vals[ids.length] as number;
      this.pointerT = this.pointer && Number.isFinite(pt) ? pt : null;
      const lag = this.frameNo - frame;
      this.lagMax = Number.isFinite(this.lagMax) ? Math.max(this.lagMax, lag) : lag;
      if (!Number.isFinite(this.lagShown)) this.lagShown = lag;
      const dirs = vals.aux?.slice(0, ids.length);
      this.reading = dirs ? { time, ids, values, directions: dirs } : { time, ids, values };
      if (ids.length > 0) {
        this.log.push(time, values);
        this.logRev++;
      }
      this.emit();
    });
  }

  /** Aktuelle Darstellung (Farbskala, Bereich, Overlays). */
  get visual(): Visual {
    return this.vis;
  }

  get isRunning(): boolean {
    return this.running;
  }

  /** Darstellung übernehmen (Farbskala, Bereich in K, Isothermen, Pfeile, Statistik). */
  setVisual(v: Visual): void {
    const o = this.vis;
    this.vis = v;
    if (o.colormap !== v.colormap) this.renderer?.setColormap(v.colormap);
    if (o.field !== v.field) this.syncRenderedField();
    this.overlay?.setOptions({ isotherms: v.isotherms, arrows: v.arrows, stats: v.stats });
    this.flowOverlay?.setOptions(v.flowOverlay);
    this.applyRange();
    this.dirty = true;
  }

  /** Lage des Overlay-Canvas und des Felds (bei Zoom, Schwenken, Größenänderung). */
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
    this.applyLayout();
    this.dirty = true;
  }

  private applyLayout(): void {
    const l = this.layout;
    const cv = this.overlayCanvas;
    if (!l || !this.overlay) return;
    const w = Math.max(1, Math.round(l.width * l.dpr));
    const h = Math.max(1, Math.round(l.height * l.dpr));
    if (cv && (cv.width !== w || cv.height !== h)) {
      cv.width = w;
      cv.height = h;
      this.overlayClear = false;
    }
    const d = l.dpr;
    const view = {
      width: w,
      height: h,
      dpr: d,
      field: { x: l.field.x * d, y: l.field.y * d, w: l.field.w * d, h: l.field.h * d },
    };
    this.overlay.setView(view);
    this.flowOverlay?.setView(view);
  }

  private applyRange(): void {
    const s = this.solver;
    if (!s || !this.renderer) return;
    if (this.rendered !== "temperature")
      this.renderer.setRange(this.vis.speedRange.min, this.vis.speedRange.max);
    else this.renderer.setRange(this.vis.range.min - s.tRef, this.vis.range.max - s.tRef);
  }

  private collectOverlay(ticket: OverlayTicket): void {
    const ov = this.overlay;
    ov?.collect(ticket).then((st) => {
      if (!st || ov !== this.overlay) return;
      this.fieldStats = st;
      this.emit();
    });
  }

  private releaseGpu(): void {
    this.generation++;
    this.solver = null;
    this.renderer = null;
    this.overlay = null;
    this.radiation = null;
    this.flowOverlay = null;
    this.flowOverlaySrc = null;
    this.overlayCtx = null;
    this.canvasCtx = null;
    this.compiler = null;
    this.rasterizer = null;
    this.probe = null;
    this.flow = null;
    this.flowStaging = null;
    this.flowClock = null;
    this.flowReading = false;
    this.conv = null;
    this.renderedBy = null;
    this.rendered = "temperature";
  }

  private resetWindow(): void {
    this.winSteps = 0;
    this.winFrames = 0;
    this.winStart = performance.now();
    this.winSim = this.simTime;
    this.sps = Number.NaN;
    this.fps = Number.NaN;
    this.rtf = Number.NaN;
  }

  /** Temperaturfeld für den Bildexport (Task_19), asynchron von der GPU gelesen. */
  async readField(): Promise<FieldSnapshot | null> {
    const s = this.solver;
    if (!s) return null;
    const T = await s.readTemperature();
    const theta = new Float32Array(T.length);
    for (let p = 0; p < T.length; p++) theta[p] = (T[p] as number) - s.tRef;
    return { nx: s.nx, ny: s.ny, tRef: s.tRef, theta };
  }

  /** Zeitgrenze des Planers (Task_18): nicht über `t` hinausrechnen, letzter Schritt verkürzt (∞ = keine). */
  setTimeLimit(t: number): void {
    const v = Number.isNaN(t) ? Number.POSITIVE_INFINITY : t;
    if (v === this.timeLimit) return;
    this.timeLimit = v;
  }

  /** simulierte Zeit seit dem letzten Reset bzw. Gitterwechsel, s (gekoppelt: Uhr der Strömung) */
  get simTime(): number {
    const base = this.timeBase + (this.solver?.time ?? 0);
    if (!this.conv) return base;
    return base + Math.max(0, (this.flowClock?.time ?? this.convFlowT0) - this.convFlowT0);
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
      sensors: this.reading,
      pointerT: this.pointerT,
      sensorLagFrames: this.lagShown,
      logRevision: this.logRev,
      field: this.fieldStats,
      mode: this.modeCfg.mode,
      solver: s?.latestSolverStats() ?? null,
      steady: this.steadyState,
      framesPerSecond: this.fps,
      backend: "gpu",
      flow: this.flowStats(),
      timeMode: this.timeMode,
      speed: this.speed,
      radiation: this.radiationStats(),
      sun: this.sunState
        ? { ...this.sunState, ready: Number.isFinite(this.sunBeta) && !!this.radiation?.current }
        : null,
      thermostats: this.bank.controlled.map((c) => ({
        shape: this.heaterIds[c.index] ?? "",
        sensor: c.sensor,
        output: this.bank.outputs[c.index] as number,
      })),
    });
  }

  private flowStats(): FlowRuntimeStats | null {
    const doc = this.applied;
    if (!doc?.flow) return null;
    const c = this.flowClock;
    const f = this.flow;
    const h = f ? Math.max(f.problem.grid.dx, f.problem.grid.dy) : Number.NaN;
    return {
      time: c?.time ?? 0,
      coupled: this.conv !== null,
      dt: c?.dt ?? Number.NaN,
      substepsPerFrame: this.flowSub,
      // exakt, solange |u| dargestellt wird (Task_15), sonst obere Schranke aus der CFL-Reduktion
      maxSpeed: c ? (this.rendered === "speed" && c.fieldMax > 0 ? c.fieldMax : c.maxRate * h) : Number.NaN,
      maxVorticity: c && this.rendered === "vorticity" ? c.fieldMax : Number.NaN,
      failed: c?.failed ?? false,
      error: this.flowError,
      unsupported: false,
      frozen: this.timeMode === "conduction" && this.flow !== null,
    };
  }

  private frame = (): void => {
    this.raf = requestAnimationFrame(this.frame);
    this.frameNo++;
    const solver = this.solver;
    const renderer = this.renderer;
    const cc = this.canvasCtx;
    const now0 = performance.now();
    const wallDt = Number.isFinite(this.lastFrameAt) ? (now0 - this.lastFrameAt) / 1000 : 1 / 60;
    if (!solver || !renderer || !cc || this.busy || this.steadyCtl) return;
    this.lastFrameAt = now0;
    const conv = this.conv;
    const flow = this.flow;
    // Zeitraffer (Task_15): Schritte nach Ziel-Echtzeitfaktor, höchstens das Bildbudget. Leitungs-Zeitraffer:
    // Strömung angehalten (kein Strömungsschritt, keine Kopplung)
    const frozen = this.timeMode === "conduction";
    const flowRuns = this.running && !!flow && !this.flowClock?.failed && !frozen;
    let steps = 0;
    let fsteps = 0;
    // Strahlung (Task_16): simulierte Zeit je Bild begrenzt (verzögerte Einstrahlung stabil halten);
    // Thermostate (Task_17): höchstens THERMOSTAT_FRAME_DT je Bild (Abtastung)
    const rad = this.radiation?.active ? this.radiation : null;
    let lim =
      rad && this.radiation?.current && this.radiationLongwave ? this.radDtLimit : Number.POSITIVE_INFINITY;
    if (this.bank.active) lim = Math.min(lim, THERMOSTAT_FRAME_DT);
    if (this.applied) lim = Math.min(lim, sunFrameLimit(this.applied, this.modeCfg.mode));
    // Grenze kürzt auch den einzelnen Leitungsschritt (lange RKL2-Superschritte grober Gitter)
    const tNow = this.simTime;
    const tLim = this.timeLimit;
    if (!conv) {
      let want = limitedStep(solver.dtPos * this.modeCfg.stepFactor, lim);
      // Zeitgrenze des Planers (Task_18): der letzte Schritt endet genau an der Grenze (eigenes Bild, weil der
      // Schritt-Uniform je Auftrag gilt)
      const rem = tLim - tNow;
      if (rem > timeLimitTolerance(tLim) && rem < want) want = rem;
      if (solver.plan?.dt !== want) solver.setTimeStep(want);
    }
    if (conv && flow) {
      // gekoppelt: Grenze in der Zeit der Strömungsuhr (Δt-Begrenzung auf der GPU)
      flow.setTimeLimit(
        Number.isFinite(tLim)
          ? tLim - this.timeBase - solver.time + this.convFlowT0
          : Number.POSITIVE_INFINITY,
      );
    } else flow?.setTimeLimit(Number.POSITIVE_INFINITY);
    const cap = (budget: number, dt: number) =>
      Number.isFinite(lim) && dt > 0 ? Math.max(1, Math.min(budget, Math.floor(lim / dt + 1e-9))) : budget;
    if (conv) {
      const fdt = this.flowClock?.dt ?? Number.NaN;
      if (flowRuns) fsteps = this.governor.steps(this.speed, wallDt, fdt, cap(this.flowSub, fdt));
    } else {
      const hdt = solver.plan?.dt ?? Number.NaN;
      if (this.running) steps = this.governor.steps(this.speed, wallDt, hdt, cap(this.stepsPerFrame, hdt));
      if (steps > 0 && Number.isFinite(tLim)) steps = splitToLimit(tNow, tLim, hdt, steps).full;
      if (flowRuns) fsteps = this.flowSub;
    }
    if (steps === 0 && fsteps === 0 && !this.dirty) return;
    const device = this.ctx.device;
    const enc = device.createCommandEncoder({ label: "frame" });
    // dynamische Zellquellen für den Zustand am Bildanfang (Task_16/17): Sonne, Thermostate, Strahlung
    if (rad && (steps > 0 || fsteps > 0)) {
      this.updateDynamicsForFrame(rad);
      rad.encode(enc);
    }
    if (conv) {
      // gekoppelt (Task_14): Strömung + Temperatur je Teilschritt gemeinsam
      conv.encodeSteps(enc, fsteps);
    } else {
      solver.encodeSteps(enc, steps);
      flow?.encodeSteps(enc, fsteps);
    }
    if (flow && this.rendered !== "temperature") flow.encodeField(enc, this.rendered);
    const startClockRead = this.readFlowClock(enc);
    renderer.encode(enc, cc.getCurrentTexture().createView());
    // Isothermen/Pfeile und Feldstatistik (Zustand nach den Schritten), darüber Tracer/Stromlinien
    let overlayTicket: OverlayTicket | null = null;
    const ov = this.overlay;
    if (ov) {
      ov.updateSource(solver.sensorSource());
      const fo = flow && this.flowOverlaySrc === flow ? this.flowOverlay : null;
      const flowShown = !!fo && (this.vis.flowOverlay.tracers || this.vis.flowOverlay.streamlines);
      const shown = !!this.vis.isotherms || !!this.vis.arrows || flowShown;
      const oc = this.overlayCtx;
      const target =
        oc && this.layout && (shown || !this.overlayClear) ? oc.getCurrentTexture().createView() : null;
      overlayTicket = ov.encode(enc, target);
      if (flowShown) fo?.encode(enc, target);
      if (target) this.overlayClear = !shown;
    }
    // Sensoren im selben Auftrag auswerten (Zustand nach den Schritten), asynchron lesen
    const doc = this.applied;
    const ticket = doc ? (this.probe?.encode(enc, this.probeSource(solver)) ?? null) : null;
    const t0 = performance.now();
    device.queue.submit([enc.finish()]);
    startClockRead?.();
    if (ticket && doc) this.collect(ticket, this.simTime, this.frameNo, doc);
    if (overlayTicket) this.collectOverlay(overlayTicket);
    this.dirty = false;
    this.busy = true;
    device.queue.onSubmittedWorkDone().then(() => {
      if (this.solver !== solver) return;
      this.busy = false;
      const now = performance.now();
      // mit Strömung regelt das Frame-Budget die Strömungsteilschritte (teurer Teil), sonst die Wärmeschritte
      // Budget nur aus voll genutzten Bildern nachführen (der Zeitraffer rechnet oft weniger)
      if (fsteps > 0 && fsteps >= this.flowSub)
        this.flowSub = adaptStepsPerFrame(fsteps, now - t0, FRAME_BUDGET_MS, this.modeCfg.flow.maxSubsteps);
      else if (steps > 0 && steps >= this.stepsPerFrame)
        this.stepsPerFrame = adaptStepsPerFrame(steps, now - t0, FRAME_BUDGET_MS, this.maxStepsPerFrame);
      const counted = conv ? fsteps : steps;
      this.winSteps += counted;
      if (counted > 0) this.winFrames++;
      if (now - this.winStart >= STATS_INTERVAL_MS) {
        this.sps = this.running ? (this.winSteps * 1000) / (now - this.winStart) : Number.NaN;
        this.fps = this.running ? (this.winFrames * 1000) / (now - this.winStart) : Number.NaN;
        this.winFrames = 0;
        this.rtf = this.running ? ((this.simTime - this.winSim) * 1000) / (now - this.winStart) : Number.NaN;
        this.winSteps = 0;
        this.winStart = now;
        this.winSim = this.simTime;
        if (Number.isFinite(this.lagMax)) this.lagShown = this.lagMax;
        this.lagMax = Number.NaN;
        // Energiediagnose asynchron (Ring aus Staging-Buffern; bei vollem Ring übersprungen)
        solver.requestDiagnostics()?.then(() => this.emit());
      }
      this.emit();
    });
  };

  /** Aktueller Genauigkeitsmodus. */
  get mode(): AccuracyMode {
    return this.modeCfg.mode;
  }

  /** Genauigkeitsmodus: Teilschrittlänge, Löser-Toleranz (Ampelschwellen wertet die Oberfläche aus). */
  setMode(mode: AccuracyMode): void {
    if (mode === this.modeCfg.mode) return;
    this.modeCfg = MODES[mode];
    const s = this.solver;
    if (s) {
      s.setLinearTolerance(this.modeCfg.linearTol);
      s.setTimeStep(s.dtPos * this.modeCfg.stepFactor);
    }
    this.applyFlowMode();
    this.flowSub = Math.min(this.flowSub, this.modeCfg.flow.maxSubsteps);
    if (this.applied) this.updateRadiation(this.applied);
    this.resetWindow();
    this.dirty = true;
    this.emit();
  }

  /** true, solange „stationär lösen“ läuft. */
  get steadyRunning(): boolean {
    return this.steadyCtl !== null;
  }

  /**
   * „Stationär lösen“ (Task_11): pausiert die Bildschleife, löst mit der Toleranz des Modus und übernimmt
   * das Ergebnis bei Konvergenz (die simulierte Zeit läuft weiter, die Bilanz beginnt neu). null, wenn
   * kein Löser bereit ist, schon gelöst wird oder eine Szenenänderung noch übernommen wird.
   * Wirft SingularProblemError (adiabat ohne feste Temperatur).
   */
  async solveSteady(): Promise<SteadyResult | null> {
    const s = this.solver;
    // mit Strömung, Strahlung, Sonne oder Thermostat gibt es kein „stationär lösen“ (nur Leitung, Task_11/16/17);
    // die Oberfläche sperrt den Knopf
    if (
      !s ||
      this.conv ||
      this.radKey ||
      this.bank.active ||
      this.steadyCtl ||
      this.pumping ||
      this.applied !== this.scene
    )
      return null;
    const ctl = new AbortController();
    this.steadyCtl = ctl;
    this.steadyState = { progress: 0, eta: 1 };
    this.emit();
    try {
      // laufende Bildarbeit abwarten (die Schleife übermittelt nichts Neues, solange gelöst wird)
      await this.ctx.device.queue.onSubmittedWorkDone();
      const t = s.time;
      const n = s.stepCount;
      const r = await s.solveSteady({
        tol: this.modeCfg.linearTol,
        signal: ctl.signal,
        onProgress: (progress, eta) => {
          this.steadyState = { progress, eta };
          this.emit();
        },
      });
      if (r.converged && this.solver === s) {
        this.timeBase += t;
        this.stepBase += n;
        this.dirty = true;
        this.resetWindow();
      }
      return r;
    } finally {
      this.steadyCtl = null;
      this.steadyState = null;
      this.busy = false;
      this.emit();
      void this.pump();
    }
  }

  /** Bricht „stationär lösen“ ab (das Feld bleibt unverändert). */
  cancelSteady(): void {
    this.steadyCtl?.abort();
  }

  /** Zeit-Betriebsart (Task_15): der Leitungs-Zeitraffer hält die Strömung an und löst die Kopplung. */
  setTimeMode(m: TimeMode): void {
    if (m === this.timeMode) return;
    this.timeMode = m;
    const doc = this.applied;
    if (m === "conduction") this.disposeConv(true);
    else if (doc && this.solver && this.flow) {
      this.updateConvection(doc);
      this.applyFlowMode();
    }
    this.governor.reset();
    this.resetWindow();
    this.dirty = true;
    this.emit();
  }

  /** Ziel-Echtzeitfaktor (×1 … ×1000) oder „max“ (Bildbudget). */
  setSpeed(s: SpeedSetting): void {
    if (s === this.speed) return;
    this.speed = s;
    this.governor.reset();
    this.resetWindow();
    this.emit();
  }

  setRunning(running: boolean): void {
    this.running = running;
    this.lastFrameAt = Number.NaN;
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
    this.flow?.reset();
    this.flowOverlay?.resetParticles();
    this.flowClock = null;
    this.convFlowT0 = 0;
    this.timeBase = 0;
    this.stepBase = 0;
    this.dirty = true;
    this.resetWindow();
    this.emit();
  }

  stepOnce(): void {
    if (!this.solver) return;
    if (this.conv) {
      if (!this.flowClock?.failed) this.conv.step(1);
    } else {
      this.solver.step(1);
      if (this.flow && !this.flowClock?.failed && this.timeMode !== "conduction") this.flow.step(1);
    }
    this.dirty = true;
    this.emit();
  }

  private disposeGpu(): void {
    this.probe?.destroy();
    this.radiation?.destroy();
    this.disposeFlow();
    this.overlay?.destroy();
    this.flowOverlay?.destroy();
    this.overlayCtx?.unconfigure();
    this.solver?.destroy();
    this.renderer?.destroy();
    this.rasterizer?.destroy();
    this.canvasCtx?.unconfigure();
    this.releaseGpu();
  }

  destroy(): void {
    cancelAnimationFrame(this.raf);
    this.radClient.destroy();
    for (const u of this.unsub) u();
    this.disposeGpu();
  }
}
