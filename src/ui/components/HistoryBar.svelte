<script lang="ts">
// Zeitleiste des Verlaufs (Task_26) neben der Zeitsteuerung: Schritt zurück, Regler über die Positionen, Abstand
// zur Gegenwart und Position. Task_43: Positionen sind Schlüssel und die exakt nachgerechneten Bilder dazwischen;
// Marken zeigen, wo ein neuer Szenenstand (Bearbeitung) beginnt; beim Überfahren ein Vorschaubild des Eintrags.
// Nur angehalten bedienbar; ohne Verlauf ein Hinweis mit Grund.
import { buildLut, COLORMAPS, type ColormapName } from "../../render/colormap";
import { type HistoryThumb, historyPositions } from "../../sim/history/journal";
import type { HistoryInfo } from "../../sim/history/ring";
import { sceneMarks, thumbToRgba } from "../history-thumb";
import { formatInteger, formatSimTime } from "../i18n/format";
import type { Locale, Translate } from "../i18n/translate";
import Icon from "./Icon.svelte";

let {
  t,
  locale,
  info,
  running,
  onSeek,
  onStep,
  onThumb = undefined,
  colormap = "inferno",
}: {
  t: Translate;
  locale: Locale;
  info: HistoryInfo;
  running: boolean;
  onSeek: (entry: number, frame: number) => void;
  onStep: (direction: -1 | 1) => void;
  onThumb?: ((entry: number) => Promise<HistoryThumb | null>) | undefined;
  colormap?: ColormapName;
} = $props();

const list = $derived(historyPositions(info.entries));
const n = $derived(list.length);
const index = $derived.by(() => {
  if (info.cursor === null) return Math.max(0, n - 1);
  const f = info.cursorFrame ?? 0;
  const i = list.findIndex((p) => p.entry === info.cursor && p.frame === f);
  return i < 0 ? Math.max(0, n - 1) : i;
});
const live = $derived(info.cursor === null);
const head = $derived(list.at(-1));
const current = $derived(list[index]);
const marks = $derived(sceneMarks(info.entries));
const readout = $derived(
  live || !head || !current
    ? t("history.live")
    : t("history.offset", {
        dt: formatSimTime(head.time - current.time, locale),
        i: formatInteger(index + 1, locale),
        n: formatInteger(n, locale),
      }),
);
// sichtbar nur der Abstand (schmale Kopfleiste); Position i/n steht in aria-valuetext und im Titel
const short = $derived(
  live || !head || !current
    ? t("history.live")
    : t("history.offsetShort", { dt: formatSimTime(head.time - current.time, locale) }),
);
const spanTitle = $derived(
  t("history.span", { span: formatSimTime(info.span, locale), n: formatInteger(n, locale) }),
);
const offTitle = $derived(
  info.reason === "off"
    ? t("history.offHint")
    : info.reason === "budget"
      ? t("history.budgetHint")
      : t("history.unavailableHint"),
);

// Vorschaubild beim Überfahren (Task_43): Eintrag der Position unter dem Zeiger, je Eintrag einmal geladen
let hover = $state<{ i: number; x: number } | null>(null);
let preview = $state<HTMLCanvasElement | null>(null);
const thumbs = new Map<number, Promise<HistoryThumb | null>>();
const hovered = $derived(hover ? list[hover.i] : undefined);
$effect(() => {
  // Einträge verworfen oder neu: Zwischenspeicher leeren
  void info.entries;
  thumbs.clear();
});
$effect(() => {
  const p = hovered;
  const cv = preview;
  const load = onThumb;
  if (!p || !cv || !load) return;
  let th = thumbs.get(p.entry);
  if (!th) {
    th = load(p.entry);
    thumbs.set(p.entry, th);
  }
  const lut = buildLut(COLORMAPS[colormap]);
  let cancelled = false;
  void th.then((v) => {
    if (cancelled || !v) return;
    cv.width = v.w;
    cv.height = v.h;
    cv.getContext("2d")?.putImageData(new ImageData(thumbToRgba(v, lut), v.w, v.h), 0, 0);
  });
  return () => {
    cancelled = true;
  };
});
function onHover(e: PointerEvent) {
  if (running || n < 2) return;
  const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
  const f = Math.max(0, Math.min(1, (e.clientX - r.left) / Math.max(1, r.width)));
  hover = { i: Math.round(f * (n - 1)), x: e.clientX - r.left };
}
</script>

{#if info.supported}
  <div class="time-hist" class:is-rewound={!live} data-testid="history" title={`${spanTitle}${live ? "" : ` · ${readout}`}`}>
    <button
      class="icon-btn"
      type="button"
      aria-label={t("history.back")}
      title={t("history.back")}
      disabled={running || index <= 0}
      data-testid="history-back"
      onclick={() => onStep(-1)}
    >
      <Icon name="stepBack" />
    </button>
    <div class="hist-track" role="presentation" onpointermove={onHover} onpointerleave={() => (hover = null)}>
      <input
        class="hist-range"
        type="range"
        min="0"
        max={Math.max(0, n - 1)}
        step="1"
        value={index}
        disabled={running || n < 2}
        aria-label={t("history.slider")}
        aria-valuetext={readout}
        data-testid="history-range"
        onkeydown={(e) => e.stopPropagation()}
        oninput={(e) => {
          const p = list[Number((e.currentTarget as HTMLInputElement).value)];
          if (p) onSeek(p.entry, p.frame);
        }}
      />
      {#each marks as m (m)}
        <span class="hist-scene" style:left={`${m * 100}%`} aria-hidden="true" data-testid="history-scene-mark"></span>
      {/each}
      {#if hover && hovered && onThumb}
        <div class="hist-preview" style:left={`${hover.x}px`} data-testid="history-preview" aria-hidden="true">
          <canvas bind:this={preview} width="1" height="1"></canvas>
          <span>{formatSimTime(hovered.time, locale)}</span>
        </div>
      {/if}
    </div>
    <span class="hist-readout" data-testid="history-readout">{short}</span>
  </div>
{:else}
  <span class="badge time-hist-off" role="img" data-testid="history-off" aria-label={t("history.off")} title={offTitle}>
    <Icon name="stepBack" />{t("history.off")}
  </span>
{/if}
