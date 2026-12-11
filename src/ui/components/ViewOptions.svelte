<script lang="ts">
// Zeilen der Anzeigeoptionen (Task_10): Skala automatisch/fest mit Min/Max, Isothermen-Abstand,
// Pfeillänge. Genutzt im Popover der Ansicht-Leiste (Desktop) und im Ansicht-Popover (Tablet).
import { formatNumberLocale, type TempUnit } from "../../core/units/units";
import { type ColorRange, tempScale, tempStepUnit } from "../../render/scale";
import type { MessageKey } from "../i18n/de";
import type { Locale, Translate } from "../i18n/translate";
import { EXTRA_VIEWS, type ExtraView, ISO_STEP_OPTIONS, type ViewSettings } from "../view-settings";
import Select from "./Select.svelte";
import Switch from "./Switch.svelte";
import UnitInput from "./UnitInput.svelte";

let {
  t,
  locale,
  settings,
  unit,
  range,
  isoAutoStep,
  onChange,
  extrasBlocked = {},
  objectSnap = undefined,
  origin = undefined,
  onOrigin = undefined,
  onObjectSnap = undefined,
}: {
  t: Translate;
  locale: Locale;
  settings: ViewSettings;
  unit: TempUnit;
  /** aktueller Bereich in K (bei „Automatisch“ zur Anzeige) */
  range: ColorRange;
  /** automatischer Isothermen-Abstand in K (angezeigt in der Abstandseinheit) */
  isoAutoStep: number;
  onChange: (s: Partial<ViewSettings>) => void;
  /** Zusatzansichten (Task_33), die gerade nicht gehen: Grund als Hinweis */
  extrasBlocked?: Partial<Record<ExtraView, string>>;
  /** Editoreinstellung Objektfang (Task_49); ohne Wert keine Zeile „Zeichnen“ */
  objectSnap?: boolean | undefined;
  /** Überlagerung der Ursprungsvariante (Task_51); undefined = Schalter nicht zeigen (keine Varianten) */
  origin?: boolean | undefined;
  onOrigin?: ((v: boolean) => void) | undefined;
  onObjectSnap?: ((v: boolean) => void) | undefined;
} = $props();

const fixed = $derived(settings.rangeMode === "fixed");
/** Abstand in der Abstandseinheit (K, bei °F in °F; Task_42) */
const stepText = (v: number) => `${formatNumberLocale(v, locale, "auto")} ${tempStepUnit(unit)}`;
const isoOptions = $derived([
  {
    value: "auto" as const,
    label: t("view.isoAuto", { v: stepText(Number((isoAutoStep * tempScale(unit).factor).toPrecision(12))) }),
  },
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
<div class="field-row vo-extras-row">
  <span class="label">{t("view.extras")}</span>
  <div class="vo-extras" data-testid="view-extras-switches">
    {#each EXTRA_VIEWS as k}
      {@const why = extrasBlocked[k]}
      <Switch
        checked={settings[k] && !why}
        disabled={!!why}
        title={why ?? t(`view.extra.${k}Hint` as MessageKey)}
        testid={`switch-${k}`}
        onchange={(v) => onChange({ [k]: v })}
      >{t(`view.extra.${k}` as MessageKey)}</Switch>
    {/each}
  </div>
</div>
{#if objectSnap !== undefined && onObjectSnap}
  <div class="field-row vo-extras-row">
    <span class="label">{t("view.drawing")}</span>
    <div class="vo-extras">
      <Switch checked={objectSnap} title={t("view.objectSnapHint")} testid="switch-objectSnap" onchange={onObjectSnap}>{t("view.objectSnap")}</Switch>
      {#if origin !== undefined && onOrigin}
        <Switch checked={origin} title={t("view.originHint")} testid="switch-origin" onchange={onOrigin}>{t("view.origin")}</Switch>
      {/if}
    </div>
  </div>
{/if}
