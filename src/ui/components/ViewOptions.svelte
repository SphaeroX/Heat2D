<script lang="ts">
// Zeilen der Anzeigeoptionen (Task_10): Skala automatisch/fest mit Min/Max, Isothermen-Abstand,
// Pfeillänge. Genutzt im Popover der Ansicht-Leiste (Desktop) und im Ansicht-Popover (Tablet).
import { formatNumberLocale } from "../../core/units/units";
import type { ColorRange } from "../../render/scale";
import type { Locale, Translate } from "../i18n/translate";
import { ISO_STEP_OPTIONS, type ViewSettings } from "../view-settings";
import Select from "./Select.svelte";
import UnitInput from "./UnitInput.svelte";

let {
  t,
  locale,
  settings,
  unit,
  range,
  isoAutoStep,
  onChange,
}: {
  t: Translate;
  locale: Locale;
  settings: ViewSettings;
  unit: "°C" | "K";
  /** aktueller Bereich in K (bei „Automatisch“ zur Anzeige) */
  range: ColorRange;
  /** automatischer Isothermen-Abstand in K */
  isoAutoStep: number;
  onChange: (s: Partial<ViewSettings>) => void;
} = $props();

const fixed = $derived(settings.rangeMode === "fixed");
const stepText = (v: number) => `${formatNumberLocale(v, locale, "auto")} K`;
const isoOptions = $derived([
  { value: "auto" as const, label: t("view.isoAuto", { v: stepText(isoAutoStep) }) },
  ...ISO_STEP_OPTIONS.map((v) => ({ value: v, label: stepText(v) })),
]);
function setMin(v: number) {
  if (v < settings.fixedMax) onChange({ fixedMin: v });
}
function setMax(v: number) {
  if (v > settings.fixedMin) onChange({ fixedMax: v });
}
</script>

<div class="field-row">
  <span class="label">{t("view.scale")}</span>
  <div class="segmented" role="group" aria-label={t("view.scale")}>
    <button type="button" aria-pressed={!fixed} data-testid="scale-auto" onclick={() => onChange({ rangeMode: "auto" })}>{t("view.scaleAuto")}</button>
    <button
      type="button"
      aria-pressed={fixed}
      data-testid="scale-fixed"
      onclick={() => onChange({ rangeMode: "fixed", fixedMin: range.min, fixedMax: range.max })}
    >{t("view.scaleFixed")}</button>
  </div>
</div>
<div class="field-row">
  <span class="label">{t("view.range")}</span>
  <div class="ed-pair">
    <UnitInput
      value={fixed ? settings.fixedMin : range.min}
      kind="temperature"
      {unit}
      {locale}
      prefix="min"
      showUnit
      disabled={!fixed}
      label="min"
      testid="range-min"
      onCommit={setMin}
    />
    <UnitInput
      value={fixed ? settings.fixedMax : range.max}
      kind="temperature"
      {unit}
      {locale}
      prefix="max"
      showUnit
      disabled={!fixed}
      label="max"
      testid="range-max"
      onCommit={setMax}
    />
  </div>
</div>
<p class="help">{t("view.rangeHint")}</p>
<div class="field-row">
  <span class="label">{t("view.isoStep")}</span>
  <Select
    value={settings.isoStep}
    options={isoOptions}
    label={t("view.isoStep")}
    testid="iso-step"
    onchange={(v) => onChange({ isoStep: v })}
  />
</div>
<div class="field-row">
  <span class="label">{t("view.arrowLength")}</span>
  <div class="segmented" role="group" aria-label={t("view.arrowLength")}>
    <button type="button" aria-pressed={settings.arrowMode === "linear"} data-testid="arrow-linear" onclick={() => onChange({ arrowMode: "linear" })}>{t("view.arrowLinear")}</button>
    <button type="button" aria-pressed={settings.arrowMode === "log"} data-testid="arrow-log" onclick={() => onChange({ arrowMode: "log" })}>{t("view.arrowLog")}</button>
  </div>
</div>
