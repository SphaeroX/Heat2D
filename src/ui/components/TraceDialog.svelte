<script lang="ts">
// Umrisse erkennen (Task_45): Regler für Kanal, Schwelle (Otsu), Invertieren, Glättung, Detailgrad und
// Mindestfläche; Vorschau der Konturen über dem Bild (achromatisch: weiß mit dunklem Halo, Löcher gestrichelt).
// „Weiter“ übergibt die erkannten Umrisse an den Import-Dialog aus Task_44 (Material, Lage, ein Undo).
// Gestaltung: docs/design.md „Umrisse erkennen“, nur Tokens.
import {
  DEFAULT_TRACE,
  type PreparedTrace,
  prepareTrace,
  type RgbaImage,
  type TraceChannel,
  type TraceResult,
  tracePrepared,
} from "../../core/trace/trace";
import { formatInteger, formatNumber } from "../i18n/format";
import type { Locale, Translate } from "../i18n/translate";
import Icon from "./Icon.svelte";
import Select from "./Select.svelte";
import Switch from "./Switch.svelte";

let {
  t,
  locale,
  image,
  name,
  onNext,
  onClose,
}: {
  t: Translate;
  locale: Locale;
  image: RgbaImage;
  name: string;
  onNext: (result: TraceResult, hideImage: boolean) => void;
  onClose: () => void;
} = $props();

let channel = $state<TraceChannel>("luma");
let color = $state("#ffffff");
let auto = $state(true);
let threshold = $state(0.5);
let invert = $state(false);
let blur = $state(DEFAULT_TRACE.blur);
/** Detailgrad: Toleranz 0,25 … 8 px logarithmisch, Regler 0 … 100 (Standard 1 px) */
let detailPos = $state(40);
let minAreaPct = $state(DEFAULT_TRACE.minArea * 100);
let hideImage = $state(false);

const detail = $derived(0.25 * 32 ** (detailPos / 100));
const rgb = $derived(
  [1, 3, 5].map((k) => Number.parseInt(color.slice(k, k + 2), 16)) as [number, number, number],
);

// teure Vorbereitung nur bei Kanal, Farbe, Invertieren oder Glättung neu
let prep = $state.raw<PreparedTrace | null>(null);
$effect(() => {
  const o = { channel, color: rgb, invert, blur, maxSide: 1024 };
  const timer = setTimeout(() => (prep = prepareTrace(image, o)), 60);
  return () => clearTimeout(timer);
});
let result = $state.raw<TraceResult | null>(null);
let ms = $state(0);
$effect(() => {
  const p = prep;
  if (!p) return;
  const o = { threshold: auto ? ("otsu" as const) : threshold, detail, minArea: minAreaPct / 100 };
  const timer = setTimeout(() => {
    const t0 = performance.now();
    result = tracePrepared(p, o);
    ms = performance.now() - t0;
    if (auto) threshold = result.threshold;
  }, 60);
  return () => clearTimeout(timer);
});

const channelOptions = $derived([
  { value: "luma" as const, label: t("trace.channel.luma") },
  { value: "alpha" as const, label: t("trace.channel.alpha") },
  { value: "color" as const, label: t("trace.channel.color") },
]);

// Vorschau: Bild, darüber die Konturen
let canvas = $state<HTMLCanvasElement | null>(null);
let bitmap = $state.raw<HTMLCanvasElement | null>(null);
$effect(() => {
  const c = document.createElement("canvas");
  c.width = image.width;
  c.height = image.height;
  const ctx = c.getContext("2d");
  if (!ctx) return;
  ctx.putImageData(new ImageData(new Uint8ClampedArray(image.data), image.width, image.height), 0, 0);
  bitmap = c;
});
$effect(() => {
  const c = canvas;
  const b = bitmap;
  const r = result;
  if (!c || !b) return;
  const ctx = c.getContext("2d");
  if (!ctx) return;
  const css = getComputedStyle(c);
  const W = c.clientWidth || 480;
  const H = c.clientHeight || 360;
  const dpr = window.devicePixelRatio || 1;
  c.width = Math.round(W * dpr);
  c.height = Math.round(H * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);
  const s = Math.min((W - 8) / image.width, (H - 8) / image.height);
  const ox = (W - s * image.width) / 2;
  const oy = (H - s * image.height) / 2;
  ctx.globalAlpha = 0.6;
  ctx.drawImage(b, ox, oy, s * image.width, s * image.height);
  ctx.globalAlpha = 1;
  if (!r) return;
  const ink = css.getPropertyValue("--overlay-ink") || "white";
  const halo = css.getPropertyValue("--overlay-halo") || "black";
  for (const ol of r.source.outlines)
    ol.contours.forEach((contour, k) => {
      ctx.beginPath();
      const first = contour.cubics[0];
      if (!first) return;
      ctx.moveTo(ox + s * first[0], oy + s * first[1]);
      for (const q of contour.cubics)
        ctx.bezierCurveTo(
          ox + s * q[2],
          oy + s * q[3],
          ox + s * q[4],
          oy + s * q[5],
          ox + s * q[6],
          oy + s * q[7],
        );
      ctx.closePath();
      ctx.setLineDash(k > 0 ? [4, 3] : []);
      ctx.lineWidth = 3;
      ctx.strokeStyle = halo;
      ctx.stroke();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = ink;
      ctx.stroke();
    });
  ctx.setLineDash([]);
});

function onKey(e: KeyboardEvent) {
  if (e.key === "Escape") {
    e.preventDefault();
    onClose();
  }
}
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="ed-scrim" onkeydown={onKey} onpointerdown={(e) => e.target === e.currentTarget && onClose()}>
  <div class="dialog dialog--import" role="dialog" aria-modal="true" aria-label={t("trace.title")} data-testid="trace-dialog">
    <div class="dialog-head">
      {t("trace.title")}
      <button class="icon-btn" type="button" aria-label={t("console.close")} data-testid="trace-close" onclick={onClose}>
        <Icon name="close" />
      </button>
    </div>
    <div class="dialog-body">
      <div class="ed-import-preview">
        <canvas bind:this={canvas} data-testid="trace-preview" aria-label={t("import.preview")}></canvas>
        <span class="ed-import-source" title={name}>{name} · {formatInteger(image.width, locale)} × {formatInteger(image.height, locale)} px</span>
        {#if result}
          <div class="ed-import-stats" data-testid="trace-stats">
            <span data-testid="trace-parts">{t("import.stats.parts", { n: formatInteger(result.stats.parts, locale) })}</span>
            <span data-testid="trace-holes">{t("import.stats.holes", { n: formatInteger(result.stats.holes, locale) })}</span>
            <span data-testid="trace-nodes">{t("import.stats.nodes", { n: formatInteger(result.stats.nodes, locale) })}</span>
            <span>{formatInteger(Math.round(ms), locale)} ms</span>
          </div>
          {#if result.stats.parts === 0}
            <p class="help ed-import-warn" role="alert" data-testid="trace-empty">{t("trace.empty")}</p>
          {/if}
        {/if}
      </div>
      <div class="ed-import-settings">
        <div class="field-row">
          <span class="label">{t("trace.channel")}</span>
          <Select bind:value={channel} options={channelOptions} label={t("trace.channel")} testid="trace-channel" />
        </div>
        {#if channel === "color"}
          <div class="field-row">
            <span class="label">{t("trace.color")}</span>
            <input class="ed-trace-color" type="color" bind:value={color} aria-label={t("trace.color")} data-testid="trace-color" />
          </div>
        {/if}
        <div class="field-row">
          <span class="label">{t("trace.threshold")}</span>
          <div class="ed-trace-slider">
            <input
              class="ed-trace-range"
              type="range"
              min="0.01"
              max="0.99"
              step="0.01"
              value={threshold}
              disabled={auto}
              aria-label={t("trace.threshold")}
              data-testid="trace-threshold"
              oninput={(e) => (threshold = Number((e.currentTarget as HTMLInputElement).value))}
            />
            <span class="ed-trace-value">{formatNumber(threshold, locale, 2)}</span>
          </div>
        </div>
        <Switch checked={auto} testid="trace-auto" onchange={(v) => (auto = v)}>{t("trace.auto")}</Switch>
        <Switch checked={invert} testid="trace-invert" onchange={(v) => (invert = v)}>{t("trace.invert")}</Switch>
        <div class="field-row">
          <span class="label">{t("trace.blur")}</span>
          <div class="ed-trace-slider">
            <input class="ed-trace-range" type="range" min="0" max="4" step="0.1" value={blur} aria-label={t("trace.blur")} data-testid="trace-blur" oninput={(e) => (blur = Number((e.currentTarget as HTMLInputElement).value))} />
            <span class="ed-trace-value">{formatNumber(blur, locale, 1)} px</span>
          </div>
        </div>
        <div class="field-row">
          <span class="label" title={t("trace.detailHelp")}>{t("trace.detail")}</span>
          <div class="ed-trace-slider">
            <input class="ed-trace-range" type="range" min="0" max="100" step="1" value={100 - detailPos} aria-label={t("trace.detail")} data-testid="trace-detail" oninput={(e) => (detailPos = 100 - Number((e.currentTarget as HTMLInputElement).value))} />
            <span class="ed-trace-value">{formatNumber(detail, locale, 2)} px</span>
          </div>
        </div>
        <div class="field-row">
          <span class="label">{t("trace.minArea")}</span>
          <div class="ed-trace-slider">
            <input class="ed-trace-range" type="range" min="0" max="5" step="0.05" value={minAreaPct} aria-label={t("trace.minArea")} data-testid="trace-min-area" oninput={(e) => (minAreaPct = Number((e.currentTarget as HTMLInputElement).value))} />
            <span class="ed-trace-value">{formatNumber(minAreaPct, locale, 2)} %</span>
          </div>
        </div>
        <Switch checked={hideImage} testid="trace-hide-image" onchange={(v) => (hideImage = v)}>{t("trace.hideImage")}</Switch>
        <p class="help">{t("trace.help")}</p>
      </div>
    </div>
    <div class="dialog-foot">
      <button class="btn" type="button" onclick={onClose}>{t("xform.cancel")}</button>
      <button
        class="btn btn--primary"
        type="button"
        disabled={!result || result.stats.parts === 0}
        data-testid="trace-next"
        onclick={() => result && onNext(result, hideImage)}
      >
        {t("trace.next")}
      </button>
    </div>
  </div>
</div>
