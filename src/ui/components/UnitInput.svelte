<script lang="ts">
// Eingabefeld mit Einheit (`.input-wrap > .prefix? .input--num .unit`). Wert intern SI; Anzeige und Eingabe in
// der Anzeigeeinheit (mm, °, °C, W/m), Eingaben mit Einheit („2,5 cm“) werden umgerechnet. Enter/Verlassen
// übernimmt, Esc verwirft, ungültige Eingabe zeigt den Fehlerzustand. Präfix (X, Y, B, H) ist scrubbar; mit
// Präfix steht die Einheit wie im Entwurf im Abschnittskopf statt im Feld.
import {
  DISPLAY_UNIT,
  formatInput,
  fromDisplay,
  parseQuantity,
  type QuantityKind,
  toDisplay,
} from "../editor/units";
import type { Locale } from "../i18n/translate";

let {
  value,
  kind,
  locale,
  prefix = "",
  label = "",
  testid = undefined,
  disabled = false,
  min = Number.NEGATIVE_INFINITY,
  unit = undefined,
  depth = 1,
  digits = undefined,
  onCommit,
  onScrub = undefined,
  showUnit = false,
}: {
  value: number;
  kind: QuantityKind;
  locale: Locale;
  prefix?: string;
  label?: string;
  testid?: string | undefined;
  disabled?: boolean;
  /** kleinster zulässiger SI-Wert (z. B. Größe > 0) */
  min?: number;
  /** Anzeigeeinheit (Standard: DISPLAY_UNIT der Größe), z. B. „K“ oder „W“ */
  unit?: string | undefined;
  /** Szenentiefe in m (für Leistung in W) */
  depth?: number;
  /** feste Nachkommastellen; Standard: 1, ab 100 Anzeigeeinheiten 0 */
  digits?: number | undefined;
  onCommit: (si: number) => void;
  /** Zwischenstand beim Scrubben (ohne Historie); fehlt er, wird erst beim Loslassen übernommen */
  onScrub?: ((si: number) => void) | undefined;
  /** Einheit auch mit Präfix im Feld zeigen (z. B. „min … °C“ in den Anzeigeoptionen) */
  showUnit?: boolean;
} = $props();

let draft = $state<string | null>(null);
let error = $state(false);
let scrub: { x: number; v0: number; cur: number } | null = null;
// ab 100 Anzeigeeinheiten ohne Nachkommastelle (schmale Felder im Inspector)
const opts = $derived({ unit: unit ?? DISPLAY_UNIT[kind], depth });
const shown = $derived(
  draft ??
    formatInput(
      value,
      kind,
      locale,
      digits ??
        (kind !== "temperature" && Math.abs(Math.round(toDisplay(value, kind, opts) * 10)) >= 1000 ? 0 : 1),
      opts,
    ),
);
/** Display-Einheiten je Pixel beim Scrubben */
const SCRUB_STEP: Record<QuantityKind, number> = {
  length: 0.1,
  angle: 1,
  temperature: 0.1,
  power: 0.1,
  conductivity: 0.01,
  density: 1,
  specificHeat: 1,
  heatTransferCoefficient: 0.1,
  heatFlux: 1,
  velocity: 0.01,
  volumeFlow: 0.001,
  fraction: 1,
  moisture: 0.01,
  time: 1,
};

function commit() {
  if (draft === null) return;
  const v = parseQuantity(draft, kind, locale, opts);
  if (v === null || !(v >= min)) {
    error = true;
    return;
  }
  error = false;
  draft = null;
  if (v !== value) onCommit(v);
}
function onKey(e: KeyboardEvent) {
  e.stopPropagation();
  if (e.key === "Enter") {
    commit();
    (e.currentTarget as HTMLInputElement).select();
  } else if (e.key === "Escape") {
    draft = null;
    error = false;
    (e.currentTarget as HTMLInputElement).blur();
  }
}
function scrubDown(e: PointerEvent) {
  if (disabled) return;
  (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  scrub = { x: e.clientX, v0: toDisplay(value, kind, opts), cur: value };
}
function scrubMove(e: PointerEvent) {
  if (!scrub) return;
  const d = Math.round(e.clientX - scrub.x) * SCRUB_STEP[kind];
  const si = fromDisplay(Number((scrub.v0 + d).toFixed(6)), kind, opts);
  if (!(si >= min) || si === scrub.cur) return;
  scrub.cur = si;
  onScrub?.(si);
}
function scrubUp() {
  if (!scrub) return;
  const v = scrub.cur;
  scrub = null;
  if (v !== value) onCommit(v);
}
</script>

<div class="input-wrap" class:is-error={error} class:is-disabled={disabled}>
  {#if prefix}
    <span
      class="prefix"
      role="presentation"
      onpointerdown={scrubDown}
      onpointermove={scrubMove}
      onpointerup={scrubUp}
      onpointercancel={scrubUp}>{prefix}</span>
  {/if}
  <input
    class="input input--num"
    type="text"
    inputmode="decimal"
    aria-label={label || undefined}
    aria-invalid={error}
    data-testid={testid}
    {disabled}
    value={shown}
    oninput={(e) => (draft = (e.currentTarget as HTMLInputElement).value)}
    onkeydown={onKey}
    onblur={commit}
  />
  {#if !prefix || showUnit}<span class="unit">{opts.unit}</span>{/if}
</div>
