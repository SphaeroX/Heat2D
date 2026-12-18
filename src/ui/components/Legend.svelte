<script lang="ts">
// Farbskalen-Legende (Task_10): Titel mit Einheit und Knopf auto/fest (Task_83: öffnet das Skalen-Popover, das
// als `children` hineingereicht wird), Verlauf der gewählten
// Farbskala mit Isothermen-Marken, Ticks nach Wert, darunter Isothermen-Abstand und Referenzpfeil.
// Vertikal (Desktop/Tablet quer) oder horizontal (Tablet hoch). Werte aus `legendModel` (scale.ts).
import type { Snippet } from "svelte";
import { type ColormapName, colormapGradient } from "../../render/colormap";
import {
  type ArrowMode,
  type ColorRange,
  formatFlux,
  legendModel,
  speedLegendModel,
  type TempUnit,
} from "../../render/scale";
import type { Locale, Translate } from "../i18n/translate";
import { energyLegendUnit } from "../view-overlay";
import Icon from "./Icon.svelte";

let {
  t,
  locale,
  colormap,
  range,
  unit,
  fixed,
  isoStep,
  arrows,
  orientation = "v",
  height = undefined,
  speed = null,
  flowKind = "speed",
  tempTitle = "T",
  humidityMarks = false,
  fixedLimits = null,
  scaleOpen = false,
  onOpenScale,
  lockButton = $bindable(),
  children = undefined,
}: {
  t: Translate;
  locale: Locale;
  colormap: ColormapName;
  range: ColorRange;
  unit: TempUnit;
  fixed: boolean;
  /** Isothermen-Abstand in K, null = aus */
  isoStep: number | null;
  /** Referenzpfeil (q_ref in W/m²), null = aus */
  arrows: { mode: ArrowMode; qRef: number } | null;
  orientation?: "v" | "h";
  height?: number | undefined;
  /** Geschwindigkeitsbetrag statt Temperatur (Task_13): Bereich in m/s, immer automatisch */
  speed?: ColorRange | null;
  /** Größe des Strömungsfelds (Task_15): Geschwindigkeitsbetrag oder Wirbelstärke */
  flowKind?: "speed" | "vorticity" | "energy" | "marker" | "humidity" | "mixingRatio";
  /** Titel der Temperaturskala (Task_61: „Taupunkt“) */
  tempTitle?: string;
  /** Feuchte-Ansichten (Task_61): Schlüssel der Markierungen Übersättigung und Tauwasser-Risiko */
  humidityMarks?: boolean;
  /** feste Grenzen als Text mit Einheit (Task_83), null = automatisch */
  fixedLimits?: { min: string; max: string } | null;
  /** Skalen-Popover offen (aria-expanded) */
  scaleOpen?: boolean;
  onOpenScale: () => void;
  /** Knopf auto/fest (Fokus-Rückgabe nach dem Schließen des Popovers) */
  lockButton?: HTMLButtonElement | undefined;
  /** Skalen-Popover (Task_83) */
  children?: Snippet | undefined;
} = $props();

const tempModel = $derived(legendModel({ range, unit, locale, isoStep }));
/** Energiedichte (Task_33): Bereich in J/m³, angezeigt in kJ/m³ bzw. MJ/m³ */
const energyUnit = $derived(
  speed && flowKind === "energy"
    ? energyLegendUnit(Math.max(Math.abs(speed.min), Math.abs(speed.max)))
    : null,
);
const model = $derived(
  speed
    ? {
        unit: energyUnit
          ? energyUnit.unit
          : flowKind === "vorticity"
            ? "1/s"
            : flowKind === "marker" || flowKind === "humidity"
              ? "%"
              : flowKind === "mixingRatio"
                ? "g/kg"
                : "m/s",
        ticks: speedLegendModel(
          energyUnit ? { min: speed.min * energyUnit.factor, max: speed.max * energyUnit.factor } : speed,
          locale,
        ).ticks,
        isoMarks: [],
        isoLabel: null,
      }
    : tempModel,
);
const ramp = $derived(colormapGradient(colormap, orientation === "v" ? "to top" : "to right"));
const ARROW_LEN = 24;
const LEGEND_TITLE = {
  speed: "legend.speed",
  vorticity: "legend.vorticity",
  energy: "legend.energy",
  marker: "legend.marker",
  humidity: "legend.humidity",
  mixingRatio: "legend.mixingRatio",
} as const;
</script>

<div
  class="legend legend--{orientation}"
  class:legend-box={orientation === "v"}
  class:ed-legend-h={orientation === "h"}
  style:height={height !== undefined ? `${height}px` : undefined}
  data-testid="legend"
>
  <div class="legend-title" data-quantity={speed ? flowKind : "temperature"}>
    {speed ? t(LEGEND_TITLE[flowKind]) : tempTitle} <span class="u">{model.unit}</span>
    <button
      bind:this={lockButton}
      class="range-lock"
      type="button"
      title={fixed && fixedLimits ? t("legend.rangeFixedTitle", fixedLimits) : t("legend.rangeAutoTitle")}
      aria-haspopup="dialog"
      aria-expanded={scaleOpen}
      data-fixed={fixed}
      onclick={onOpenScale}
    >
      {#if fixed}<Icon name="lock" />{t("legend.rangeFixed")}{:else}{t("legend.rangeAuto")}{/if}
    </button>
  </div>
  <div class="ramp" style:background={ramp}>
    {#each model.isoMarks as m}
      {#if orientation === "v"}
        <i class="iso-mark" style:top="{(1 - m) * 100}%"></i>
      {:else}
        <i class="iso-mark" style:left="{m * 100}%"></i>
      {/if}
    {/each}
  </div>
  <div class="ticks">
    {#each model.ticks as tk}
      {#if orientation === "v"}
        <span style:top="{(1 - tk.pos) * 100}%">{tk.text}</span>
      {:else}
        <span style:left="{tk.pos * 100}%">{tk.text}</span>
      {/if}
    {/each}
  </div>
  {#if !speed && (model.isoLabel || arrows)}
    <div class="legend-extra">
      {#if model.isoLabel}
        <span data-testid="legend-iso"><Icon name="isotherm" />{t("view.isotherms")} <b>{t("legend.isoEvery", { v: model.isoLabel })}</b></span>
      {/if}
      {#if arrows && Number.isFinite(arrows.qRef)}
        <span data-testid="legend-arrow" title={t("legend.arrowTitle")}>
          <svg class="legend-arrow" width={ARROW_LEN + 4} height="10" viewBox="-2 -5 {ARROW_LEN + 4} 10" aria-hidden="true">
            {#each ["ol-halo", "ol-ink"] as cls}
              <g class={cls}><path d="M0 0H{ARROW_LEN - 4}" /><path d="M{ARROW_LEN} 0L{ARROW_LEN - 5} -3.5L{ARROW_LEN - 5} 3.5Z" /></g>
            {/each}
          </svg>
          <b>{formatFlux(arrows.qRef, locale)}</b>
          {arrows.mode === "log" ? t("legend.arrowLog") : t("legend.arrowLinear")}
        </span>
      {/if}
    </div>
  {/if}
  {#if fixed && fixedLimits}
    <div class="legend-extra" data-testid="legend-fixed"><span><Icon name="lock" />{t("legend.fixedRange", fixedLimits)}</span></div>
  {/if}
  {#if humidityMarks}
    <div class="legend-extra" data-testid="legend-humidity-marks">
      <span><i class="mark-swatch" style:background="#ffffff"></i>{t("legend.supersaturated")}</span>
      <span><i class="mark-swatch" style:background="#e3198c"></i>{t("legend.condensationRisk")}</span>
      <span class="mark-note">{t("legend.noCondensation")}</span>
    </div>
  {/if}
  {@render children?.()}
</div>

<style>
  .legend {
    position: relative;
  }
  .legend-box {
    flex: none;
    margin-right: var(--space-8);
  }
  .mark-swatch {
    display: inline-block;
    width: 10px;
    height: 10px;
    margin-right: var(--space-1);
    border: 1px solid var(--border-control);
    vertical-align: middle;
  }
  .mark-note {
    opacity: 0.75;
  }
</style>
