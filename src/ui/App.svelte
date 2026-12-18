<script lang="ts">
import { onMount, untrack } from "svelte";
import { HeatApi } from "../api/api";
import { type CaseRunState, cancelCaseRun, onCaseRun } from "../api/case-results";
import type { ApiHost, ApiStats } from "../api/host";
import { type LinkStatus, McpLink } from "../api/mcp-link";
import {
  addTrusted,
  isTrusted,
  MCP_TRUST_KEY,
  type Pairing,
  parsePairing,
  stripPairing,
} from "../api/mcp-pairing";
import { MCP_DEFAULT_PORT } from "../api/mcp-protocol";
import {
  cancelOptimize,
  type OptimizeInput,
  type OptimizeState,
  onOptimize,
  optimizeState,
  SCRATCH_ORIGIN,
} from "../api/optimize-run";
import { ScriptHost } from "../api/script/host";
import { workerConnector } from "../api/script/worker-connector";
import { type Axis, type Mesh, MeshError, readMesh } from "../core/mesh/read";
import { sliceSeries } from "../core/mesh/series";
import {
  addSliceCases,
  isMeshSliceOrigin,
  type MeshSliceOrigin,
  resliceCommand,
  revertSliceCases,
  sliceCaseName,
  sliceGroupOptions,
} from "../core/project/mesh-slices";
import { decodeModel, encodeModel, findModel, meshChecksum } from "../core/project/models";
import { projectFromScene } from "../core/project/project";
import { resultStatus, runSettingsOf } from "../core/project/results";
import { revertShapes } from "../core/project/revert";
import { ProjectSession } from "../core/project/session";
import type { Project } from "../core/project/types";
import { isAirMass, restingFluidShapes } from "../core/scene/air-mass";
import { sceneAnnotations, shareableScene } from "../core/scene/annotations";
import { BooleanError, booleanShapes, splitShape } from "../core/scene/boolean";
import type { ScaledField } from "../core/scene/color-scales";
import { applyCommand, type Command } from "../core/scene/commands";
import exampleScene from "../core/scene/examples/kupferstab.json?raw";
import type { FilletMode } from "../core/scene/fillet";
import {
  type ImportOptions,
  type ImportPlan,
  type ImportSource,
  imageMatrix,
  importCommand,
  planImport,
} from "../core/scene/import/outlines";
import { readSvg, SvgError } from "../core/scene/import/svg";
import { isLocked, shapeLock, toggleLock } from "../core/scene/lock";
import { newFeeder, newParticle } from "../core/scene/particles";
import { toPath } from "../core/scene/path";
import { nextSensorId, sceneSensors } from "../core/scene/sensors";
import { parseScene } from "../core/scene/serialize";
import { newShade } from "../core/scene/shades";
import {
  decodeShareFragment,
  type EmbedOptions,
  embedOptionsFromUrl,
  materialsFromUrl,
  shareUrl,
} from "../core/scene/share";
import {
  type Annotation,
  type SceneDocument,
  type SensorKind,
  type Shape,
  sceneDepth,
} from "../core/scene/types";
import type { RgbaImage, TraceResult } from "../core/trace/trace";
import { toUnit } from "../core/units/units";
import { APP_VERSION } from "../core/version";
import { type Lesson, lessonFromUrl, lessonStepIndex } from "../gallery/lessons";
import { drawAnnotations, drawClock } from "../render/annotation-draw";
import { colormapGradient, FIELD_COLORMAP_NAMES } from "../render/colormap";
import { drawParticles, exportParticleFrame } from "../render/particle-layer";
import { autoIsoStep, type ColorRange, legendModel, speedLegendModel, tempScale } from "../render/scale";
import { drawPrimitives, overlayPrimitives, type ViewOverlayModel } from "../render/view-draw";
import { reportPdf } from "../report/format/pdf-render";
import { parseReportSettings, REPORT_SETTINGS_KEY, serializeReportSettings } from "../report/options";
import {
  type AccuracyVerdict,
  accuracyVerdict,
  type BalanceSummary,
  minCellsAcrossBodies,
  summarizeBalance,
} from "../sim/balance";
import {
  CPU_GRID_OPTIONS,
  CPU_MAX_GRID,
  cpuGridAllowed,
  fitGridForCpu,
  type GridSize,
} from "../sim/cpu/limits";
import { sunNow } from "../sim/dynamics";
import { fieldCsv, fieldVtk } from "../sim/field-export";
import { FlowSceneError, sceneFluid } from "../sim/flow-scene";
import type { NavigatorLike } from "../sim/gpu/detect";
import { takeEarlyGpu, warmupDisabled } from "../sim/gpu/early";
import { createGpuContext, type GpuContext } from "../sim/gpu/gpu-context";
import { historyPositions } from "../sim/history/journal";
import { emptyHistoryInfo } from "../sim/history/ring";
import { accuracyOf, flowNumbers as flowNumbersOf } from "../sim/metrics";
import { type AccuracyMode, MODES } from "../sim/modes";
import { SingularProblemError } from "../sim/ref/implicit";
import type { RegimeResult } from "../sim/regime";
import { sensorCsv } from "../sim/sensors/csv";
import { SensorLog } from "../sim/sensors/log";
import { partsById } from "../sim/sensors/parts";
import type { SteadyResult } from "../sim/solver";
import { adapterHint } from "./adapter-hint";
import CaseBar from "./components/CaseBar.svelte";
import ChangesPanel from "./components/ChangesPanel.svelte";
import FieldView from "./components/FieldView.svelte";
import Icon from "./components/Icon.svelte";
import Inspector from "./components/Inspector.svelte";
import Legend from "./components/Legend.svelte";
import LessonBar from "./components/LessonBar.svelte";
import MaterialLegend from "./components/MaterialLegend.svelte";
import MaterialLibrary from "./components/MaterialLibrary.svelte";
import MeasurePanel from "./components/MeasurePanel.svelte";
import type { MenuEntry } from "./components/MenuButton.svelte";
import type { MeshSeries } from "./components/MeshSliceDialog.svelte";
import ScalePopover from "./components/ScalePopover.svelte";
import Select from "./components/Select.svelte";
import SensorGraph from "./components/SensorGraph.svelte";
import type { ExportKind } from "./components/ShareDialog.svelte";
import StatusBar from "./components/StatusBar.svelte";
import SteadyButton from "./components/SteadyButton.svelte";
import Switch from "./components/Switch.svelte";
import TimeControls, { type Timing } from "./components/TimeControls.svelte";
import ToolBar from "./components/ToolBar.svelte";
import TopBar from "./components/TopBar.svelte";
import UnitInput from "./components/UnitInput.svelte";
import ViewOptions from "./components/ViewOptions.svelte";
import type { CpuRuntime } from "./cpu-runtime";
import { desktopSmoke, systemGpus } from "./desktop";
import { DISPLAY_UNITS_STORAGE_KEY, type DisplayUnits, parseDisplayUnits } from "./display-units";
import { downloadBlob, downloadText } from "./download";
import {
  clipartAnnotation,
  graphAnnotation,
  imageAnnotation,
  readImageFile,
  traceTemplate,
} from "./editor/annotations";
import { type ChangeRow, changeRows } from "./editor/change-list";
import {
  EditorController,
  type EditorHost,
  isSensorTool,
  SENSOR_TOOLS,
  type Tool,
} from "./editor/controller";
import {
  EDITOR_SETTINGS_STORAGE_KEY,
  type EditorSettings,
  parseEditorSettings,
  serializeEditorSettings,
} from "./editor/editor-settings";
import { type EditorLayout, layoutFor } from "./editor/layout";
import type { MaterialTarget } from "./editor/materials";
import { autoSmooth } from "./editor/node-ops";
import { type OriginMode, originOverlay } from "./editor/origin-overlay";
import { hitShape, nextShapeId, type ShapeAction, type ShapeKind } from "./editor/shape-ops";
import { pathMagnetKey, pathModeKey, shortcutFor } from "./editor/shortcuts";
import { snapStep } from "./editor/units";
import { fitView, type View, zoomAt, zoomPercent } from "./editor/viewport";
import { fieldPng, fieldPngWithLegend } from "./field-image";
import { type GpuState, gpuMessage } from "./gpu-state";
import {
  defaultHistoryMiB,
  HISTORY_OPTIONS_MIB,
  HISTORY_STORAGE_KEY,
  type HistorySetting,
  historyBudgetBytes,
  parseHistorySetting,
} from "./history-settings";
import { videoPositions } from "./history-thumb";
import type { MessageKey } from "./i18n/de";
import { formatInteger, formatNumber, formatQuantity, formatScientific, formatSimTime } from "./i18n/format";
import { createTranslator, LOCALE_STORAGE_KEY, type Locale, parseLocale } from "./i18n/translate";
import { decodeImageSrc } from "./image-decode";
import { labelsNeedTemperature, labelTexts, shapeMeanTemperatures } from "./label-values";
import {
  DIALOG_NAMES,
  type DialogName,
  type LoadedDialogs,
  loadDialog,
  loadGallery,
  withGallery,
} from "./lazy-dialogs";
import { formatPercent, formatPower, formatSensorValue, type MeasureUnits } from "./measure/format";
import { seriesColor } from "./measure/graph";
import { loadMode, saveMode } from "./mode-setting";
import { MARK_FIRST_FIELD } from "./perf-marks";
import { warmUpPipelines } from "./pipeline-warmup";
import { type PwaHandle, registerPwa } from "./pwa";
import { reportFigure } from "./report-figures";
import { saveReportFile } from "./report-save";
import type { Runtime, ViewData } from "./runtime";
import { formatScaleInput, scaleDisplay } from "./scale-display";
import { openProjectFile, saveProjectFile, saveSceneFile, sceneFileName } from "./scene-file";
import { type LiveStats, type RuntimeStats, SimRuntime } from "./sim-runtime";
import {
  nextThemePreference,
  parseThemePreference,
  resolveTheme,
  THEME_STORAGE_KEY,
  type ThemePreference,
} from "./theme/theme";
import {
  convectionOff,
  parseSpeedSetting,
  parseTimeMode,
  type SpeedSetting,
  TIME_SETTINGS_STORAGE_KEY,
  type TimeMode,
} from "./time-control";
import { recordCanvas, recordFrames, videoExtension, videoMimeType } from "./video";
import { buildOverlayModel, energyLegendUnit, energyOf, pointerReadout } from "./view-overlay";
import {
  type ExtraView,
  isHumidityField,
  parseViewSettings,
  resolveVisual,
  serializeViewSettings,
  shownScale,
  VIEW_SETTINGS_STORAGE_KEY,
  type ViewSettings,
} from "./view-settings";

interface StorageLike {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
}

/** Manuelle Umschaltung (Tests, Vergleich): `?backend=cpu` erzwingt den CPU-Modus. */
function backendFromUrl(): "auto" | "cpu" {
  try {
    return new URLSearchParams(globalThis.location?.search ?? "").get("backend") === "cpu" ? "cpu" : "auto";
  } catch {
    return "auto";
  }
}

function defaultStorage(): StorageLike | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

let {
  nav = globalThis.navigator as NavigatorLike | undefined,
  storage = defaultStorage(),
  initialLocale = undefined,
  autoplay = true,
  /** feste Ansicht statt automatischer Breakpoints (Tests) */
  forceLayout = undefined,
  /** Testhaken: Zugriff auf die Laufzeit (z. B. künstlicher Bilanzfehler) */
  onRuntime = undefined,
  /** Testhaken: Zugriff auf die Laufzeit des CPU-Modus (Task_12) */
  onCpuRuntime = undefined,
  /** Rechenwerk: "auto" = WebGPU, sonst CPU-Modus; "cpu" erzwingt den CPU-Modus (Adresszusatz ?backend=cpu) */
  backend = backendFromUrl(),
  /** Testhaken: Kommando-API der App (Task_18) */
  onApi = undefined,
  /** Einbettung (Task_20, Adresszusätze ?embed=1&controls=…&sensors=…): nur Feld, ggf. Zeitsteuerung und Messwerte */
  embed = embedOptionsFromUrl(globalThis.location?.href ?? ""),
}: {
  nav?: NavigatorLike | undefined;
  storage?: StorageLike | null;
  initialLocale?: Locale | undefined;
  autoplay?: boolean;
  forceLayout?: EditorLayout | undefined;
  onRuntime?: ((rt: SimRuntime | null) => void) | undefined;
  onCpuRuntime?: ((rt: CpuRuntime | null) => void) | undefined;
  backend?: "auto" | "cpu";
  onApi?: ((api: HeatApi) => void) | undefined;
  embed?: EmbedOptions;
} = $props();
/** schlanke Ansicht für iframes (Task_20) */
const embedded = untrack(() => embed.embed);

const read = (k: string) => {
  try {
    return storage?.getItem(k) ?? null;
  } catch {
    return null;
  }
};
const write = (k: string, v: string) => {
  try {
    storage?.setItem(k, v);
  } catch {
    // Speicher nicht verfügbar: Einstellung gilt nur für diese Sitzung
  }
};

const darkQuery = globalThis.matchMedia?.("(prefers-color-scheme: dark)");
const coarseQuery = globalThis.matchMedia?.("(pointer: coarse)");
let systemDark = $state(darkQuery?.matches ?? true);
let coarse = $state(coarseQuery?.matches ?? false);
let themePref = $state<ThemePreference>(parseThemePreference(read(THEME_STORAGE_KEY)));
const theme = $derived(resolveTheme(themePref, systemDark));

let locale = $state<Locale>(
  untrack(() => initialLocale) ?? parseLocale(read(LOCALE_STORAGE_KEY) ?? globalThis.navigator?.language),
);
const t = $derived(createTranslator(locale));
/** Anzeigeeinheiten (°C/K, W/m oder W) – Einstellung, nicht Teil der Szene */
let units = $state<DisplayUnits>(parseDisplayUnits(read(DISPLAY_UNITS_STORAGE_KEY)));
function setUnits(u: DisplayUnits) {
  units = u;
  write(DISPLAY_UNITS_STORAGE_KEY, JSON.stringify(u));
}
/**
 * Ansichtseinstellungen der Feldvisualisierung (Task_10) – Einstellung, nicht Teil der Szene. Die frühere feste
 * Temperaturskala der Einstellung wird verworfen (Task_83: feste Skalen je Größe liegen in der Szene).
 */
let viewSettings = $state<ViewSettings>({
  ...parseViewSettings(read(VIEW_SETTINGS_STORAGE_KEY)),
  rangeMode: "auto",
});
// Einbettung (Task_25): `materials=0|1` gibt die Materialdarstellung vor (nicht gespeichert)
untrack(() => {
  const m = embed.embed ? materialsFromUrl(globalThis.location?.href ?? "") : null;
  if (m !== null) viewSettings = { ...viewSettings, materials: m };
});
function updateView(p: Partial<ViewSettings>) {
  viewSettings = { ...viewSettings, ...p };
  write(VIEW_SETTINGS_STORAGE_KEY, serializeViewSettings(viewSettings));
}
/** Genauigkeitsmodus Interaktiv/Genau (Task_11) – Einstellung, nicht Teil der Szene */
let mode = $state<AccuracyMode>(untrack(() => loadMode(storage)));
function applyMode(m: AccuracyMode) {
  mode = m;
  saveMode(storage, m);
  runtime?.setMode(m);
}
/** Bedienung läuft über die Kommando-API (Task_18) */
function setMode(m: AccuracyMode) {
  api.callSync("sim.setMode", { mode: m });
}
/** Zeitraffer und Zeit-Betriebsart (Task_15) – Einstellung, nicht Teil der Szene */
const timeStored = (() => {
  try {
    return JSON.parse(read(TIME_SETTINGS_STORAGE_KEY) ?? "{}") ?? {};
  } catch {
    return {};
  }
})();
let speed = $state<SpeedSetting>(parseSpeedSetting(timeStored.speed));
let timeMode = $state<TimeMode>(parseTimeMode(timeStored.timeMode));
function saveTime() {
  write(TIME_SETTINGS_STORAGE_KEY, JSON.stringify({ speed, timeMode }));
}
let optionsOpen = $state(false);
let optsAnchor = $state<HTMLElement | null>(null);
/** offener Materialbibliothek-Dialog und sein Ziel (Teil oder Hintergrund) */
let libraryTarget = $state<MaterialTarget | null>(null);

const GRID_OPTIONS = [256, 512, 1024, 2048] as const;
const STEP_OPTIONS = [1, 10, 100, 1000, 2000, 5000] as const;
/** Abstand des eingepassten Felds zum Rand des Viewports, px (--space-6). */
const FIT_MARGIN = 24;

// Dokumentmodell: Beispielszene aus JSON, Änderungen nur über Kommandos (Undo/Redo). Projekt mit Varianten
// (Task_50): `history` ist die Sitzung, die sich für die aktive Variante wie eine SceneHistory verhält; jede
// Variante hat ihre eigene Undo-Historie.
const history = new ProjectSession(projectFromScene(parseScene(exampleScene)));
let doc = $state.raw<SceneDocument>(history.doc);
let project = $state.raw<Project>(history.project);
/** Stand der Varianten beim letzten Speichern/Laden (Ungespeichert-Hinweis; reine Auswahl zählt nicht) */
let savedCases = $state.raw<Project["cases"]>(history.project.cases);
history.onProject((p) => {
  project = p;
});
/** Variantenleiste erst ab zwei Varianten (Task_50), nie in der Einbettung */
/** Task_55: Hilfsvariante eines laufenden Optimierers erscheint nicht in der Leiste */
const visibleCases = $derived(project.cases.filter((c) => c.origin?.kind !== SCRATCH_ORIGIN));
const hasCases = $derived(visibleCases.length > 1 && !embedded);
// Ergebnisse je Variante und Vergleich (Task_52)
const runSettings = $derived(runSettingsOf(project));
const caseStatus = $derived(
  Object.fromEntries(project.cases.map((c) => [c.id, resultStatus(c, runSettings)])),
);
const hasResults = $derived(project.cases.some((c) => c.result));
let compareOpen = $state(false);
let optimizeOpen = $state(false);
let optimize = $state.raw<OptimizeState | null>(null);
let caseRun = $state.raw<CaseRunState | null>(null);
const caseRunText = $derived.by(() => {
  const s = caseRun;
  if (!s?.running) return null;
  const name = project.cases.find((c) => c.id === s.current)?.name ?? "";
  return t("res.progress", { name, i: s.done.length + 1, n: s.ids.length });
});
/** Zwischenstand während einer Geste (ohne Historie); die Simulation rechnet live damit */
let preview = $state.raw<SceneDocument | null>(null);
const shown = $derived(preview ?? doc);
/** Bildvorlage (Task_76): das oberste als Vorlage gesperrte Bild der Szene, sonst null */
/** Kantenfang (Task_77): Szene enthält ein eigenes Bild (PNG/JPEG) → Schalter im Pfad-Werkzeug, Kürzel M */
const hasOwnImage = $derived(
  sceneAnnotations(shown).some((a) => a.kind === "image" && a.src.startsWith("data:image/")),
);
/** Kantenfang (Task_77): dekodierte Pixel je Bildquelle („pending“ während des Dekodierens, null bei Fehler) */
const magnetImages = new Map<string, RgbaImage | "pending" | null>();
function magnetPixels(src: string): RgbaImage | null {
  const hit = magnetImages.get(src);
  if (hit !== undefined) return hit === "pending" ? null : hit;
  if (!src.startsWith("data:image/")) {
    magnetImages.set(src, null);
    return null;
  }
  // höchstens vier Bilder im Speicher (die Vorbereitung arbeitet ohnehin auf 1024 px)
  if (magnetImages.size >= 4) magnetImages.delete(magnetImages.keys().next().value as string);
  magnetImages.set(src, "pending");
  decodeImageSrc(src, 1024).then(
    (img) => magnetImages.set(src, img),
    () => magnetImages.set(src, null),
  );
  return null;
}
const templateImage = $derived(
  sceneAnnotations(shown).findLast(
    (a): a is Annotation & { kind: "image" } => a.kind === "image" && a.locked === true,
  ) ?? null,
);
let canUndo = $state(false);
let canRedo = $state(false);
let fileError = $state<{ title: string; text: string } | null>(null);
let selectedId = $state<string | null>(null);
/** Mehrfachauswahl (Task_23): alle ausgewählten Formen, die primäre (selectedId) zuletzt */
let selection = $state<string[]>([]);
/** Hinweis zu Formoperationen (i18n-Schlüssel unter "notice.") */
let shapeNotice = $state<string | null>(null);
let shapeNoticeTimer: ReturnType<typeof setTimeout> | undefined;
let selectedSensorId = $state<string | null>(null);
/** ausgewähltes Feldobjekt (Task_34; schließt Form- und Sensorauswahl aus) */
let selectedAnnotationId = $state<string | null>(null);
let tab = $state<"object" | "scene">("scene");
history.subscribe((d, switched) => {
  doc = d;
  canUndo = history.canUndo;
  canRedo = history.canRedo;
  if (switched) onCaseSwitched(d);
  if (selectedId && !d.shapes.some((s) => s.id === selectedId)) selectedId = null;
  if (selection.some((id) => !d.shapes.some((s) => s.id === id)))
    selection = selection.filter((id) => d.shapes.some((s) => s.id === id));
  if (selectedSensorId && !sceneSensors(d).some((s) => s.id === selectedSensorId)) selectedSensorId = null;
  if (selectedAnnotationId && !sceneAnnotations(d).some((a) => a.id === selectedAnnotationId))
    selectedAnnotationId = null;
});

let gpu = $state<GpuState>({ kind: "pending" });
let lost = $state(false);
/**
 * CPU-Modus (Task_12): Grund (kein WebGPU, kein Adapter, Fehler, manuell) oder null = WebGPU. Der
 * Hinweis-Toast erklärt ihn; heruntergerechnete Szenen nennen altes und neues Gitter.
 */
let cpu = $state<{ reason: "unsupported" | "no-adapter" | "error" | "forced"; message: string } | null>(null);
let cpuToastOpen = $state(false);
let gridNotice = $state<{ from: GridSize; to: GridSize } | null>(null);
/** Fehler aus der Simulation (CPU-Worker), als Toast */
let simError = $state<string | null>(null);
let running = $state(untrack(() => autoplay));
let stepsPerFrame = $state(10);
// Statistik der Laufzeit: schwere Werte höchstens mit 15 Hz (roh, kein tiefer Proxy), Zeit, Schritte und Partikel je
// Bild über `live` (Task_67)
let stats = $state.raw<RuntimeStats>({
  stepCount: 0,
  simTime: 0,
  stepsPerSecond: Number.NaN,
  stepsPerFrame: 0,
  plan: null,
  energy: null,
  running: false,
  grid: null,
  heaters: [],
  realtimeFactor: Number.NaN,
  sceneUpdates: 0,
  editLatencyMs: Number.NaN,
  sensors: null,
  pointerT: null,
  sensorLagFrames: Number.NaN,
  logRevision: 0,
  field: null,
  mode: "interactive",
  solver: null,
  steady: null,
  framesPerSecond: Number.NaN,
  backend: "gpu",
  flow: null,
  timeMode: "transient",
  speed: "max",
  radiation: null,
  sun: null,
  thermostats: [],
  history: emptyHistoryInfo(),
  historyDiscarded: 0,
});
let live = $state.raw<LiveStats>({ simTime: 0, stepCount: 0, particles: null });
/** Schwere Statistik übernehmen; Zeit, Schritte und Partikel gehen mit (CPU-Modus: einziger Weg) */
function takeStats(s: RuntimeStats): void {
  stats = s;
  live = { simTime: s.simTime, stepCount: s.stepCount, particles: s.particles ?? null };
  // gespult (Verlauf): der Planer bleibt in der Gegenwart, bis weitergerechnet wird
  if (s.history.cursor === null) untrack(() => api.onFrame(s.simTime));
}
// Verlauf (Task_26): Speicherbudget als Browser-Einstellung, Vorgabe nach Gerät
let historySetting = $state<HistorySetting | null>(parseHistorySetting(read(HISTORY_STORAGE_KEY)));
const historyDevice = $derived({
  cpu: !!cpu,
  small: coarse || ((nav as { deviceMemory?: number } | undefined)?.deviceMemory ?? 8) <= 4,
});
const historyBudget = $derived(historyBudgetBytes(historySetting, historyDevice));
function setHistorySetting(v: string) {
  historySetting = v === "default" ? null : parseHistorySetting(v);
  write(HISTORY_STORAGE_KEY, historySetting === null ? "" : String(historySetting));
}
const historyOptions = $derived([
  { value: "default", label: t("history.budgetDefault", { n: defaultHistoryMiB(historyDevice) }) },
  ...HISTORY_OPTIONS_MIB.map((n) => ({ value: String(n), label: `${n} MiB` })),
  { value: "off", label: t("history.budgetOff") },
]);
/** Zeitpunkt des gewählten Verlaufseintrags (Graph-Cursor), null = Gegenwart */
const historyCursorTime = $derived.by(() => {
  const h = stats.history;
  if (h.cursor === null) return null;
  return h.entries.find((e) => e.id === h.cursor)?.time ?? null;
});
/** Hinweis „Zukunft verworfen“ (Task_26) */
let discardToast = $state<{ time: number } | null>(null);
let discardTimer: ReturnType<typeof setTimeout> | undefined;
function onHistoryRewind(time: number) {
  api.onTimeRewind(time);
  discardToast = { time };
  clearTimeout(discardTimer);
  discardTimer = setTimeout(() => (discardToast = null), 6000);
}
const historyControl = $derived({
  info: stats.history,
  onSeek: (entry: number, frame: number) => void runtime?.historySeek({ entry, frame }),
  onStep: (d: -1 | 1) => void runtime?.historyStep(d),
  onThumb: (entry: number) => runtime?.historyThumb(entry, 96) ?? Promise.resolve(null),
  colormap: viewSettings.colormap,
});
/**
 * Szenenstand (Task_43, Variante B): Spulen über eine Bearbeitung hinweg setzt den Editor auf die Szene des
 * Eintrags – ein Bearbeitungsschritt (Rückgängig stellt den neueren Stand wieder her)
 */
/** Video aus dem Verlauf läuft: Szenenstände nicht in den Editor übernehmen (keine Bearbeitungsschritte) */
let historyVideoBusy = false;
function onSceneState(d: SceneDocument) {
  if (d === history.doc || historyVideoBusy) return;
  try {
    history.execute({ type: "replaceScene", doc: d });
  } catch (e) {
    console.warn("Szenenstand nicht übernommen", e);
  }
}
let canvas = $state<HTMLCanvasElement | null>(null);
let overlayCanvas = $state<HTMLCanvasElement | null>(null);
let runtime = $state.raw<Runtime | null>(null);
let edRoot = $state<HTMLElement | null>(null);
let rootSize = $state({ w: 1440, h: 900 });
const layout = $derived<EditorLayout>(forceLayout ?? layoutFor(rootSize.w, rootSize.h, coarse));
const tablet = $derived(layout === "tablet-l" || layout === "tablet-p");

// Ansicht (Zoom/Schwenken); „eingepasst“ folgt Größenänderungen automatisch
let viewport = $state({ w: 0, h: 0 });
const fit = $derived(
  fitView(
    shown.domain,
    { width: viewport.w, height: viewport.h },
    FIT_MARGIN,
    layout === "tablet-p" ? "top" : "center",
  ),
);
let custom = $state.raw<View | null>(null);
const view = $derived(custom ?? fit);
let pointer = $state<[number, number] | null>(null);
/** Material unter dem Zeiger (Task_25): oberste Form, sonst Hintergrund */
const pointerMaterial = $derived.by(() => {
  if (!pointer) return "";
  const id = hitShape(shown, pointer);
  const key = (id && shown.shapes.find((s) => s.id === id)?.material) || shown.background.material;
  return shown.materials[key]?.name ?? "";
});
let bottomCollapsed = $state(false);
/** Tablet: offene Panels (Rail bzw. Dock) */
let panel = $state<"props" | "readings" | "view" | null>(null);
let sheetTab = $state<"object" | "readings" | "scene">("object");

const maxGrid = $derived(
  cpu
    ? CPU_MAX_GRID
    : gpu.kind === "ok"
      ? Math.floor(Math.sqrt(gpu.device.limits.maxStorageBufferBindingSize / 16))
      : 2048,
);
const gridOptions = $derived.by(() => {
  const base = cpu
    ? CPU_GRID_OPTIONS.filter((n) =>
        cpuGridAllowed({ nx: n, ny: Math.round((n * doc.domain.height) / doc.domain.width) }),
      )
    : (GRID_OPTIONS as readonly number[]).filter((n) => n <= maxGrid);
  return base.includes(doc.grid.nx) ? base : [...base, doc.grid.nx].sort((a, b) => a - b);
});

// im CPU-Modus ersetzt der Hinweis-Toast die Meldungskarte
const message = $derived(cpu ? null : gpuMessage(gpu, lost));
const ready = $derived((gpu.kind === "ok" && !lost) || cpu !== null);
/** Titel und Text des CPU-Hinweises je Grund */
const cpuNotice = $derived.by(() => {
  if (!cpu) return null;
  const keys =
    cpu.reason === "forced"
      ? (["cpu.forced.title", "cpu.forced.body"] as const)
      : (gpuMessage({ kind: cpu.reason, message: cpu.message } as GpuState, false) ?? [
          "gpu.unsupported.title",
          "gpu.unsupported.body",
        ]);
  const g = (x: GridSize) => `${formatInteger(x.nx, locale)} × ${formatInteger(x.ny, locale)}`;
  const parts = [
    t(keys[1], { message: cpu.message }),
    t("cpu.limit", { max: formatInteger(CPU_MAX_GRID, locale) }),
    gridNotice ? t("cpu.reduced", { from: g(gridNotice.from), to: g(gridNotice.to) }) : "",
  ];
  return { title: t(keys[0]), text: parts.filter(Boolean).join(" ") };
});
/** Szene für das Rechenwerk: im CPU-Modus auf `CPU_LOAD_GRID` heruntergerechnet (mit Hinweis). */
function fitForBackend(d: SceneDocument): SceneDocument {
  if (!cpu) return d;
  const g = fitGridForCpu(d.grid);
  if (!g) return d;
  gridNotice = { from: { nx: d.grid.nx, ny: d.grid.ny }, to: g };
  cpuToastOpen = true;
  return { ...d, grid: g };
}
// Feldvisualisierung: Bereich, Isothermen und Pfeilreferenz aus Einstellung + Feldstatistik
const colormapOptions = $derived(
  FIELD_COLORMAP_NAMES.map((c) => ({
    value: c,
    label: t(`view.cmap.${c}`),
    swatch: colormapGradient(c, "to right"),
  })),
);
/** zuletzt automatisch bestimmter Bereich (bleibt stehen, bis eine neue Statistik vorliegt) */
let lastAuto: ColorRange | null = null;
/** Strömung darstellbar (Task_13): Szene mit Strömung, GPU rechnet sie, kein Fehler */
const flowView = $derived(
  shown.flow && stats.flow && !stats.flow.unsupported && !stats.flow.error
    ? {
        maxSpeed: stats.flow.maxSpeed,
        maxVorticity: stats.flow.maxVorticity,
        marker: !!stats.flow.marker,
        ...(stats.flow.humidity ? { humidity: stats.flow.humidity } : {}),
      }
    : null,
);
/** Szene mit Luftfeuchte (Task_61): Felder rel. Feuchte, Wasserbeladung und Taupunkt anbieten */
const humidityScene = $derived(!!shown.flow?.humidity);
const HUMIDITY_BUTTONS = [
  { field: "humidity", key: "view.fieldHumidity" },
  { field: "mixingRatio", key: "view.fieldMixingRatio" },
  { field: "dewPoint", key: "view.fieldDewPoint" },
] as const;
/** Szene mit markierter Luftmasse (Task_60): Feld „Markierung“ anbieten */
const markerScene = $derived(!!shown.flow && shown.shapes.some((s) => s.marked));
const timing = $derived<Timing>({
  speed,
  timeMode,
  flowScene: !!shown.flow && !stats.flow?.unsupported,
  onSpeed: (s) => {
    api.callSync("sim.setSpeed", { speed: String(s) });
  },
  onTimeMode: (m) => {
    api.callSync("sim.setTimeMode", { mode: m });
  },
});
/** Grund, warum „Stationär lösen“ gesperrt ist (Strömung, Strahlung, Sonne, Thermostat) */
const steadyBlockedReason = $derived(
  stats.radiation
    ? t("steady.radiationDisabled")
    : stats.sun || stats.thermostats.length > 0
      ? t("steady.dynamicDisabled")
      : stats.flow?.coupled
        ? t("steady.flowDisabled")
        : null,
);
/** Thermostate für den Messbereich: Name der Wärmequelle statt ID */
const thermostatRows = $derived(
  stats.thermostats.map((th) => ({
    name: shown.shapes.find((s) => s.id === th.shape)?.name ?? th.shape,
    sensor: th.sensor,
    output: th.output,
  })),
);
const flowUnavailable = $derived(
  stats.flow?.unsupported
    ? t("flow.cpuUnsupported")
    : stats.flow?.error
      ? stats.flow.error
      : t("flow.waiting"),
);
/** Zusatzansichten (Task_33): Energiebereich und datenabhängige Overlays, alle 400 ms aus der Laufzeit */
let energyRng = $state.raw<{ min: number; max: number } | null>(null);
let viewDyn = $state.raw<Pick<ViewOverlayModel, "fluxLines" | "velocity" | "viewFactors" | "sunRays">>({
  fluxLines: null,
  velocity: null,
  viewFactors: null,
  sunRays: null,
});
const visual = $derived.by(() => {
  const v = resolveVisual(
    // Energie braucht ρc_p der GPU-Laufzeit; im CPU-Modus bleibt die Temperatur (Task_33)
    cpu && viewSettings.field === "energy" ? { ...viewSettings, field: "temperature" } : viewSettings,
    units.temperature,
    stats.field,
    lastAuto,
    shown.initialTemperature,
    flowView,
    energyRng,
    shown.colorScales ?? null,
  );
  return v;
});
const overlayModel = $derived.by((): ViewOverlayModel | null => {
  const x = visual.extras;
  if (!x.fluxLines && !x.velocityArrows && !x.rulers && !x.grid && !x.viewFactors && !x.sunRays) return null;
  return { domain: shown.domain, ...viewDyn, grid: x.grid ? snapStep(view.scale) : null, rulers: x.rulers };
});
/** Zusatzansichten, die gerade nicht gehen (Task_33), mit Grund */
const extrasBlocked = $derived.by(() => {
  const b: Partial<Record<ExtraView, string>> = {};
  if (cpu) {
    b.fluxLines = t("view.extra.cpu");
    b.viewFactors = t("view.extra.cpu");
    b.sunRays = t("view.extra.cpu");
  } else {
    if (visual.field === "speed" || visual.field === "vorticity") b.fluxLines = t("view.extra.heatField");
    if (!shown.radiation) b.viewFactors = t("view.extra.noRadiation");
    if (!shown.sun) b.sunRays = t("view.extra.noSun");
  }
  if (!flowView) b.velocityArrows = shown.flow ? flowUnavailable : t("view.extra.noFlow");
  return b;
});
/** stabiler Schlüssel: `visual` entsteht je Bild neu, der Abfrager startet nur bei geänderten Schaltern neu */
const extrasKey = $derived(JSON.stringify(visual.extras));
/** Feldleser (Task_33): solange der Zeiger über dem Feld ist, auch Energie, |u| und |q| abfragen */
const hovering = $derived(pointer !== null);
const flowOn = $derived(!!flowView);
let viewData = $state.raw<ViewData | null>(null);
const readout = $derived(
  pointer && viewData ? pointerReadout(viewData, pointer, shown.initialTemperature) : null,
);
const pointerExtra = $derived.by(() => {
  const r = readout;
  const out: { id: string; text: string }[] = [];
  if (!r) return out;
  if (r.energy !== null && Number.isFinite(r.energy)) {
    const u = energyLegendUnit(r.energy);
    out.push({
      id: "energy",
      text: `${t("view.pointerEnergy")} ${formatNumber(r.energy * u.factor, locale, 1)} ${u.unit}`,
    });
  }
  if (r.speed !== null && Number.isFinite(r.speed))
    out.push({
      id: "speed",
      text: `${t("view.pointerSpeed")} ${formatSensorValue("anemometer", r.speed, measureUnits, locale)}`,
    });
  if (r.flux !== null && Number.isFinite(r.flux)) {
    const k = r.flux >= 1e4;
    out.push({
      id: "flux",
      text: `${t("view.pointerFlux")} ${formatNumber(k ? r.flux / 1e3 : r.flux, locale, k ? 1 : 0)} ${k ? "kW/m²" : "W/m²"}`,
    });
  }
  return out;
});
$effect(() => {
  const rt = runtime;
  const x = JSON.parse(extrasKey) as typeof visual.extras;
  const hover = hovering;
  const wantFlux = (x.fluxLines || hover) && !cpu;
  const wantFlow = x.velocityArrows || (hover && flowOn);
  const needs = x.energy || x.fluxLines || x.velocityArrows || x.viewFactors || x.sunRays || hover;
  if (!rt || !needs) {
    viewDyn = { fluxLines: null, velocity: null, viewFactors: null, sunRays: null };
    viewData = null;
    if (!x.energy) energyRng = null;
    return;
  }
  let busy = false;
  let alive = true;
  const tick = async () => {
    if (busy) return;
    busy = true;
    try {
      const doc = untrack(() => shown);
      const scale = untrack(() => view.scale);
      const data =
        x.energy || x.fluxLines || x.velocityArrows || hover
          ? await rt.readViewData({ flux: wantFlux, flow: wantFlow })
          : null;
      if (!alive) return;
      viewData = data;
      const sun = x.sunRays
        ? sunNow(
            doc,
            untrack(() => live.simTime),
          )
        : null;
      const m = buildOverlayModel({
        domain: doc.domain,
        extras: x,
        data,
        rad: x.viewFactors || x.sunRays ? rt.radiationGeometry() : null,
        sunBeta: sun ? sun.beta : null,
        gridStep: null,
        pxPerM: scale,
      });
      viewDyn = {
        fluxLines: m.fluxLines,
        velocity: m.velocity,
        viewFactors: m.viewFactors,
        sunRays: m.sunRays,
      };
      if (x.energy && data) energyRng = energyOf(data, doc.initialTemperature)?.range ?? null;
    } catch {
      // Löser während des Lesens gewechselt (Szene geladen, Gitter geändert): nächster Takt liest neu
    } finally {
      busy = false;
    }
  };
  void tick();
  const id = setInterval(tick, 400);
  return () => {
    alive = false;
    clearInterval(id);
  };
});
$effect(() => {
  if (!shown.colorScales?.temperature) lastAuto = visual.range;
});
const isoAutoStep = $derived.by(() => {
  const f = tempScale(units.temperature).factor;
  return autoIsoStep(visual.range.min * f, visual.range.max * f) / f;
});
$effect(() => {
  const v = visual;
  runtime?.setVisual(v);
});
// Feste Farbskala je Größe (Task_83): in der Szene, Popover an der Legende
/** angezeigte Größe mit Bereich (SI) und ob er fest ist */
const scaleInfo = $derived(shownScale(visual, shown.colorScales));
let scaleOpen = $state(false);
let legendLock = $state<HTMLButtonElement | undefined>();
/** feste Grenzen der angezeigten Größe als Text mit Einheit (Legende) */
const fixedLimits = $derived.by(() => {
  if (!scaleInfo?.fixed) return null;
  const d = scaleDisplay(scaleInfo.field, units.temperature, scaleInfo.range);
  const f = (v: number) => `${formatScaleInput(d.toDisplay(v), locale)}\u00a0${d.unit}`;
  return { min: f(scaleInfo.range.min), max: f(scaleInfo.range.max) };
});
/** feste Skala der angezeigten Größe setzen (null = automatisch); ein Schritt der Historie */
function setScale(r: { min: number; max: number } | null) {
  if (!scaleInfo) return;
  api.callSync("view.set", { scales: { [scaleInfo.field]: r ?? "auto" } });
}
/** Kurzname der Größe wie im Legendentitel */
function legendQuantity(f: ScaledField): string {
  if (f === "temperature") return "T";
  if (f === "dewPoint") return t("legend.dewPoint");
  return t(`legend.${f}`);
}
function closeScale(focusBack = true) {
  scaleOpen = false;
  if (focusBack) legendLock?.focus();
}
function onWindowPointer(e: PointerEvent) {
  if (optionsOpen && optsAnchor && !optsAnchor.contains(e.target as Node)) optionsOpen = false;
  if (scaleOpen && !legendLock?.closest(".legend")?.contains(e.target as Node)) closeScale(false);
}
const selected = $derived(shown.shapes.find((s) => s.id === selectedId) ?? null);

// Editor-Gesten
let clipboard: Shape | null = null;
/** leerer Verlauf, solange keine Laufzeit besteht */
const emptyLog = new SensorLog(8);
let tool = $state<Tool>("select");
/** Wärmetropfer (Task_35): Radius 0 = 5 % der kürzeren Gebietsseite; Leistung W/m */
let brushSettings = $state({ radius: 0, power: 200 });
const brushRadius = () =>
  brushSettings.radius > 0
    ? brushSettings.radius
    : 0.05 * Math.min(history.doc.domain.width, history.doc.domain.height);
const KIND_NAME: Record<ShapeKind, "shape.rect" | "shape.ellipse" | "shape.polygon" | "shape.path"> = {
  rect: "shape.rect",
  ellipse: "shape.ellipse",
  polygon: "shape.polygon",
  path: "shape.path",
};
function defaultMaterial(d: SceneDocument): string {
  const sel = d.shapes.find((s) => s.id === selectedId);
  if (sel) return sel.material;
  const last = d.shapes[d.shapes.length - 1];
  if (last) return last.material;
  return Object.keys(d.materials).find((m) => m !== d.background.material) ?? d.background.material;
}
function execute(cmd: Command): boolean {
  const r = api.callSync("scene.apply", { command: cmd });
  if (!r.ok) console.warn("Kommando abgelehnt", r.error);
  return r.ok;
}
const host: EditorHost = {
  doc: () => history.doc,
  view: () => view,
  fitView: () => fit,
  setView: (v) => {
    custom = v;
  },
  preview: (d) => {
    preview = d;
  },
  commit: (cmd) => {
    execute(cmd);
  },
  selected: () => selectedId,
  select: (id) => {
    selectedId = id;
    selection = id ? [id] : [];
    if (id) {
      selectedSensorId = null;
      selectedAnnotationId = null;
    }
    tab = id || selectedSensorId || selectedAnnotationId ? "object" : "scene";
  },
  selection: () => selection,
  setSelection: (ids) => {
    selection = [...ids];
    selectedId = ids[ids.length - 1] ?? null;
    if (selectedId) {
      selectedSensorId = null;
      selectedAnnotationId = null;
    }
    tab = selectedId || selectedSensorId || selectedAnnotationId ? "object" : "scene";
  },
  notify: (key) => showShapeNotice(key),
  ghosts: () => originCommitted.ghosts,
  imagePixels: (src) => magnetPixels(src),
  selectedSensor: () => selectedSensorId,
  selectSensor: (id) => {
    selectedSensorId = id;
    if (id) {
      selectedId = null;
      selectedAnnotationId = null;
      tab = "object";
    } else if (!selectedId && !selectedAnnotationId) tab = "scene";
  },
  selectedAnnotation: () => selectedAnnotationId,
  selectAnnotation: (id) => {
    selectedAnnotationId = id;
    if (id) {
      selectedId = null;
      selection = [];
      selectedSensorId = null;
      tab = "object";
    } else if (!selectedId && !selectedSensorId) tab = "scene";
  },
  newText: () => t("annot.newText"),
  heatBrush: (b) =>
    runtime?.setBrush(
      b
        ? {
            x: b.at[0],
            y: b.at[1],
            radius: brushRadius(),
            power: b.cool ? -brushSettings.power : brushSettings.power,
          }
        : null,
    ),
  brushRadius: () => brushRadius(),
  newSensorName: (kind, id) => `${t(SENSOR_NAME[kind])} ${id.slice(1)}`,
  airMassName: () =>
    `${t("shape.airMass")} ${history.doc.shapes.filter((s) => isAirMass(history.doc, s)).length + 1}`,
  newShapeDefaults: (kind) => {
    const n = history.doc.shapes.filter((s) => s.geometry.kind === kind).length + 1;
    return { name: `${t(KIND_NAME[kind])} ${n}`, material: defaultMaterial(history.doc) };
  },
};
const SENSOR_NAME: Record<
  SensorKind,
  | "sensor.thermometer"
  | "sensor.heatFlux"
  | "sensor.areaMean"
  | "sensor.anemometer"
  | "sensor.volumeFlow"
  | "sensor.markerMean"
  | "sensor.hygrometer"
> = {
  thermometer: "sensor.thermometer",
  heatFlux: "sensor.heatFlux",
  areaMean: "sensor.areaMean",
  anemometer: "sensor.anemometer",
  volumeFlow: "sensor.volumeFlow",
  markerMean: "sensor.markerMean",
  hygrometer: "sensor.hygrometer",
};
// Kommando-API (Task_18): Oberfläche, Skriptkonsole und (Task_19) MCP nutzen dieselben Kommandos
/** Zeitgrenze des Planers (simulierte Zeit), an jede neue Laufzeit weitergegeben */
let timeLimit = Number.POSITIVE_INFINITY;
const apiHost: ApiHost = {
  doc: () => history.doc,
  decodeImage: (src) => decodeImageSrc(src),
  // Task_78: KI-Segmentierer (Worker + Modell ≈ 21 MB) erst beim ersten Gebrauch laden
  segmentImage: async (img, prompt) => (await import("./sam/client")).sharedSamClient().segment(img, prompt),
  execute: (cmd) => history.execute(cmd),
  undo: () => history.undo(),
  redo: () => history.redo(),
  load: (d) => {
    loadDoc(d);
    return history.doc;
  },
  session: () => history,
  loadProject: (p) => loadProject(p),
  setRunning: (on) => {
    running = on;
    runtime?.setRunning(on);
  },
  step: () => runtime?.stepOnce(),
  reset: () => runtime?.reset(),
  setMode: (m) => applyMode(m),
  mode: () => mode,
  setSpeed: (v) => {
    speed = v;
    saveTime();
  },
  speed: () => speed,
  setTimeMode: (m) => {
    timeMode = m;
    saveTime();
  },
  timeMode: () => timeMode,
  solveSteady: () => runSteady(),
  setTimeLimit: (t) => {
    timeLimit = t;
    runtime?.setTimeLimit(t);
  },
  // klonbarer Schnappschuss (kein reaktiver Proxy): Ergebnisse gehen an Worker bzw. MCP-Brücke
  stats: () => (runtime ? $state.snapshot(stats) : null),
  log: () => runtime?.log ?? null,
  csvUnits: () => ({ temperature: units.temperature, power: units.power }),
  locale: () => locale,
  gridLimit: () => (cpu ? CPU_MAX_GRID : null),
  setMaterialsVisible: (on) => updateView({ materials: on }),
  setBrush: (b) => runtime?.setBrush(b),
  materialsVisible: () => viewSettings.materials,
  viewSettings: () => ({ ...viewSettings }),
  setViewSettings: (p) => updateView(p),
  setTemperatureUnit: (u) => setUnits({ ...units, temperature: u }),
  historyInfo: () => $state.snapshot(stats.history) as RuntimeStats["history"],
  historySeek: async (target) => (await runtime?.historySeek(target)) ?? null,
  historyStep: async (d, big) => (await runtime?.historyStep(d, big)) ?? null,
  reportExtras: async () => {
    const rt = runtime;
    const snap = rt ? ($state.snapshot(stats) as ApiStats) : null;
    const f = rt ? await rt.readField() : null;
    const v = untrack(() => visual);
    const figures =
      f && snap
        ? [
            await reportFigure(
              f,
              { colormap: v.colormap, range: v.range, isoStepK: v.isotherms?.stepK ?? null },
              {
                time: snap.simTime,
                unit: units.temperature,
                locale,
                scaleName: v.colormap,
                materials:
                  v.materialLayer === "off" ? null : { doc: untrack(() => shown), mode: v.materialLayer },
              },
            ),
          ]
        : [];
    let share: string | null = null;
    try {
      share = await makeShareUrl(null);
    } catch {
      share = null; // Szene zu groß für einen Link: sie liegt dem Bericht ohnehin bei
    }
    const st = lastSteady;
    const steady = st && st.doc === history.doc && snap && st.time === snap.simTime ? st.result : null;
    return {
      figures,
      shareUrl: share,
      steady,
      adapter:
        gpu.kind === "ok"
          ? `${gpu.summary.vendor} ${gpu.summary.architecture} ${gpu.summary.description}`.trim()
          : null,
      stats: snap,
    };
  },
  reportPdf: (m) => reportPdf(m),
  download: (name, mime, bytes) => downloadBlob(name, new Blob([bytes as BlobPart], { type: mime })),
  // Task_52: Ergebnisse je Variante – Feld lesen, auf übernommene Szene und zurückgelesene Sensoren warten
  readField: async () => (await runtime?.readField()) ?? null,
  // Task_84: Strömung, Energie, Markierung, Feuchte als weitere Ergebnisfelder (GPU-Laufzeit)
  readResultFields: async () => (await runtime?.readResultFields?.()) ?? null,
  settle: async () => {
    const t0 = performance.now();
    const done = () => {
      const rt = runtime;
      if (!rt || !ready) return false;
      const s = untrack(() => stats);
      return rt.settled && !rt.steadyRunning && (!s.sensors || s.sensors.time === s.simTime);
    };
    while (!done() && performance.now() - t0 < 10000) await new Promise((r) => requestAnimationFrame(r));
    for (let i = 0; i < 2; i++) await new Promise((r) => requestAnimationFrame(r));
  },
  image: async (maxSize) => {
    const f = await runtime?.readField();
    const v = untrack(() => visual);
    return f ? fieldPng(f, { colormap: v.colormap, range: v.range }, maxSize) : null;
  },
  // Task_54: Änderungsliste des Vergleichsberichts = Zeilen von „Änderungen“ (Task_51) in der Berichtssprache
  describeChanges: (diff, base, target, language) =>
    changeRows(diff, {
      t: createTranslator(language),
      locale: language,
      units: untrack(() => units),
      base,
      target,
    }).map((r) => ({ name: r.name, status: r.status, details: r.details })),
};
const api = new HeatApi(apiHost);
untrack(() => onApi?.(api));
/** Skriptkonsole (Task_18): Sandbox im Web Worker, erst beim ersten Öffnen erzeugt */
let consoleOpen = $state(false);
let scripts: ScriptHost | null = null;
const scriptHost = () => {
  scripts ??= new ScriptHost(api, workerConnector);
  return scripts;
};
onMount(() => () => scripts?.stop());
/** KI-Verbindung (MCP, Task_19): verbindet nur nach Zustimmung im Dialog */
const MCP_PORT_KEY = "heat2d.mcp.port";
let mcpOpen = $state(false);
let mcpStatus = $state<LinkStatus>("disconnected");
let mcpError = $state("");
let mcpCalls = $state(0);
let mcpPort = $state(Number(read(MCP_PORT_KEY)) || MCP_DEFAULT_PORT);
let mcpLink: McpLink | null = null;
function mcpConnect(port: number, token?: string) {
  mcpLink?.close();
  mcpPort = port;
  write(MCP_PORT_KEY, String(port));
  const link = new McpLink(api, `ws://127.0.0.1:${port}`, undefined, { token, appVersion: APP_VERSION });
  link.onStatus = (s) => {
    mcpStatus = s;
    mcpError = link.error;
    mcpCalls = link.calls;
  };
  link.onCall = () => {
    mcpCalls = link.calls;
  };
  mcpLink = link;
  link.connect().catch(() => {
    // Task_81: Kopplung über den Link fehlgeschlagen → Hinweis (abgelaufen, Server weg, Browser-Abfrage abgelehnt)
    if (token && mcpLink === link) mcpPairError = link.error;
  });
}
/** Kopplung ohne Installation (Task_81): Link `#mcp=<port>:<token>` → Zustimmung, dann verbinden */
let mcpPair = $state<Pairing | null>(null);
let mcpPairError = $state("");
function mcpPairAnswer(answer: "allow" | "always" | "deny") {
  const p = mcpPair;
  mcpPair = null;
  if (!p || answer === "deny") return;
  if (answer === "always") write(MCP_TRUST_KEY, addTrusted(read(MCP_TRUST_KEY), p.port));
  mcpPairError = "";
  mcpConnect(p.port, p.token);
}
onMount(() => {
  const loc = globalThis.location;
  const p = loc && !embedded ? parsePairing(loc.hash) : null;
  if (!p) return;
  // Token nicht im Verlauf lassen; andere Fragment-Teile (Teilen-Link) bleiben
  globalThis.history?.replaceState(
    globalThis.history.state,
    "",
    `${loc.pathname}${loc.search}${stripPairing(loc.hash)}`,
  );
  if (isTrusted(read(MCP_TRUST_KEY), p.port)) mcpConnect(p.port, p.token);
  else mcpPair = p;
});
function mcpDisconnect() {
  mcpLink?.close();
  mcpLink = null;
}
onMount(() => () => mcpLink?.close());
/** PWA (Task_22): neue Version verfügbar */
let pwaUpdate = $state<PwaHandle | null>(null);
onMount(() => {
  if (!embedded) void registerPwa((h) => (pwaUpdate = h));
  // Desktop-Rauchtest (Tauri, `--smoke=<datei>`)
  void desktopSmoke(api, () => ({
    device: gpu.kind === "ok" ? gpu.device : null,
    adapter:
      gpu.kind === "ok"
        ? `${gpu.summary.vendor} ${gpu.summary.architecture} ${gpu.summary.description}`.trim()
        : null,
  }));
});
// Desktop (Task_68): Hinweis, wenn auf einem Zwei-GPU-System die integrierte GPU aktiv ist
let integratedHint = $state<{ discrete: string } | null>(null);
let integratedChecked = false;
$effect(() => {
  const g = gpu;
  if (g.kind !== "ok" || integratedChecked) return;
  integratedChecked = true;
  void systemGpus().then((list) => (integratedHint = adapterHint(g.summary, list)));
});
/** Galerie und Validierung (Task_21) */
let galleryOpen = $state(false);
// Dialoge als eigene Chunks (Task_68): geladen beim ersten Öffnen, nach dem ersten Feldbild im Leerlauf vorgeladen
let dialogs = $state<Partial<LoadedDialogs>>({});
function needDialog(name: DialogName): void {
  if (untrack(() => dialogs[name])) return;
  void loadDialog(name).then(
    (c) => (dialogs = { ...dialogs, [name]: c }),
    () => {
      // offline ohne Cache o. Ä.: beim nächsten Öffnen erneut versuchen
    },
  );
}
$effect(() => {
  if (galleryOpen) {
    needDialog("GalleryDialog");
    void loadGallery().catch(() => {});
  }
  if (outlineImport) needDialog("OutlineImportDialog");
  if (meshSlice) needDialog("MeshSliceDialog");
  if (tracing) needDialog("TraceDialog");
  if (optimizeOpen) needDialog("OptimizeDialog");
  if (compareOpen) needDialog("CompareDialog");
  if (xformOpen) needDialog("TransformAllDialog");
  if (shareOpen) needDialog("ShareDialog");
  if (reportOpen) needDialog("ReportDialog");
  if (mcpOpen) needDialog("McpDialog");
  if (consoleOpen) needDialog("ScriptConsole");
});
/** Bericht (Task_29): Einstellung und Logo im Browser, nicht in der Szene */
let reportOpen = $state(false);
/** Task_54: Bericht im Modus „Vergleich“ öffnen (aus der Vergleichsansicht) mit dieser Zielgröße */
let reportCompare = $state<{ target: { key: string; direction: "min" | "max" } | null } | null>(null);
const REPORT_LOGO_KEY = "heat2d.report.logo";
let reportSettings = $state(parseReportSettings(read(REPORT_SETTINGS_KEY)));
let reportLogo = $state<{ png: Uint8Array; width: number; height: number } | null>(null);
try {
  const l = JSON.parse(read(REPORT_LOGO_KEY) ?? "null") as {
    data: string;
    width: number;
    height: number;
  } | null;
  if (l)
    reportLogo = {
      png: Uint8Array.from(atob(l.data), (c) => c.charCodeAt(0)),
      width: l.width,
      height: l.height,
    };
} catch {
  reportLogo = null;
}
function setReportLogo(l: typeof reportLogo) {
  reportLogo = l;
  if (!l) write(REPORT_LOGO_KEY, "null");
  else {
    let b = "";
    for (let i = 0; i < l.png.length; i += 0x8000) b += String.fromCharCode(...l.png.subarray(i, i + 0x8000));
    write(REPORT_LOGO_KEY, JSON.stringify({ data: btoa(b), width: l.width, height: l.height }));
  }
}
/** Teilen und Exportieren (Task_20) */
let shareOpen = $state(false);
async function makeShareUrl(e: { controls: boolean; sensors: boolean } | null): Promise<string> {
  const base = globalThis.location?.href ?? "http://localhost/";
  return shareUrl(history.doc, base, e ? { embed: true, ...e } : { embed: false });
}
function tokenColor(name: string, fallback: string): string {
  const el = edRoot;
  return (el ? getComputedStyle(el).getPropertyValue(name).trim() : "") || fallback;
}
/** Zusatzansichten in ein Bild der Größe w × h (Feld ab Zeile oy) zeichnen: PNG und Video (Task_33) */
function drawExtras(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  om: ViewOverlayModel,
  w: number,
  h: number,
  oy: number,
): void {
  const s = w / om.domain.width;
  const prims = overlayPrimitives(om, ([x, y]) => [x * s, oy + h - y * s], s, locale === "de" ? "," : ".");
  drawPrimitives(ctx, prims, {
    ink: tokenColor("--overlay-ink", "#fff"),
    halo: tokenColor("--overlay-halo", "#000"),
    font: `12px ${tokenColor("--font-ui", "sans-serif")}`,
  });
}
// Feldobjekte im Export (Task_34): eigene Bilder vorab laden, Zeichnung unter/über den Zusatzansichten, Uhr
const exportImages = new Map<string, HTMLImageElement>();
$effect(() => {
  for (const a of sceneAnnotations(shown))
    if (a.kind === "image" && a.src.startsWith("data:") && !exportImages.has(a.src)) {
      const img = new Image();
      img.src = a.src;
      exportImages.set(a.src, img);
    }
});
function drawFieldObjects(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  w: number,
  h: number,
  oy: number,
  om: ViewOverlayModel | null,
): void {
  const d = untrack(() => shown);
  const ready = new Map([...exportImages].filter(([, img]) => img.complete && img.naturalWidth > 0));
  const style = {
    ink: tokenColor("--overlay-ink", "#fff"),
    halo: tokenColor("--overlay-halo", "#000"),
    family: tokenColor("--font-ui", "sans-serif"),
  };
  const base = {
    scale: w / d.domain.width,
    oy,
    fh: h,
    labelText: untrack(() => labelText),
    images: ready,
    style,
  };
  drawAnnotations(ctx, d, { ...base, layer: "back" });
  if (om) drawExtras(ctx, om, w, h, oy);
  // Partikel wie im Feld (Task_67): Lage der laufenden Simulation, sonst Anfangslage des Dokuments
  drawParticles(
    ctx,
    untrack(() => live.particles),
    d,
    exportParticleFrame(d.domain, w, h, oy),
    style,
    {
      width: w,
      height: oy + h,
    },
  );
  drawAnnotations(ctx, d, { ...base, layer: "front" });
  drawClock(
    ctx,
    `t = ${formatSimTime(
      untrack(() => live.simTime),
      locale,
    )}`,
    oy,
    style,
  );
}
/** Anzeige an Zeitpunkt `time` angekommen (Statistik nachgeführt) und gezeichnet */
async function untilShown(time: number): Promise<void> {
  const t0 = performance.now();
  while (untrack(() => live.simTime) !== time && performance.now() - t0 < 3000)
    await new Promise((r) => requestAnimationFrame(r));
  for (let i = 0; i < 2; i++) await new Promise((r) => requestAnimationFrame(r));
}
/** Video aus dem Verlaufspuffer (Task_43): Positionen nacheinander einsetzen und je ein Bild aufnehmen */
async function exportHistoryVideo(base: string): Promise<void> {
  const rt = runtime;
  if (!canvas || !rt) throw new Error(t("share.noField"));
  if (running) {
    running = false;
    await new Promise((r) => setTimeout(r, 100));
  }
  const all = historyPositions(untrack(() => stats.history.entries));
  const list = videoPositions(all, 600);
  if (list.length < 2) throw new Error(t("share.historyVideoEmpty"));
  historyVideoBusy = true;
  try {
    const blob = await recordFrames(
      canvas,
      list.length,
      async (i) => {
        const p = list[i];
        if (!p) return;
        await rt.historySeek({ entry: p.entry, frame: p.frame });
        await untilShown(p.time);
      },
      30,
      1024,
      () => {
        const m = untrack(() => visual.materialLayer);
        return m === "off" ? null : { doc: untrack(() => shown), mode: m };
      },
      () => {
        const om = untrack(() => overlayModel);
        return (ctx, w, h) => drawFieldObjects(ctx, w, h, 0, om);
      },
    );
    downloadBlob(`${base}-verlauf.${videoExtension(blob.type)}`, blob);
  } finally {
    historyVideoBusy = false;
    // zurück in die Gegenwart (letzte Position, deren Szenenstand der Editor zeigt)
    const last = all.at(-1);
    if (last) await rt.historySeek({ entry: last.entry, frame: last.frame });
  }
}
async function exportFile(kind: ExportKind, seconds: number): Promise<void> {
  const base = sceneFileName(shown).replace(/\.heat2d\.json$/, "");
  if (kind === "sensors") {
    exportCsv();
    return;
  }
  if (kind === "historyVideo") {
    await exportHistoryVideo(base);
    return;
  }
  if (kind === "video") {
    if (!canvas) throw new Error(t("share.noField"));
    // Materialebene wie in der Anzeige (Task_25), je Einzelbild mit dem aktuellen Dokument
    const blob = await recordCanvas(
      canvas,
      seconds,
      30,
      1024,
      () => {
        const m = untrack(() => visual.materialLayer);
        return m === "off" ? null : { doc: untrack(() => shown), mode: m };
      },
      // Zusatzansichten (Task_33), Feldobjekte und Uhr (Task_34) je Einzelbild in Videogröße
      () => {
        const om = untrack(() => overlayModel);
        return (ctx, w, h) => drawFieldObjects(ctx, w, h, 0, om);
      },
    );
    downloadBlob(`${base}.${videoExtension(blob.type)}`, blob);
    return;
  }
  const f = await runtime?.readField();
  if (!f) throw new Error(t("share.noField"));
  if (kind === "png") {
    const v = untrack(() => visual);
    const om = untrack(() => overlayModel);
    // Energiedichte (Task_33): Feld = e (J/m³) bei T_ref 0, Skala in kJ/m³ bzw. MJ/m³
    const vd = v.field === "energy" ? await runtime?.readViewData({ flux: false, flow: false }) : null;
    const en = vd ? energyOf(vd, untrack(() => shown).initialTemperature) : null;
    const eu = en ? energyLegendUnit(Math.max(Math.abs(v.speedRange.min), Math.abs(v.speedRange.max))) : null;
    const legend =
      en && eu
        ? {
            unit: units.temperature,
            ticks: speedLegendModel(
              { min: v.speedRange.min * eu.factor, max: v.speedRange.max * eu.factor },
              locale,
            ).ticks,
            isoMarks: [],
            isoLabel: null,
          }
        : legendModel({
            range: v.range,
            unit: units.temperature,
            locale,
            isoStep: v.isotherms?.stepK ?? null,
          });
    const r = await fieldPngWithLegend(
      en ? { nx: f.nx, ny: f.ny, tRef: 0, theta: en.e } : f,
      { colormap: v.colormap, range: en ? v.speedRange : v.range },
      legend,
      {
        background: tokenColor("--bg-canvas", "#111"),
        text: tokenColor("--text-primary", "#eee"),
        muted: tokenColor("--text-muted", "#999"),
        font: `12px ${tokenColor("--font-ui", "sans-serif")}`,
      },
      1024,
      v.materialLayer === "off" ? null : { doc: untrack(() => shown), mode: v.materialLayer },
      {
        ...(en && eu ? { title: `${t("legend.energy")} ${eu.unit}` } : {}),
        draw: (ctx, fw, fh, oy) => drawFieldObjects(ctx, fw, fh, oy, om),
      },
    );
    downloadBlob(`${base}.png`, r.blob);
    return;
  }
  const data = { ...f, domain: shown.domain };
  if (kind === "fieldCsv") downloadText(`${base}-feld.csv`, fieldCsv(data, units.temperature), "text/csv");
  else downloadText(`${base}-feld.vtk`, fieldVtk(data, shown.name), "text/plain");
}
// Lektion (Task_42): Folge von Galerieszenen mit Text; Start auch über ?lesson=<id>&step=<n>
let lesson = $state<{ lesson: Lesson; step: number } | null>(null);
function openLessonStep(l: Lesson, step: number) {
  // Galeriebeispiele sind ein eigener Chunk (Task_68): sofort, wenn geladen, sonst nach dem Laden
  withGallery(({ GALLERY }) => {
    const i = lessonStepIndex(l, step, 0);
    const s = l.steps[i];
    const g = s ? GALLERY.find((x) => x.id === s.example) : undefined;
    if (!s || !g) return;
    lesson = { lesson: l, step: i };
    loadProject(projectFromScene(parseScene(g.file)));
    if (s.view) updateView(s.view);
  });
}
onMount(() => {
  const l = lessonFromUrl(globalThis.location?.href ?? "");
  if (l) openLessonStep(l.lesson, l.step);
});
// Dialoge und Galerie im Leerlauf nach dem ersten Feldbild vorladen (Task_68; ohne GPU spätestens nach 5 s)
onMount(() => {
  let done = false;
  const preload = () => {
    if (done) return;
    done = true;
    const idle = (globalThis as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number })
      .requestIdleCallback;
    const run = () => {
      for (const n of DIALOG_NAMES) needDialog(n);
      void loadGallery().catch(() => {});
      void import("../api/report-compare").catch(() => {});
    };
    if (idle) idle(run, { timeout: 2000 });
    else setTimeout(run, 0);
  };
  const timer = setTimeout(preload, 5000);
  let obs: PerformanceObserver | null = null;
  try {
    if (performance.getEntriesByName(MARK_FIRST_FIELD, "mark").length > 0) preload();
    else {
      obs = new PerformanceObserver((list) => {
        if (list.getEntriesByName(MARK_FIRST_FIELD).length > 0) preload();
      });
      obs.observe({ type: "mark" });
    }
  } catch {
    // ohne PerformanceObserver: Zeitgeber genügt
  }
  return () => {
    clearTimeout(timer);
    obs?.disconnect();
  };
});
// „Alles verschieben/skalieren“ (Task_42)
let xformOpen = $state(false);
// Start aus einem geteilten Link: #s=…
onMount(() => {
  const hash = globalThis.location?.hash ?? "";
  if (!/(^#|&)s=/.test(hash)) return;
  decodeShareFragment(hash).then(
    (d) => loadProject(projectFromScene(d)),
    (e: Error) => {
      fileError = { title: t("share.openError"), text: e.message };
    },
  );
});
const controller = new EditorController(host);
// Einbettung: Feld nur verschieben/zoomen, nicht bearbeiten
if (embedded) controller.setTool("hand");
/** Editoreinstellungen (Task_49: Objektfang) – Browser-Einstellung, nicht Teil der Szene */
let editorSettings = $state<EditorSettings>(parseEditorSettings(read(EDITOR_SETTINGS_STORAGE_KEY)));
controller.objectSnap = untrack(() => editorSettings.objectSnap);
function updateEditor(p: Partial<EditorSettings>) {
  editorSettings = { ...editorSettings, ...p };
  controller.objectSnap = editorSettings.objectSnap;
  write(EDITOR_SETTINGS_STORAGE_KEY, serializeEditorSettings(editorSettings));
}

// Ursprungsvariante (Task_51): Überlagerung, Änderungsliste, Zurücksetzen. Nur Darstellung – die Szene geht
// unverändert an die Laufzeit und nicht in Exporte.
/** gewählte Vergleichsvariante (null = Ursprung der aktiven Variante); gilt nur in dieser Sitzung */
let compareTo = $state<string | null>(null);
let changesOpen = $state(false);
const originState = $derived({
  on: editorSettings.origin && hasCases,
  mode: editorSettings.originMode,
  compareTo,
});
/** für den Objektfang: Stand des festgeschriebenen Dokuments (stabil während einer Geste) */
const originCommitted = $derived(originOverlay(project, doc, originState));
/** für Feld und Liste: mit der Vorschau einer laufenden Geste */
const origin = $derived(preview ? originOverlay(project, preview, originState) : originCommitted);
const changeList = $derived<ChangeRow[]>(
  origin.diff && origin.base
    ? changeRows(origin.diff, { t, locale, units, base: origin.base.scene, target: shown })
    : [],
);
const compareOptions = $derived([
  {
    value: "",
    label: (() => {
      const from = project.cases.find((c) => c.id === project.active)?.basedOn;
      const name = project.cases.find((c) => c.id === from)?.name;
      return name ? t("case.compareOrigin", { name }) : t("case.compareNone");
    })(),
  },
  ...project.cases.filter((c) => c.id !== project.active).map((c) => ({ value: c.id, label: c.name })),
]);
function setOrigin(on: boolean) {
  updateEditor({ origin: on });
}
function setOriginMode(m: OriginMode) {
  updateEditor({ originMode: m, origin: true });
}
/**
 * Körper auf die Vergleichsvariante zurücksetzen bzw. aus ihr wiederherstellen (ein Undo-Schritt, über die API).
 * Gesperrte Körper bleiben (Hinweis), `all`: auch Material, Rolle und übrige Eigenschaften.
 */
function revertToOrigin(ids: readonly string[], all: boolean) {
  const base = originCommitted.base;
  if (!base) {
    showShapeNotice("origin.noBase");
    return;
  }
  const scope = all ? "all" : "geometry";
  const plan = revertShapes(base.scene, history.doc, ids, { scope });
  if (plan.locked.length > 0) showShapeNotice("lock.locked");
  const todo = ids.filter((id) => !plan.locked.includes(id));
  if (plan.reverted.length + plan.restored.length === 0) {
    if (plan.locked.length === 0) showShapeNotice("origin.none");
    return;
  }
  const r = api.callSync("case.revert", { ids: todo, scope, from: base.id });
  if (!r.ok) fileError = { title: t("case.changes"), text: r.error.message };
}
function pickChange(r: ChangeRow) {
  if (r.group === "shape" && history.doc.shapes.some((x) => x.id === r.id)) host.select(r.id);
  else if (r.group === "sensor" && (history.doc.sensors ?? []).some((x) => x.id === r.id))
    host.selectSensor?.(r.id);
  else if (r.group === "shape" && r.status === "removed" && !editorSettings.origin) setOrigin(true);
}
/** zuletzt gewählter Sensortyp (Werkzeugknopf, Kürzel S) */
let sensorKind = $state<SensorKind>("thermometer");
/** Modus des nächsten Abschnitts des Pfad-Werkzeugs (Task_72) */
let segMode = $state<"line" | "spline" | "arc">("line");
/** Bogen-Modus tangential (Task_73) */
let arcTangent = $state(false);
/** Kantenfang des Pfad-Werkzeugs (Task_77) */
let magnetOn = $state(false);
/** Entwurf nach dem Schließen mit Kantenfang (Task_82): Anker verschiebbar bis Übernehmen/Verwerfen */
let anchorDraft = $state(false);
// Kantenfang (Task_77): Bilder der Szene vorab dekodieren, sobald er im Pfad-Werkzeug an ist
$effect(() => {
  if (!magnetOn || (tool !== "polygon" && tool !== "spline")) return;
  for (const a of sceneAnnotations(shown)) if (a.kind === "image") magnetPixels(a.src);
});
/** Wand des Pfad-Werkzeugs (Task_75): Einstellungen und ob „Als Wand beenden“ möglich ist (≥ 2 Punkte) */
let wallSet = $state(controller.wallSettings());
let wallReady = $state(false);
/** Maßstab über Bezugsmaß (Task_76): laufender Modus (Bild, Bezugspunkte in m) und eingegebene Länge (m) */
let imageScale = $state<{ id: string; points: readonly (readonly [number, number])[] } | null>(null);
let scaleLength = $state(1);
controller.subscribe(() => {
  const was = tool;
  const sc = controller.imageScale;
  if (sc && sc.points.length === 2 && imageScale?.points.length !== 2) {
    const [a, b] = sc.points as [readonly [number, number], readonly [number, number]];
    scaleLength = Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  imageScale = sc;
  tool = controller.tool;
  segMode = controller.segmentMode;
  arcTangent = controller.arcTangential;
  magnetOn = controller.magnet;
  anchorDraft = controller.anchorDraft;
  wallSet = controller.wallSettings();
  wallReady = controller.wallReady;
  if (isSensorTool(tool)) sensorKind = tool;
  // Werkzeug „Wärme“ (Task_35): Einstellungen im Objekt-Tab zeigen
  if (tool === "heat" && was !== "heat") tab = "object";
});
function setTool(next: Tool) {
  controller.setTool(next);
}
/** Kürzel S: Sensor-Werkzeug; erneut S wechselt den Typ. */
function sensorShortcut() {
  if (isSensorTool(tool)) {
    const i = SENSOR_TOOLS.indexOf(tool);
    setTool(SENSOR_TOOLS[(i + 1) % SENSOR_TOOLS.length] as SensorKind);
  } else setTool(sensorKind);
}

$effect(() => {
  document.documentElement.dataset.theme = theme;
});
$effect(() => {
  document.documentElement.lang = locale;
});
$effect(() => {
  const el = edRoot;
  if (!el) return;
  const ro = new ResizeObserver(() => {
    rootSize = { w: el.clientWidth, h: el.clientHeight };
  });
  ro.observe(el);
  rootSize = { w: el.clientWidth, h: el.clientHeight };
  return () => ro.disconnect();
});

onMount(() => {
  const onScheme = (e: MediaQueryListEvent) => {
    systemDark = e.matches;
  };
  const onCoarse = (e: MediaQueryListEvent) => {
    coarse = e.matches;
  };
  darkQuery?.addEventListener("change", onScheme);
  coarseQuery?.addEventListener("change", onCoarse);
  let ctx: GpuContext | null = null;
  let disposed = false;
  /** CPU-Modus einschalten; die aktuelle Szene wird bei Bedarf heruntergerechnet. */
  const useCpu = (reason: "unsupported" | "no-adapter" | "error" | "forced", message = "") => {
    cpu = { reason, message };
    cpuToastOpen = true;
    // alle Varianten herunterrechnen (Task_50), sonst käme eine zu große Szene beim Wechsel in den CPU-Rechenkern
    const p = history.project;
    const cases = p.cases.map((c) => ({ ...c, scene: fitForBackend(c.scene) }));
    if (cases.some((c, i) => c.scene !== p.cases[i]?.scene)) {
      history.loadProject({ ...p, cases });
      savedCases = history.project.cases;
    }
  };
  if (untrack(() => backend) === "cpu") {
    useCpu("forced");
    return () => {
      disposed = true;
      darkQuery?.removeEventListener("change", onScheme);
      coarseQuery?.removeEventListener("change", onCoarse);
    };
  }
  // Pipelines vorbauen (Task_68): Startsatz abwarten, Leerlaufsatz im Hintergrund – auch nach Geräteverlust
  const prepare = (d: GPUDevice) => warmUpPipelines(d, nav?.gpu?.getPreferredCanvasFormat() ?? "bgra8unorm");
  // früher GPU-Start (src/gpu-early.ts) nur mit dem echten Navigator (Tests übergeben eigene)
  const early = nav === globalThis.navigator ? takeEarlyGpu() : null;
  // Messschalter ?warmup=off: synchroner Weg wie vor Task_68 (Vergleichsmessung)
  const opts = warmupDisabled(globalThis.location?.search ?? "") ? {} : { prepare, early };
  createGpuContext(nav, opts).then((r) => {
    if (disposed) {
      if (r.kind === "ok") r.dispose();
      return;
    }
    if (r.kind === "ok") {
      ctx = r;
      r.onLost(() => {
        lost = true;
      });
      r.onRestored(() => {
        lost = false;
      });
    } else {
      // kein nutzbares WebGPU: CPU-Modus statt Meldungskarte (Task_12)
      useCpu(r.kind, r.kind === "error" ? r.message : "");
    }
    gpu = r;
  });
  return () => {
    disposed = true;
    darkQuery?.removeEventListener("change", onScheme);
    coarseQuery?.removeEventListener("change", onCoarse);
    ctx?.dispose();
  };
});

// Laufzeit starten, sobald GPU und Canvas bereit sind
$effect(() => {
  const g = gpu;
  const cv = canvas;
  if (g.kind !== "ok" || !cv || !nav?.gpu) return;
  const format = nav.gpu.getPreferredCanvasFormat();
  const oc = overlayCanvas;
  const opts = untrack(() => ({
    scene: shown,
    stepsPerFrame,
    running,
    overlayCanvas: oc,
    visual,
    mode,
    historyBudget,
  }));
  const rt = new SimRuntime(g, cv, format, opts, takeStats);
  // leichte Werte je Bild (Task_67)
  rt.onLive = (l) => {
    live = l;
    if (untrack(() => stats.history.cursor) === null) untrack(() => api.onFrame(l.simTime));
  };
  rt.onHistoryRewind = onHistoryRewind;
  rt.onSceneState = onSceneState;
  rt.setTimeLimit(timeLimit);
  runtime = rt;
  untrack(() => onRuntime?.(rt));
  return () => {
    rt.destroy();
    if (runtime === rt) runtime = null;
    untrack(() => onRuntime?.(null));
  };
});
$effect(() => {
  const p = pointer;
  runtime?.setPointer(p);
});
// Lage des Overlay-Canvas (Viewport) und des Felds darin, CSS-Pixel
$effect(() => {
  const l = {
    width: viewport.w,
    height: viewport.h,
    dpr: globalThis.devicePixelRatio || 1,
    field: {
      x: view.ox,
      y: view.oy - shown.domain.height * view.scale,
      w: shown.domain.width * view.scale,
      h: shown.domain.height * view.scale,
    },
  };
  runtime?.setOverlayLayout(l);
});
// CPU-Modus: Laufzeit mit Web Worker und Canvas 2D, sobald das Canvas bereit ist (Task_12); eigener Chunk (Task_68)
let cpuRuntimeClass = $state.raw<typeof CpuRuntime | null>(null);
$effect(() => {
  if (!cpu || cpuRuntimeClass) return;
  import("./cpu-runtime").then(
    (m) => (cpuRuntimeClass = m.CpuRuntime),
    (e: Error) => (simError = e.message),
  );
});
$effect(() => {
  const cv = canvas;
  const Cpu = cpuRuntimeClass;
  if (!cpu || !cv || !Cpu) return;
  const oc = overlayCanvas;
  const opts = untrack(() => ({
    scene: shown,
    stepsPerFrame,
    running,
    overlayCanvas: oc,
    visual,
    mode,
    historyBudget,
  }));
  const rt = new Cpu(cv, opts, takeStats, (e) => {
    simError = e.message;
  });
  rt.onHistoryRewind = onHistoryRewind;
  rt.onSceneState = onSceneState;
  rt.setTimeLimit(timeLimit);
  runtime = rt;
  untrack(() => onCpuRuntime?.(rt));
  return () => {
    rt.destroy();
    if (runtime === rt) runtime = null;
    untrack(() => onCpuRuntime?.(null));
  };
});
// Wichtig: Werte vor dem optionalen Aufruf lesen, sonst verfolgt Svelte die Abhängigkeit nicht.
$effect(() => {
  const d = shown;
  runtime?.setScene(d);
});
$effect(() => {
  const k = stepsPerFrame;
  runtime?.setStepsPerFrame(k);
});
$effect(() => {
  const b = historyBudget;
  untrack(() => runtime)?.setHistoryBudget(b);
});
$effect(() => {
  const s = speed;
  const m = timeMode;
  runtime?.setSpeed(s);
  runtime?.setTimeMode(m);
});

/** Auflösung ist eine Eigenschaft der Szene → Kommando (rückgängig machbar); Seitenverhältnis bleibt. */
function setGridSize(n: number) {
  if (n === doc.grid.nx) return;
  const ny = Math.max(1, Math.round((n * doc.domain.height) / doc.domain.width));
  execute({ type: "updateScene", changes: { grid: { nx: n, ny } } });
}
function inspectorPreview(cmd: Command | null) {
  if (!cmd) {
    preview = null;
    return;
  }
  try {
    preview = applyCommand(history.doc, cmd).doc;
  } catch {
    // ungültiger Zwischenstand: ignorieren
  }
}
function inspectorCommand(cmd: Command) {
  preview = null;
  execute(cmd);
  // neue Beschriftung (Task_34) gleich auswählen, damit der Inspector sie zeigt
  if (cmd.type === "addAnnotation") host.selectAnnotation?.(cmd.annotation.id);
}

function toggleTheme() {
  themePref = nextThemePreference(themePref, systemDark);
  write(THEME_STORAGE_KEY, themePref);
}
function toggleLocale() {
  locale = locale === "de" ? "en" : "de";
  write(LOCALE_STORAGE_KEY, locale);
}
/** Editorzustand vor einem Szenenwechsel (Laden, Wechsel der Variante) zurücksetzen */
function clearEditorState() {
  controller.cancel();
  libraryTarget = null;
  preview = null;
  selectedId = null;
  selection = [];
  selectedSensorId = null;
  selectedAnnotationId = null;
  tab = "scene";
  custom = null;
  convDismissed = false;
}
/** Szene in die aktive Variante laden (API scene.load): deren Historie leer, Feld und Zeit bei t = 0 */
function loadDoc(loaded: SceneDocument) {
  const d = fitForBackend(loaded);
  clearEditorState();
  history.reset(d);
  if (history.project.cases.length === 1) savedCases = history.project.cases;
  // neue Szene: Temperaturfeld und Zeit beginnen bei t = 0
  runtime?.loadScene(d);
  api.onTimeReset(0);
}
/**
 * Ganzes Projekt laden (Datei öffnen, Neu, Galerie, Link): alle Varianten und Historien ersetzt, die aktive
 * Variante beginnt bei t = 0 (über den Wechsel). Im CPU-Modus wird jede Variante heruntergerechnet.
 */
function loadProject(p: Project): Project {
  const fitted: Project = { ...p, cases: p.cases.map((c) => ({ ...c, scene: fitForBackend(c.scene) })) };
  history.loadProject(fitted);
  savedCases = history.project.cases;
  api.onTimeReset(0);
  return history.project;
}
/** Wechsel der aktiven Variante (Task_50): Editor leeren, Szene in die Laufzeit übernehmen (t = 0) */
function onCaseSwitched(d: SceneDocument) {
  clearEditorState();
  runtime?.loadScene(d);
}
async function openFile() {
  try {
    const loaded = await openProjectFile();
    if (!loaded) return;
    loadProject(loaded);
    fileError = null;
  } catch (e) {
    fileError = { title: t("file.openError"), text: (e as Error).message };
  }
}
/** Speichern: mit mehr als einer Variante oder mit Ergebnissen (Task_52) als Projektdatei, sonst wie bisher als Szene */
async function saveFile() {
  const p = project;
  try {
    // eingebettete 3D-Modelle (Task_53) gibt es nur in der Projektdatei
    const asProject = p.cases.length > 1 || hasResults || (p.models?.length ?? 0) > 0;
    const r = asProject ? await saveProjectFile(p) : await saveSceneFile(history.doc);
    if (r !== "cancelled") savedCases = p.cases;
    fileError = null;
  } catch (e) {
    fileError = { title: t("file.saveError"), text: (e as Error).message };
  }
}
/** „Variante als Szene exportieren“ (Task_50) */
async function exportCase(id: string) {
  const c = project.cases.find((x) => x.id === id);
  if (!c) return;
  try {
    await saveSceneFile(c.scene);
    fileError = null;
  } catch (e) {
    fileError = { title: t("file.saveError"), text: (e as Error).message };
  }
}
function caseCall(name: string, params: Record<string, unknown>) {
  const r = api.callSync(name, params);
  if (!r.ok) fileError = { title: t("case.bar"), text: r.error.message };
}
/** Varianten rechnen (Task_52): Fehler eines Laufs als Hinweis */
async function runCasesUi(params: Record<string, unknown>) {
  const r = await api.call("case.run", params);
  if (!r.ok) fileError = { title: t("res.title"), text: r.error.message };
}
onMount(() => onCaseRun(apiHost, (s) => (caseRun = s)));
onMount(() => {
  optimize = optimizeState(apiHost);
  return onOptimize(apiHost, (s) => (optimize = s));
});
async function runOptimizeUi(input: OptimizeInput) {
  const r = await api.call("optimize.run", { ...input });
  if (!r.ok) fileError = { title: t("opt.title"), text: r.error.message };
}
async function adoptOptimizeUi(opts: { evaluations?: number[] }) {
  const r = await api.call("optimize.adopt", { ...opts });
  if (!r.ok) fileError = { title: t("opt.title"), text: r.error.message };
}
function newScene() {
  const ex = parseScene(exampleScene);
  loadProject(projectFromScene({ ...ex, name: t("file.new"), shapes: [] }));
}
function togglePlay() {
  api.callSync(running ? "sim.pause" : "sim.play");
}

/** Ergebnis von „stationär lösen“ als Toast (Task_11) */
let steadyToast = $state<{ level: "ok" | "error"; title: string; text: string } | null>(null);
let steadyToastTimer: ReturnType<typeof setTimeout> | undefined;
function showSteadyToast(v: { level: "ok" | "error"; title: string; text: string }) {
  steadyToast = v;
  clearTimeout(steadyToastTimer);
  if (v.level === "ok") steadyToastTimer = setTimeout(() => (steadyToast = null), 6000);
}
/** „Stationär lösen“ starten bzw. (läuft schon) abbrechen. */
async function steady() {
  const rt = runtime;
  if (!rt || !ready) return;
  if (rt.steadyRunning) {
    rt.cancelSteady();
    return;
  }
  await api.call("sim.solveSteady");
}
/** „Stationär lösen“ mit Rückmeldung als Toast (Knopf und Kommando-API) */
/** letztes „Stationär lösen“ (Bericht, Task_29): gilt nur für dieselbe Szene und Zeit */
let lastSteady: { result: SteadyResult; doc: SceneDocument; time: number } | null = null;
async function runSteady(): Promise<SteadyResult | null> {
  const rt = runtime;
  if (!rt || !ready || rt.steadyRunning) return null;
  steadyToast = null;
  try {
    const r = await rt.solveSteady();
    if (!r || r.cancelled) return r;
    // für den Bericht merken, bis sich Szene oder Zeit ändern (Task_29)
    lastSteady = { result: r, doc: history.doc, time: untrack(() => stats.simTime) };
    const eta = formatScientific(r.eta, locale);
    const n = formatInteger(r.iterations, locale);
    if (r.converged) {
      showSteadyToast({
        level: "ok",
        title: t("steady.done"),
        text: t("steady.doneText", { eta, n, ms: formatInteger(r.ms, locale) }),
      });
    } else {
      showSteadyToast({
        level: "error",
        title: t("steady.failed"),
        text: t("steady.notConverged", { eta, n }),
      });
    }
    return r;
  } catch (e) {
    if (e instanceof SingularProblemError)
      showSteadyToast({ level: "error", title: t("steady.failed"), text: t("steady.singular") });
    throw e;
  }
}

// Bearbeiten: Löschen, Kopieren/Einfügen, Duplizieren, Verschieben per Pfeiltaste
function deleteSelected() {
  if (controller.nodeEditId && controller.deleteActiveNode()) return;
  if (selectedAnnotationId) execute({ type: "deleteAnnotation", id: selectedAnnotationId });
  else if (selectedSensorId) execute({ type: "deleteSensor", id: selectedSensorId });
  else if (selection.length > 1)
    execute({ type: "batch", commands: selection.map((id): Command => ({ type: "deleteShape", id })) });
  else if (selectedId) execute({ type: "deleteShape", id: selectedId });
}

// Formoperationen (Task_23): Umwandeln, Knoten, Verbinden, Trennen
function showShapeNotice(key: string) {
  shapeNotice = key;
  clearTimeout(shapeNoticeTimer);
  shapeNoticeTimer = setTimeout(() => (shapeNotice = null), 6000);
}
let nodeTick = $state(0);
controller.subscribe(() => nodeTick++);
const nodeMode = $derived.by(() => {
  void nodeTick;
  return controller.nodeEditId !== null && controller.nodeEditId === selectedId;
});
const outletPicking = $derived.by(() => {
  void nodeTick;
  return controller.outletPickActive;
});
const nodeSelection = $derived.by(() => {
  void nodeTick;
  return controller.nodeSelection;
});
/** Ecken abrunden aus dem Inspector (Task_74): Vorschau beim Scrubben, sonst ein Kommando über den Controller. */
function filletAction(size: number | null, mode: FilletMode, pv: boolean) {
  if (size === null) {
    preview = null;
    return;
  }
  controller.fillet(size, mode, pv);
}
/** Kontur glätten aus dem Inspector (Task_80): Vorschau beim Scrubben, sonst ein Kommando über den Controller. */
function smoothAction(tolerance: number | null, corners: boolean, pv: boolean) {
  if (tolerance === null) {
    preview = null;
    return;
  }
  controller.smoothShape(tolerance, corners, pv);
}
/** Sperre der Auswahl umschalten (Strg+L, Menü; Task_27): eine gesperrte → alle entsperren, sonst Größe. */
function toggleLockSelection() {
  const d = history.doc;
  const shapes = d.shapes.filter((x) => selection.includes(x.id));
  if (shapes.length === 0) return;
  const anyLocked = shapes.some((x) => isLocked(x));
  const cmds: Command[] = shapes.map((x) => ({
    type: "updateShape",
    id: x.id,
    changes: { locked: anyLocked ? null : toggleLock({}) },
  }));
  controller.cancel();
  execute(cmds.length === 1 ? (cmds[0] as Command) : { type: "batch", commands: cmds });
}
const selectionLocked = $derived(history.doc.shapes.some((x) => selection.includes(x.id) && isLocked(x)));
function shapeAction(a: ShapeAction) {
  const d = history.doc;
  const s = d.shapes.find((x) => x.id === selectedId);
  // Umriss-Änderungen (Boolesche Operationen, Pfad, Glätten) nicht bei gesperrter Größe/Lage (Task_27)
  const involved =
    a === "union" || a === "subtract" || a === "intersect"
      ? d.shapes.filter((x) => selection.includes(x.id))
      : s
        ? [s]
        : [];
  const geometryChange = a !== "editNodes" && a !== "deleteNode" && a !== "toggleSegment";
  if (geometryChange && involved.some((x) => shapeLock(x).size || shapeLock(x).position)) {
    showShapeNotice("lock.locked");
    return;
  }
  try {
    switch (a) {
      case "union":
      case "subtract":
      case "intersect": {
        controller.cancel();
        const info = { recovered: true };
        const ids = d.shapes.filter((x) => selection.includes(x.id)).map((x) => x.id);
        const cmd = booleanShapes(d, ids, a, info);
        if (execute(cmd) && cmd.type === "batch") {
          const add = cmd.commands.find((c) => c.type === "addShape");
          if (add?.type === "addShape") host.select(add.shape.id);
          if (!info.recovered) showShapeNotice("boolean.fallback");
        }
        return;
      }
      case "split": {
        if (!s) return;
        controller.cancel();
        const cmd = splitShape(d, s.id);
        if (execute(cmd) && cmd.type === "batch") {
          const ids = cmd.commands.flatMap((c) => (c.type === "addShape" ? [c.shape.id] : []));
          host.setSelection?.(ids);
        }
        return;
      }
      case "toPath":
        if (s) execute({ type: "updateShape", id: s.id, changes: { geometry: toPath(s.geometry) } });
        return;
      case "autoSmooth": {
        if (!s || (s.geometry.kind !== "path" && s.geometry.kind !== "polygon")) return;
        let g = toPath(s.geometry);
        for (let ci = 0; ci < g.contours.length; ci++) g = autoSmooth(g, ci);
        execute({ type: "updateShape", id: s.id, changes: { geometry: g } });
        return;
      }
      case "editNodes":
        if (nodeMode) controller.cancel();
        else if (s) controller.editNodes(s.id);
        return;
      case "deleteNode":
        controller.deleteActiveNode();
        return;
      case "toggleSegment":
        controller.toggleActiveSegment();
        return;
      case "toggleNode":
        controller.toggleActiveNode();
        return;
    }
  } catch (e) {
    if (e instanceof BooleanError) {
      showShapeNotice(a === "split" ? "boolean.split" : `boolean.${e.code === "empty" ? "empty" : "tooFew"}`);
      return;
    }
    throw e;
  }
}
function copySelected(): boolean {
  const s = history.doc.shapes.find((x) => x.id === selectedId);
  if (!s) return false;
  clipboard = structuredClone(s);
  return true;
}
function paste() {
  const src = clipboard;
  if (!src) return;
  const d = history.doc;
  const off = 2 * snapStep(view.scale);
  const shape: Shape = {
    ...structuredClone(src),
    id: nextShapeId(d, src.geometry.kind),
    name: `${src.name} ${t("shape.copySuffix")}`,
    transform: { ...src.transform, x: src.transform.x + off, y: src.transform.y - off },
  };
  if (!d.materials[shape.material]) shape.material = defaultMaterial(d);
  if (execute({ type: "addShape", shape })) {
    host.select(shape.id);
    clipboard = shape;
  }
}
function nudge(dx: number, dy: number) {
  const an = sceneAnnotations(history.doc).find((x) => x.id === selectedAnnotationId);
  if (an) {
    // als Vorlage gesperrte Bilder bleiben liegen (Task_76)
    if (an.kind === "image" && an.locked) return showShapeNotice("template.locked");
    const st = snapStep(view.scale);
    execute({
      type: "updateAnnotation",
      id: an.id,
      changes:
        an.kind === "label"
          ? { dx: (an.dx ?? 0) + dx * st, dy: (an.dy ?? 0) + dy * st }
          : { x: an.x + dx * st, y: an.y + dy * st },
    });
    return;
  }
  const sn = sceneSensors(history.doc).find((x) => x.id === selectedSensorId);
  if (sn) {
    const st = snapStep(view.scale);
    execute({ type: "updateSensor", id: sn.id, changes: { x: sn.x + dx * st, y: sn.y + dy * st } });
    return;
  }
  // Formen: ganze Auswahl, gesperrte bleiben (Task_49), eine Undo-Stufe je Tastendruck
  controller.nudgeSelection(dx, dy);
}
function zoomBy(f: number) {
  custom = zoomAt(view, f, [viewport.w / 2, viewport.h / 2], fit);
}

/** Umschalt gehalten bei offenem Umriss: Vorschau „Als Wand beenden“ (Task_75) */
function onKeyup(e: KeyboardEvent) {
  if (e.key === "Shift") controller.setWallPreview(false);
}
function onKeydown(e: KeyboardEvent) {
  // Einbettung: keine Editor-Kürzel
  if (embedded) return;
  if (e.key === "Shift" && controller.drawingPath) controller.setWallPreview(true);
  if (optionsOpen && e.key === "Escape") {
    optionsOpen = false;
    return;
  }
  // modaler Dialog: Editor-Kürzel ruhen
  if (libraryTarget) {
    if (e.key === "Escape") libraryTarget = null;
    return;
  }
  const el = e.target instanceof Element ? e.target : null;
  if (
    el?.closest(
      "input, textarea, select, [contenteditable=true], [role=menu], [role=listbox]:not(.ed-sensorlist)",
    )
  )
    return;
  // Pfad-Werkzeug über einem eigenen Bild: M schaltet den Kantenfang (Task_77; sonst M = Materialdarstellung)
  if ((tool === "polygon" || tool === "spline") && hasOwnImage && pathMagnetKey(e)) {
    e.preventDefault();
    controller.toggleMagnet();
    return;
  }
  // Pfad-Werkzeug mit offenem Umriss: L/S/Tab wählen den Modus des nächsten Abschnitts (Task_72)
  if (controller.drawingPath) {
    const pm = pathModeKey(e);
    if (pm) {
      e.preventDefault();
      if (pm.mode === "toggle") controller.toggleSegmentMode();
      else controller.setSegmentMode(pm.mode, pm.smooth);
      return;
    }
  }
  const sc = shortcutFor(e);
  if (!sc) return;
  // Leertaste/Enter auf einem fokussierten Knopf lösen den Knopf aus, nicht das Kürzel
  if (
    (sc.kind === "playPause" || sc.kind === "enter") &&
    el?.closest("button, [role=slider], [role=option], [role=switch]")
  )
    return;
  e.preventDefault();
  switch (sc.kind) {
    case "tool":
      setTool(sc.tool);
      break;
    case "sensor":
      sensorShortcut();
      break;
    case "materials":
      updateView({ materials: !viewSettings.materials });
      break;
    case "rotate":
      controller.rotateSelection((sc.deg * Math.PI) / 180);
      break;
    case "lock":
      toggleLockSelection();
      break;
    case "history":
      if (ready && !running) void runtime?.historyStep(sc.direction, sc.big);
      break;
    case "delete":
      // gewählter Anker des Pfad-Entwurfs (Task_82); im Entwurf nach dem Schließen nie die Form selbst
      if (controller.deleteAnchor() || controller.anchorDraft) break;
      deleteSelected();
      break;
    case "backspace":
      if (controller.anchorDraft) {
        controller.deleteAnchor();
        break;
      }
      if (!controller.removeLastPoint() && !(controller.nodeEditId && controller.deleteActiveNode()))
        deleteSelected();
      break;
    case "undo":
      // Ankeroperationen und Punkte des Pfad-Entwurfs zuerst (Task_82)
      if (controller.undoAnchor()) break;
      controller.cancel();
      api.callSync("edit.undo");
      break;
    case "redo":
      if (controller.redoAnchor()) break;
      controller.cancel();
      api.callSync("edit.redo");
      break;
    case "copy":
      copySelected();
      break;
    case "cut":
      if (copySelected()) deleteSelected();
      break;
    case "paste":
      paste();
      break;
    case "duplicate":
      if (copySelected()) paste();
      break;
    case "escape":
      if (!controller.cancel()) {
        host.select(null);
        host.selectSensor?.(null);
        host.selectAnnotation?.(null);
      }
      break;
    case "enter":
      controller.finishPolygon();
      break;
    case "finishWall":
      controller.finishWall();
      break;
    case "nudge":
      // ohne Auswahl im Pausenzustand: ←/→ spulen im Verlauf (Task_26), Umschalt = große Sprünge
      if (
        !selectedId &&
        !selectedSensorId &&
        !selectedAnnotationId &&
        sc.dy === 0 &&
        ready &&
        !running &&
        stats.history.supported
      )
        void runtime?.historyStep(sc.dx < 0 ? -1 : 1, Math.abs(sc.dx) > 1);
      else nudge(sc.dx, sc.dy);
      break;
    case "playPause":
      if (ready) togglePlay();
      break;
    case "step":
      if (ready && !running) api.callSync("sim.step");
      break;
    case "fit":
      custom = null;
      break;
    case "zoom":
      zoomBy(sc.factor);
      break;
    case "save":
      void saveFile();
      break;
    case "open":
      void openFile();
      break;
    case "steady":
      void steady();
      break;
  }
}

const fileEntries = $derived<MenuEntry[]>([
  { label: t("file.new"), action: newScene, testid: "file-new" },
  {
    label: t("gallery.menu"),
    action: () => (galleryOpen = true),
    testid: "file-gallery",
  },
  {
    label: t("share.open"),
    action: () => (shareOpen = true),
    testid: "file-share",
  },
  {
    label: t("report.menu"),
    action: () => (reportOpen = true),
    testid: "file-report",
  },
  {
    label: t("opt.open"),
    action: () => (optimizeOpen = true),
    testid: "file-optimize",
  },
  {
    label: t("mcp.open"),
    action: () => (mcpOpen = true),
    testid: "file-mcp",
  },
  { label: t("import.menu"), action: () => svgInput?.click(), testid: "file-import-svg" },
  { label: t("trace.menu"), action: () => traceInput?.click(), testid: "file-trace-image" },
  { label: t("mesh.menu"), action: () => meshInput?.click(), testid: "file-mesh" },
  { label: t("file.open"), kbd: `${t("kbd.ctrl")}+O`, action: openFile, testid: "file-open" },
  {
    label: project.cases.length > 1 ? t("file.saveProject") : t("file.save"),
    kbd: `${t("kbd.ctrl")}+S`,
    action: saveFile,
    testid: "file-save",
  },
  { label: t("file.caseAdd"), action: () => caseCall("case.add", {}), testid: "file-case-add" },
  ...(project.cases.length > 1
    ? [
        {
          label: t("file.caseExport"),
          action: () => void exportCase(project.active),
          testid: "file-case-export",
        },
      ]
    : []),
]);
const editEntries = $derived<(MenuEntry | "sep")[]>([
  {
    label: t("menu.undo"),
    kbd: `${t("kbd.ctrl")}+Z`,
    disabled: !canUndo,
    action: () => api.callSync("edit.undo"),
  },
  {
    label: t("menu.redo"),
    kbd: `${t("kbd.ctrl")}+Y`,
    disabled: !canRedo,
    action: () => api.callSync("edit.redo"),
  },
  "sep",
  {
    label: t("edit.cut"),
    kbd: `${t("kbd.ctrl")}+X`,
    disabled: !selectedId,
    action: () => copySelected() && deleteSelected(),
  },
  { label: t("edit.copy"), kbd: `${t("kbd.ctrl")}+C`, disabled: !selectedId, action: copySelected },
  { label: t("edit.paste"), kbd: `${t("kbd.ctrl")}+V`, action: paste, testid: "edit-paste" },
  {
    label: t("edit.duplicate"),
    kbd: `${t("kbd.ctrl")}+D`,
    disabled: !selectedId,
    action: () => copySelected() && paste(),
  },
  {
    label: t("edit.delete"),
    kbd: t("kbd.delete"),
    disabled: !selectedId,
    action: deleteSelected,
    testid: "edit-delete",
  },
  "sep",
  {
    label: t("edit.rotateLeft"),
    disabled: !selectedId,
    action: () => controller.rotateSelection(Math.PI / 2),
    testid: "edit-rotate-left",
  },
  {
    label: t("edit.rotateRight"),
    disabled: !selectedId,
    action: () => controller.rotateSelection(-Math.PI / 2),
    testid: "edit-rotate-right",
  },
  {
    label: t("edit.flipH"),
    disabled: !selectedId,
    action: () => controller.flipSelection("h"),
    testid: "edit-flip-h",
  },
  {
    label: t("edit.flipV"),
    disabled: !selectedId,
    action: () => controller.flipSelection("v"),
    testid: "edit-flip-v",
  },
  {
    label: selectionLocked ? t("edit.unlock") : t("edit.lock"),
    kbd: `${t("kbd.ctrl")}+L`,
    disabled: !selectedId,
    action: toggleLockSelection,
    testid: "edit-lock",
  },
  ...(hasCases
    ? [
        "sep" as const,
        {
          label: t("edit.revertOrigin"),
          disabled: !selectedId || !originCommitted.base,
          action: () => revertToOrigin(selection.length > 0 ? selection : [selectedId as string], false),
          testid: "edit-revert-origin",
        },
        {
          label: t("edit.revertOriginAll"),
          disabled: !selectedId || !originCommitted.base,
          action: () => revertToOrigin(selection.length > 0 ? selection : [selectedId as string], true),
          testid: "edit-revert-origin-all",
        },
      ]
    : []),
  "sep",
  { label: t("edit.transformAll"), action: () => (xformOpen = true), testid: "edit-transform-all" },
  { label: t("console.open"), action: () => (consoleOpen = true), testid: "edit-console" },
]);
// Messwerte (Task_09): Sensorwerte, Energiebilanz, Genauigkeitsampel
const sensors = $derived(sceneSensors(shown));
const measureUnits = $derived<MeasureUnits>({ ...units, depth: sceneDepth(shown) });
const sensorValues = $derived.by(() => {
  const m = new Map<string, number>();
  const r = stats.sensors;
  if (r) {
    r.ids.forEach((id, k) => {
      m.set(id, r.values[k] as number);
    });
  }
  return m;
});
/** Anteile der Wärmestromsensoren (Task_37) */
const sensorPartsMap = $derived.by(() => {
  const r = stats.sensors;
  return partsById(r?.ids ?? [], r?.parts);
});
/** Richtungen der Anemometer (rad, Task_15) */
const sensorDirections = $derived.by(() => {
  const m = new Map<string, number>();
  const r = stats.sensors;
  if (r?.directions) {
    r.ids.forEach((id, k) => {
      m.set(id, r.directions?.[k] as number);
    });
  }
  return m;
});
const sensorText = $derived(
  new Map(
    sensors.map((s) => [
      s.id,
      formatSensorValue(
        s,
        sensorValues.get(s.id) ?? Number.NaN,
        measureUnits,
        locale,
        sensorDirections.get(s.id),
      ),
    ]),
  ),
);
const selectedSensor = $derived(sensors.find((s) => s.id === selectedSensorId) ?? null);
const selectedAnnotation = $derived(
  sceneAnnotations(shown).find((a) => a.id === selectedAnnotationId) ?? null,
);
// Beschriftungen (Task_34): {T} = Mitteltemperatur des Körpers, alle 500 ms aus dem Feld; {P} = Leistung
let labelTemps = $state.raw<Map<string, number>>(new Map());
const labelTempKey = $derived(JSON.stringify(labelsNeedTemperature(shown)));
$effect(() => {
  const rt = runtime;
  const ids = JSON.parse(labelTempKey) as string[];
  if (!rt || ids.length === 0) {
    labelTemps = new Map();
    return;
  }
  let alive = true;
  let busy = false;
  const tick = async () => {
    if (busy) return;
    busy = true;
    try {
      const d = await rt.readViewData({ flux: false, flow: false });
      if (alive && d)
        labelTemps = shapeMeanTemperatures(
          untrack(() => shown),
          d,
          ids,
        );
    } catch {
      // Löser gewechselt: nächster Takt liest neu
    } finally {
      busy = false;
    }
  };
  void tick();
  const id = setInterval(tick, 500);
  return () => {
    alive = false;
    clearInterval(id);
  };
});
const labelText = $derived(
  labelTexts(shown, labelTemps, stats.thermostats, {
    temperature: (k) => formatSensorValue("thermometer", k, measureUnits, locale),
    power: (w) => formatPower(w, measureUnits, locale),
  }),
);
const fieldGraph = $derived({
  log: runtime?.log ?? emptyLog,
  revision: stats.logRevision,
  units: measureUnits,
});

// Einfügen (Task_34): Bild aus Datei, Clipart, Graph im Feld – mittig im Gebiet, danach ausgewählt
let imageInput = $state<HTMLInputElement | null>(null);
function addAnnotationObject(a: Annotation) {
  execute({ type: "addAnnotation", annotation: a });
  setTool("select");
  host.selectAnnotation?.(a.id);
}
// Umrisse als Körper importieren (Task_44): SVG-Datei, Ziehen-Ablegen mit Rückfrage, SVG-Bild umwandeln
let svgInput = $state<HTMLInputElement | null>(null);
/** Modell hinter einem Schnitt (Task_53): Netz, Dateiname, Prüfsumme */
interface MeshRef {
  mesh: Mesh;
  name: string;
  checksum: string;
}
let outlineImport = $state.raw<{
  source: ImportSource;
  name: string;
  initial: Partial<ImportOptions>;
  /** Task_53: Schnittserie (je Schnitt eine Variante) */
  series?: { model: MeshRef; data: MeshSeries };
  /** Task_53: einzelner Modellschnitt – Ziel „neue Variante“ wählbar */
  single?: { model: MeshRef; axis: Axis; position: number; unit: number; unitLabel: string; embed: boolean };
} | null>(null);
let svgDrop = $state.raw<File | null>(null);
function openSvgText(
  text: string,
  name: string,
  initial: (src: ImportSource) => Partial<ImportOptions> = () => ({}),
) {
  try {
    const source = readSvg(text);
    outlineImport = { source, name, initial: initial(source) };
  } catch (e) {
    if (!(e instanceof SvgError)) throw e;
    fileError = { title: t("import.svgError"), text: e.message };
  }
}
async function onSvgFile(e: Event) {
  const input = e.currentTarget as HTMLInputElement;
  const f = input.files?.[0];
  input.value = "";
  if (f) openSvgText(await f.text(), f.name);
}
/** Text einer Daten-URL (base64 oder Prozent-kodiert) */
function dataUrlText(src: string): string {
  const i = src.indexOf(",");
  const body = src.slice(i + 1);
  if (src.slice(0, i).endsWith(";base64"))
    return new TextDecoder().decode(Uint8Array.from(atob(body), (c) => c.charCodeAt(0)));
  return decodeURIComponent(body);
}
function convertImage(a: Annotation & { kind: "image" }) {
  openSvgText(dataUrlText(a.src), a.id, (src) =>
    src.viewport ? { placement: { mode: "matrix", m: imageMatrix(src.viewport, a) } } : {},
  );
}
function applyImport(
  plan: ImportPlan,
  options: Partial<ImportOptions> = {},
  target: "active" | "case" = "active",
) {
  const imp = outlineImport;
  if (imp?.series) {
    applySliceSeries(imp.series.model, imp.series.data, plan, options);
    return;
  }
  if (imp?.single && target === "case") {
    const s = imp.single;
    applySliceSeries(
      s.model,
      {
        items: [
          {
            index: 0,
            plane: { axis: s.axis, position: s.position },
            slice: { loops: [], open: 0 },
            source: imp.source,
          },
        ],
        names: [sliceCaseName(s.axis, s.position, s.unitLabel, locale)],
        unit: s.unit,
        unitLabel: s.unitLabel,
        embed: s.embed,
        empty: 0,
      },
      plan,
      options,
      false,
    );
    return;
  }
  const { command, ids } = importCommand(history.doc, plan);
  outlineImport = null;
  // Umrisse erkennen (Task_45): Bild auf Wunsch im selben Undo-Schritt ausblenden (Deckkraft 0, nicht löschen)
  const hide = traceHide;
  traceHide = null;
  execute(
    hide
      ? {
          type: "batch",
          commands: [command, { type: "updateAnnotation", id: hide, changes: { opacity: 0 } }],
        }
      : command,
  );
  setTool("select");
  host.select(ids[ids.length - 1] ?? null);
}
// Umrisse erkennen (Task_45): Bild-Feldobjekt dekodieren, Dialog, dann Übernahme an der Stelle des Bilds
let traceInput = $state<HTMLInputElement | null>(null);
let tracing = $state.raw<{ image: RgbaImage; annotation: Annotation & { kind: "image" } } | null>(null);
let traceHide = $state<string | null>(null);
async function traceAnnotation(a: Annotation & { kind: "image" }) {
  try {
    tracing = { image: await decodeImageSrc(a.src), annotation: a };
  } catch (e) {
    fileError = { title: t("trace.title"), text: t("trace.error", { msg: (e as Error).message }) };
  }
}
function onTraceNext(r: TraceResult, hide: boolean) {
  const a = tracing?.annotation;
  tracing = null;
  if (!a || !r.source.viewport) return;
  traceHide = hide ? a.id : null;
  outlineImport = {
    source: r.source,
    name: a.id,
    initial: { placement: { mode: "matrix", m: imageMatrix(r.source.viewport, a) }, merge: false },
  };
}
async function onTraceFile(e: Event) {
  const input = e.currentTarget as HTMLInputElement;
  const f = input.files?.[0];
  input.value = "";
  if (!f) return;
  try {
    if (f.type === "image/svg+xml") throw new Error("type");
    const { src, aspect } = await readImageFile(f);
    const a = traceTemplate(history.doc, src, aspect);
    addAnnotationObject(a);
    if (a.kind === "image") await traceAnnotation(a);
  } catch (err) {
    showShapeNotice((err as Error).message === "size" ? "imageTooBig" : "imageError");
  }
}
// 3D-Modell schneiden (Task_47): STL/OBJ lesen, Schnitt wählen, dann Übernahme wie beim SVG-Import
let meshInput = $state<HTMLInputElement | null>(null);
/** Leerzustand-Hinweis per X geschlossen: bleibt für die Sitzung zu (auch bei weiteren neuen Szenen). */
let emptyHintClosed = $state(false);
let meshSlice = $state.raw<(MeshRef & { reslice?: MeshSliceOrigin }) | null>(null);
/** Modelle dieser Sitzung je Prüfsumme (Task_53, „Schnitt neu legen“ ohne erneutes Laden) */
const meshModels = new Map<string, MeshRef>();
/** wartet auf die Modelldatei für „Schnitt neu legen“ (nicht eingebettet, nicht in der Sitzung) */
let meshReload = $state.raw<MeshSliceOrigin | null>(null);
async function readMeshFile(e: Event): Promise<MeshRef | null> {
  const input = e.currentTarget as HTMLInputElement;
  const f = input.files?.[0];
  input.value = "";
  if (!f) return null;
  try {
    const mesh = readMesh(new Uint8Array(await f.arrayBuffer()), f.name);
    return { mesh, name: f.name, checksum: meshChecksum(mesh) };
  } catch (err) {
    if (!(err instanceof MeshError)) throw err;
    fileError = { title: t("mesh.error"), text: err.message };
    return null;
  }
}
async function onMeshFile(e: Event) {
  const m = await readMeshFile(e);
  if (!m) return;
  if (meshReload) {
    const o = meshReload;
    meshReload = null;
    if (m.checksum !== o.model.checksum) {
      fileError = {
        title: t("mesh.resliceTitle"),
        text: t("mesh.mismatch", { file: m.name, model: o.model.name }),
      };
      return;
    }
    meshModels.set(m.checksum, m);
    meshSlice = { ...m, reslice: o };
    return;
  }
  meshModels.set(m.checksum, m);
  meshSlice = m;
}
function onMeshNext(
  source: ImportSource,
  series: MeshSeries | null,
  single?: { axis: Axis; position: number; unit: number; unitLabel: string; embed: boolean },
) {
  const m = meshSlice;
  meshSlice = null;
  if (!m) return;
  const model = { mesh: m.mesh, name: m.name, checksum: m.checksum };
  outlineImport = {
    source,
    name: m.name,
    initial: {},
    ...(series ? { series: { model, data: series } } : {}),
    ...(!series && single ? { single: { model, ...single } } : {}),
  };
}
/** Hinweis nach einer Schnittserie mit „Rückgängig“ (ganze Serie, Task_53) */
let slicesToast = $state.raw<{ n: number; before: Project; ids: string[] } | null>(null);
/**
 * Schnitte als Varianten anlegen (Task_53): der Plan des Dialogs gilt für den ersten Schnitt, die übrigen werden
 * mit denselben Einstellungen geplant (gemeinsamer Bezugsrahmen → gleiche Abbildung je Achse).
 */
function applySliceSeries(
  model: MeshRef,
  data: MeshSeries,
  first: ImportPlan,
  options: Partial<ImportOptions>,
  reuseEmpty = true,
) {
  outlineImport = null;
  const base = history.doc;
  try {
    const items = data.items.map((it, k) => ({
      name: data.names[k] ?? "",
      plane: it.plane,
      plan: k === 0 ? first : planImport(base, it.source, options),
    }));
    let embed: ReturnType<typeof encodeModel> | undefined;
    if (data.embed) embed = encodeModel(model.mesh, model.name);
    const before = history.project;
    const r = addSliceCases(before, {
      model: { name: model.name, checksum: model.checksum },
      unit: data.unit,
      items,
      reuseEmpty,
      ...(embed ? { embed } : {}),
    });
    history.replaceProject(r.project);
    if (!reuseEmpty && r.ids[0]) history.select(r.ids[0]);
    slicesToast = { n: r.ids.length, before, ids: r.ids };
    setTool("select");
  } catch (e) {
    fileError = { title: t("mesh.title"), text: (e as Error).message };
  }
}
function undoSliceSeries() {
  const s = slicesToast;
  slicesToast = null;
  if (s) history.replaceProject(revertSliceCases(history.project, s.before, s.ids));
}
/** „Schnitt neu legen“ (Task_53): Modell aus der Sitzung, der Projektdatei oder erneut laden */
function startReslice() {
  const c = project.cases.find((x) => x.id === project.active);
  const o = c?.origin;
  if (!o || !isMeshSliceOrigin(o)) return;
  let m = meshModels.get(o.model.checksum);
  if (!m) {
    const emb = findModel(project, o.model.checksum);
    if (emb) {
      try {
        m = { mesh: decodeModel(emb), name: emb.name, checksum: emb.checksum };
        meshModels.set(m.checksum, m);
      } catch (e) {
        fileError = { title: t("mesh.resliceTitle"), text: (e as Error).message };
        return;
      }
    }
  }
  if (m) {
    meshSlice = { ...m, reslice: o };
    return;
  }
  meshReload = o;
  fileError = { title: t("mesh.reloadTitle"), text: o.model.name };
  meshInput?.click();
}
function applyReslice(position: number) {
  const m = meshSlice;
  meshSlice = null;
  const o = m?.reslice;
  if (!m || !o) return;
  const doc = history.doc;
  const r = sliceSeries(m.mesh, [{ axis: o.axis, position }], { unit: o.unit });
  const item = r.items[0];
  if (!item) return;
  const named: ImportSource = {
    ...item.source,
    outlines: item.source.outlines.map((x) => ({ ...x, name: m.name })),
  };
  try {
    const plan = planImport(doc, named, {
      placement: { mode: "matrix", m: o.matrix },
      groups: { model: sliceGroupOptions(doc, o) },
    });
    const { command, origin } = resliceCommand(doc, o, plan, position);
    history.executeWithOrigin(command, origin);
    fileError = null;
  } catch (e) {
    fileError = { title: t("mesh.resliceTitle"), text: (e as Error).message };
  }
}
function isSvgFile(f: File | undefined): f is File {
  return !!f && (f.type === "image/svg+xml" || f.name.toLowerCase().endsWith(".svg"));
}
function onStageDragOver(e: DragEvent) {
  if (e.dataTransfer?.types.includes("Files")) e.preventDefault();
}
function onStageDrop(e: DragEvent) {
  const f = e.dataTransfer?.files[0];
  if (!isSvgFile(f)) return;
  e.preventDefault();
  svgDrop = f;
}
async function dropAs(kind: "image" | "bodies") {
  const f = svgDrop;
  svgDrop = null;
  if (!f) return;
  if (kind === "bodies") openSvgText(await f.text(), f.name);
  else
    try {
      const { src, aspect } = await readImageFile(f);
      addAnnotationObject(imageAnnotation(history.doc, src, aspect));
    } catch (err) {
      showShapeNotice((err as Error).message === "size" ? "imageTooBig" : "imageError");
    }
}
function insertObject(
  what: "image" | "svg" | "trace" | "mesh" | "clipart" | "graph" | "particle" | "feeder" | "cloud" | "tree",
) {
  // Verschatter (Task_41): Vorlage, bearbeitet im Szenen-Tab
  if (what === "cloud" || what === "tree") {
    execute({ type: "addShade", shade: newShade(history.doc, what) });
    setTool("select");
    host.select(null);
    tab = "scene";
    return;
  }
  // Partikel (Task_38): oben mittig im Gebiet, bearbeitet im Szenen-Tab
  if (what === "particle" || what === "feeder") {
    const d = history.doc;
    const { width: W, height: H } = d.domain;
    if (what === "particle") execute({ type: "addParticle", particle: newParticle(d, W / 2, 0.8 * H) });
    else execute({ type: "addFeeder", feeder: newFeeder(d, W / 2, 0.9 * H) });
    setTool("select");
    host.select(null);
    tab = "scene";
    return;
  }
  if (what === "image") imageInput?.click();
  else if (what === "svg") svgInput?.click();
  else if (what === "trace") traceInput?.click();
  else if (what === "mesh") meshInput?.click();
  else if (what === "clipart") addAnnotationObject(clipartAnnotation(history.doc, "sun"));
  else addAnnotationObject(graphAnnotation(history.doc));
}
async function onImageFile(e: Event) {
  const input = e.currentTarget as HTMLInputElement;
  const f = input.files?.[0];
  input.value = "";
  if (!f) return;
  try {
    const { src, aspect } = await readImageFile(f);
    addAnnotationObject(imageAnnotation(history.doc, src, aspect));
  } catch (err) {
    showShapeNotice((err as Error).message === "size" ? "imageTooBig" : "imageError");
  }
}
/** letzte gültige Bilanz; nach dem Zurücksetzen (Szenenänderung) bleibt sie stehen, bis eine neue vorliegt */
let balance = $state.raw<BalanceSummary | null>(null);
$effect(() => {
  const e = stats.energy;
  if (e && e.time > 0) balance = summarizeBalance(e);
});
// Kennzahlen der gekoppelten Strömung (Task_14) und Ampel – gemeinsam mit der Kommando-API (src/sim/metrics.ts)
const flowNumbers = $derived.by((): { regime: RegimeResult; nu: { name: string; value: number }[] } | null =>
  flowNumbersOf(shown, stats, (id) => sensorValues.get(id)),
);
const verdict = $derived<AccuracyVerdict>(accuracyOf(shown, stats, balance, mode));
/** Begründung eines Ampelkriteriums als Text */
function reasonText(c: AccuracyVerdict["checks"][number], digits: number): string {
  switch (c.key) {
    case "balance":
      return t("accuracy.reason.balance", { v: formatPercent(c.value, locale) });
    case "timeStep":
      return t("accuracy.reason.timeStep", { v: formatInteger(c.value, locale) });
    case "implicitStep":
      return t("accuracy.reason.implicitStep", { v: formatPercent(c.value, locale) });
    case "solver":
      return t("accuracy.reason.solver");
    default:
      return t("accuracy.reason.resolution", {
        v: digits === 0 ? formatInteger(c.value, locale) : formatNumber(c.value, locale, digits),
      });
  }
}
const accuracyDetail = $derived(
  verdict.checks
    .filter((c) => Number.isFinite(c.value))
    .map((c) => reasonText(c, 0))
    .join(" · "),
);
/** Leitungs-Zeitraffer mit Strömung: Konvektion wird nicht gerechnet (Task_24) */
const convOff = $derived(
  convectionOff({ flow: !!shown.flow, unsupported: !!stats.flow?.unsupported, timeMode }),
);
/** Toast geschlossen; erscheint beim nächsten Wechsel in den Zustand oder beim Laden wieder */
let convDismissed = $state(false);
$effect(() => {
  if (!convOff) convDismissed = false;
});
/** Warn-Toast: erscheint beim Wechsel auf prüfen/unzuverlässig, bis er geschlossen wird */
let toastDismissed = $state(false);
$effect(() => {
  if (verdict.level === "ok" || verdict.level === "none") toastDismissed = false;
});
const accuracyToast = $derived(
  (verdict.level === "warn" || verdict.level === "error") && !toastDismissed
    ? {
        level: verdict.level,
        reasons: verdict.checks
          .filter((c) => c.level === "warn" || c.level === "error")
          .map((c) => reasonText(c, 1))
          .join(" · "),
      }
    : null,
);
function exportCsv() {
  const rt = runtime;
  if (!rt) return;
  const csv = sensorCsv(rt.log, sensors, measureUnits);
  downloadText(sceneFileName(shown).replace(/\.heat2d\.json$/, "-sensoren.csv"), csv, "text/csv");
}
function addSensorFromPanel() {
  setTool(sensorKind);
}
function selectSensorFromList(id: string) {
  host.selectSensor?.(id);
  if (tablet) {
    panel = "props";
    sheetTab = "object";
  }
}
const zoomText = $derived(`${formatInteger(zoomPercent(view, fit), locale)} %`);
const legendH = $derived(Math.max(120, 0.9 * fit.scale * shown.domain.height));
function openProps(id: string | null) {
  if (id && tablet) {
    panel = "props";
    sheetTab = "object";
  }
}
</script>

<svelte:window onkeydown={onKeydown} onkeyup={onKeyup} onpointerdown={onWindowPointer} />

{#snippet fieldSwitch()}
  <span class="label">{t("view.field")}</span>
  <div class="segmented" role="group" aria-label={t("view.field")}>
    <button type="button" aria-pressed={visual.field === "temperature" && visual.materialLayer !== "full"} data-testid="field-temperature" onclick={() => updateView({ field: "temperature" })}>{t("view.fieldTemperature")}</button>
    {#if shown.flow}
      <button
        type="button"
        aria-pressed={visual.field === "speed"}
        data-testid="field-speed"
        disabled={!flowView}
        title={flowView ? undefined : flowUnavailable}
        onclick={() => updateView({ field: "speed" })}
      >{t("view.fieldSpeed")}</button>
      <button
        type="button"
        aria-pressed={visual.field === "vorticity"}
        data-testid="field-vorticity"
        disabled={!flowView}
        title={flowView ? t("view.vorticityHint") : flowUnavailable}
        onclick={() => updateView({ field: "vorticity" })}
      >{t("view.fieldVorticity")}</button>
      {#if markerScene}
        <button
          type="button"
          aria-pressed={visual.field === "marker"}
          data-testid="field-marker"
          disabled={!flowView?.marker}
          title={flowView?.marker ? t("view.markerHint") : flowUnavailable}
          onclick={() => updateView({ field: "marker" })}
        >{t("view.fieldMarker")}</button>
      {/if}
      {#if humidityScene}
        {#each HUMIDITY_BUTTONS as b}
          <button
            type="button"
            aria-pressed={visual.field === b.field}
            data-testid="field-{b.field}"
            disabled={!flowView?.humidity}
            title={flowView?.humidity ? t("view.humidityHint") : flowUnavailable}
            onclick={() => updateView({ field: b.field })}
          >{t(b.key)}</button>
        {/each}
      {/if}
    {/if}
    <button
      type="button"
      aria-pressed={visual.field === "energy"}
      data-testid="field-energy"
      disabled={!!cpu}
      title={cpu ? t("view.extra.cpu") : t("view.energyHint")}
      onclick={() => updateView({ field: "energy" })}
    >{t("view.fieldEnergy")}</button>
    <button type="button" aria-pressed={visual.materialLayer === "full"} data-testid="field-material" title={t("view.fieldMaterialHint")} onclick={() => updateView({ field: "material" })}>{t("view.fieldMaterial")}</button>
  </div>
{/snippet}

{#snippet materialsSwitch(testid: string)}
  <Switch checked={viewSettings.materials || viewSettings.field === "material"} disabled={viewSettings.field === "material"} title={t("view.materialsHint")} {testid} onchange={(v) => updateView({ materials: v })}>{t("view.materials")}</Switch>
{/snippet}

{#snippet overlaySwitches()}
  <!-- Strömungsszenen: Ansicht-Leiste voll, der Schalter steht dann nur in den Anzeigeoptionen (Task_25) -->
  {#if !shown.flow || tablet}{@render materialsSwitch("switch-materials")}{/if}
  <Switch checked={viewSettings.isotherms} disabled={visual.field !== "temperature"} title={visual.field !== "temperature" ? t("view.speedOverlayOff") : undefined} testid="switch-isotherms" onchange={(v) => updateView({ isotherms: v })}>{t("view.isotherms")}</Switch>
  <Switch checked={viewSettings.arrows} disabled={visual.field !== "temperature"} title={visual.field !== "temperature" ? t("view.speedOverlayOff") : undefined} testid="switch-heatflow" onchange={(v) => updateView({ arrows: v })}>{t("view.heatFlow")}</Switch>
  <Switch checked={viewSettings.tracers} disabled={!flowView} title={flowView ? t("view.tracersHint") : flowUnavailable} testid="switch-tracers" onchange={(v) => updateView({ tracers: v })}>{t("view.tracers")}</Switch>
  <Switch checked={viewSettings.streamlines} disabled={!flowView} title={flowView ? t("view.streamlinesHint") : flowUnavailable} testid="switch-streamlines" onchange={(v) => updateView({ streamlines: v })}>{t("view.streamlines")}</Switch>
{/snippet}

<div
  class="ed ed--{embedded ? 'embed' : layout} h2d"
  class:ed--embed-time={embedded && embed.controls}
  class:ed--embed-sensors={embedded && embed.sensors}
  class:is-bottom-collapsed={layout === "compact" && bottomCollapsed}
  data-theme={theme}
  data-density={tablet ? "touch" : undefined}
  data-layout={layout}
  data-scene-updates={stats.sceneUpdates}
  data-edit-ms={Number.isFinite(stats.editLatencyMs) ? stats.editLatencyMs.toFixed(1) : undefined}
  data-sensor-lag={Number.isFinite(stats.sensorLagFrames) ? stats.sensorLagFrames : undefined}
  data-sps={Number.isFinite(stats.stepsPerSecond) ? Math.round(stats.stepsPerSecond) : undefined}
  data-fps={Number.isFinite(stats.framesPerSecond) ? stats.framesPerSecond.toFixed(1) : undefined}
  data-backend={cpu ? "cpu" : gpu.kind === "ok" ? "gpu" : undefined}
  lang={locale}
  bind:this={edRoot}
>
  {#if embedded}
    {#if embed.controls}
      <div class="ed-time" data-testid="embed-time">
        <TimeControls
          {t}
          {locale}
          running={running && ready}
          {ready}
          simTime={live.simTime}
          realtimeFactor={stats.realtimeFactor}
          {timing}
          history={historyControl}
          onTogglePlay={togglePlay}
          onReset={() => api.callSync("sim.reset")}
          onStep={() => api.callSync("sim.step")}
        />
      </div>
    {/if}
  {:else}
  <TopBar
    {t}
    {locale}
    {theme}
    {layout}
    running={running && ready}
    {ready}
    steadyBlocked={steadyBlockedReason}
    simTime={live.simTime}
    realtimeFactor={stats.realtimeFactor}
    {timing}
    history={historyControl}
    onToggleTheme={toggleTheme}
    onToggleLocale={toggleLocale}
    onTogglePlay={togglePlay}
    onReset={() => api.callSync("sim.reset")}
    onStep={() => api.callSync("sim.step")}
    docName={doc.name}
    docModified={project.cases !== savedCases}
    {canUndo}
    {canRedo}
    onUndo={() => api.callSync("edit.undo")}
    onRedo={() => api.callSync("edit.redo")}
    {fileEntries}
    {editEntries}
    accuracy={verdict}
    {accuracyDetail}
    {mode}
    onMode={setMode}
    steady={stats.steady}
    onSteady={() => void steady()}
  />
  {/if}
  {#if embedded}
    <!-- Einbettung: keine Werkzeuge -->
  {:else if layout === "tablet-p"}
    <div class="ed-time">
      <TimeControls
        {t}
        {locale}
        running={running && ready}
        {ready}
        simTime={live.simTime}
        realtimeFactor={stats.realtimeFactor}
        {timing}
        history={historyControl}
        onTogglePlay={togglePlay}
        onReset={() => api.callSync("sim.reset")}
        onStep={() => api.callSync("sim.step")}
      />
      <span class="ed-spacer"></span>
      <SteadyButton {t} {locale} {ready} blockedReason={steadyBlockedReason} steady={stats.steady} onSteady={() => void steady()} />
    </div>
  {:else}
    <ToolBar {t} {tool} onTool={setTool} {sensorKind} onInsert={insertObject} />
  {/if}
  <section class="ed-canvas" class:has-cases={hasCases}>
    {#if !tablet && !embedded}
      <div class="ed-viewbar ed-viewbar--dense" class:ed-viewbar--flow={!!shown.flow}>
        {@render fieldSwitch()}
        <span class="label">{t("view.colorScale")}</span>
        <Select
          value={viewSettings.colormap}
          options={colormapOptions}
          label={t("view.colorScale")}
          testid="colormap"
          onchange={(v) => updateView({ colormap: v })}
        />
        {@render overlaySwitches()}
        <span class="ed-viewopts-anchor" bind:this={optsAnchor}>
          <button
            class="icon-btn"
            type="button"
            aria-label={t("view.options")}
            title={t("view.options")}
            aria-expanded={optionsOpen}
            aria-pressed={optionsOpen}
            data-testid="view-options"
            onclick={() => (optionsOpen = !optionsOpen)}
          >
            <Icon name="sliders" />
          </button>
          {#if optionsOpen}
            <div
              class="ed-viewopts"
              role="dialog"
              tabindex="-1"
              aria-label={t("view.options")}
              onkeydowncapture={(e) => {
                if (e.key === "Escape") optionsOpen = false;
              }}
            >
              <h4>{t("view.options")}</h4>
              <div class="field">{@render materialsSwitch("switch-materials-options")}</div>
              <ViewOptions {t} {locale} settings={viewSettings} unit={units.temperature} scale={scaleInfo} onScale={setScale} isoAutoStep={isoAutoStep} onChange={updateView} {extrasBlocked} objectSnap={editorSettings.objectSnap} onObjectSnap={(v) => updateEditor({ objectSnap: v })} origin={hasCases ? editorSettings.origin : undefined} onOrigin={setOrigin} />
            </div>
          {/if}
        </span>
        <span class="ed-spacer"></span>
        <span class="ed-zoom">
          <button class="icon-btn" type="button" aria-label={t("view.zoomOut")} title={t("view.zoomOut")} data-testid="zoom-out" onclick={() => zoomBy(0.8)}>
            <Icon name="minus" />
          </button>
          <span class="num zoom-level" aria-label={t("view.zoomLevel")} data-testid="zoom-level">{zoomText}</span>
          <button class="icon-btn" type="button" aria-label={t("view.zoomIn")} title={t("view.zoomIn")} data-testid="zoom-in" onclick={() => zoomBy(1.25)}>
            <Icon name="plus" />
          </button>
          <button class="icon-btn" type="button" aria-label={t("view.fit")} title={t("view.fit")} data-testid="zoom-fit" onclick={() => (custom = null)}>
            <Icon name="fit" />
          </button>
        </span>
      </div>
    {/if}
    {#if hasCases}
      <CaseBar
        {t}
        cases={visibleCases}
        active={project.active}
        onSelect={(id) => caseCall("case.select", { id })}
        onDuplicate={() => caseCall("case.add", { from: project.active })}
        onAddEmpty={() => caseCall("case.add", { empty: true })}
        onRename={(id, name) => caseCall("case.rename", { id, name })}
        onNote={(id, note) => caseCall("case.setNote", { id, note })}
        onDelete={(id) => caseCall("case.delete", { id })}
        onMove={(id, index) => caseCall("case.move", { id, index })}
        onExport={(id) => void exportCase(id)}
        changes={origin.base ? origin.count : null}
        {changesOpen}
        onChanges={() => (changesOpen = !changesOpen)}
        originOn={editorSettings.origin}
        onOrigin={setOrigin}
        status={caseStatus}
        onRun={() => void runCasesUi({})}
        onCompare={() => (compareOpen = true)}
        onOptimize={() => (optimizeOpen = true)}
        onReslice={startReslice}
        runText={caseRunText}
        onCancelRun={() => cancelCaseRun(apiHost)}
      />
    {/if}
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div class="ed-stage" ondragover={onStageDragOver} ondrop={onStageDrop}>
      {#if hasCases && changesOpen}
        <ChangesPanel
          {t}
          baseName={origin.base?.name ?? null}
          rows={changeList}
          compareTo={compareTo ?? ""}
          {compareOptions}
          originOn={editorSettings.origin}
          mode={editorSettings.originMode}
          {selectedId}
          onClose={() => (changesOpen = false)}
          onCompare={(id) => (compareTo = id === "" ? null : id)}
          onOrigin={setOrigin}
          onMode={setOriginMode}
          onPick={pickChange}
          onRevert={revertToOrigin}
        />
      {/if}
      {#if fileError}
        <div class="toast toast--error file-toast" role="alert" data-testid="file-error">
          <span><Icon name="error" /></span>
          <div class="t-body">
            <span class="t-title">{fileError.title}</span>
            <span class="t-text">{fileError.text}</span>
          </div>
          <button class="icon-btn" type="button" aria-label={t("file.dismiss")} onclick={() => (fileError = null)}>
            <Icon name="close" />
          </button>
        </div>
      {/if}
      {#if lesson}
        <LessonBar
          {t}
          {locale}
          lesson={lesson.lesson}
          step={lesson.step}
          onStep={(d) => lesson && openLessonStep(lesson.lesson, lesson.step + d)}
          onClose={() => (lesson = null)}
        />
      {/if}
      {#if consoleOpen && dialogs.ScriptConsole}
        <dialogs.ScriptConsole {t} host={scriptHost()} onClose={() => (consoleOpen = false)} />
      {/if}
      {#if !fileError && (mcpPair || mcpPairError || (cpuNotice && cpuToastOpen && !embedded) || pwaUpdate || simError || (accuracyToast && !embedded) || steadyToast || shapeNotice || slicesToast || (convOff && !convDismissed) || (discardToast && !embedded) || (integratedHint && !embedded))}
        <div class="ed-toasts">
          {#if mcpPair}
            <div class="toast" role="alertdialog" aria-label={t("mcp.pairTitle")} data-testid="mcp-pair">
              <span><Icon name="info" /></span>
              <div class="t-body">
                <span class="t-title">{t("mcp.pairTitle")}</span>
                <span class="t-text">{t("mcp.pairText", { port: mcpPair.port })}</span>
                <span class="t-action">
                  <button class="btn btn--sm btn--primary" type="button" data-testid="mcp-pair-allow" onclick={() => mcpPairAnswer("allow")}>
                    {t("mcp.pairAllow")}
                  </button>
                  <button class="btn btn--sm" type="button" data-testid="mcp-pair-always" onclick={() => mcpPairAnswer("always")}>
                    {t("mcp.pairAlways")}
                  </button>
                  <button class="btn btn--sm btn--ghost" type="button" data-testid="mcp-pair-deny" onclick={() => mcpPairAnswer("deny")}>
                    {t("mcp.pairDeny")}
                  </button>
                </span>
              </div>
            </div>
          {/if}
          {#if mcpPairError}
            <div class="toast toast--error" role="alert" data-testid="mcp-pair-error">
              <span><Icon name="error" /></span>
              <div class="t-body">
                <span class="t-title">{t("mcp.pairFailed")}</span>
                <span class="t-text">{mcpPairError} {t("mcp.pairFailedHint")}</span>
              </div>
              <button class="icon-btn" type="button" aria-label={t("accuracy.dismiss")} onclick={() => (mcpPairError = "")}>
                <Icon name="close" />
              </button>
            </div>
          {/if}
          {#if integratedHint && !embedded}
            <div class="toast toast--warn" role="status" data-testid="integrated-gpu-toast">
              <span><Icon name="warn" /></span>
              <div class="t-body">
                <span class="t-title">{t("gpu.integrated.title")}</span>
                <span class="t-text">{t("gpu.integrated.body", { gpu: integratedHint.discrete })}</span>
              </div>
              <button class="icon-btn" type="button" aria-label={t("accuracy.dismiss")} onclick={() => (integratedHint = null)}>
                <Icon name="close" />
              </button>
            </div>
          {/if}
          {#if convOff && !convDismissed}
            <div class="toast toast--warn" role="status" data-testid="convection-toast">
              <span><Icon name="warn" /></span>
              <div class="t-body">
                <span class="t-title">{t("time.convectionOffTitle")}</span>
                <span class="t-text">{t("time.convectionOffText")}</span>
                <span class="t-action">
                  <button class="btn btn--sm" type="button" data-testid="switch-transient" onclick={() => api.callSync("sim.setTimeMode", { mode: "transient" })}>
                    {t("time.switchTransient")}
                  </button>
                </span>
              </div>
              <button class="icon-btn" type="button" aria-label={t("accuracy.dismiss")} onclick={() => (convDismissed = true)}>
                <Icon name="close" />
              </button>
            </div>
          {/if}
          {#if slicesToast}
            <div class="toast" role="status" data-testid="slices-toast">
              <span><Icon name="check" /></span>
              <div class="t-body">
                <span class="t-text">{t("case.slicesCreated", { n: slicesToast.n })}</span>
              </div>
              <button class="btn btn--ghost btn--sm" type="button" data-testid="slices-undo" onclick={undoSliceSeries}>{t("case.slicesUndo")}</button>
              <button class="icon-btn" type="button" aria-label={t("accuracy.dismiss")} onclick={() => (slicesToast = null)}>
                <Icon name="close" />
              </button>
            </div>
          {/if}
          {#if shapeNotice}
            <div class="toast toast--warn" role="status" data-testid="shape-notice">
              <span><Icon name="warn" /></span>
              <div class="t-body">
                <span class="t-text">{t(`notice.${shapeNotice}` as MessageKey)}</span>
              </div>
              <button class="icon-btn" type="button" aria-label={t("accuracy.dismiss")} onclick={() => (shapeNotice = null)}>
                <Icon name="close" />
              </button>
            </div>
          {/if}
          {#if cpuNotice && cpuToastOpen && !embedded}
            <div class="toast" role="status" data-testid="cpu-toast">
              <span><Icon name="cpu" /></span>
              <div class="t-body">
                <span class="t-title">{cpuNotice.title}</span>
                <span class="t-text">{cpuNotice.text}</span>
              </div>
              <button class="icon-btn" type="button" aria-label={t("accuracy.dismiss")} data-testid="cpu-toast-close" onclick={() => (cpuToastOpen = false)}>
                <Icon name="close" />
              </button>
            </div>
          {/if}
          {#if discardToast && !embedded}
            <div class="toast toast--warn" role="status" data-testid="history-discarded">
              <span><Icon name="stepBack" /></span>
              <div class="t-body">
                <span class="t-title">{t("history.discardedTitle")}</span>
                <span class="t-text">{t("history.discardedText", { t: formatSimTime(discardToast.time, locale) })}</span>
              </div>
              <button class="icon-btn" type="button" aria-label={t("accuracy.dismiss")} onclick={() => (discardToast = null)}>
                <Icon name="close" />
              </button>
            </div>
          {/if}
          {#if pwaUpdate}
            <div class="toast" role="status" data-testid="pwa-update">
              <span><Icon name="info" /></span>
              <div class="t-body">
                <span class="t-title">{t("pwa.updateTitle")}</span>
                <span class="t-text">{t("pwa.updateText")}</span>
                <span class="t-action">
                  <button class="btn btn--sm btn--primary" type="button" data-testid="pwa-reload" onclick={() => pwaUpdate?.update()}>
                    {t("pwa.reload")}
                  </button>
                </span>
              </div>
              <button class="icon-btn" type="button" aria-label={t("accuracy.dismiss")} onclick={() => (pwaUpdate = null)}>
                <Icon name="close" />
              </button>
            </div>
          {/if}
          {#if simError}
            <div class="toast toast--error" role="alert" data-testid="sim-error">
              <span><Icon name="error" /></span>
              <div class="t-body">
                <span class="t-title">{t("sim.errorTitle")}</span>
                <span class="t-text">{simError}</span>
              </div>
              <button class="icon-btn" type="button" aria-label={t("accuracy.dismiss")} onclick={() => (simError = null)}>
                <Icon name="close" />
              </button>
            </div>
          {/if}
          {#if accuracyToast && !embedded}
          <div class="toast {accuracyToast.level === 'error' ? 'toast--error' : 'toast--warn'}" role="status" data-testid="accuracy-toast">
            <span><Icon name={accuracyToast.level === "error" ? "error" : "warn"} /></span>
            <div class="t-body">
              <span class="t-title">{accuracyToast.level === "error" ? t("accuracy.toastUnreliable") : t("accuracy.toastCheck")}</span>
              <span class="t-text">{accuracyToast.reasons}</span>
              {#if mode === "interactive"}
                <span class="t-action">
                  <button class="btn btn--sm" type="button" data-testid="switch-accurate" onclick={() => setMode("accurate")}>
                    {t("mode.switchAccurate")}
                  </button>
                </span>
              {/if}
            </div>
            <button class="icon-btn" type="button" aria-label={t("accuracy.dismiss")} onclick={() => (toastDismissed = true)}>
              <Icon name="close" />
            </button>
          </div>
          {/if}
          {#if steadyToast}
          <div
            class="toast {steadyToast.level === 'ok' ? 'toast--ok' : 'toast--error'}"
            role={steadyToast.level === "ok" ? "status" : "alert"}
            data-testid="steady-toast"
            data-level={steadyToast.level}
          >
            <span><Icon name={steadyToast.level === "ok" ? "check" : "error"} /></span>
            <div class="t-body">
              <span class="t-title">{steadyToast.title}</span>
              <span class="t-text">{steadyToast.text}</span>
            </div>
            <button class="icon-btn" type="button" aria-label={t("accuracy.dismiss")} onclick={() => (steadyToast = null)}>
              <Icon name="close" />
            </button>
          </div>
          {/if}
        </div>
      {/if}
      {#if message}
        <div class="ed-hint" role="alert" data-testid="gpu-message">
          <h3>{t(message[0])}</h3>
          <p>{t(message[1], { message: gpu.kind === "error" ? gpu.message : "" })}</p>
        </div>
      {/if}
      {#if gpu.kind === "ok" || gpu.kind === "pending" || cpu}
        <FieldView
          {t}
          {locale}
          doc={shown}
          {selectedId}
          {controller}
          {view}
          bind:canvas
          bind:overlayCanvas
          onResize={(w, h) => (viewport = { w, h })}
          onPointer={(p) => (pointer = p)}
          onDoubleTap={openProps}
          selectedSensor={selectedSensorId}
          {sensorText}
          {selection}
          materialLayer={visual.materialLayer}
          viewOverlay={overlayModel}
          selectedAnnotation={selectedAnnotationId}
          {labelText}
          {fieldGraph}
          particles={live.particles}
          sunBeta={stats.sun?.ready ? stats.sun.beta : null}
          simTime={live.simTime}
          ghosts={origin.ghosts}
        />
        <input bind:this={imageInput} type="file" accept="image/png,image/jpeg,image/svg+xml" hidden data-testid="insert-image-file" onchange={onImageFile} />
        <input bind:this={svgInput} type="file" accept="image/svg+xml,.svg" hidden data-testid="insert-svg-file" onchange={onSvgFile} />
        <input bind:this={traceInput} type="file" accept="image/png,image/jpeg" hidden data-testid="insert-trace-file" onchange={onTraceFile} />
        <input bind:this={meshInput} type="file" accept=".stl,.obj,model/stl,model/obj" hidden data-testid="insert-mesh-file" onchange={onMeshFile} />
        <Legend
          {t}
          {locale}
          colormap={visual.field === "marker" || isHumidityField(visual.field) ? visual.colormap : viewSettings.colormap}
          range={visual.field === "dewPoint" ? visual.speedRange : visual.range}
          unit={units.temperature}
          fixed={!!scaleInfo?.fixed}
          isoStep={isHumidityField(visual.field) ? null : (visual.isotherms?.stepK ?? null)}
          arrows={visual.arrows}
          orientation={layout === "tablet-p" ? "h" : "v"}
          height={layout === "tablet-p" ? undefined : legendH}
          speed={visual.field === "marker" || visual.field === "humidity" ? { min: visual.speedRange.min * 100, max: visual.speedRange.max * 100 } : visual.field !== "temperature" && visual.field !== "dewPoint" ? visual.speedRange : null}
          flowKind={visual.field === "vorticity" ? "vorticity" : visual.field === "energy" ? "energy" : visual.field === "marker" ? "marker" : visual.field === "humidity" ? "humidity" : visual.field === "mixingRatio" ? "mixingRatio" : "speed"}
          tempTitle={visual.field === "dewPoint" ? t("legend.dewPoint") : "T"}
          humidityMarks={isHumidityField(visual.field)}
          {fixedLimits}
          {scaleOpen}
          bind:lockButton={legendLock}
          onOpenScale={() => {
            if (scaleOpen) closeScale();
            else {
              optionsOpen = false;
              scaleOpen = true;
            }
          }}
        >
          {#if scaleOpen && scaleInfo}
            {#key scaleInfo.field}
              <ScalePopover
                {t}
                {locale}
                field={scaleInfo.field}
                title={legendQuantity(scaleInfo.field)}
                unit={units.temperature}
                range={scaleInfo.range}
                fixed={scaleInfo.fixed}
                placement={layout === "tablet-p" ? "above" : "left"}
                onScale={setScale}
                onApplyAll={hasCases ? () => caseCall("case.applyColorScales", {}) : undefined}
                onClose={() => closeScale()}
              />
            {/key}
          {/if}
        </Legend>
        {#if visual.materialLayer === "full" && shown.shapes.length > 0}
          <MaterialLegend {t} doc={shown} />
        {/if}
        {#if templateImage && !embedded}
          <div class="ed-template-bar" role="group" aria-label={t("template.group")} data-testid="template-bar">
            <Icon name="lock" />
            <span class="label">{t("template.label")}</span>
            <input
              class="ed-trace-range"
              type="range"
              min="0"
              max="1"
              step="0.05"
              value={templateImage.opacity ?? 1}
              aria-label={t("template.opacity")}
              title={t("template.opacity")}
              data-testid="template-opacity"
              oninput={(e) => inspectorPreview({ type: "updateAnnotation", id: templateImage.id, changes: { opacity: Number((e.currentTarget as HTMLInputElement).value) } })}
              onchange={(e) => inspectorCommand({ type: "updateAnnotation", id: templateImage.id, changes: { opacity: Number((e.currentTarget as HTMLInputElement).value) } })}
            />
            <button class="btn btn--sm" type="button" title={t("annot.scaleRefHint")} data-testid="template-scale" onclick={() => controller.startImageScale(templateImage.id)}>{t("template.scale")}</button>
            <button class="btn btn--sm" type="button" title={t("template.unlockHint")} data-testid="template-unlock" onclick={() => inspectorCommand({ type: "updateAnnotation", id: templateImage.id, changes: { locked: undefined } })}>
              <Icon name="unlock" />{t("template.unlock")}
            </button>
          </div>
        {/if}
        {#if imageScale && !embedded}
          <div class="ed-path-bar" data-testid="image-scale-bar">
            {#if imageScale.points.length === 2}
              <form
                class="ed-path-wall"
                aria-label={t("imageScale.length")}
                onsubmit={(e) => {
                  e.preventDefault();
                  controller.applyImageScale(scaleLength);
                }}
              >
                <span class="label">{t("imageScale.length")}</span>
                <UnitInput value={scaleLength} kind="length" unit="m" digits={3} {locale} showUnit label={t("imageScale.length")} min={1e-9} testid="image-scale-length" onCommit={(v) => (scaleLength = v)} />
                <button class="btn btn--sm btn--primary" type="submit" data-testid="image-scale-apply">{t("imageScale.apply")}</button>
                <button class="btn btn--sm" type="button" data-testid="image-scale-cancel" onclick={() => controller.cancel()}>{t("imageScale.cancel")}</button>
              </form>
            {/if}
            <div class="ed-tool-hint" role="status" data-testid="image-scale-hint">{t(imageScale.points.length === 0 ? "imageScale.hint0" : imageScale.points.length === 1 ? "imageScale.hint1" : "imageScale.hint2")}</div>
          </div>
        {:else if (tool === "spline" || tool === "polygon") && !embedded}
          <div class="ed-path-bar">
            <div class="ed-path-row">
              <div class="segmented ed-path-mode" role="group" aria-label={t("path.mode")} data-testid="path-mode">
                <button type="button" aria-pressed={segMode === "line"} title={t("path.mode.line.tooltip")} data-testid="path-mode-line" onclick={() => controller.setSegmentMode("line")}>
                  <Icon name="polygon" />{t("path.mode.line")}
                </button>
                <button type="button" aria-pressed={segMode === "spline"} title={t("path.mode.spline.tooltip")} data-testid="path-mode-spline" onclick={(e) => controller.setSegmentMode("spline", e.shiftKey)}>
                  <Icon name="spline" />{t("path.mode.spline")}
                </button>
                <button type="button" aria-pressed={segMode === "arc"} title={t("path.mode.arc.tooltip")} data-testid="path-mode-arc" data-tangent={segMode === "arc" && arcTangent} onclick={() => controller.setSegmentMode("arc")}>
                  <Icon name="arc" />{segMode === "arc" && arcTangent ? t("path.mode.arcTangent") : t("path.mode.arc")}
                </button>
              </div>
              {#if hasOwnImage}
                <div class="segmented ed-path-mode ed-path-magnet" role="group" aria-label={t("path.magnet.group")}>
                  <button type="button" aria-pressed={magnetOn} title={t("path.magnet.tooltip")} data-testid="path-magnet" onclick={() => controller.toggleMagnet()}>
                    <Icon name="magnet" />{t("path.magnet")}
                  </button>
                </div>
              {/if}
              {#if !anchorDraft}
              <div class="ed-path-wall" role="group" aria-label={t("wall.group")} data-testid="path-wall" onpointerenter={() => controller.setWallPreview(true)} onpointerleave={() => controller.setWallPreview(false)} onfocusin={() => controller.setWallPreview(true)} onfocusout={() => controller.setWallPreview(false)}>
                <span class="label">{t("wall.label")}</span>
                <UnitInput value={wallSet.thickness} kind="length" {locale} showUnit label={t("wall.thickness")} min={1e-9} testid="wall-thickness" onScrub={(v) => controller.setWall({ thickness: v })} onCommit={(v) => controller.setWall({ thickness: v })} />
                <div class="segmented" role="group" aria-label={t("wall.align")}>
                  {#each ["left", "center", "right"] as const as a (a)}
                    <button type="button" aria-pressed={wallSet.align === a} title={t(`wall.align.${a}.tooltip`)} data-testid={`wall-align-${a}`} onclick={() => controller.setWall({ align: a })}>{t(`wall.align.${a}`)}</button>
                  {/each}
                </div>
                <div class="segmented" role="group" aria-label={t("wall.cap")}>
                  {#each ["butt", "round"] as const as c (c)}
                    <button type="button" aria-pressed={wallSet.cap === c} data-testid={`wall-cap-${c}`} onclick={() => controller.setWall({ cap: c })}>{t(`wall.cap.${c}`)}</button>
                  {/each}
                </div>
                <button class="btn btn--sm" type="button" disabled={!wallReady} title={t("wall.finish.tooltip")} data-testid="path-wall-finish" onclick={() => controller.finishWall()}>{t("wall.finish")}</button>
              </div>
              {/if}
            </div>
            {#if anchorDraft}
              <!-- Entwurf nach dem Schließen mit Kantenfang (Task_82) -->
              <div class="ed-path-draft" role="group" aria-label={t("path.draft.apply")} data-testid="path-draft">
                <div class="ed-tool-hint" role="status" data-testid="path-draft-hint">{t("path.draft.hint")}</div>
                <button class="btn btn--sm btn--primary" type="button" title={t("path.draft.apply.tooltip")} data-testid="path-draft-apply" onclick={() => controller.commitDraft()}>{t("path.draft.apply")}</button>
                <button class="btn btn--sm" type="button" title={t("path.draft.discard.tooltip")} data-testid="path-draft-discard" onclick={() => controller.cancel()}>{t("path.draft.discard")}</button>
              </div>
            {:else if segMode === "arc"}
              <div class="ed-tool-hint" role="status" data-testid="arc-hint">{t(arcTangent ? "arc.hintTangent" : "arc.hint")}</div>
            {:else if tool === "spline"}
              <div class="ed-tool-hint" role="status" data-testid="spline-hint">{t("spline.hint")}</div>
            {:else}
              <div class="ed-tool-hint" role="status" data-testid="path-hint">{t("path.hint")}</div>
            {/if}
          </div>
        {/if}
        {#if shown.shapes.length === 0 && ready && !embedded}
          {#if !emptyHintClosed}
          <div class="ed-hint" data-testid="empty-hint">
            <button class="icon-btn ed-hint-close" type="button" aria-label={t("console.close")} data-testid="empty-hint-close" onclick={() => (emptyHintClosed = true)}>
              <Icon name="close" />
            </button>
            <h3>{t("empty.title")}</h3>
            <p>{t("empty.text")}</p>
            <div class="ds-row">
              <button class="btn btn--primary" type="button" onclick={() => setTool("rect")}>
                <Icon name="rect" />{t("empty.draw")}<span class="kbd kbd--on-accent">R</span>
              </button>
              <button class="btn" type="button" data-testid="empty-examples" onclick={() => (galleryOpen = true)}>{t("empty.examples")}</button>
            </div>
          </div>
          {/if}
          <div class="ed-amb">
            <span class="badge amb-chip">{t("empty.ambient", { v: formatQuantity(toUnit(shown.initialTemperature, "temperature", units.temperature), units.temperature, locale, 1) })}</span>
          </div>
        {/if}
      {/if}
    </div>
  </section>

  {#if embedded}
    {#if embed.sensors}
      <MeasurePanel
        {t}
        {locale}
        {sensors}
        values={sensorValues}
        log={runtime?.log ?? emptyLog}
        revision={stats.logRevision}
        historyCursor={historyCursorTime}
        units={measureUnits}
        {balance}
        water={stats.flow?.water ?? null}
        {verdict}
        numbers={flowNumbers}
        directions={sensorDirections}
        parts={sensorPartsMap}
        thermostats={thermostatRows}
        selectedSensor={selectedSensorId}
        onSelectSensor={selectSensorFromList}
        onAddSensor={() => {}}
        onExportCsv={exportCsv}
      />
    {/if}
  {:else if layout === "desktop" || layout === "compact"}
    <Inspector
      {t}
      {locale}
      doc={shown}
      {selected}
      bind:tab
      gridSize={doc.grid.nx}
      bind:stepsPerFrame
      {gridOptions}
      stepOptions={STEP_OPTIONS}
      disabled={!ready}
      onCommand={inspectorCommand}
      onPreview={inspectorPreview}
      onConvertImage={convertImage}
      onTraceImage={traceAnnotation}
      onScaleImage={(id) => controller.startImageScale(id)}
      onGridSize={setGridSize}
      onDelete={deleteSelected}
      {units}
      onUnits={setUnits}
      history={{ value: historySetting === null ? "default" : String(historySetting), options: historyOptions, onChange: setHistorySetting }}
      onOpenLibrary={(target) => (libraryTarget = target)}
      {selectedSensor}
      {selectedAnnotation}
      sensorValue={selectedSensor ? (sensorText.get(selectedSensor.id) ?? "–") : "–"}
      selectionCount={selection.length}
      {nodeMode}
      {nodeSelection}
      onShapeAction={shapeAction}
      onFillet={filletAction}
      onSmooth={smoothAction}
      {outletPicking}
      onOutletPick={(on) => controller.setOutletPick(on)}
      brush={tool === "heat" ? { radius: brushRadius(), power: brushSettings.power } : null}
      onBrush={(b) => (brushSettings = b)}
    />
    <MeasurePanel
      {t}
      {locale}
      {sensors}
      values={sensorValues}
      log={runtime?.log ?? emptyLog}
      revision={stats.logRevision}
      historyCursor={historyCursorTime}
      units={measureUnits}
      {balance}
      water={stats.flow?.water ?? null}
      {verdict}
      numbers={flowNumbers}
      directions={sensorDirections}
        parts={sensorPartsMap}
      thermostats={thermostatRows}
      selectedSensor={selectedSensorId}
      onSelectSensor={selectSensorFromList}
      onAddSensor={addSensorFromPanel}
      onExportCsv={exportCsv}
      collapsible={layout === "compact"}
      bind:collapsed={bottomCollapsed}
    />
    <StatusBar
      {t}
      {locale}
      {gpu}
      gridSize={stats.grid?.nx ?? doc.grid.nx}
      gridNy={stats.grid?.ny ?? doc.grid.ny}
      stepsPerSecond={stats.stepsPerSecond}
      plan={stats.plan}
      dx={doc.domain.width / doc.grid.nx}
      realtimeFactor={stats.realtimeFactor}
      stepCount={live.stepCount}
      {pointer}
      {pointerMaterial}
      pointerT={stats.pointerT !== null ? formatSensorValue("thermometer", stats.pointerT, measureUnits, locale) : ""}
      {pointerExtra}
      cpu={cpu ? (cpu.reason === "forced" ? "forced" : "fallback") : null}
      cpuMaxGrid={CPU_MAX_GRID}
      flow={stats.flow}
      radiation={stats.radiation}
      sun={stats.sun}
      mcp={mcpStatus === "connected"}
    />
  {:else}
    {#if layout === "tablet-l"}
      <nav class="ed-rail" aria-label={t("panel.properties")}>
        <button class="ed-railbtn" type="button" aria-pressed={panel === "props"} data-testid="rail-props" onclick={() => (panel = panel === "props" ? null : "props")}>
          <Icon name="panelR" /><span>{t("panel.properties")}</span>
        </button>
        <button class="ed-railbtn" type="button" aria-pressed={panel === "readings"} onclick={() => (panel = panel === "readings" ? null : "readings")}>
          <Icon name="chart" /><span>{t("panel.readings")}</span>
        </button>
        <button class="ed-railbtn" type="button" aria-pressed={panel === "view"} onclick={() => (panel = panel === "view" ? null : "view")}>
          <Icon name="sliders" /><span>{t("panel.view")}</span>
        </button>
      </nav>
      <footer class="ed-strip">
        {#if sensors.length === 0}
          <div class="meta"><span>{t("bottom.sensors")}</span><b>{t("bottom.sensorsEmpty")}</b></div>
        {:else}
          <div class="graph"><SensorGraph {t} {locale} log={runtime?.log ?? emptyLog} revision={stats.logRevision} {sensors} units={measureUnits} cursor={historyCursorTime} spark /></div>
          {#each [sensors.slice(0, 2), sensors.slice(2, 4)].filter((g) => g.length > 0) as group}
            <div class="meta">
              {#each group as s (s.id)}
                {@const i = sensors.indexOf(s)}
                <span><i class="swatch strip-swatch" style:background="var(--series-{seriesColor(i)})"></i> {s.id} <b>{sensorText.get(s.id)}</b></span>
              {/each}
            </div>
          {/each}
        {/if}
        <div class="meta">
          <span>{t("balance.error")}</span>
          {#if balance && Number.isFinite(balance.relError)}
            {@const lv = verdict.checks[0]?.level ?? "none"}
            <span class="badge {lv === 'ok' ? 'badge--ok' : lv === 'warn' ? 'badge--warn' : lv === 'error' ? 'badge--error' : ''}"><span class="dot"></span><span class="num">{formatPercent(balance.relError, locale)}</span></span>
          {:else}<b>–</b>{/if}
        </div>
        <button class="icon-btn" type="button" aria-label={t("panel.readings")} title={t("panel.readings")} onclick={() => (panel = panel === "readings" ? null : "readings")}>
          <Icon name="chevUp" />
        </button>
        <span class="ed-spacer"></span>
        <div class="meta strip-right">
          <span><span class="badge status-badge {cpu ? 'badge--warn' : gpu.kind === 'ok' ? (gpu.summary.isFallback ? 'badge--warn' : 'badge--ok') : ''}" data-testid="strip-backend" title={cpu ? t("status.cpuTitle") : undefined}><span class="dot"></span>{cpu ? "CPU" : "GPU"}</span></span>
          <span data-testid="step-count"><b>{Number.isFinite(stats.stepsPerSecond) ? formatInteger(stats.stepsPerSecond, locale) : "–"}</b> {t("status.stepsPerSecond", { v: "" }).trim()}, {formatInteger(doc.grid.nx, locale)} × {formatInteger(doc.grid.ny, locale)}</span>
        </div>
      </footer>
    {:else}
      <nav class="ed-dock" aria-label={t("toolbar.label")}>
        <ToolBar {t} {tool} onTool={setTool} horizontal {sensorKind} onInsert={insertObject} />
        <span class="ed-spacer"></span>
        <button class="ed-railbtn" type="button" aria-pressed={panel === "view"} onclick={() => (panel = panel === "view" ? null : "view")}>
          <Icon name="sliders" /><span>{t("panel.view")}</span>
        </button>
        <button class="ed-railbtn" type="button" aria-pressed={panel === "props"} data-testid="rail-props" onclick={() => (panel = panel === "props" ? null : "props")}>
          <Icon name="panelB" /><span>{t("panel.properties")}</span>
        </button>
      </nav>
    {/if}
    {#if panel === "view"}
      <div class="ed-pop" role="dialog" aria-label={t("panel.view")}>
        <h4>{t("panel.view")}</h4>
        <div class="field">{@render fieldSwitch()}</div>
        <div class="field"><span class="label">{t("view.colorScale")}</span>
          <Select
            value={viewSettings.colormap}
            options={colormapOptions}
            label={t("view.colorScale")}
            testid="colormap"
            onchange={(v) => updateView({ colormap: v })}
          />
        </div>
        {@render overlaySwitches()}
        <ViewOptions {t} {locale} settings={viewSettings} unit={units.temperature} scale={scaleInfo} onScale={setScale} isoAutoStep={isoAutoStep} onChange={updateView} {extrasBlocked} objectSnap={editorSettings.objectSnap} onObjectSnap={(v) => updateEditor({ objectSnap: v })} origin={hasCases ? editorSettings.origin : undefined} onOrigin={setOrigin} />
        <div class="ed-zoom">
          <button class="icon-btn" type="button" aria-label={t("view.zoomOut")} onclick={() => zoomBy(0.8)}><Icon name="minus" /></button>
          <span class="num zoom-level">{zoomText}</span>
          <button class="icon-btn" type="button" aria-label={t("view.zoomIn")} onclick={() => zoomBy(1.25)}><Icon name="plus" /></button>
          <button class="icon-btn" type="button" aria-label={t("view.fit")} onclick={() => (custom = null)}><Icon name="fit" /></button>
        </div>
      </div>
    {:else if panel === "props" || panel === "readings"}
      <div
        class="ed-sheet"
        class:ed-sheet--right={layout === "tablet-l" && panel === "props"}
        role="dialog"
        aria-label={panel === "props" ? t("panel.properties") : t("panel.readings")}
        data-testid="sheet"
      >
        {#if layout === "tablet-p"}<div class="ed-grip"></div>{/if}
        <div class="tabs" role="tablist">
          {#if layout === "tablet-p" || panel === "props"}
            <button class="tab" role="tab" type="button" aria-selected={panel === "props" && sheetTab === "object"} onclick={() => ((panel = "props"), (sheetTab = "object"), (tab = "object"))}>{t("inspector.object")}</button>
          {/if}
          {#if layout === "tablet-p" || panel === "readings"}
            <button class="tab" role="tab" type="button" aria-selected={panel === "readings"} onclick={() => (panel = "readings")}>{t("panel.readings")}</button>
          {/if}
          {#if layout === "tablet-p" || panel === "props"}
            <button class="tab" role="tab" type="button" aria-selected={panel === "props" && sheetTab === "scene"} onclick={() => ((panel = "props"), (sheetTab = "scene"), (tab = "scene"))}>{t("inspector.scene")}</button>
          {/if}
          <span class="ed-spacer"></span>
          <button class="icon-btn" type="button" aria-label={t("panel.close")} onclick={() => (panel = null)}><Icon name="close" /></button>
        </div>
        <div class="ed-sheet-body">
          {#if panel === "props"}
            <Inspector
              {t}
              {locale}
              doc={shown}
              {selected}
              tab={sheetTab === "scene" ? "scene" : "object"}
              gridSize={doc.grid.nx}
              bind:stepsPerFrame
              {gridOptions}
              stepOptions={STEP_OPTIONS}
              disabled={!ready}
              variant="sheet"
              hideTabs
              onCommand={inspectorCommand}
              onPreview={inspectorPreview}
              onConvertImage={convertImage}
      onTraceImage={traceAnnotation}
      onScaleImage={(id) => controller.startImageScale(id)}
              onGridSize={setGridSize}
              onDelete={deleteSelected}
              {units}
              onUnits={setUnits}
              history={{ value: historySetting === null ? "default" : String(historySetting), options: historyOptions, onChange: setHistorySetting }}
              onOpenLibrary={(target) => (libraryTarget = target)}
              {selectedSensor}
              {selectedAnnotation}
              sensorValue={selectedSensor ? (sensorText.get(selectedSensor.id) ?? "–") : "–"}
              selectionCount={selection.length}
              {nodeMode}
              {nodeSelection}
              onShapeAction={shapeAction}
              onFillet={filletAction}
              onSmooth={smoothAction}
              {outletPicking}
              onOutletPick={(on) => controller.setOutletPick(on)}
              brush={tool === "heat" ? { radius: brushRadius(), power: brushSettings.power } : null}
              onBrush={(b) => (brushSettings = b)}
            />
          {:else}
            <MeasurePanel
              {t}
              {locale}
              {sensors}
              values={sensorValues}
              log={runtime?.log ?? emptyLog}
              revision={stats.logRevision}
              historyCursor={historyCursorTime}
              units={measureUnits}
              {balance}
        water={stats.flow?.water ?? null}
              {verdict}
              numbers={flowNumbers}
              directions={sensorDirections}
        parts={sensorPartsMap}
              thermostats={thermostatRows}
              selectedSensor={selectedSensorId}
              onSelectSensor={selectSensorFromList}
              onAddSensor={addSensorFromPanel}
              onExportCsv={exportCsv}
            />
          {/if}
        </div>
      </div>
    {/if}
  {/if}
  {#if galleryOpen && dialogs.GalleryDialog}
    <dialogs.GalleryDialog
      {t}
      {locale}
      device={gpu.kind === "ok" ? gpu.device : null}
      {mode}
      onOpen={(g) => {
        galleryOpen = false;
        lesson = null;
        // Task_56: Projektbeispiele öffnen mit allen Varianten (wie Datei → Öffnen)
        withGallery(({ galleryProject }) => loadProject(galleryProject(g)));
      }}
      onLesson={(l) => {
        galleryOpen = false;
        openLessonStep(l, 0);
      }}
      onClose={() => (galleryOpen = false)}
    />
  {/if}
  {#if outlineImport && dialogs.OutlineImportDialog}
    <dialogs.OutlineImportDialog
      {t}
      {locale}
      doc={history.doc}
      source={outlineImport.source}
      sourceName={outlineImport.name}
      initial={outlineImport.initial}
      series={outlineImport.series?.data.items.length ?? 0}
      targets={!!outlineImport.single}
      onApply={applyImport}
      onClose={() => {
        outlineImport = null;
        traceHide = null;
      }}
    />
  {/if}
  {#if meshSlice && dialogs.MeshSliceDialog}
    <dialogs.MeshSliceDialog
      {t}
      {locale}
      mesh={meshSlice.mesh}
      name={meshSlice.name}
      reslice={meshSlice.reslice ? { axis: meshSlice.reslice.axis, position: meshSlice.reslice.position, unit: meshSlice.reslice.unit } : null}
      onNext={onMeshNext}
      onReslice={applyReslice}
      onClose={() => (meshSlice = null)}
    />
  {/if}
  {#if tracing && dialogs.TraceDialog}
    <dialogs.TraceDialog
      {t}
      {locale}
      image={tracing.image}
      name={tracing.annotation.id}
      onNext={onTraceNext}
      onClose={() => (tracing = null)}
    />
  {/if}
  {#if optimizeOpen && dialogs.OptimizeDialog}
    <dialogs.OptimizeDialog
      {t}
      {locale}
      tempUnit={units.temperature}
      colormap={viewSettings.colormap}
      doc={optimize?.running ? (project.cases.find((c) => c.id === optimize?.base)?.scene ?? doc) : doc}
      baseName={project.cases.find((c) => c.id === (optimize?.running ? optimize.base : project.active))?.name ?? ""}
      run={runSettings}
      opt={optimize}
      onStart={(input) => void runOptimizeUi(input)}
      onCancel={() => cancelOptimize(apiHost)}
      onAdopt={(o) => void adoptOptimizeUi(o)}
      onClose={() => (optimizeOpen = false)}
    />
  {/if}
  {#if compareOpen && dialogs.CompareDialog}
    <dialogs.CompareDialog
      {t}
      {locale}
      tempUnit={units.temperature}
      colormap={viewSettings.colormap}
      cases={project.cases.map((c) => ({ id: c.id, name: c.name, status: caseStatus[c.id] ?? "missing", ...(c.result ? { result: c.result } : {}), ...(c.scene.colorScales ? { colorScales: c.scene.colorScales } : {}) }))}
      run={runSettings}
      compare={project.compare ?? {}}
      runState={caseRun}
      onRunAll={() => void runCasesUi({ all: true })}
      onCancel={() => cancelCaseRun(apiHost)}
      onSetRun={(r) => caseCall("case.setRunSettings", { ...r })}
      onSetCompare={(c) => caseCall("case.setCompare", { ...c })}
      onCsv={(text) => downloadText(`${project.name || "heat2d"}-vergleich.csv`, text, "text/csv")}
      onReport={(target) => {
        reportCompare = { target };
        compareOpen = false;
        reportOpen = true;
      }}
      onClose={() => (compareOpen = false)}
    />
  {/if}
  {#if svgDrop}
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div class="ed-scrim" onkeydown={(e) => e.key === "Escape" && (svgDrop = null)} onpointerdown={(e) => e.target === e.currentTarget && (svgDrop = null)}>
      <div class="dialog" role="dialog" aria-modal="true" aria-label={t("import.dropTitle")} data-testid="svg-drop-dialog">
        <div class="dialog-head">{t("import.dropTitle")}</div>
        <div class="dialog-body"><p>{t("import.dropText", { name: svgDrop.name })}</p></div>
        <div class="dialog-foot ed-import-choice">
          <button class="btn" type="button" data-testid="svg-drop-image" onclick={() => dropAs("image")}>{t("import.asImage")}</button>
          <button class="btn btn--primary" type="button" data-testid="svg-drop-bodies" onclick={() => dropAs("bodies")}>{t("import.asBodies")}</button>
        </div>
      </div>
    </div>
  {/if}
  {#if xformOpen && dialogs.TransformAllDialog}
    <dialogs.TransformAllDialog
      {t}
      {locale}
      onApply={(p) => {
        xformOpen = false;
        const r = api.callSync("scene.transformAll", {
          scale: p.scale,
          dx: p.dx,
          dy: p.dy,
          ...(p.origin === "zero" ? { origin: { x: 0, y: 0 } } : {}),
        });
        if (!r.ok) fileError = { title: t("xform.title"), text: r.error.message };
      }}
      onClose={() => (xformOpen = false)}
    />
  {/if}
  {#if shareOpen && dialogs.ShareDialog}
    <dialogs.ShareDialog
      {t}
      makeUrl={makeShareUrl}
      onExport={exportFile}
      videoSupported={videoMimeType() !== null}
      historyFrames={Math.min(600, historyPositions(stats.history.entries).length)}
      onClose={() => (shareOpen = false)}
      droppedImages={shareableScene(shown).droppedImages}
      activeCaseName={project.cases.length > 1 ? (project.cases.find((c) => c.id === project.active)?.name ?? null) : null}
    />
  {/if}
  {#if reportOpen && dialogs.ReportDialog}
    <dialogs.ReportDialog
      {t}
      {locale}
      sceneName={shown.name}
      settings={reportSettings}
      logo={reportLogo}
      snapshot={async () => (await import("../api/report")).reportInputFromHost(apiHost)}
      render={async (m, f) => (await import("../api/report")).renderReport(apiHost, m, f)}
      save={(name, mime, bytes) => saveReportFile(name, mime, bytes)}
      onSettings={(s) => {
        reportSettings = s;
        write(REPORT_SETTINGS_KEY, serializeReportSettings(s));
      }}
      onLogo={setReportLogo}
      compare={{
        cases: project.cases.map((c) => ({ id: c.id, name: c.name, status: caseStatus[c.id] ?? "missing" })),
        ...(project.compare?.reference !== undefined ? { reference: project.compare.reference } : {}),
        target: reportCompare?.target ?? null,
        snapshot: async (sel) =>
          (await import("../api/report-compare")).compareReportInputFromHost(apiHost, {
            ids: sel.ids,
            reference: sel.reference,
            target: null,
            choice: { fields: sel.fields },
          }),
        runMissing: (ids) => runCasesUi({ ids }),
        ...(project.compare?.choice ? { choice: project.compare.choice } : {}),
        onChoice: (choice) => caseCall("case.setCompare", { ...(project.compare ?? {}), choice }),
      }}
      initialMode={reportCompare ? "compare" : "single"}
      onClose={() => {
        reportOpen = false;
        reportCompare = null;
      }}
    />
  {/if}
  {#if mcpOpen && dialogs.McpDialog}
    <dialogs.McpDialog
      {t}
      status={mcpStatus}
      error={mcpError}
      calls={mcpCalls}
      port={mcpPort}
      onConnect={mcpConnect}
      onDisconnect={mcpDisconnect}
      onClose={() => (mcpOpen = false)}
    />
  {/if}
  {#if libraryTarget}
    <MaterialLibrary
      {t}
      {locale}
      doc={shown}
      target={libraryTarget}
      onCommand={inspectorCommand}
      onClose={() => (libraryTarget = null)}
    />
  {/if}
</div>

<style>
  /* Ansicht-Leiste mit Feld-Umschalter (Strömung): enger, Beschriftungen nur als aria-label, damit die
     Farbskala-Auswahl bei 1440 px nicht unter die Schalter rutscht */
  .ed-viewbar--dense {
    gap: var(--space-3);
  }
  .ed-viewbar--dense > :global(.label) {
    display: none;
  }
  /* Strömungsszenen mit Feld „Energie“ (Task_33): Farbskala nur als Verlauf (Name im Menü und als
     aria-label), engerer Abstand – sonst läuft die Leiste bei 1440 px über */
  .ed-viewbar--flow {
    gap: var(--space-2);
  }
  .ed-viewbar--flow > :global(.sel-anchor > .select) {
    width: 64px;
  }
  .ed-viewbar--flow > :global(.sel-anchor > .select .sel-value) {
    font-size: 0;
  }
  .ed-viewbar--flow > :global(.sel-anchor > .sel-menu) {
    right: auto;
    width: max-content;
    min-width: 100%;
  }
  /* Einbettung (Task_20): nur Feld, optional Zeitsteuerung oben und Messwerte unten */
  .ed--embed {
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: minmax(0, 1fr);
    grid-template-areas: "canvas";
  }
  .ed--embed.ed--embed-time {
    grid-template-rows: 52px minmax(0, 1fr);
    grid-template-areas: "time" "canvas";
  }
  .ed--embed.ed--embed-sensors {
    grid-template-rows: minmax(0, 1fr) 212px;
    grid-template-areas: "canvas" "bottom";
  }
  /* ohne Ansicht-Leiste: die Bühne füllt den ganzen Feldbereich */
  .ed--embed :global(.ed-canvas) {
    grid-template-rows: minmax(0, 1fr);
  }
  .ed--embed.ed--embed-time.ed--embed-sensors {
    grid-template-rows: 52px minmax(0, 1fr) 212px;
    grid-template-areas: "time" "canvas" "bottom";
  }
  .file-toast {
    position: absolute;
    right: var(--space-4);
    bottom: var(--space-4);
    z-index: var(--z-popover);
  }
  .zoom-level {
    min-width: var(--space-12);
    text-align: center;
  }
  .kbd--on-accent {
    background: transparent;
    color: inherit;
    border-color: currentColor;
  }
  .amb-chip {
    background: color-mix(in srgb, var(--overlay-chip) 88%, transparent);
    color: var(--overlay-chip-text);
  }
  .ed-sheet-body :global(.ed-insp) {
    height: 100%;
  }
  .ed-sheet-body :global(.ed-bottom) {
    display: grid;
    grid-template-columns: 1fr;
  }
  .strip-right {
    text-align: right;
  }
  .strip-swatch {
    display: inline-block;
  }
</style>
