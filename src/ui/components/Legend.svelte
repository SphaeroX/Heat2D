<script lang="ts">
// Farbskalen-Legende (Task_10): Titel mit Einheit und Schalter auto/fest, Verlauf der gewählten
// Farbskala mit Isothermen-Marken, Ticks nach Wert, darunter Isothermen-Abstand und Referenzpfeil.
// Vertikal (Desktop/Tablet quer) oder horizontal (Tablet hoch). Werte aus `legendModel` (scale.ts).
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
  onToggleFixed,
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
  flowKind?: "speed" | "vorticity" | "energy";
  onToggleFixed: () => void;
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
        unit: energyUnit ? energyUnit.unit : flowKind === "vorticity" ? "1/s" : "m/s",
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
</script>

<div
  class="legend legend--{orientation}"
  class:legend-box={orientation === "v"}
  class:ed-legend-h={orientation === "h"}
  style:height={height !== undefined ? `${height}px` : undefined}
  data-testid="legend"
>
  <div class="legend-title" data-quantity={speed ? flowKind : "temperature"}>
    {speed ? t(flowKind === "vorticity" ? "legend.vorticity" : flowKind === "energy" ? "legend.energy" : "legend.speed") : "T"} <span class="u">{model.unit}</span>
    {#if speed}
      <span class="range-lock" title={t("legend.rangeAutoTitle")}>{t("legend.rangeAuto")}</span>
    {:else}
    <button
      class="range-lock"
      type="button"
      title={fixed ? t("legend.rangeFixedTitle") : t("legend.rangeAutoTitle")}
      aria-pressed={fixed}
      onclick={onToggleFixed}
    >
      {#if fixed}<Icon name="lock" />{t("legend.rangeFixed")}{:else}{t("legend.rangeAuto")}{/if}
    </button>
    {/if}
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
</div>

<style>
  .legend-box {
    flex: none;
    margin-right: var(--space-8);
  }
</style>
