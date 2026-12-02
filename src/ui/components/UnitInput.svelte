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
  onCommit,
  onScrub = undefined,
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
  onCommit: (si: number) => void;
  /** Zwischenstand beim Scrubben (ohne Historie); fehlt er, wird erst beim Loslassen übernommen */
  onScrub?: ((si: number) => void) | undefined;
} = $props();

let draft = $state<string | null>(null);
let error = $state(false);
let scrub: { x: number; v0: number; cur: number } | null = null;
// ab 100 Anzeigeeinheiten ohne Nachkommastelle (schmale Felder im Inspector)
const shown = $derived(
  draft ??
    formatInput(value, kind, locale, Math.abs(Math.round(toDisplay(value, kind) * 10)) >= 1000 ? 0 : 1),
);
/** Display-Einheiten je Pixel beim Scrubben */
const SCRUB_STEP: Record<QuantityKind, number> = { length: 0.1, angle: 1, temperature: 0.1, power: 0.1 };

function commit() {
  if (draft === null) return;
  const v = parseQuantity(draft, kind, locale);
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
  scrub = { x: e.clientX, v0: toDisplay(value, kind), cur: value };
}
function scrubMove(e: PointerEvent) {
  if (!scrub) return;
  const d = Math.round(e.clientX - scrub.x) * SCRUB_STEP[kind];
  const si = fromDisplay(Number((scrub.v0 + d).toFixed(6)), kind);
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
  {#if !prefix}<span class="unit">{DISPLAY_UNIT[kind]}</span>{/if}
</div>
