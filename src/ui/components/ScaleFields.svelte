<script lang="ts">
// Zeilen einer festen Farbskala (Task_83): Automatisch/Fest, Min/Max in der Anzeigeeinheit der Größe. Genutzt im
// Legenden-Popover und in den Anzeigeoptionen. Eingabe bei „Automatisch“ hält die Skala mit dem anderen
// aktuellen Grenzwert fest. Enter/Verlassen übernimmt, Esc verwirft die Eingabe (ohne Entwurf: geht weiter an das
// Popover). Werte intern in SI der Größe.
import type { ScaledField } from "../../core/scene/color-scales";
import type { TempUnit } from "../../core/units/units";
import type { ColorRange } from "../../render/scale";
import type { Locale, Translate } from "../i18n/translate";
import { formatScaleInput, parseScaleInput, scaleDisplay } from "../scale-display";

let {
  t,
  locale,
  field,
  unit,
  range,
  fixed,
  onScale,
  testid = "scale",
  inputTestid = testid,
}: {
  t: Translate;
  locale: Locale;
  field: ScaledField;
  unit: TempUnit;
  /** angezeigter Bereich in SI der Größe (fest oder automatisch) */
  range: ColorRange;
  fixed: boolean;
  /** neue feste Skala (SI) oder null = automatisch */
  onScale: (r: ColorRange | null) => void;
  /** Präfix der Testids des Umschalters (`<testid>-auto`, `-fixed`) */
  testid?: string;
  /** Präfix der Testids der Eingaben (`<inputTestid>-min`, `-max`) */
  inputTestid?: string;
} = $props();

const disp = $derived(scaleDisplay(field, unit, range));
let draft = $state<{ min: string | null; max: string | null }>({ min: null, max: null });
let error = $state<{ min: boolean; max: boolean }>({ min: false, max: false });
const shown = (k: "min" | "max") => draft[k] ?? formatScaleInput(disp.toDisplay(range[k]), locale);

function commit(k: "min" | "max") {
  const text = draft[k];
  if (text === null) return;
  const v = parseScaleInput(text, locale);
  const si = v === null ? Number.NaN : disp.fromDisplay(v);
  const next = { ...range, [k]: si };
  if (!Number.isFinite(si) || !(next.max > next.min)) {
    error = { ...error, [k]: true };
    return;
  }
  error = { ...error, [k]: false };
  draft = { ...draft, [k]: null };
  if (!fixed || next[k] !== range[k]) onScale(next);
}
function onKey(e: KeyboardEvent, k: "min" | "max") {
  if (e.key === "Enter") {
    e.stopPropagation();
    commit(k);
    (e.currentTarget as HTMLInputElement).select();
  } else if (e.key === "Escape" && (draft[k] !== null || error[k])) {
    e.stopPropagation();
    draft = { ...draft, [k]: null };
    error = { ...error, [k]: false };
  } else if (e.key !== "Escape") e.stopPropagation();
}
</script>

<div class="field-row">
  <span class="label">{t("view.scale")}</span>
  <div class="segmented" role="group" aria-label={t("view.scale")}>
    <button type="button" aria-pressed={!fixed} data-testid="{testid}-auto" onclick={() => fixed && onScale(null)}>{t("view.scaleAuto")}</button>
    <button type="button" aria-pressed={fixed} data-testid="{testid}-fixed" onclick={() => !fixed && onScale({ ...range })}>{t("view.scaleFixed")}</button>
  </div>
</div>
<div class="field-row">
  <span class="label">{t("view.range")}</span>
  <div class="ed-pair">
    {#each ["min", "max"] as const as k (k)}
      <div class="input-wrap" class:is-error={error[k]}>
        <span class="prefix">{k}</span>
        <input
          class="input input--num"
          type="text"
          inputmode="decimal"
          aria-label="{k} ({disp.unit})"
          aria-invalid={error[k]}
          data-testid="{inputTestid}-{k}"
          value={shown(k)}
          oninput={(e) => (draft = { ...draft, [k]: (e.currentTarget as HTMLInputElement).value })}
          onkeydown={(e) => onKey(e, k)}
          onblur={() => commit(k)}
        />
        <span class="unit">{disp.unit}</span>
      </div>
    {/each}
  </div>
</div>
