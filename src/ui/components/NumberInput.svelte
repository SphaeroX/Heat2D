<script lang="ts">
// Zahlenfeld ohne Einheitenumrechnung (`.input-wrap > .input--num .unit`), z. B. Emissionsgrad, solare
// Kennwerte, Schaltdifferenz in K, K_p in 1/K, T_i in s (Task_16/17). Enter/Verlassen übernimmt, Esc verwirft,
// ungültige Eingabe (keine Zahl, außerhalb [min, max]) zeigt den Fehlerzustand. Leer = `onClear`, falls gesetzt.
import { parseNumber } from "../../core/units/units";
import { formatNumber } from "../i18n/format";
import type { Locale } from "../i18n/translate";

let {
  value,
  locale,
  unit = "",
  digits = 2,
  min = Number.NEGATIVE_INFINITY,
  max = Number.POSITIVE_INFINITY,
  placeholder = "",
  label = "",
  testid = undefined,
  onCommit,
  onClear = undefined,
}: {
  value: number | undefined;
  locale: Locale;
  unit?: string;
  digits?: number;
  min?: number;
  max?: number;
  placeholder?: string;
  label?: string;
  testid?: string | undefined;
  onCommit: (v: number) => void;
  onClear?: (() => void) | undefined;
} = $props();

let draft = $state<string | null>(null);
let error = $state(false);
const shown = $derived(draft ?? (value === undefined ? "" : formatNumber(value, locale, digits)));

function commit() {
  if (draft === null) return;
  const text = draft.trim();
  if (text === "" && onClear) {
    onClear();
    draft = null;
    error = false;
    return;
  }
  const v = parseNumber(text, locale);
  if (v === null || v < min || v > max) {
    error = true;
    return;
  }
  error = false;
  draft = null;
  if (v !== value) onCommit(v);
}
</script>

<div class="input-wrap" class:is-error={error}>
  <input
    class="input input--num"
    aria-label={label}
    aria-invalid={error}
    data-testid={testid}
    value={shown}
    {placeholder}
    oninput={(e) => (draft = (e.currentTarget as HTMLInputElement).value)}
    onblur={commit}
    onkeydown={(e) => {
      if (e.key === "Enter") commit();
      else if (e.key === "Escape") {
        draft = null;
        error = false;
      }
    }}
  />
  {#if unit}<span class="unit">{unit}</span>{/if}
</div>
