<script lang="ts">
import { onMount, untrack } from "svelte";
import { HeatApi } from "../api/api";
import type { ApiHost } from "../api/host";
import { type LinkStatus, McpLink } from "../api/mcp-link";
import { MCP_DEFAULT_PORT } from "../api/mcp-protocol";
import { ScriptHost } from "../api/script/host";
import { workerConnector } from "../api/script/worker-connector";
import { applyCommand, type Command } from "../core/scene/commands";
import sunExampleScene from "../core/scene/examples/haus-sonne.json?raw";
import flowExampleScene from "../core/scene/examples/kanal-hindernis.json?raw";
import exampleScene from "../core/scene/examples/kupferstab.json?raw";
import { SceneHistory } from "../core/scene/history";
import { nextSensorId, sceneSensors } from "../core/scene/sensors";
import { parseScene } from "../core/scene/serialize";
import { decodeShareFragment, type EmbedOptions, embedOptionsFromUrl, shareUrl } from "../core/scene/share";
import { type SceneDocument, type SensorKind, type Shape, sceneDepth } from "../core/scene/types";
import { COLORMAP_NAMES, colormapGradient } from "../render/colormap";
import { autoIsoStep, type ColorRange, legendModel } from "../render/scale";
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
import { fieldCsv, fieldVtk } from "../sim/field-export";
import { FlowSceneError, sceneFluid } from "../sim/flow-scene";
import type { NavigatorLike } from "../sim/gpu/detect";
import { createGpuContext, type GpuContext } from "../sim/gpu/gpu-context";
import { accuracyOf, flowNumbers as flowNumbersOf } from "../sim/metrics";
import { type AccuracyMode, MODES } from "../sim/modes";
import { SingularProblemError } from "../sim/ref/implicit";
import type { RegimeResult } from "../sim/regime";
import { sensorCsv } from "../sim/sensors/csv";
import { SensorLog } from "../sim/sensors/log";
import type { SteadyResult } from "../sim/solver";
import FieldView from "./components/FieldView.svelte";
import GalleryDialog from "./components/GalleryDialog.svelte";
import Icon from "./components/Icon.svelte";
import Inspector from "./components/Inspector.svelte";
import Legend from "./components/Legend.svelte";
import MaterialLibrary from "./components/MaterialLibrary.svelte";
import McpDialog from "./components/McpDialog.svelte";
import MeasurePanel from "./components/MeasurePanel.svelte";
import type { MenuEntry } from "./components/MenuButton.svelte";
import ScriptConsole from "./components/ScriptConsole.svelte";
import Select from "./components/Select.svelte";
import SensorGraph from "./components/SensorGraph.svelte";
import ShareDialog, { type ExportKind } from "./components/ShareDialog.svelte";
import StatusBar from "./components/StatusBar.svelte";
import SteadyButton from "./components/SteadyButton.svelte";
import Switch from "./components/Switch.svelte";
import TimeControls, { type Timing } from "./components/TimeControls.svelte";
import ToolBar from "./components/ToolBar.svelte";
import TopBar from "./components/TopBar.svelte";
import ViewOptions from "./components/ViewOptions.svelte";
import { CpuRuntime } from "./cpu-runtime";
import { desktopSmoke } from "./desktop";
import { DISPLAY_UNITS_STORAGE_KEY, type DisplayUnits, parseDisplayUnits } from "./display-units";
import { downloadBlob, downloadText } from "./download";
import {
  EditorController,
  type EditorHost,
  isSensorTool,
  SENSOR_TOOLS,
  type Tool,
} from "./editor/controller";
import { type EditorLayout, layoutFor } from "./editor/layout";
import type { MaterialTarget } from "./editor/materials";
import { nextShapeId, type ShapeKind } from "./editor/shape-ops";
import { shortcutFor } from "./editor/shortcuts";
import { snapStep } from "./editor/units";
import { fitView, type View, zoomAt, zoomPercent } from "./editor/viewport";
import { fieldPng, fieldPngWithLegend } from "./field-image";
import { type GpuState, gpuMessage } from "./gpu-state";
import { formatInteger, formatNumber, formatQuantity, formatScientific } from "./i18n/format";
import { createTranslator, LOCALE_STORAGE_KEY, type Locale, parseLocale } from "./i18n/translate";
import { formatPercent, formatSensorValue, type MeasureUnits } from "./measure/format";
import { seriesColor } from "./measure/graph";
import { loadMode, saveMode } from "./mode-setting";
import { type PwaHandle, registerPwa } from "./pwa";
import type { Runtime } from "./runtime";
import { openSceneFile, saveSceneFile, sceneFileName } from "./scene-file";
import { type RuntimeStats, SimRuntime } from "./sim-runtime";
import {
  nextThemePreference,
  parseThemePreference,
  resolveTheme,
  THEME_STORAGE_KEY,
  type ThemePreference,
} from "./theme/theme";
import {
  parseSpeedSetting,
  parseTimeMode,
  type SpeedSetting,
  TIME_SETTINGS_STORAGE_KEY,
  type TimeMode,
} from "./time-control";
import { recordCanvas, videoExtension, videoMimeType } from "./video";
import {
  parseViewSettings,
  resolveVisual,
  serializeViewSettings,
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
/** Ansichtseinstellungen der Feldvisualisierung (Task_10) – Einstellung, nicht Teil der Szene */
let viewSettings = $state<ViewSettings>(parseViewSettings(read(VIEW_SETTINGS_STORAGE_KEY)));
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

// Dokumentmodell: Beispielszene aus JSON, Änderungen nur über Kommandos (Undo/Redo)
const history = new SceneHistory(parseScene(exampleScene));
let doc = $state.raw<SceneDocument>(history.doc);
let savedDoc = $state.raw<SceneDocument>(history.doc);
/** Zwischenstand während einer Geste (ohne Historie); die Simulation rechnet live damit */
let preview = $state.raw<SceneDocument | null>(null);
const shown = $derived(preview ?? doc);
let canUndo = $state(false);
let canRedo = $state(false);
let fileError = $state<{ title: string; text: string } | null>(null);
let selectedId = $state<string | null>(null);
let selectedSensorId = $state<string | null>(null);
let tab = $state<"object" | "scene">("scene");
history.subscribe((d) => {
  doc = d;
  canUndo = history.canUndo;
  canRedo = history.canRedo;
  if (selectedId && !d.shapes.some((s) => s.id === selectedId)) selectedId = null;
  if (selectedSensorId && !sceneSensors(d).some((s) => s.id === selectedSensorId)) selectedSensorId = null;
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
let stats = $state<RuntimeStats>({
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
});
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
  COLORMAP_NAMES.map((c) => ({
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
    ? { maxSpeed: stats.flow.maxSpeed, maxVorticity: stats.flow.maxVorticity }
    : null,
);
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
const visual = $derived.by(() => {
  const v = resolveVisual(
    viewSettings,
    units.temperature,
    stats.field,
    lastAuto,
    shown.initialTemperature,
    flowView,
  );
  return v;
});
$effect(() => {
  if (viewSettings.rangeMode === "auto") lastAuto = visual.range;
});
const isoAutoStep = $derived(autoIsoStep(visual.range.min, visual.range.max));
$effect(() => {
  const v = visual;
  runtime?.setVisual(v);
});
function toggleRangeFixed() {
  if (viewSettings.rangeMode === "fixed") updateView({ rangeMode: "auto" });
  else updateView({ rangeMode: "fixed", fixedMin: visual.range.min, fixedMax: visual.range.max });
}
function onWindowPointer(e: PointerEvent) {
  if (optionsOpen && optsAnchor && !optsAnchor.contains(e.target as Node)) optionsOpen = false;
}
const selected = $derived(shown.shapes.find((s) => s.id === selectedId) ?? null);

// Editor-Gesten
let clipboard: Shape | null = null;
/** leerer Verlauf, solange keine Laufzeit besteht */
const emptyLog = new SensorLog(8);
let tool = $state<Tool>("select");
const KIND_NAME: Record<ShapeKind, "shape.rect" | "shape.ellipse" | "shape.polygon"> = {
  rect: "shape.rect",
  ellipse: "shape.ellipse",
  polygon: "shape.polygon",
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
    if (id) selectedSensorId = null;
    tab = id || selectedSensorId ? "object" : "scene";
  },
  selectedSensor: () => selectedSensorId,
  selectSensor: (id) => {
    selectedSensorId = id;
    if (id) {
      selectedId = null;
      tab = "object";
    } else if (!selectedId) tab = "scene";
  },
  newSensorName: (kind, id) => `${t(SENSOR_NAME[kind])} ${id.slice(1)}`,
  newShapeDefaults: (kind) => {
    const n = history.doc.shapes.filter((s) => s.geometry.kind === kind).length + 1;
    return { name: `${t(KIND_NAME[kind])} ${n}`, material: defaultMaterial(history.doc) };
  },
};
const SENSOR_NAME: Record<
  SensorKind,
  "sensor.thermometer" | "sensor.heatFlux" | "sensor.areaMean" | "sensor.anemometer"
> = {
  thermometer: "sensor.thermometer",
  heatFlux: "sensor.heatFlux",
  areaMean: "sensor.areaMean",
  anemometer: "sensor.anemometer",
};
// Kommando-API (Task_18): Oberfläche, Skriptkonsole und (Task_19) MCP nutzen dieselben Kommandos
/** Zeitgrenze des Planers (simulierte Zeit), an jede neue Laufzeit weitergegeben */
let timeLimit = Number.POSITIVE_INFINITY;
const apiHost: ApiHost = {
  doc: () => history.doc,
  execute: (cmd) => history.execute(cmd),
  undo: () => history.undo(),
  redo: () => history.redo(),
  load: (d) => {
    loadDoc(d);
    return history.doc;
  },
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
  image: async (maxSize) => {
    const f = await runtime?.readField();
    const v = untrack(() => visual);
    return f ? fieldPng(f, { colormap: v.colormap, range: v.range }, maxSize) : null;
  },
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
function mcpConnect(port: number) {
  mcpLink?.close();
  mcpPort = port;
  write(MCP_PORT_KEY, String(port));
  const link = new McpLink(api, `ws://127.0.0.1:${port}`);
  link.onStatus = (s) => {
    mcpStatus = s;
    mcpError = link.error;
    mcpCalls = link.calls;
  };
  link.onCall = () => {
    mcpCalls = link.calls;
  };
  mcpLink = link;
  link.connect().catch(() => {});
}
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
/** Galerie und Validierung (Task_21) */
let galleryOpen = $state(false);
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
async function exportFile(kind: ExportKind, seconds: number): Promise<void> {
  const base = sceneFileName(shown).replace(/\.heat2d\.json$/, "");
  if (kind === "sensors") {
    exportCsv();
    return;
  }
  if (kind === "video") {
    if (!canvas) throw new Error(t("share.noField"));
    const blob = await recordCanvas(canvas, seconds);
    downloadBlob(`${base}.${videoExtension(blob.type)}`, blob);
    return;
  }
  const f = await runtime?.readField();
  if (!f) throw new Error(t("share.noField"));
  if (kind === "png") {
    const v = untrack(() => visual);
    const legend = legendModel({
      range: v.range,
      unit: units.temperature,
      locale,
      isoStep: v.isotherms?.stepK ?? null,
    });
    const r = await fieldPngWithLegend(f, { colormap: v.colormap, range: v.range }, legend, {
      background: tokenColor("--bg-canvas", "#111"),
      text: tokenColor("--text-primary", "#eee"),
      muted: tokenColor("--text-muted", "#999"),
      font: `12px ${tokenColor("--font-ui", "sans-serif")}`,
    });
    downloadBlob(`${base}.png`, r.blob);
    return;
  }
  const data = { ...f, domain: shown.domain };
  if (kind === "fieldCsv") downloadText(`${base}-feld.csv`, fieldCsv(data, units.temperature), "text/csv");
  else downloadText(`${base}-feld.vtk`, fieldVtk(data, shown.name), "text/plain");
}
// Start aus einem geteilten Link: #s=…
onMount(() => {
  const hash = globalThis.location?.hash ?? "";
  if (!/(^#|&)s=/.test(hash)) return;
  decodeShareFragment(hash).then(
    (d) => loadDoc(d),
    (e: Error) => {
      fileError = { title: t("share.openError"), text: e.message };
    },
  );
});
const controller = new EditorController(host);
// Einbettung: Feld nur verschieben/zoomen, nicht bearbeiten
if (embedded) controller.setTool("hand");
/** zuletzt gewählter Sensortyp (Werkzeugknopf, Kürzel S) */
let sensorKind = $state<SensorKind>("thermometer");
controller.subscribe(() => {
  tool = controller.tool;
  if (isSensorTool(tool)) sensorKind = tool;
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
    const fitted = fitForBackend(history.doc);
    if (fitted !== history.doc) {
      history.reset(fitted);
      savedDoc = fitted;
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
  createGpuContext(nav).then((r) => {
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
  const opts = untrack(() => ({ scene: shown, stepsPerFrame, running, overlayCanvas: oc, visual, mode }));
  const rt = new SimRuntime(g, cv, format, opts, (s) => {
    stats = s;
    untrack(() => api.onFrame(s.simTime));
  });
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
// CPU-Modus: Laufzeit mit Web Worker und Canvas 2D, sobald das Canvas bereit ist (Task_12)
$effect(() => {
  const cv = canvas;
  if (!cpu || !cv) return;
  const oc = overlayCanvas;
  const opts = untrack(() => ({ scene: shown, stepsPerFrame, running, overlayCanvas: oc, visual, mode }));
  const rt = new CpuRuntime(
    cv,
    opts,
    (s) => {
      stats = s;
      untrack(() => api.onFrame(s.simTime));
    },
    (e) => {
      simError = e.message;
    },
  );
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
}

function toggleTheme() {
  themePref = nextThemePreference(themePref, systemDark);
  write(THEME_STORAGE_KEY, themePref);
}
function toggleLocale() {
  locale = locale === "de" ? "en" : "de";
  write(LOCALE_STORAGE_KEY, locale);
}
function loadDoc(loaded: SceneDocument) {
  const d = fitForBackend(loaded);
  controller.cancel();
  libraryTarget = null;
  preview = null;
  selectedId = null;
  selectedSensorId = null;
  tab = "scene";
  custom = null;
  history.reset(d);
  savedDoc = d;
  // neue Szene: Temperaturfeld und Zeit beginnen bei t = 0
  runtime?.loadScene(d);
  api.onTimeReset(0);
}
async function openFile() {
  try {
    const loaded = await openSceneFile();
    if (!loaded) return;
    loadDoc(loaded);
    fileError = null;
  } catch (e) {
    fileError = { title: t("file.openError"), text: (e as Error).message };
  }
}
async function saveFile() {
  const d = doc;
  try {
    const r = await saveSceneFile(d);
    if (r !== "cancelled") savedDoc = d;
    fileError = null;
  } catch (e) {
    fileError = { title: t("file.saveError"), text: (e as Error).message };
  }
}
function newScene() {
  const ex = parseScene(exampleScene);
  loadDoc({ ...ex, name: t("file.new"), shapes: [] });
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
async function runSteady(): Promise<SteadyResult | null> {
  const rt = runtime;
  if (!rt || !ready || rt.steadyRunning) return null;
  steadyToast = null;
  try {
    const r = await rt.solveSteady();
    if (!r || r.cancelled) return r;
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
  if (selectedSensorId) execute({ type: "deleteSensor", id: selectedSensorId });
  else if (selectedId) execute({ type: "deleteShape", id: selectedId });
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
  const sn = sceneSensors(history.doc).find((x) => x.id === selectedSensorId);
  if (sn) {
    const st = snapStep(view.scale);
    execute({ type: "updateSensor", id: sn.id, changes: { x: sn.x + dx * st, y: sn.y + dy * st } });
    return;
  }
  const s = history.doc.shapes.find((x) => x.id === selectedId);
  if (!s) return;
  const st = snapStep(view.scale);
  execute({
    type: "transformShape",
    id: s.id,
    transform: { x: s.transform.x + dx * st, y: s.transform.y + dy * st },
  });
}
function zoomBy(f: number) {
  custom = zoomAt(view, f, [viewport.w / 2, viewport.h / 2], fit);
}

function onKeydown(e: KeyboardEvent) {
  // Einbettung: keine Editor-Kürzel
  if (embedded) return;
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
    case "delete":
      deleteSelected();
      break;
    case "backspace":
      if (!controller.removeLastPoint()) deleteSelected();
      break;
    case "undo":
      controller.cancel();
      api.callSync("edit.undo");
      break;
    case "redo":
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
      }
      break;
    case "enter":
      controller.finishPolygon();
      break;
    case "nudge":
      nudge(sc.dx, sc.dy);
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
  { label: t("file.example"), action: () => loadDoc(parseScene(exampleScene)), testid: "file-example" },
  {
    label: t("file.exampleFlow"),
    action: () => loadDoc(parseScene(flowExampleScene)),
    testid: "file-example-flow",
  },
  {
    label: t("file.exampleSun"),
    action: () => loadDoc(parseScene(sunExampleScene)),
    testid: "file-example-sun",
  },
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
    label: t("mcp.open"),
    action: () => (mcpOpen = true),
    testid: "file-mcp",
  },
  { label: t("file.open"), kbd: `${t("kbd.ctrl")}+O`, action: openFile, testid: "file-open" },
  { label: t("file.save"), kbd: `${t("kbd.ctrl")}+S`, action: saveFile, testid: "file-save" },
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
        s.kind,
        sensorValues.get(s.id) ?? Number.NaN,
        measureUnits,
        locale,
        sensorDirections.get(s.id),
      ),
    ]),
  ),
);
const selectedSensor = $derived(sensors.find((s) => s.id === selectedSensorId) ?? null);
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

<svelte:window onkeydown={onKeydown} onpointerdown={onWindowPointer} />

{#snippet fieldSwitch()}
  {#if shown.flow}
    <span class="label">{t("view.field")}</span>
    <div class="segmented" role="group" aria-label={t("view.field")}>
      <button type="button" aria-pressed={visual.field === "temperature"} data-testid="field-temperature" onclick={() => updateView({ field: "temperature" })}>{t("view.fieldTemperature")}</button>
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
    </div>
  {/if}
{/snippet}

{#snippet overlaySwitches()}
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
          simTime={stats.simTime}
          realtimeFactor={stats.realtimeFactor}
          {timing}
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
    simTime={stats.simTime}
    realtimeFactor={stats.realtimeFactor}
    {timing}
    onToggleTheme={toggleTheme}
    onToggleLocale={toggleLocale}
    onTogglePlay={togglePlay}
    onReset={() => api.callSync("sim.reset")}
    onStep={() => api.callSync("sim.step")}
    docName={doc.name}
    docModified={doc !== savedDoc}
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
        simTime={stats.simTime}
        realtimeFactor={stats.realtimeFactor}
        {timing}
        onTogglePlay={togglePlay}
        onReset={() => api.callSync("sim.reset")}
        onStep={() => api.callSync("sim.step")}
      />
      <span class="ed-spacer"></span>
      <SteadyButton {t} {locale} {ready} blockedReason={steadyBlockedReason} steady={stats.steady} onSteady={() => void steady()} />
    </div>
  {:else}
    <ToolBar {t} {tool} onTool={setTool} {sensorKind} />
  {/if}
  <section class="ed-canvas">
    {#if !tablet && !embedded}
      <div class="ed-viewbar" class:ed-viewbar--dense={!!shown.flow}>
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
              <ViewOptions {t} {locale} settings={viewSettings} unit={units.temperature} range={visual.range} isoAutoStep={isoAutoStep} onChange={updateView} />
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
    <div class="ed-stage">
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
      {#if consoleOpen}
        <ScriptConsole {t} host={scriptHost()} onClose={() => (consoleOpen = false)} />
      {/if}
      {#if !fileError && ((cpuNotice && cpuToastOpen && !embedded) || pwaUpdate || simError || (accuracyToast && !embedded) || steadyToast)}
        <div class="ed-toasts">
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
        />
        <Legend
          {t}
          {locale}
          colormap={viewSettings.colormap}
          range={visual.range}
          unit={units.temperature}
          fixed={viewSettings.rangeMode === "fixed"}
          isoStep={visual.isotherms?.stepK ?? null}
          arrows={visual.arrows}
          orientation={layout === "tablet-p" ? "h" : "v"}
          height={layout === "tablet-p" ? undefined : legendH}
          speed={visual.field !== "temperature" ? visual.speedRange : null}
          flowKind={visual.field === "vorticity" ? "vorticity" : "speed"}
          onToggleFixed={toggleRangeFixed}
        />
        {#if shown.shapes.length === 0 && ready && !embedded}
          <div class="ed-hint" data-testid="empty-hint">
            <h3>{t("empty.title")}</h3>
            <p>{t("empty.text")}</p>
            <div class="ds-row">
              <button class="btn btn--primary" type="button" onclick={() => setTool("rect")}>
                <Icon name="rect" />{t("empty.draw")}<span class="kbd kbd--on-accent">R</span>
              </button>
              <button class="btn" type="button" onclick={() => loadDoc(parseScene(exampleScene))}>{t("file.example")}</button>
            </div>
          </div>
          <div class="ed-amb">
            <span class="badge amb-chip">{t("empty.ambient", { v: units.temperature === "K" ? formatQuantity(shown.initialTemperature, "K", locale, 1) : formatQuantity(shown.initialTemperature - 273.15, "°C", locale, 1) })}</span>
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
        units={measureUnits}
        {balance}
        {verdict}
        numbers={flowNumbers}
        directions={sensorDirections}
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
      onGridSize={setGridSize}
      onDelete={deleteSelected}
      {units}
      onUnits={setUnits}
      onOpenLibrary={(target) => (libraryTarget = target)}
      {selectedSensor}
      sensorValue={selectedSensor ? (sensorText.get(selectedSensor.id) ?? "–") : "–"}
    />
    <MeasurePanel
      {t}
      {locale}
      {sensors}
      values={sensorValues}
      log={runtime?.log ?? emptyLog}
      revision={stats.logRevision}
      units={measureUnits}
      {balance}
      {verdict}
      numbers={flowNumbers}
      directions={sensorDirections}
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
      stepCount={stats.stepCount}
      {pointer}
      pointerT={stats.pointerT !== null ? formatSensorValue("thermometer", stats.pointerT, measureUnits, locale) : ""}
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
          <div class="graph"><SensorGraph {t} {locale} log={runtime?.log ?? emptyLog} revision={stats.logRevision} {sensors} units={measureUnits} spark /></div>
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
        <ToolBar {t} {tool} onTool={setTool} horizontal {sensorKind} />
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
        {#if shown.flow}<div class="field">{@render fieldSwitch()}</div>{/if}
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
        <ViewOptions {t} {locale} settings={viewSettings} unit={units.temperature} range={visual.range} isoAutoStep={isoAutoStep} onChange={updateView} />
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
              onGridSize={setGridSize}
              onDelete={deleteSelected}
              {units}
              onUnits={setUnits}
              onOpenLibrary={(target) => (libraryTarget = target)}
              {selectedSensor}
              sensorValue={selectedSensor ? (sensorText.get(selectedSensor.id) ?? "–") : "–"}
            />
          {:else}
            <MeasurePanel
              {t}
              {locale}
              {sensors}
              values={sensorValues}
              log={runtime?.log ?? emptyLog}
              revision={stats.logRevision}
              units={measureUnits}
              {balance}
              {verdict}
              numbers={flowNumbers}
              directions={sensorDirections}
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
  {#if galleryOpen}
    <GalleryDialog
      {t}
      {locale}
      device={gpu.kind === "ok" ? gpu.device : null}
      {mode}
      onOpen={(g) => {
        galleryOpen = false;
        loadDoc(parseScene(g.file));
      }}
      onClose={() => (galleryOpen = false)}
    />
  {/if}
  {#if shareOpen}
    <ShareDialog
      {t}
      makeUrl={makeShareUrl}
      onExport={exportFile}
      videoSupported={videoMimeType() !== null}
      onClose={() => (shareOpen = false)}
    />
  {/if}
  {#if mcpOpen}
    <McpDialog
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
