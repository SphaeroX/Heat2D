import type { HostExtraFields } from "../api/result-fields";
import { physicsUnchanged, sceneSensors } from "../core/scene/sensors";
import { shadesAt } from "../core/scene/shades";
import type { SceneDocument } from "../core/scene/types";
import { FieldRenderer } from "../render/field-renderer";
import { FlowOverlay } from "../render/flow-overlay";
import { FieldOverlay, type OverlayTicket } from "../render/overlay";
import { sameVisual } from "../render/view-settings";
import { summarizeBalance, summarizeWater, type WaterSummary } from "../sim/balance";
import type { HistoryOp, HistoryResult } from "../sim/cpu/protocol";
import type { HeatBrush, ThermostatBankState } from "../sim/dynamics";
import {
  brushSources,
  heaterModulation,
  limitedStep,
  needsRadiationModel,
  radiationModelDoc,
  SUN_RECOMPUTE,
  shadeStateKey,
  splitToLimit,
  sunFrameLimit,
  sunNow,
  ThermostatBank,
  timeLimitTolerance,
} from "../sim/dynamics";
import { type FixedScheduleMap, fixedScheduleMap, fixedScheduleValues } from "../sim/fixed-schedule";
import { FlowSceneError, flowProblemFromScene, sceneFans, sceneFluid } from "../sim/flow-scene";
import { type ConvectionGpuParams, fanNodes, GpuConvection } from "../sim/gpu/convection";
import { type FlowClock, GpuFlowSolver } from "../sim/gpu/flow";
import type { GpuContext } from "../sim/gpu/gpu-context";
import { type GpuBalanceState, type GpuHeatCpuState, GpuHeatSolver } from "../sim/gpu/heat-solver";
import { GpuHistory, regionBytes, replayHeatFrames, type StateRegion } from "../sim/gpu/history";
import { GpuHumidityView } from "../sim/gpu/humidity-view";
import type { MgStats } from "../sim/gpu/multigrid";
import { GpuProfiler } from "../sim/gpu/profiler";
import { GpuRadiation } from "../sim/gpu/radiation";
import type { GpuScalarSpec } from "../sim/gpu/scalar";
import { GpuSensorProbe, type SensorSource, type SensorTicket } from "../sim/gpu/sensor-probe";
import { buoyancyOf } from "../sim/gravity";
import { blockMean, FrameJournal, type HistoryThumb } from "../sim/history/journal";
import { emptyHistoryInfo, type HistoryEntryInfo, type HistoryInfo, HistoryRing } from "../sim/history/ring";
import { dewPoint, mixingRatio } from "../sim/humidity";
import { HUMIDITY_VIEW_MODE } from "../sim/humidity-view";
import { inflowHumidity, inflowTemperature } from "../sim/inflow";
import { type AccuracyMode, MODES, type ModeConfig } from "../sim/modes";
import { ParticleRunner, type ParticleView } from "../sim/particles/runner";
import { RadiationClient, radiationKey, sunExtrasKey } from "../sim/radiation/client";
import {
  RADIATION_MODES,
  type RadiationModel,
  radiationDtLimitAt,
  sceneMaxTemperature,
} from "../sim/radiation/model";
import type { RadiationResponse } from "../sim/radiation/protocol";
import type { HeaterReport } from "../sim/raster/assemble";
import { SceneCompiler } from "../sim/raster/compiler";
import {
  type HumiditySettings,
  humidityBuoyancyRatio,
  humidityField,
  humiditySettings,
} from "../sim/raster/humidity";
import { markerField, markerSettings } from "../sim/raster/marker";
import { GpuRasterizer } from "../sim/raster/raster-gpu";
import { buildCoefficients, type Coefficients } from "../sim/ref/coefficients";
import { COUPLED_DT_FACTOR } from "../sim/ref/convection";
import type { ConductionProblem } from "../sim/ref/problem";
import { SensorLog } from "../sim/sensors/log";
import { logColumns, logRow } from "../sim/sensors/parts";
import { compileSensors, fluxSampler, type SensorSpec } from "../sim/sensors/program";
import type { EnergyReport, SteadyResult, StepPlan } from "../sim/solver";
import { THERMOSTAT_FRAME_DT } from "../sim/thermostat";
import {
  adaptStepsPerFrame,
  BATCH_BUDGET_MS,
  BatchPacer,
  batchLimits,
  HEAVY_STATS_MS,
  isHeavyBatch,
  StatsThrottle,
} from "./frame-budget";
import { HistoryController, type HistoryTarget } from "./history-control";
import { MARK_FIRST_FIELD, MARK_FIRST_FLOW, perfMark } from "./perf-marks";
import type { Backend, FieldSnapshot, RadiationGeometry, Runtime, ViewData } from "./runtime";
import { SpeedGovernor, type SpeedSetting, type TimeMode } from "./time-control";
import {
  DEFAULT_VIEW_SETTINGS,
  type FieldStats,
  isHumidityField,
  resolveVisual,
  type Visual,
} from "./view-settings";

/** Mindestabstand der Rücklesungen des Geschwindigkeitsfelds für Partikel (Task_38), ms */
const PARTICLE_FLOW_MS = 100;

/**
 * Leichte Werte je Bild (Task_67): simulierte Zeit, Schrittzahl und Partikel gehen nach jedem Darstellungsauftrag
 * an die Oberfläche, die schwere Statistik (`RuntimeStats`) höchstens mit 15 Hz.
 */
export interface LiveStats {
  simTime: number;
  stepCount: number;
  particles: ParticleView | null;
}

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
  /** GPU-Zeit des letzten Rechen-Batches, ms (Task_66, Entwicklerhilfe; fehlt im CPU-Modus, NaN ohne Messung) */
  gpuMs?: number;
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
  /** `electric`: Photovoltaik, W/m (Task_40; fehlt ohne) */
  sun: { beta: number; irradiance: number; ready: boolean; electric?: number } | null;
  /** Thermostate (Task_17): Wärmequelle (Form-ID), Sensor, Stellgröße 0…1 */
  thermostats: { shape: string; sensor: string; output: number }[];
  /** Verlaufspuffer (Task_26): Einträge, Cursor (null = Gegenwart), Spanne, Speicher */
  history: HistoryInfo;
  /** Zähler „Zukunft verworfen“ (Anstoß für den einmaligen Hinweis) */
  historyDiscarded: number;
  /** Partikel (Task_38): IDs und je Partikel x, y, vx, vy, d, Art; null/fehlt ohne Partikel */
  particles?: ParticleView | null;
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
  /** Markierung wird transportiert (Task_60): markierte Luftmasse, gekoppelte Strömung */
  marker?: boolean;
  /** Feuchte wird transportiert (Task_61): Bereich der Anfangswerte (x in g/kg, Taupunkt in K) */
  humidity?: { xMin: number; xMax: number; tdMin: number; tdMax: number };
  /** Wasserbilanz (Task_61), etwa jede Sekunde aus dem Feuchtefeld gelesen */
  water?: WaterSummary;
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
  /** Anteile je Sensor (Leitung, Enthalpiestrom, Strahlung in W/m; Wärmestromsensoren, Task_37), sonst NaN */
  parts?: Float64Array;
}

/** Superschritt als Vielfaches von Δt_pos im Modus Interaktiv: 27 = RKL2 mit s = 10 (Aufarbeitung Task_05, 2.3). */
export const SUPERSTEP_FACTOR = MODES.interactive.stepFactor;
/** GPU-Zeit je Bild, auf die die Schrittzahl geregelt wird, ms (GPU: reine Leitung je Batch; CPU-Modus je Bild). */
export const FRAME_BUDGET_MS = 12;
const STATS_INTERVAL_MS = 500;

/**
 * Verbindet GPU-Kontext, Szenen-Rasterung (GPU), Leitungslöser, Renderer und Canvas mit einer
 * requestAnimationFrame-Schleife. Eine geänderte Szene wird asynchron (nur im geänderten Bereich) neu
 * gerastert und per `setProblem` übernommen – das Temperaturfeld bleibt bei gleichem Gitter erhalten.
 * Gerechnet wird in Rechen-Batches (Task_66, siehe `frame`): höchstens zwei unterwegs (kein Aufstauen in der
 * Queue), Schritte je Batch nach dem GPU-Zeit-Budget (höchstens der eingestellte Wert). Kein Readback je Schritt:
 * nur eine asynchrone Energiediagnose je Statistikintervall. Nach Geräteverlust Neuaufbau.
 */
/** Standardbudget des Verlaufs auf der GPU (Task_26); kleine Geräte: die Hälfte (App) */
export const GPU_HISTORY_BUDGET = 256 * 2 ** 20;

type HistMeta = { time: number; stepCount: number; jump?: "steady" };

/** CPU-Teil eines Verlaufseintrags (GPU-Puffer liegen im Platz von `GpuHistory`), Research 3.1 */
interface GpuEntryState {
  heat: GpuHeatCpuState;
  bal: Promise<GpuBalanceState>;
  timeBase: number;
  stepBase: number;
  convFlowT0: number;
  flowClock: FlowClock | null;
  bank: ThermostatBankState;
  ctlTime: number;
  reading: SensorReading | null;
  sunBeta: number;
  sunRequested: number;
  sunState: { beta: number; irradiance: number } | null;
  sunS: ArrayLike<number> | null;
  radDtLimit: number;
  jInit: boolean;
  /** Szene des Eintrags (Task_43, Szenenstände) */
  doc: SceneDocument | null;
}

/** Journal-Bild der GPU-Laufzeit (Task_43): reines Leitungsbild, Schritte und Zeitschritt */
interface GpuJournalFrame {
  time: number;
  stepCount: number;
  steps: number;
  dt: number;
}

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
  /** Rechen-Batches unterwegs (Task_66) */
  private readonly pacer = new BatchPacer();
  /** Batches seit dem letzten Darstellungsauftrag bzw. in diesem Bild */
  private batchesSinceRender = 0;
  private frameBatches = 0;
  /** Darstellungsauftrag unterwegs (höchstens einer); Nummer gegen veraltete Rückmeldungen */
  private renderBusy = false;
  private renderSeq = 0;
  /**
   * Takt der schweren Statistik (Task_67): Sensorlesungen, Feldstatistik, Strömungsuhr und Bilanz fordern sie an,
   * gemeldet wird höchstens mit 15 Hz (Nachlauf im nächsten fälligen Bild)
   */
  private readonly statsTakt = new StatsThrottle();
  /** Zeitpunkt der letzten angeforderten Overlay-Statistik (Min/Max, |q|max) im Lauf, ms (Task_67) */
  private overlayStatsAt = Number.NEGATIVE_INFINITY;
  /** Leichte Werte je Bild (Task_67): Zeit, Schritte, Partikel; null = nur über die schwere Statistik */
  onLive: ((l: LiveStats) => void) | null = null;
  /** GPU-Profiler (Task_64, Stufe „total“) als Reglergröße; null ohne `timestamp-query` (dann Wanduhr) */
  private profiler: GpuProfiler | null = null;
  /** GPU-Zeit des letzten Rechen-Batches, ms (NaN ohne Messung) */
  private gpuMs = Number.NaN;
  /** letzter Batch schwer (kleinster Batch > doppeltes Budget): einer unterwegs, ein Batch je Bild (Task_66) */
  private heavyBatch = false;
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
  /** Strahlungsmodell, mit dem das Sensorprogramm übersetzt wurde (Task_37) */
  private probeModel: RadiationModel | null = null;
  private pointer: [number, number] | null = null;
  private frameNo = 0;
  /** angeforderte Einzelschritte (angehalten), je Bild einer */
  private stepPending = 0;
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
  /** Zähler gegen veraltete Uhr-Lesungen (Reset, Zurückspulen setzen die Uhr neu) */
  private clockEpoch = 0;
  /** Kopplung Strömung ↔ Temperatur (Task_14), solange Strömung und Wärmelöser existieren */
  private conv: GpuConvection | null = null;
  /** Strömungszeit beim Einschalten der Kopplung (Zeitbuchhaltung) */
  private convFlowT0 = 0;
  /** Zeitgrenze des Planers (Task_18), simulierte Zeit */
  private timeLimit = Number.POSITIVE_INFINITY;
  /** Feld, das der Renderer gerade zeichnet, und der Renderer, an dem es gesetzt ist */
  private rendered: "temperature" | "speed" | "vorticity" | "marker" | "humidity" = "temperature";
  /** Skalare (Task_60/61): Schlüssel der Anfangsfelder, mit dem sie angelegt wurden */
  private markerKey = "";
  /** Platz der Markierung bzw. der Feuchte in der Skalarliste der Kopplung (−1 = keiner) */
  private scalarSlot = { marker: -1, humidity: -1 };
  /** Feuchte-Einstellungen und Bereich der Anfangswerte (Task_61), solange die Feuchte transportiert wird */
  private humidity: (HumiditySettings & { range: NonNullable<FlowRuntimeStats["humidity"]> }) | null = null;
  /** Ansichtspass der Feuchte (Task_61), je Gittergröße */
  private humView: GpuHumidityView | null = null;
  /** Wasserbilanz (Task_61): Menge Σ ε_eff·V·q zu Beginn, Strömungszeit des Beginns, letzte Lesung */
  private water: {
    stored0: number;
    t0: number;
    rho: number;
    summary: WaterSummary | null;
    at: number;
    busy: boolean;
  } | null = null;
  /** Puffer der dargestellten Markierung (Wechsel → Renderer neu binden) */
  private renderedMarker: GPUBuffer | null = null;
  private renderedBy: FieldRenderer | null = null;
  /** Tracer/Stromlinien (Task_15) */
  private flowOverlay: FlowOverlay | null = null;
  private flowOverlaySrc: GpuFlowSolver | null = null;
  private timeMode: TimeMode = "transient";
  private speed: SpeedSetting = "max";
  private readonly governor = new SpeedGovernor();
  private lastBatchAt = Number.NaN;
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
  /** Wärmeproblem der Szene und seine Koeffizienten (Wärmestromlinien, Task_33; Koeffizienten bei Bedarf) */
  private heatProblem: ConductionProblem | null = null;
  private heatCoef: Coefficients | null = null;
  private radiationLongwave = false;
  /** Sonne (Task_17): Deposition je 1 W/m² für `sunBeta` */
  private sunBeta = Number.NaN;
  private sunRequested = Number.NaN;
  private sunState: { beta: number; irradiance: number } | null = null;
  /** Thermostate (Task_17) */
  private readonly bank = new ThermostatBank();
  /** Partikel (Task_38): f64 auf der CPU, mit der simulierten Zeit mitgeführt */
  private readonly particles = new ParticleRunner();
  private particleFlowBusy = false;
  /** Geschwindigkeitsfelder der Partikel im Wechsel (Task_66: keine Vollfeld-Allokation je Lesung) */
  private particleVel: ({ u: Float32Array; v: Float32Array } | null)[] = [null, null];
  private particleVelNext = 0;
  private particleFlowAt = Number.NEGATIVE_INFINITY;
  /** Partikelkopplung (Task_39): Zellleistungen der Partikel, Lesestand des Felds, Zeit der letzten Quellen */
  private particleCells: Float64Array | null = null;
  private particleFieldBusy = false;
  private particleFieldAt = Number.NEGATIVE_INFINITY;
  private particleSrcT = 0;
  private heaterIds: string[] = [];
  /** Thermistor/Zeitprofil (Task_35) */
  private modActive = false;
  private fixedSched: FixedScheduleMap | null = null;
  private brush: HeatBrush | null = null;
  private ctlTime = Number.NaN;
  /** gültige Sonnen-Deposition (je 1 W/m²) zu `sunBeta` – für den Verlauf gehalten (Task_26) */
  private sunS: ArrayLike<number> | null = null;
  /** elektrische Leistung der Photovoltaik je 1 W/m² (Task_40) */
  private sunElectric = 0;
  /** Sonnenfunktionen der Formen (Task_40); bei Änderung Ablage neu anfordern (`sunStale`) */
  private sunKey = "";
  private sunStale = false;
  /** Lageschlüssel der bewegten Verschatter der letzten Anforderung (Task_41) */
  private sunShadeKey = "";
  /** Verlauf (Task_26) */
  private readonly history: HistoryController;
  private histBudget = GPU_HISTORY_BUDGET;
  private histRing: HistoryRing<HistMeta> | null = null;
  private histGpu: GpuHistory | null = null;
  private histStates = new Map<number, GpuEntryState>();
  onHistoryRewind: ((time: number) => void) | null = null;
  onSceneState: ((doc: SceneDocument) => void) | null = null;
  /** Bild-Journal (Task_43): nur reine Leitungsbilder, Neuberechnung vom Schlüssel (keine Arbeitsplätze) */
  private readonly journal = new FrameJournal<GpuJournalFrame, never>(0);
  /** Szenenwechsel durch Spulen (kein neuer Schlüssel) */
  private restoringScene = false;
  /** Startmessung (Task_68): Marken schon gesetzt (erstes Feldbild, erster Teilschritt je Strömungslöser) */
  private fieldMarked = false;
  private flowMarked: GpuFlowSolver | null = null;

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
      /** Speicherbudget des Verlaufs in Byte (Task_26; Standard 256 MiB, 0 = aus) */
      historyBudget?: number;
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
    this.histBudget = opts.historyBudget ?? GPU_HISTORY_BUDGET;
    this.history = new HistoryController((op) => this.historyRun(op), {
      onRewind: (t) => {
        this.log.truncateAfter(t);
        this.logRev++;
        this.onHistoryRewind?.(t);
      },
      // Verlauf ändert sich im Lauf mehrmals je Sekunde: mit der schweren Statistik melden (Task_67)
      onChange: () => this.requestStats(),
    });
    void this.history.init(this.histBudget);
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
    this.profiler?.destroy();
    this.profiler = device.features.has("timestamp-query")
      ? new GpuProfiler(device, { level: "total" })
      : null;
    this.pacer.reset();
    this.heavyBatch = false;
    this.renderBusy = false;
    this.renderSeq++;
    this.batchesSinceRender = 0;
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
        this.particles.setScene(doc);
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
    let kept = false;
    if (s && s.nx === nx && s.ny === ny && s.tRef === r.tRef) {
      kept = true;
      this.timeBase += s.time;
      this.stepBase += s.stepCount;
      if (r.update.kind === "region") s.updateRegion(r.problem, r.update.region);
      else s.setProblem(r.problem);
    } else {
      this.disposeConv(false);
      this.timeBase = 0;
      this.stepBase = 0;
      // ausstehende Batch- und Bild-Rückmeldungen gehören zum alten Löser
      this.pacer.reset();
      this.heavyBatch = false;
      this.renderBusy = false;
      this.renderSeq++;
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
    this.heatProblem = r.problem;
    this.heatCoef = null;
    if (this.vis.field === "energy") this.syncEnergy();
    if (this.radiation && this.radiation.heat !== this.solver) {
      this.radiation.destroy();
      this.radiation = null;
      this.radModelKey = "";
      this.sunBeta = Number.NaN;
      this.sunS = null;
    }
    this.fixedSched = fixedScheduleMap(doc, r.problem.grid, r.problem.fixed, r.problem.fixedT);
    this.updateThermostats(doc, r.heaterCells, r.problem.q, r.problem.grid.dx * r.problem.grid.dy, r.heaters);
    this.applyBrush();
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
    // Szenenstände (Task_43, Variante B): eine Bearbeitung leert den Verlauf nicht, sondern legt einen Schlüssel
    // mit der neuen Szene an; ein neuer Löser (Gitter) bleibt eine Grenze
    this.journal.breakChain();
    if (!kept) void this.history.clear();
    else if (!this.restoringScene) {
      if (this.history.info.entries.length > 0) void this.history.capture();
      else void this.history.refresh();
    }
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
    this.modActive = heaterModulation(doc, 0).active;
    if (!this.bank.active && !this.modActive) {
      this.radiation?.setHeaters(null, null, 0);
      return;
    }
    const qV = Float64Array.from(q, (v) => v * V);
    this.ensureDynamics()?.setHeaters(cells, qV, heaters.length);
    this.radiation?.setControl(this.bank.outputs);
    if (this.modActive) this.radiation?.setModulation(heaterModulation(doc, this.simTime));
  }

  /**
   * Wärmetropfer (Task_35): Kreis mit Leistung (W/m) für die folgenden Schritte; null = loslassen. Kein
   * Dokumentkommando (nicht in der Undo-Historie); eigener Bilanzposten.
   */
  setBrush(b: HeatBrush | null): void {
    this.brush = b;
    this.applyBrush();
  }

  private applyBrush(): void {
    const s = this.solver;
    const pr = this.heatProblem;
    if (!s || !pr) return;
    const pc = this.particleCells?.length === pr.grid.nx * pr.grid.ny ? this.particleCells : null;
    if (!this.brush && !pc) {
      this.radiation?.setBrush(null);
      s.setBrushPower(0);
      return;
    }
    let v: Float64Array | null = null;
    let P = 0;
    if (this.brush) {
      v = brushSources(pr.grid, pr.fixed, this.brush);
      for (const x of v) P += x;
    }
    // Partikel (Task_39): Zellleistungen über denselben Puffer, eigener Bilanzposten (setParticlePower)
    if (pc) {
      if (v) for (let k = 0; k < v.length; k++) v[k] = (v[k] as number) + (pc[k] as number);
      else v = pc;
    }
    this.ensureDynamics()?.setBrush(v);
    s.setBrushPower(P);
  }

  /**
   * Rückwirkung der Partikel (Task_39): Feld höchstens alle PARTICLE_FLOW_MS lesen (Temperatur am
   * Partikelort), gesammelte Wärme und Impulse über die Dauer seit dem letzten Aufruf einspeisen.
   */
  private coupleParticles(): void {
    const pr = this.particles;
    const s = this.solver;
    if (!s) return;
    const now = performance.now();
    if (!this.particleFieldBusy && now - this.particleFieldAt >= PARTICLE_FLOW_MS) {
      this.particleFieldBusy = true;
      this.particleFieldAt = now;
      s.readTemperature()
        .then((T) => {
          if (this.solver === s) pr.setField(s.grid, T);
        })
        .catch(() => {})
        .finally(() => {
          this.particleFieldBusy = false;
        });
    }
    const sink = pr.sink;
    if (!sink) return;
    const t = this.simTime;
    const dt = t - this.particleSrcT;
    if (!(dt > 0)) {
      if (dt < 0) this.particleSrcT = t;
      return;
    }
    sink.settle(dt);
    const tau = Math.max(dt, 1e-6);
    const pp = sink.power(tau);
    this.particleCells = pp?.cells ?? null;
    s.setParticlePower(pp?.heat ?? 0, pp?.mech ?? 0);
    this.applyBrush();
    if (this.conv && this.applied) {
      let rho = 0;
      try {
        rho = sceneFluid(this.applied).rho;
      } catch {
        rho = 0;
      }
      this.conv.setParticleForce(rho > 0 ? sink.force(rho, tau) : null);
    }
    this.particleSrcT = t;
  }

  /** Partikelquellen und -kräfte abschalten (Reset, Kopplung aus) */
  private clearParticleCoupling(): void {
    this.particleSrcT = 0;
    this.conv?.setParticleForce(null);
    if (!this.particleCells) return;
    this.particleCells = null;
    this.solver?.setParticlePower(0, 0);
    this.applyBrush();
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
    const sk = sunExtrasKey(doc);
    if (sk !== this.sunKey) {
      this.sunKey = sk;
      this.sunStale = true;
    }
    if (!doc.sun) {
      this.radiation?.setSun(null);
      this.sunBeta = Number.NaN;
    }
    if (key === this.radKey) {
      // Modell schon da (z. B. nach GPU-Neuaufbau oder Wechsel der Strahlung an/aus): erneut laden
      if (this.radModel && this.radModelKey === key) this.loadRadiation();
      if (doc.sun && (this.sunStale || this.sunBeta !== this.sunState?.beta)) this.requestSun(mdoc, key);
      return;
    }
    this.radKey = key;
    this.sunStale = false;
    this.sunBeta = Number.NaN;
    this.sunRequested = this.sunState?.beta ?? Number.NaN;
    this.sunShadeKey = shadeStateKey(doc, this.simTime);
    this.radClient.request(shadesAt(mdoc, this.simTime), this.modeCfg.mode, key, this.sunState?.beta ?? null);
  }

  private requestSun(mdoc: SceneDocument, key: string): void {
    const b = this.sunState?.beta;
    if (b === undefined || this.radClient.busy) return;
    this.sunStale = false;
    this.sunRequested = b;
    this.sunShadeKey = shadeStateKey(mdoc, this.simTime);
    this.radClient.request(shadesAt(mdoc, this.simTime), this.modeCfg.mode, key, b);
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
      this.sunS = r.sun.S;
      this.sunElectric = r.sun.electric;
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
    this.updateProbe();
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
      const moved = shadeStateKey(doc, t) !== this.sunShadeKey;
      if (Number.isFinite(b) && (this.sunStale || moved || !(Math.abs(b - ref) < tol)) && this.radKey)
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
    if (this.modActive) rad.setModulation(heaterModulation(doc, t));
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
    const grav = buoyancyOf(doc);
    const tin = inflowTemperature(doc);
    const params: ConvectionGpuParams = {
      cf: fl.rho * fl.cp,
      gBeta: grav.g * fl.beta,
      tb: doc.initialTemperature,
      gravity: grav.gravity,
      ...(tin ? { tin } : {}),
    };
    if (!this.conv || this.conv.heat !== s || this.conv.flow !== f) {
      this.disposeConv(true);
      this.conv = GpuConvection.create(this.ctx.device, s, f, params);
      this.convFlowT0 = this.flowClock?.time ?? 0;
    } else {
      this.conv.setParams(params);
    }
    this.conv.setFans(fanNodes(f.problem.grid, sceneFans(doc)));
    this.syncMarker(doc);
  }

  /**
   * Skalare der Kopplung (Task_60 Markierung, Task_61 Feuchte) anlegen, wenn sich ihre Anfangsfelder (Formen,
   * Gitter, Einstellungen) geändert haben, sonst nur ε_eff/θ an die neue Strömungsgeometrie anpassen (neu geöffnete
   * Zellen erhalten den Einströmwert 0, geschlossene den Platzhalter).
   */
  private syncMarker(doc: SceneDocument, force = false): void {
    const conv = this.conv;
    const ms = markerSettings(doc);
    const hs = humiditySettings(doc);
    const fields = this.compiler?.fields;
    if (!conv || (!ms && !hs) || !fields) {
      if (conv?.scalars) conv.setScalars([]);
      this.markerKey = "";
      this.scalarSlot = { marker: -1, humidity: -1 };
      this.humidity = null;
      this.water = null;
      this.syncRenderedField();
      return;
    }
    const beta = sceneFluid(doc).beta;
    const r = humidityBuoyancyRatio(hs, beta);
    const hwin = inflowHumidity(doc, hs) ?? 0;
    const shapes = doc.shapes
      .filter((s) => s.marked || s.initialHumidity !== undefined)
      .map((s) =>
        JSON.stringify([
          s.id,
          s.geometry,
          s.transform,
          s.material,
          s.marked,
          s.initialHumidity,
          s.initialTemperature,
        ]),
      )
      .join("|");
    const key = JSON.stringify([conv.flow.nx, conv.flow.ny, ms, hs, r, doc.initialTemperature, shapes]);
    if (force || key !== this.markerKey || !conv.scalars) {
      const specs: GpuScalarSpec[] = [];
      const slot = { marker: -1, humidity: -1 };
      const mw = ms ? markerField(doc, fields) : null;
      if (ms && mw) {
        slot.marker = specs.length;
        specs.push({ w: mw, D: ms.diffusivity, win: 0 });
      }
      const hw = hs ? humidityField(doc, fields) : null;
      this.humidity = null;
      if (hs && hw) {
        slot.humidity = specs.length;
        specs.push({ w: hw, D: hs.diffusivity, win: hwin, ...(r !== 0 ? { buoyancy: r } : {}) });
        let lo = 0;
        let hi = 0;
        for (const v of hw) {
          if (v < lo) lo = v;
          if (v > hi) hi = v;
        }
        this.humidity = {
          ...hs,
          range: {
            xMin: mixingRatio(hs.qb + lo) * 1000,
            xMax: mixingRatio(hs.qb + hi) * 1000,
            tdMin: dewPoint(hs.qb + lo, hs.pressure),
            tdMax: dewPoint(hs.qb + hi, hs.pressure),
          },
        };
      }
      conv.setScalars(specs);
      this.scalarSlot = slot;
      this.water = null;
      if (hs && hw && conv.scalars) {
        const stored0 = conv.scalars.mass(Float64Array.from(hw, (v) => v + hs.qb));
        const t0 = this.flowClock?.time ?? 0;
        this.water = { stored0, t0, rho: sceneFluid(doc).rho, summary: null, at: 0, busy: false };
      }
      this.markerKey = specs.length > 0 ? key : "";
    } else {
      conv.refreshScalarGeometry();
      // Einströmwert der Feuchte (Task_63) ohne Neuanlage des Felds
      if (this.scalarSlot.humidity >= 0) conv.scalars?.setInflow(this.scalarSlot.humidity, hwin);
    }
    this.syncRenderedField();
  }

  /** Puffer eines Skalars der Kopplung (Task_60/61), null ohne. */
  private scalarBuffer(which: "marker" | "humidity"): GPUBuffer | null {
    const k = this.scalarSlot[which];
    return k >= 0 ? (this.conv?.scalars?.buffer(k) ?? null) : null;
  }

  /** Kopplung beenden; `keepTime`: bisher gekoppelt verstrichene Zeit in die Zeitbasis übernehmen. */
  private disposeConv(keepTime: boolean): void {
    if (!this.conv) return;
    if (keepTime) this.timeBase += Math.max(0, (this.flowClock?.time ?? this.convFlowT0) - this.convFlowT0);
    this.conv.destroy();
    this.conv = null;
    this.markerKey = "";
    this.scalarSlot = { marker: -1, humidity: -1 };
    this.humidity = null;
    this.water = null;
    this.syncRenderedField();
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

  /**
   * Wasserbilanz (Task_61): Menge höchstens einmal je Sekunde bestimmen (Bilanz der Menge, ohne Quellen) – seit
   * Task_66 als GPU-Reduktion (Teilsummen je 512 Zellen, f64-Endsumme) statt Lesen des ganzen Feuchtefelds.
   */
  private readWater(): void {
    const wb = this.water;
    const sc = this.conv?.scalars;
    const k = this.scalarSlot.humidity;
    const h = this.humidity;
    if (!wb || !sc || k < 0 || !h || wb.busy) return;
    const now = performance.now();
    if (now - wb.at < 1000) return;
    wb.busy = true;
    wb.at = now;
    const time = Math.max(0, (this.flowClock?.time ?? wb.t0) - wb.t0);
    sc.massGpu(k, h.qb)
      .then((stored) => {
        if (this.water !== wb || this.conv?.scalars !== sc) return;
        wb.summary = summarizeWater({ rho: wb.rho, stored0: wb.stored0, stored, time });
        this.requestStats();
      })
      .catch(() => undefined)
      .finally(() => {
        wb.busy = false;
      });
  }

  /** Feuchte-Ansicht (Task_61) aus dem aktuellen Temperatur- und Feuchtefeld berechnen, wenn sie gezeigt wird. */
  private encodeHumidityView(enc: GPUCommandEncoder): void {
    const s = this.solver;
    const h = this.humidity;
    const w = this.scalarBuffer("humidity");
    const view = this.humView;
    if (this.rendered !== "humidity" || !s || !h || !w || !view || !isHumidityField(this.vis.field)) return;
    const mode =
      this.vis.field === "humidity"
        ? HUMIDITY_VIEW_MODE.relative
        : this.vis.field === "mixingRatio"
          ? HUMIDITY_VIEW_MODE.mixingRatio
          : HUMIDITY_VIEW_MODE.dewPoint;
    view.setParams({ mode, tRef: s.tRef, qb: h.qb, pressure: h.pressure });
    view.encode(enc, s.buffers[s.currentIndex] as GPUBuffer, w);
  }

  /** Renderer auf Temperatur oder Geschwindigkeitsbetrag umstellen (nur bei Wechsel). */
  private syncRenderedField(): void {
    const r = this.renderer;
    if (!r) return;
    const hum = isHumidityField(this.vis.field) && this.humidity ? this.scalarBuffer("humidity") : null;
    if (hum && this.solver && (this.humView?.nx !== this.solver.nx || this.humView?.ny !== this.solver.ny)) {
      this.humView?.destroy();
      this.humView = new GpuHumidityView(this.ctx.device, this.solver.nx, this.solver.ny);
    }
    const mk =
      this.vis.field === "marker"
        ? this.scalarBuffer("marker")
        : hum && this.humView
          ? this.humView.output
          : null;
    const want =
      (this.vis.field === "speed" || this.vis.field === "vorticity") && this.flow
        ? this.vis.field
        : mk
          ? this.vis.field === "marker"
            ? "marker"
            : "humidity"
          : "temperature";
    if ((want === "marker" || want === "humidity") && mk && this.solver) {
      if (this.rendered !== want || r !== this.renderedBy || mk !== this.renderedMarker)
        r.setField({ nx: this.solver.nx, ny: this.solver.ny, buffers: [mk, mk], currentIndex: 0 });
    } else if (want !== "temperature" && this.flow) {
      if (
        this.rendered === "temperature" ||
        this.rendered === "marker" ||
        this.rendered === "humidity" ||
        r !== this.renderedBy
      )
        r.setField(this.flow.speedSource);
    } else if (this.solver && (this.rendered !== "temperature" || r !== this.renderedBy)) {
      r.setField(this.solver);
    }
    this.renderedMarker = want === "marker" || want === "humidity" ? mk : null;
    this.rendered = want;
    this.renderedBy = r;
    this.syncEnergy();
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
    const epoch = this.clockEpoch;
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
          // Lesung von vor einem Reset bzw. Zurückspulen: veraltet (die Uhr wurde inzwischen neu gesetzt)
          if (epoch !== this.clockEpoch) return;
          this.flowClock = GpuFlowSolver.parseClock(d);
          this.applyTracerLife();
          this.requestStats();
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
    // Bearbeiten im zurückgespulten Zustand gilt als „von hier weiterrechnen“ (Task_26)
    if (this.history.rewound) void this.history.resume();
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
    // Sensoren an Partikeln (Task_38) messen am aktuellen Ort des Partikels
    const placed = this.particles.active ? this.particles.attachSensors(sensors) : sensors;
    const p = this.pointer;
    // Zeiger-Fühler immer als letzter Eintrag; ohne Zeiger außerhalb des Gebiets (→ kein Wert)
    const specs: SensorSpec[] = [...placed, { kind: "areaMean", x: -1e9, y: -1e9, width: 1, height: 1 }];
    if (p) specs[specs.length - 1] = { kind: "thermometer", x: p[0], y: p[1] };
    const m = this.radiationLongwave ? (this.radiation?.current ?? null) : null;
    const model = m && m.nx === solver.nx && m.ny === solver.ny ? m : null;
    const key = `${JSON.stringify(specs)}|${solver.nx}x${solver.ny}`;
    if (key === this.probeKey && model === this.probeModel) return;
    this.probeKey = key;
    this.probeModel = model;
    probe.setProgram(compileSensors(specs, solver.grid, model));
    const ids = logColumns(sensors);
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
    const base = solver.sensorSource();
    const J =
      this.probeModel && this.radiation?.current === this.probeModel ? this.radiation.radiosity : null;
    const src = J ? { ...base, radiosity: J } : base;
    const f = this.flow;
    if (!f || f.nx !== solver.nx || f.ny !== solver.ny) return src;
    const b = f.buffers;
    const c = this.conv;
    // Enthalpiestrom (Task_37) nur mit gekoppelter Temperatur
    const advection =
      c && c.heat === solver && c.flow === f
        ? { advection: { fl: c.faceFluxes, cf: c.parameters.cf, tin: c.parameters.tin ?? c.parameters.tb } }
        : {};
    const own = !!c && c.heat === solver && c.flow === f;
    const mk = own ? this.scalarBuffer("marker") : null;
    const hw = own ? this.scalarBuffer("humidity") : null;
    const h = this.humidity;
    return {
      ...src,
      u: b.u,
      v: b.v,
      ...advection,
      ...(mk ? { marker: mk } : {}),
      ...(hw && h ? { humidity: { buffer: hw, qb: h.qb, pressure: h.pressure } } : {}),
    };
  }

  /**
   * Sensoren des stationären Zustands lesen, bevor `solveSteady` antwortet: Die simulierte Zeit ändert sich dabei
   * nicht, eine Lesung von vorher wäre an ihr nicht als veraltet zu erkennen.
   */
  private async readSteadySensors(solver: GpuHeatSolver): Promise<void> {
    const doc = this.applied;
    if (!doc || !this.probe) return;
    const enc = this.ctx.device.createCommandEncoder({ label: "steady-sensors" });
    const ticket = this.probe.encode(enc, this.probeSource(solver));
    if (!ticket) return;
    this.ctx.device.queue.submit([enc.finish()]);
    await this.collect(ticket, this.simTime, this.frameNo, doc);
    this.emit();
  }

  private async collect(
    ticket: SensorTicket,
    time: number,
    frame: number,
    doc: SceneDocument,
  ): Promise<void> {
    const probe = this.probe;
    await probe?.collect(ticket).then((vals) => {
      if (!vals || probe !== this.probe || doc !== this.applied) return;
      const sensors = sceneSensors(doc);
      const ids = sensors.map((s) => s.id);
      const values = vals.slice(0, ids.length);
      const pt = vals[ids.length] as number;
      this.pointerT = this.pointer && Number.isFinite(pt) ? pt : null;
      const lag = this.frameNo - frame;
      this.lagMax = Number.isFinite(this.lagMax) ? Math.max(this.lagMax, lag) : lag;
      if (!Number.isFinite(this.lagShown)) this.lagShown = lag;
      const dirs = vals.aux?.slice(0, ids.length);
      const parts = vals.parts?.slice(0, 3 * ids.length);
      this.reading = {
        time,
        ids,
        values,
        ...(dirs ? { directions: dirs } : {}),
        ...(parts ? { parts } : {}),
      };
      if (ids.length > 0 && !this.history.rewound) {
        this.log.push(time, logRow(sensors, vals));
        this.logRev++;
      }
      // je Batch eine Lesung: gesammelt mit höchstens 15 Hz melden (Task_66/67), an der Zeitgrenze sofort
      if (this.unthrottled()) this.emit();
      else this.statsTakt.want();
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
    // die Oberfläche bildet `visual` bei jeder Statistik neu: nur bei inhaltlicher Änderung neu zeichnen (Task_67)
    if (sameVisual(o, v)) return;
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
    if (this.rendered !== "temperature" || this.vis.field === "energy")
      this.renderer.setRange(this.vis.speedRange.min, this.vis.speedRange.max);
    else this.renderer.setRange(this.vis.range.min - s.tRef, this.vis.range.max - s.tRef);
  }

  private collectOverlay(ticket: OverlayTicket): void {
    const ov = this.overlay;
    ov?.collect(ticket).then((st) => {
      if (!st || ov !== this.overlay) return;
      this.fieldStats = st;
      this.requestStats();
    });
  }

  private releaseGpu(): void {
    this.generation++;
    this.profiler = null;
    this.pacer.reset();
    this.heavyBatch = false;
    this.renderBusy = false;
    this.renderSeq++;
    this.particleVel = [null, null];
    this.dropHistoryGpu();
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
    this.renderedMarker = null;
    this.markerKey = "";
    this.scalarSlot = { marker: -1, humidity: -1 };
    this.humidity = null;
    this.water = null;
    this.humView?.destroy();
    this.humView = null;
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

  /**
   * Rohfelder weiterer Ergebnisgrößen (Task_84, „Variante rechnen“): ρc_p, MAC-Geschwindigkeiten (f64) und die
   * Skalare Markierung/Feuchte der Kopplung – soweit vorhanden und auf dem Gitter des Temperaturfelds.
   */
  async readResultFields(): Promise<HostExtraFields | null> {
    const s = this.solver;
    if (!s) return null;
    const out: HostExtraFields = { rhoCp: this.rhoCp };
    const fl = this.flow;
    if (fl && fl.nx === s.nx && fl.ny === s.ny) {
      const st = await fl.readState();
      out.flow = { u: st.u, v: st.v };
    }
    const sc = this.conv?.scalars;
    const { marker, humidity } = this.scalarSlot;
    if (sc && marker >= 0) out.marker = await sc.read(marker);
    const h = this.humidity;
    if (sc && humidity >= 0 && h)
      out.humidity = { w: await sc.read(humidity), qb: h.qb, pressure: h.pressure };
    return s === this.solver ? out : null;
  }

  async readViewData(o: { flux: boolean; flow: boolean }): Promise<ViewData | null> {
    const s = this.solver;
    const doc = this.applied;
    if (!s || !doc) return null;
    const f = await this.readField();
    if (!f || s !== this.solver) return null;
    const g = s.grid;
    let flux: ViewData["flux"] = null;
    const pr = this.heatProblem;
    if (o.flux && pr && pr.grid.nx === f.nx && pr.grid.ny === f.ny) {
      this.heatCoef ??= buildCoefficients(pr);
      const T = new Float64Array(f.theta.length);
      for (let p = 0; p < T.length; p++) T[p] = (f.theta[p] as number) + f.tRef;
      const q = fluxSampler(this.heatCoef, T);
      flux = { qxAt: q.qxAt, qyAt: q.qyAt };
    }
    let flow: ViewData["flow"] = null;
    const fl = this.flow;
    if (o.flow && fl && fl.nx === f.nx && fl.ny === f.ny) {
      const st = await fl.readState();
      flow = { u: st.u, v: st.v };
    }
    return { ...f, dx: g.dx, dy: g.dy, rhoCp: this.rhoCp, flux, flow };
  }

  radiationGeometry(): RadiationGeometry | null {
    const m = this.radModel;
    if (!m || !(this.applied?.radiation || this.applied?.sun)) return null;
    return { patches: m.patches, vf: m.vf, domain: m.domain };
  }

  /** Energie-Färbung (Task_33): ρc_p je Zelle und Bezug = Anfangstemperatur der Szene. */
  private syncEnergy(): void {
    const r = this.renderer;
    const s = this.solver;
    const doc = this.applied;
    if (!r || !s) return;
    if (this.vis.field === "energy" && this.rhoCp && doc)
      r.setEnergy({ rhoCp: this.rhoCp, shift: doc.initialTemperature - s.tRef });
    else r.setEnergy(null);
  }

  /** Zeitgrenze des Planers (Task_18): nicht über `t` hinausrechnen, letzter Schritt verkürzt (∞ = keine). */
  setTimeLimit(t: number): void {
    const v = Number.isNaN(t) ? Number.POSITIVE_INFINITY : t;
    if (v === this.timeLimit) return;
    this.timeLimit = v;
  }

  /**
   * Partikel (Task_38) bis zur simulierten Zeit mitführen; mit Strömung das Geschwindigkeitsfeld höchstens
   * alle PARTICLE_FLOW_MS asynchron lesen (der letzte Stand gilt bis zum nächsten).
   */
  private advanceParticles(): void {
    const pr = this.particles;
    if (!pr.active) return;
    pr.advanceTo(this.simTime);
    if (pr.coupled) this.coupleParticles();
    else if (this.particleCells || this.particleSrcT !== 0) this.clearParticleCoupling();
    const fl = this.flow;
    const now = performance.now();
    if (fl && !this.particleFlowBusy && now - this.particleFlowAt >= PARTICLE_FLOW_MS) {
      this.particleFlowBusy = true;
      this.particleFlowAt = now;
      // nur u, v in f32 über den Staging-Ring (Task_66); zwei Feldpaare im Wechsel, das gerade an die Partikel
      // übergebene bleibt unberührt
      const out = this.particleVel[this.particleVelNext];
      fl.readVelocity(out ?? undefined)
        .then((st) => {
          if (this.flow !== fl) return;
          this.particleVel[this.particleVelNext] = st;
          this.particleVelNext ^= 1;
          pr.setFlow({ nx: fl.nx, ny: fl.ny, u: st.u, v: st.v });
        })
        .catch(() => {})
        .finally(() => {
          this.particleFlowBusy = false;
        });
    } else if (!fl) pr.setFlow(null);
    if (this.applied && sceneSensors(this.applied).some((s) => "particle" in s && s.particle))
      this.updateProbe();
  }

  /** simulierte Zeit seit dem letzten Reset bzw. Gitterwechsel, s (gekoppelt: Uhr der Strömung) */
  get simTime(): number {
    const base = this.timeBase + (this.solver?.time ?? 0);
    if (!this.conv) return base;
    return base + Math.max(0, (this.flowClock?.time ?? this.convFlowT0) - this.convFlowT0);
  }

  /** Schwere Statistik anfordern (Task_67): sofort, wenn das Intervall um ist, sonst im nächsten fälligen Bild. */
  private requestStats(): void {
    if (this.unthrottled()) this.emit();
    else if (this.statsTakt.request(performance.now())) this.emitStats();
  }

  /**
   * Ungedrosselt melden, wenn die Rechnung steht: angehalten (z. B. nach „Stationär lösen“) oder an der Zeitgrenze
   * des Planers. Skriptaufgaben und Variantenergebnisse (`settle`) lesen dort Zeit und Sensoren sofort – Stand wie
   * vor Task_67; Darstellungen sind dann selten, die Meldung kostet nichts Laufendes.
   */
  private unthrottled(): boolean {
    if (!this.running) return true;
    const tLim = this.timeLimit;
    return Number.isFinite(tLim) && this.simTime >= tLim - timeLimitTolerance(tLim);
  }

  /** Leichte Werte je Bild (Task_67) */
  private emitLive(): void {
    const cb = this.onLive;
    if (!cb) return;
    cb({
      simTime: this.simTime,
      stepCount: this.stepBase + (this.solver?.stepCount ?? 0),
      particles: this.particles.view(),
    });
  }

  /** Schwere Statistik sofort melden (nach Bedienung, Szenenwechsel, Spulen …). */
  private emit(): void {
    this.statsTakt.mark(performance.now());
    this.emitStats();
  }

  private emitStats(): void {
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
      gpuMs: this.gpuMs,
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
        ? {
            ...this.sunState,
            ready: Number.isFinite(this.sunBeta) && !!this.radiation?.current,
            ...(this.sunElectric > 0 && Number.isFinite(this.sunBeta)
              ? { electric: this.sunElectric * this.sunState.irradiance }
              : {}),
          }
        : null,
      thermostats: this.bank.controlled.map((c) => ({
        shape: this.heaterIds[c.index] ?? "",
        sensor: c.sensor,
        output: this.bank.outputs[c.index] as number,
      })),
      history: this.history?.info ?? emptyHistoryInfo(),
      historyDiscarded: this.history?.discarded ?? 0,
      particles: this.particles.view(),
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
      marker: this.scalarSlot.marker >= 0 && !!this.conv?.scalars,
      ...(this.humidity && this.conv?.scalars ? { humidity: this.humidity.range } : {}),
      ...(this.water?.summary ? { water: this.water.summary } : {}),
    };
  }

  /**
   * Bildschleife (Task_66): Je Bild höchstens ein Darstellungsauftrag (Feld, Overlays, Uhr). Gerechnet wird in
   * Rechen-Batches, die genau die Rolle des früheren „Bilds“ übernehmen (dynamische Quellen, Sensorabtastung,
   * Zeitgrenzen, Bild-Journal, Verlauf). Höchstens `MAX_IN_FLIGHT` Batches sind unterwegs (mit Thermostaten einer:
   * der Regelkreis liest die Sensoren zurück). Strömende Szenen verketten Batches über `onSubmittedWorkDone`
   * unabhängig von requestAnimationFrame (GPU-Zeit je Batch ≈ `BATCH_BUDGET_MS`); reine Leitung rechnet wie bisher
   * einen Batch je Bild (Budget `FRAME_BUDGET_MS`), der aber unterwegs bleiben darf, während das nächste Bild kommt.
   * Braucht schon der kleinste Batch mehr als das doppelte Budget (2048², Software-Adapter), gilt wie vor Task_66
   * ein Auftrag unterwegs und einer je Bild (`batchLimits`).
   */
  private frame = (): void => {
    this.raf = requestAnimationFrame(this.frame);
    this.frameNo++;
    if (this.statsTakt.due(performance.now())) this.emitStats();
    const solver = this.solver;
    const renderer = this.renderer;
    const cc = this.canvasCtx;
    if (!solver || !renderer || !cc || this.steadyCtl) return;
    this.pumpBatches(true);
    this.renderFrame(solver, renderer, cc);
  };

  /** Batches nachlegen, bis die Grenze unterwegs erreicht ist; reine Leitung höchstens einen je Bild. */
  private pumpBatches(fromFrame: boolean): void {
    if (fromFrame) this.frameBatches = 0;
    const lim = batchLimits({ heavy: this.heavyBatch, thermostats: this.bank.active });
    while (this.solver && !this.steadyCtl && this.pacer.canIssue(lim.inFlight)) {
      if (!(lim.chain && this.chainable()) && this.frameBatches >= 1) break;
      if (!this.issueBatch()) break;
      this.frameBatches++;
    }
  }

  /** Batches verketten (unabhängig vom Bild): nur bei laufender gekoppelter Strömung vor der Zeitgrenze. */
  private chainable(): boolean {
    const conv = this.conv;
    if (!conv || !this.running || this.timeMode !== "transient" || this.flowClock?.failed) return false;
    const tLim = this.timeLimit;
    if (!Number.isFinite(tLim)) return true;
    // an der Zeitgrenze des Planers rechnet die Strömung Δt = 0: dann nur noch ein Batch je Bild (wie bisher)
    const c = this.flowClock;
    if (!c) return false;
    const flowLim = tLim - this.timeBase - (this.solver?.time ?? 0) + this.convFlowT0;
    return c.time < flowLim - timeLimitTolerance(tLim);
  }

  /**
   * Ein Rechen-Batch (Rolle des früheren Bilds): Schrittzahl nach Zeitraffer, Budget und Zeitgrenzen, dynamische
   * Quellen für den Zustand am Batch-Anfang, Schritte, Sensoren nach den Schritten; Bild-Journal und Verlauf.
   * @returns false, wenn nichts zu rechnen ist
   */
  private issueBatch(): boolean {
    const solver = this.solver;
    if (!solver) return false;
    const now0 = performance.now();
    const wallDt = Number.isFinite(this.lastBatchAt) ? (now0 - this.lastBatchAt) / 1000 : 1 / 60;
    this.lastBatchAt = now0;
    const conv = this.conv;
    const flow = this.flow;
    // Zeitraffer (Task_15): Schritte nach Ziel-Echtzeitfaktor, höchstens das Budget. Leitungs-Zeitraffer:
    // Strömung angehalten (kein Strömungsschritt, keine Kopplung)
    const frozen = this.timeMode === "conduction";
    const flowRuns = this.running && !!flow && !this.flowClock?.failed && !frozen;
    let steps = 0;
    let fsteps = 0;
    // Einzelschritt (angehalten): ein Schritt je Batch über denselben Weg
    const single = !this.running && this.stepPending > 0;
    // Strahlung (Task_16): simulierte Zeit je Batch begrenzt (verzögerte Einstrahlung stabil halten);
    // Thermostate (Task_17): höchstens THERMOSTAT_FRAME_DT je Batch (Abtastung)
    const rad = this.radiation?.active ? this.radiation : null;
    let lim =
      rad && this.radiation?.current && this.radiationLongwave ? this.radDtLimit : Number.POSITIVE_INFINITY;
    if (this.bank.active || this.modActive || this.fixedSched) lim = Math.min(lim, THERMOSTAT_FRAME_DT);
    if (this.applied) lim = Math.min(lim, sunFrameLimit(this.applied, this.modeCfg.mode));
    // Grenze kürzt auch den einzelnen Leitungsschritt (lange RKL2-Superschritte grober Gitter)
    const tNow = this.simTime;
    const tLim = this.timeLimit;
    if (!conv) {
      let want = limitedStep(solver.dtPos * this.modeCfg.stepFactor, lim);
      // Zeitgrenze des Planers (Task_18): der letzte Schritt endet genau an der Grenze (eigener Batch, weil der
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
      else if (single && !this.flowClock?.failed) fsteps = 1;
    } else {
      const hdt = solver.plan?.dt ?? Number.NaN;
      if (this.running) steps = this.governor.steps(this.speed, wallDt, hdt, cap(this.stepsPerFrame, hdt));
      else if (single) steps = 1;
      if (steps > 0 && Number.isFinite(tLim)) steps = splitToLimit(tNow, tLim, hdt, steps).full;
      if (flowRuns) fsteps = this.flowSub;
      else if (single && flow && !this.flowClock?.failed && !frozen) fsteps = 1;
    }
    if (single) this.stepPending--;
    if (steps === 0 && fsteps === 0) return false;
    const device = this.ctx.device;
    const enc = device.createCommandEncoder({ label: "batch" });
    // Zeitprofile fester Temperaturen (Task_35): am Batch-Anfang setzen
    if (this.fixedSched)
      solver.setFixedTemperatures(this.fixedSched.cells, fixedScheduleValues(this.fixedSched, tNow));
    // dynamische Zellquellen für den Zustand am Batch-Anfang (Task_16/17): Sonne, Thermostate, Strahlung
    if (rad) {
      this.updateDynamicsForFrame(rad);
      rad.encode(enc);
    }
    // GPU-Zeit der Schritte als Reglergröße (Task_64-Profiler, Stufe „total“): nur während des Kodierens gesetzt
    const prof = this.profiler;
    const targets: { profiler: GpuProfiler | null }[] = conv ? [conv] : flow ? [solver, flow] : [solver];
    for (const t of targets) t.profiler = prof;
    try {
      if (conv) {
        // gekoppelt (Task_14): Strömung + Temperatur je Teilschritt gemeinsam
        conv.encodeSteps(enc, fsteps);
      } else {
        solver.encodeSteps(enc, steps);
        flow?.encodeSteps(enc, fsteps);
      }
    } finally {
      for (const t of targets) t.profiler = null;
    }
    prof?.endFrame(enc);
    // Sensoren im selben Auftrag auswerten (Zustand nach den Schritten), asynchron lesen
    const doc = this.applied;
    const ticket = doc ? (this.probe?.encode(enc, this.probeSource(solver)) ?? null) : null;
    device.queue.submit([enc.finish()]);
    const tk = this.pacer.issue(performance.now());
    // Zeitstempel asynchron lesen; Fehler (Geräteverlust) gelten als „keine Messung“
    const gpu = prof ? prof.read().catch(() => null) : null;
    if (ticket && doc) void this.collect(ticket, this.simTime, this.frameNo, doc);
    // Bild-Journal (Task_43): exakt nachrechenbar sind reine Leitungs-Batches ohne asynchrone Eingänge
    const plain =
      steps > 0 &&
      fsteps === 0 &&
      !conv &&
      !rad &&
      !this.bank.active &&
      !this.modActive &&
      !this.fixedSched &&
      !this.brush &&
      !this.particles.active &&
      !this.applied?.sun;
    this.journal.record(
      plain
        ? {
            time: this.simTime,
            stepCount: this.stepBase + solver.stepCount,
            steps,
            dt: solver.plan?.dt ?? Number.NaN,
          }
        : null,
    );
    if (this.running) void this.history.afterFrame(wallDt);
    this.batchesSinceRender++;
    const flowBatch = fsteps > 0;
    const counted = conv ? fsteps : steps;
    device.queue.onSubmittedWorkDone().then(() => {
      // Startmessung (Task_68): erster Strömungsteilschritt je Strömungslöser
      if (flowBatch && flow && this.flowMarked !== flow) {
        this.flowMarked = flow;
        perfMark(MARK_FIRST_FLOW);
      }
      const wallMs = this.pacer.done(tk, performance.now());
      if (wallMs === null || this.solver !== solver) return;
      this.winSteps += counted;
      this.updateWindow(solver);
      const adapt = (ms: number) => {
        if (this.solver !== solver) return;
        this.gpuMs = ms;
        // mit Strömung regelt das Budget die Strömungsteilschritte (teurer Teil), sonst die Wärmeschritte;
        // nur aus voll genutzten Batches nachführen (der Zeitraffer rechnet oft weniger)
        if (fsteps > 0 && fsteps >= this.flowSub) {
          this.flowSub = adaptStepsPerFrame(fsteps, ms, BATCH_BUDGET_MS, this.modeCfg.flow.maxSubsteps);
          this.heavyBatch = fsteps <= 1 && isHeavyBatch(ms, BATCH_BUDGET_MS);
        } else if (steps > 0 && steps >= this.stepsPerFrame) {
          this.stepsPerFrame = adaptStepsPerFrame(steps, ms, FRAME_BUDGET_MS, this.maxStepsPerFrame);
          this.heavyBatch = steps <= 1 && isHeavyBatch(ms, FRAME_BUDGET_MS);
        }
      };
      if (gpu)
        void gpu.then((g) => adapt(g && g.source === "timestamp" && g.totalMs > 0 ? g.totalMs : wallMs));
      else adapt(wallMs);
      // strömende Szenen: nächsten Batch sofort nachlegen (unabhängig vom Bild)
      if (flowBatch && !this.heavyBatch && this.chainable()) this.pumpBatches(false);
    });
    return true;
  }

  /** Statistikfenster (Schritte, Bilder, Echtzeitfaktor) und Energiediagnose je STATS_INTERVAL_MS. */
  private updateWindow(solver: GpuHeatSolver): void {
    const now = performance.now();
    if (now - this.winStart < STATS_INTERVAL_MS) return;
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
    solver.requestDiagnostics()?.then(() => this.requestStats());
  }

  /**
   * Darstellungsauftrag des Bilds: Feld, Overlays, Uhr (Zustand nach allen übermittelten Batches). Höchstens einer
   * unterwegs; ohne neuen Batch nur bei Bedarf (`dirty`), dann mit Sensoren (angehalten, Zeiger bewegt).
   */
  private renderFrame(solver: GpuHeatSolver, renderer: FieldRenderer, cc: GPUCanvasContext): void {
    if (this.renderBusy) return;
    const fresh = this.batchesSinceRender > 0;
    if (!fresh && !this.dirty) return;
    const flow = this.flow;
    const device = this.ctx.device;
    const enc = device.createCommandEncoder({ label: "frame" });
    if (flow && (this.rendered === "speed" || this.rendered === "vorticity"))
      flow.encodeField(enc, this.rendered);
    this.encodeHumidityView(enc);
    this.readWater();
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
      // Min/Max-Statistik (automatische Skala, Pfeilbezug) im Lauf höchstens mit 15 Hz, sonst in jedem Auftrag
      // (angehalten zeichnet die Laufzeit nur bei Änderung, Task_67)
      const now = performance.now();
      const stats = !fresh || now - this.overlayStatsAt >= HEAVY_STATS_MS;
      overlayTicket = ov.encode(enc, target, { stats });
      if (overlayTicket) this.overlayStatsAt = now;
      if (flowShown) fo?.encode(enc, target);
      if (target) this.overlayClear = !shown;
    }
    // Sensoren werten die Batches aus; ohne neuen Batch (angehalten, Zeiger, Szene) hier
    const doc = this.applied;
    const ticket = !fresh && doc ? (this.probe?.encode(enc, this.probeSource(solver)) ?? null) : null;
    device.queue.submit([enc.finish()]);
    startClockRead?.();
    if (ticket && doc) void this.collect(ticket, this.simTime, this.frameNo, doc);
    if (overlayTicket) this.collectOverlay(overlayTicket);
    if (fresh) this.winFrames++;
    this.batchesSinceRender = 0;
    this.dirty = false;
    this.renderBusy = true;
    const seq = ++this.renderSeq;
    device.queue.onSubmittedWorkDone().then(() => {
      // Startmessung (Task_68): erstes Feldbild der Laufzeit
      if (!this.fieldMarked) {
        this.fieldMarked = true;
        perfMark(MARK_FIRST_FIELD);
      }
      if (seq !== this.renderSeq) return;
      this.renderBusy = false;
      if (this.solver !== solver) return;
      // Partikel nach dem Darstellungsauftrag weiterrechnen (Task_66); leichte Werte je Bild, schwere mit 15 Hz
      // (Task_67). Im Bildtakt selbst gerechnet verdrängten die Partikel den Takt (gemessen: 42 statt 60 rAF/s).
      this.advanceParticles();
      // schwere vor leichter Meldung: `onLive` treibt den Planer, der dann die Statistik liest
      this.requestStats();
      this.emitLive();
    });
  }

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
    void this.history.clear();
    this.resetWindow();
    this.dirty = true;
    this.emit();
  }

  /** true, solange „stationär lösen“ läuft. */
  get steadyRunning(): boolean {
    return this.steadyCtl !== null;
  }

  get settled(): boolean {
    return this.applied === this.scene && this.resetPending === null;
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
      this.modActive ||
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
        this.journal.breakChain();
        await this.readSteadySensors(s);
        if (this.solver === s) void this.history.capture("steady");
      }
      return r;
    } finally {
      this.steadyCtl = null;
      this.steadyState = null;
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
    void this.history.clear();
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
    if (running !== this.running) {
      if (running) void this.history.resume();
      else void this.history.pause();
    }
    this.running = running;
    this.lastBatchAt = Number.NaN;
    this.resetWindow();
    // angehalten: ein Auftrag mit Overlay-Statistik (im Lauf wird sie nur mit 15 Hz angefordert, Task_67)
    if (!running) this.dirty = true;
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
    if (this.applied && this.conv) this.syncMarker(this.applied, true);
    this.flowOverlay?.resetParticles();
    this.flowClock = null;
    this.clockEpoch++;
    this.convFlowT0 = 0;
    this.timeBase = 0;
    this.stepBase = 0;
    // Regler wie im CPU-Rechenkern zurücksetzen (Task_26, Research 3.3)
    this.bank.reset();
    this.particles.reset();
    this.clearParticleCoupling();
    this.ctlTime = Number.NaN;
    if (this.radiation?.active) this.radiation.setControl(this.bank.outputs);
    void this.history.clear();
    this.dirty = true;
    this.resetWindow();
    this.emit();
  }

  stepOnce(): void {
    if (!this.solver) return;
    if (this.history.rewound) void this.history.resume();
    this.history.markDirty();
    // Einzelschritt nimmt den Weg eines Bilds (dynamische Quellen, Zeitgrenze) – wie im CPU-Modus (Task_26)
    this.stepPending++;
    this.dirty = true;
    this.emit();
  }

  // ---- Verlauf (Task_26) ----

  /** Zustandspuffer aller Löser in fester Reihenfolge (Wärme, Strömung, Radiosität) */
  private stateRegions(): StateRegion[] {
    const s = this.solver;
    if (!s) return [];
    return [
      ...s.stateRegions(),
      ...(this.flow?.stateRegions() ?? []),
      ...(this.radiation?.stateRegions() ?? []),
      ...(this.conv?.scalars?.stateRegions() ?? []),
    ];
  }

  private dropHistoryGpu(): void {
    this.histGpu?.destroy();
    this.histGpu = null;
    this.histRing = null;
    this.histStates.clear();
    this.journal.clear();
  }

  /** Ring passend zur aktuellen Zustandsgröße (neu bei anderer Größe, z. B. Strahlungsmodell geladen) */
  private historyRing(): HistoryRing<HistMeta> | null {
    if (!this.solver || this.histBudget <= 0) return null;
    const bytes = regionBytes(this.stateRegions());
    if (
      !this.histRing ||
      this.histRing.slotBytes !== bytes ||
      this.histRing.budgetBytes !== this.histBudget
    ) {
      this.dropHistoryGpu();
      this.histRing = new HistoryRing<HistMeta>(this.histBudget, bytes);
      this.histGpu = new GpuHistory(this.ctx.device, bytes, this.histRing.slots);
      // Speichermangel beim Anlegen: Budget auf die angelegten Plätze senken, Simulation läuft weiter
      this.histGpu.onAllocationError = (n) => {
        void this.history.setBudget(Math.max(0, n) * bytes);
      };
    }
    return this.histRing;
  }

  private historyInfo(): HistoryInfo {
    const r = this.solver && this.histBudget > 0 ? this.histRing : null;
    if (this.histBudget <= 0) return emptyHistoryInfo(0, "off");
    if (!this.solver) return emptyHistoryInfo(this.histBudget, "unavailable");
    const ring = r ?? this.historyRing();
    if (!ring) return emptyHistoryInfo(this.histBudget, "unavailable");
    if (!ring.supported) return emptyHistoryInfo(this.histBudget, "budget");
    const docs: SceneDocument[] = [];
    const entries = ring.entries.map(({ id, time, stepCount, jump }) => {
      const frames = this.journal.frames(id);
      // Szenenstand: laufende Nummer der verschiedenen Szenen im Ring
      const d = this.histStates.get(id)?.doc ?? null;
      let scene = d ? docs.indexOf(d) : -1;
      if (d && scene < 0) scene = docs.push(d) - 1;
      return {
        id,
        time,
        stepCount,
        ...(jump ? { jump } : {}),
        ...(frames.length > 0
          ? { frames: frames.map((f) => ({ time: f.time, stepCount: f.stepCount })) }
          : {}),
        ...(scene >= 0 ? { scene } : {}),
      };
    });
    return {
      supported: true,
      entries,
      cursor: null,
      head: entries.at(-1)?.id ?? null,
      span: ring.span,
      usedBytes: ring.usedBytes,
      budgetBytes: ring.budgetBytes,
      interval: 0,
      slots: ring.slots,
    };
  }

  private historyCapture(jump?: "steady"): HistoryEntryInfo | null {
    const s = this.solver;
    const ring = this.historyRing();
    const gpu = this.histGpu;
    if (!s || !ring?.supported || !gpu) return null;
    const before = new Set(ring.entries.map((e) => e.id));
    const e = ring.push({
      time: this.simTime,
      stepCount: this.stepBase + s.stepCount,
      ...(jump ? { jump } : {}),
    });
    for (const id of before) if (!ring.get(id)) this.histStates.delete(id);
    const enc = this.ctx.device.createCommandEncoder({ label: "history-capture" });
    gpu.encodeCapture(enc, e.slot, this.stateRegions());
    // gekoppelte Strömung: Zeit des Eintrags aus der Uhr im selben Auftrag (die CPU-Kopie hinkt nach)
    let clockRead: GPUBuffer | null = null;
    if (this.conv && this.flow) {
      clockRead = this.ctx.device.createBuffer({
        label: "history-clock",
        size: 32,
        usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
      });
      this.flow.copyClock(enc, clockRead, 0);
    }
    this.ctx.device.queue.submit([enc.finish()]);
    const st: GpuEntryState = {
      heat: s.captureCpuState(),
      bal: s.captureBalance(),
      timeBase: this.timeBase,
      stepBase: this.stepBase,
      convFlowT0: this.convFlowT0,
      flowClock: this.flowClock ? { ...this.flowClock } : null,
      bank: this.bank.capture(),
      ctlTime: this.ctlTime,
      reading: this.reading,
      sunBeta: this.sunBeta,
      sunRequested: this.sunRequested,
      sunState: this.sunState ? { ...this.sunState } : null,
      sunS: this.sunS,
      radDtLimit: this.radDtLimit,
      jInit: this.radiation?.jInitPending ?? true,
      doc: this.applied,
    };
    this.histStates.set(e.id, st);
    this.journal.startKey(e.id, { time: e.time, stepCount: e.stepCount });
    this.journal.retain(ring.entries.map((x) => x.id));
    if (clockRead) {
      const buf = clockRead;
      const base = this.timeBase + s.time;
      const t0 = this.convFlowT0;
      void buf.mapAsync(GPUMapMode.READ).then(
        () => {
          const clk = GpuFlowSolver.parseClock(new Float32Array(buf.getMappedRange().slice(0)));
          buf.unmap();
          buf.destroy();
          st.flowClock = clk;
          if (ring.get(e.id) === e) {
            e.time = base + Math.max(0, clk.time - t0);
            this.history.update(this.historyInfo());
          }
        },
        () => buf.destroy(),
      );
    }
    return { id: e.id, time: e.time, stepCount: e.stepCount, ...(jump ? { jump } : {}) };
  }

  private async historyRestore(id: number, frame = 0): Promise<HistoryEntryInfo | null> {
    const st0 = this.histStates.get(id);
    if (!st0 || !this.journal.plan(id, frame)) return null;
    // Szenenstand (Task_43): Szene des Eintrags übernehmen, bevor sein Zustand eingesetzt wird
    let switched = false;
    if (st0.doc && st0.doc !== this.applied) {
      if (this.pumping) return null;
      this.scene = st0.doc;
      this.restoringScene = true;
      try {
        if (!(await this.applyScene(st0.doc))) return null;
      } finally {
        this.restoringScene = false;
      }
      switched = true;
    }
    const st = this.histStates.get(id);
    const e = this.histRing?.get(id);
    const s = this.solver;
    const gpu = this.histGpu;
    const plan = this.journal.plan(id, frame);
    if (!st || st !== st0 || !e || !s || !gpu || !plan) return null;
    const bal = await st.bal;
    if (this.solver !== s || this.histRing?.get(id) !== e) return null;
    if (!plan.fromCurrent) {
      const enc = this.ctx.device.createCommandEncoder({ label: "history-restore" });
      gpu.encodeRestore(enc, e.slot, this.stateRegions());
      this.ctx.device.queue.submit([enc.finish()]);
      this.restoreEntryState(st, bal);
    }
    // Bild-Journal (Task_43): reine Leitungsbilder mit ihrem Zeitschritt nachrechnen, je Bild ein Auftrag
    const frames = this.journal.frames(id);
    replayHeatFrames(this.ctx.device, s, frames.slice(plan.start, frame));
    this.journal.arrive(id, frame);
    this.flowOverlay?.resetParticles();
    this.governor.reset();
    this.dirty = true;
    this.resetWindow();
    if (switched && st.doc) this.onSceneState?.(st.doc);
    const at = frame === 0 ? e : (frames[frame - 1] as GpuJournalFrame);
    return {
      id: e.id,
      time: at.time,
      stepCount: at.stepCount,
      ...(frame === 0 && e.jump ? { jump: e.jump } : {}),
    };
  }

  /** CPU-Teil eines Eintrags einsetzen (die GPU-Puffer sind schon zurückkopiert) */
  private restoreEntryState(st: GpuEntryState, bal: GpuBalanceState): void {
    const s = this.solver as GpuHeatSolver;
    s.restoreState(st.heat, bal);
    this.timeBase = st.timeBase;
    this.stepBase = st.stepBase;
    this.convFlowT0 = st.convFlowT0;
    this.flowClock = st.flowClock ? { ...st.flowClock } : null;
    this.clockEpoch++;
    this.bank.restore(st.bank);
    this.ctlTime = st.ctlTime;
    this.reading = st.reading;
    this.sunBeta = st.sunBeta;
    this.sunRequested = st.sunRequested;
    this.sunState = st.sunState ? { ...st.sunState } : null;
    if (st.sunS !== this.sunS) {
      this.sunS = st.sunS;
      this.radiation?.setSun(st.sunS);
    }
    this.radDtLimit = st.radDtLimit;
    if (this.radiation) this.radiation.jInitPending = st.jInit;
  }

  /** Vorschaubild eines Eintrags (Task_43): θ aus dem Platz zurücklesen, Blockmittel in K */
  async historyThumb(id: number, max = 64): Promise<HistoryThumb | null> {
    const e = this.histRing?.get(id);
    const s = this.solver;
    const gpu = this.histGpu;
    if (!e || !s || !gpu || !this.histStates.has(id)) return null;
    const n = s.nx * s.ny;
    const device = this.ctx.device;
    const buf = device.createBuffer({
      label: "history-thumb",
      size: 4 * n,
      usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
    });
    try {
      const enc = device.createCommandEncoder({ label: "history-thumb" });
      gpu.encodeCopyOut(enc, e.slot, 0, buf, 4 * n);
      device.queue.submit([enc.finish()]);
      await buf.mapAsync(GPUMapMode.READ);
      const theta = new Float32Array(buf.getMappedRange().slice(0));
      buf.unmap();
      return blockMean(theta, s.nx, s.ny, max, s.tRef);
    } catch {
      return null;
    } finally {
      buf.destroy();
    }
  }

  private async historyRun(op: HistoryOp): Promise<HistoryResult> {
    let entry: HistoryEntryInfo | null = null;
    if (op.op === "budget") {
      this.histBudget = Math.max(0, op.bytes);
      this.dropHistoryGpu();
    } else if (op.op === "capture") entry = this.historyCapture(op.jump);
    else if (op.op === "restore") entry = await this.historyRestore(op.entry, op.frame ?? 0);
    else if (op.op === "truncate") {
      this.histRing?.truncateAfter(op.entry);
      for (const k of [...this.histStates.keys()]) if (k > op.entry) this.histStates.delete(k);
      this.journal.truncate(op.entry, op.frame ?? 0);
    } else if (op.op === "clear") {
      this.histRing?.clear();
      this.histStates.clear();
      this.journal.clear();
    } else if (op.op === "thumb")
      return { info: this.historyInfo(), entry: null, thumb: await this.historyThumb(op.entry, op.max) };
    return { info: this.historyInfo(), entry };
  }

  async historySeek(target: HistoryTarget): Promise<HistoryEntryInfo | null> {
    if (this.running || this.steadyCtl) return null;
    const e = await this.history.seek(target);
    this.emit();
    return e;
  }

  async historyStep(direction: -1 | 1, big = false): Promise<HistoryEntryInfo | null> {
    if (this.running || this.steadyCtl) return null;
    const e = await this.history.step(direction, big);
    this.emit();
    return e;
  }

  setHistoryBudget(bytes: number): void {
    void this.history.setBudget(bytes);
  }

  private disposeGpu(): void {
    this.profiler?.destroy();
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
