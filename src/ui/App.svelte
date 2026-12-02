<script lang="ts">
import { onMount, untrack } from "svelte";
import exampleScene from "../core/scene/examples/kupferstab.json?raw";
import { SceneHistory } from "../core/scene/history";
import { parseScene } from "../core/scene/serialize";
import type { SceneDocument } from "../core/scene/types";
import { COLORMAPS } from "../render/colormap";
import type { NavigatorLike } from "../sim/gpu/detect";
import { createGpuContext, type GpuContext } from "../sim/gpu/gpu-context";
import BottomPanel from "./components/BottomPanel.svelte";
import Icon from "./components/Icon.svelte";
import Inspector from "./components/Inspector.svelte";
import StatusBar from "./components/StatusBar.svelte";
import ToolBar from "./components/ToolBar.svelte";
import TopBar from "./components/TopBar.svelte";
import { type GpuState, gpuMessage } from "./gpu-state";
import { formatInteger } from "./i18n/format";
import { createTranslator, LOCALE_STORAGE_KEY, type Locale, parseLocale } from "./i18n/translate";
import { openSceneFile, saveSceneFile } from "./scene-file";
import { HOT_SPOT_DELTA_T, type RuntimeStats, SimRuntime } from "./sim-runtime";
import {
  nextThemePreference,
  parseThemePreference,
  resolveTheme,
  THEME_STORAGE_KEY,
  type ThemePreference,
} from "./theme/theme";

interface StorageLike {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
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
}: {
  nav?: NavigatorLike | undefined;
  storage?: StorageLike | null;
  initialLocale?: Locale | undefined;
  autoplay?: boolean;
} = $props();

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
let systemDark = $state(darkQuery?.matches ?? true);
let themePref = $state<ThemePreference>(parseThemePreference(read(THEME_STORAGE_KEY)));
const theme = $derived(resolveTheme(themePref, systemDark));

let locale = $state<Locale>(
  untrack(() => initialLocale) ?? parseLocale(read(LOCALE_STORAGE_KEY) ?? globalThis.navigator?.language),
);
const t = $derived(createTranslator(locale));

const GRID_OPTIONS = [256, 512, 1024] as const;
const STEP_OPTIONS = [1, 10, 100, 1000, 2000, 5000] as const;
/** Unterer Rand der festen Legende in °C (Bezugstemperatur der Beispielszene; automatische Grenzen: Task_10). */
const T_REF_C = 20;

// Dokumentmodell: Beispielszene aus JSON, Änderungen nur über Kommandos (Undo/Redo)
const history = new SceneHistory(parseScene(exampleScene));
let doc = $state.raw<SceneDocument>(history.doc);
let savedDoc = $state.raw<SceneDocument>(history.doc);
let canUndo = $state(false);
let canRedo = $state(false);
let fileError = $state<{ title: string; text: string } | null>(null);
history.subscribe((d) => {
  doc = d;
  canUndo = history.canUndo;
  canRedo = history.canRedo;
});

let gpu = $state<GpuState>({ kind: "pending" });
let lost = $state(false);
let running = $state(untrack(() => autoplay));
let gridSize = $state(untrack(() => doc.grid.nx));
const gridOptions = $derived(
  (GRID_OPTIONS as readonly number[]).includes(doc.grid.nx)
    ? GRID_OPTIONS
    : [...GRID_OPTIONS, doc.grid.nx].sort((a, b) => a - b),
);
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
});
let canvas = $state<HTMLCanvasElement | null>(null);
let runtime = $state.raw<SimRuntime | null>(null);

const message = $derived(gpuMessage(gpu, lost));
const ready = $derived(gpu.kind === "ok" && !lost);
const legendTicks = Array.from({ length: 6 }, (_, i) => T_REF_C + HOT_SPOT_DELTA_T - i * 10);
const ramp = `linear-gradient(to top, ${COLORMAPS.inferno
  .map((c, i) => `${c} ${(i / (COLORMAPS.inferno.length - 1)) * 100}%`)
  .join(", ")})`;

$effect(() => {
  document.documentElement.dataset.theme = theme;
});
$effect(() => {
  document.documentElement.lang = locale;
});

onMount(() => {
  const onScheme = (e: MediaQueryListEvent) => {
    systemDark = e.matches;
  };
  darkQuery?.addEventListener("change", onScheme);
  let ctx: GpuContext | null = null;
  let disposed = false;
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
    }
    gpu = r;
  });
  return () => {
    disposed = true;
    darkQuery?.removeEventListener("change", onScheme);
    ctx?.dispose();
  };
});

// Laufzeit starten, sobald GPU und Canvas bereit sind
$effect(() => {
  const g = gpu;
  const cv = canvas;
  if (g.kind !== "ok" || !cv || !nav?.gpu) return;
  const format = nav.gpu.getPreferredCanvasFormat();
  const opts = untrack(() => ({ scene: doc, stepsPerFrame, running }));
  const rt = new SimRuntime(g, cv, format, opts, (s) => {
    stats = s;
  });
  runtime = rt;
  return () => {
    rt.destroy();
    if (runtime === rt) runtime = null;
  };
});
// Wichtig: Werte vor dem optionalen Aufruf lesen, sonst verfolgt Svelte die Abhängigkeit nicht.
$effect(() => {
  const d = doc;
  runtime?.setScene(d);
  gridSize = d.grid.nx;
});
// Auflösung ist eine Eigenschaft der Szene → Kommando (rückgängig machbar); Seitenverhältnis bleibt
$effect(() => {
  const n = gridSize;
  const d = untrack(() => doc);
  if (n === d.grid.nx) return;
  const ny = Math.max(1, Math.round((n * d.domain.height) / d.domain.width));
  history.execute({ type: "updateScene", changes: { grid: { nx: n, ny } } });
});
$effect(() => {
  const k = stepsPerFrame;
  runtime?.setStepsPerFrame(k);
});

function toggleTheme() {
  themePref = nextThemePreference(themePref, systemDark);
  write(THEME_STORAGE_KEY, themePref);
}
function toggleLocale() {
  locale = locale === "de" ? "en" : "de";
  write(LOCALE_STORAGE_KEY, locale);
}
async function openFile() {
  try {
    const loaded = await openSceneFile();
    if (!loaded) return;
    history.reset(loaded);
    savedDoc = loaded;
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
function togglePlay() {
  running = !running;
  runtime?.setRunning(running);
}
</script>

<div class="ed ed--desktop h2d" data-theme={theme} lang={locale}>
  <TopBar
    {t}
    {locale}
    {theme}
    running={running && ready}
    {ready}
    stepCount={stats.stepCount}
    onToggleTheme={toggleTheme}
    onToggleLocale={toggleLocale}
    onTogglePlay={togglePlay}
    onReset={() => runtime?.reset()}
    onStep={() => runtime?.stepOnce()}
    docName={doc.name}
    docModified={doc !== savedDoc}
    {canUndo}
    {canRedo}
    onUndo={() => history.undo()}
    onRedo={() => history.redo()}
    onOpen={openFile}
    onSave={saveFile}
  />
  <ToolBar {t} />
  <section class="ed-canvas">
    <div class="ed-viewbar">
      <span class="label">{t("view.colorScale")}</span>
      <button class="select" type="button" disabled>
        <span><span class="ramp-swatch" style:background={ramp.replace("to top", "to right")}></span>{t("view.inferno")}</span>
        <Icon name="chevDown" />
      </button>
      <span class="switch is-disabled" role="switch" aria-checked="false" aria-disabled="true">
        <span class="knob"></span>{t("view.isotherms")}
      </span>
      <span class="switch is-disabled" role="switch" aria-checked="false" aria-disabled="true">
        <span class="knob"></span>{t("view.heatFlow")}
      </span>
      <span class="switch is-disabled" role="switch" aria-checked="false" aria-disabled="true">
        <span class="knob"></span>{t("view.streamlines")}
      </span>
    </div>
    <div class="ed-stage">
      {#if fileError}
        <div class="toast file-toast" role="alert" data-testid="file-error">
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
      {#if message}
        <div class="ed-hint" role="alert" data-testid="gpu-message">
          <h3>{t(message[0])}</h3>
          <p>{t(message[1], { message: gpu.kind === "error" ? gpu.message : "" })}</p>
        </div>
      {/if}
      {#if gpu.kind === "ok" || gpu.kind === "pending"}
        <div class="ed-field field-box">
          <canvas bind:this={canvas} aria-label={t("view.fieldLabel")}></canvas>
        </div>
        <div class="legend legend--v legend-box">
          <div class="legend-title">T <span class="u">°C</span></div>
          <div class="ramp" style:background={ramp}></div>
          <div class="ticks">
            {#each legendTicks as v, i}
              <span style:top="{(i / (legendTicks.length - 1)) * 100}%">{formatInteger(v, locale)}</span>
            {/each}
          </div>
        </div>
      {/if}
    </div>
  </section>
  <Inspector
    {t}
    {locale}
    bind:gridSize
    bind:stepsPerFrame
    {gridOptions}
    stepOptions={STEP_OPTIONS}
    disabled={!ready}
  />
  <BottomPanel {t} />
  <StatusBar
    {t}
    {locale}
    {gpu}
    gridSize={stats.grid?.nx ?? doc.grid.nx}
    gridNy={stats.grid?.ny ?? doc.grid.ny}
    stepsPerSecond={stats.stepsPerSecond} plan={stats.plan} />
</div>

<style>
  .field-box {
    height: calc(100% - 2 * var(--space-6));
    aspect-ratio: 1;
    max-width: calc(100% - 2 * var(--space-12));
  }
  .field-box canvas {
    image-rendering: pixelated;
  }
  .legend-box {
    height: calc(0.9 * (100% - 2 * var(--space-6)));
  }
  .file-toast {
    position: absolute;
    right: var(--space-4);
    bottom: var(--space-4);
    z-index: var(--z-popover);
  }
  .ramp-swatch {
    display: inline-block;
    width: var(--space-6);
    height: var(--space-2);
    margin-right: var(--space-1-5);
    vertical-align: 1px;
  }
</style>
