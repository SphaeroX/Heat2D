<script lang="ts">
import { onMount, untrack } from "svelte";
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
/** Bezugstemperatur der Testszene in °C (Feld in Differenzform T − T_ref). */
const T_REF_C = 20;

let gpu = $state<GpuState>({ kind: "pending" });
let lost = $state(false);
let running = $state(untrack(() => autoplay));
let gridSize = $state(256);
let stepsPerFrame = $state(10);
let stats = $state<RuntimeStats>({
  stepCount: 0,
  simTime: 0,
  stepsPerSecond: Number.NaN,
  stepsPerFrame: 0,
  plan: null,
  energy: null,
  running: false,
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
  const opts = untrack(() => ({ n: gridSize, stepsPerFrame, running }));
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
  const n = gridSize;
  runtime?.setGridSize(n);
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
    gridOptions={GRID_OPTIONS}
    stepOptions={STEP_OPTIONS}
    disabled={!ready}
  />
  <BottomPanel {t} />
  <StatusBar {t} {locale} {gpu} {gridSize} stepsPerSecond={stats.stepsPerSecond} plan={stats.plan} />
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
  .ramp-swatch {
    display: inline-block;
    width: var(--space-6);
    height: var(--space-2);
    margin-right: var(--space-1-5);
    vertical-align: 1px;
  }
</style>
