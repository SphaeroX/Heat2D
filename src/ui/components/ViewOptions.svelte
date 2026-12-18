<script lang="ts">
// Zeilen der Anzeigeoptionen (Task_10): Skala automatisch/fest mit Min/Max (seit Task_83 je angezeigter Größe,
// in der Szene), Isothermen-Abstand, Pfeillänge. Genutzt im Popover der Ansicht-Leiste (Desktop) und im
// Ansicht-Popover (Tablet).
import type { ScaledField } from "../../core/scene/color-scales";
import { formatNumberLocale, type TempUnit } from "../../core/units/units";
import { type ColorRange, tempScale, tempStepUnit } from "../../render/scale";
import type { MessageKey } from "../i18n/de";
import type { Locale, Translate } from "../i18n/translate";
import { EXTRA_VIEWS, type ExtraView, ISO_STEP_OPTIONS, type ViewSettings } from "../view-settings";
import ScaleFields from "./ScaleFields.svelte";
import Select from "./Select.svelte";
import Switch from "./Switch.svelte";

let {
  t,
  locale,
  settings,
  unit,
  scale,
  onScale,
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
  /** Skala der angezeigten Größe (Task_83): Bereich in SI, fest oder automatisch; null = ohne Farbskala */
  scale: { field: ScaledField; range: ColorRange; fixed: boolean } | null;
  /** feste Skala der angezeigten Größe setzen (null = automatisch) */
  onScale: (r: ColorRange | null) => void;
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

/** Abstand in der Abstandseinheit (K, bei °F in °F; Task_42) */
const stepText = (v: number) => `${formatNumberLocale(v, locale, "auto")} ${tempStepUnit(unit)}`;
const isoOptions = $derived([
  {
    value: "auto" as const,
    label: t("view.isoAuto", { v: stepText(Number((isoAutoStep * tempScale(unit).factor).toPrecision(12))) }),
  },
  ...ISO_STEP_OPTIONS.map((v) => ({ value: v, label: stepText(v) })),
]);
</script>

{#if scale}
  {#key scale.field}
    <ScaleFields {t} {locale} field={scale.field} {unit} range={scale.range} fixed={scale.fixed} {onScale} testid="scale" inputTestid="range" />
  {/key}
{/if}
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
