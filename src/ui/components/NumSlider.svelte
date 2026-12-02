<script lang="ts">
// Zahlen-Slider (`.num-slider > .slider(.track .fill .thumb) + .input-wrap`). Ziehen zeigt Zwischenstände
// (onScrub, ohne Historie), Loslassen übernimmt einmal (onCommit). Pfeiltasten: 1 % des Bereichs.
import type { QuantityKind } from "../editor/units";
import type { Locale } from "../i18n/translate";
import UnitInput from "./UnitInput.svelte";

let {
  value,
  max,
  kind,
  locale,
  label,
  testid = undefined,
  unit = undefined,
  depth = 1,
  onCommit,
  onScrub,
}: {
  value: number;
  /** Obergrenze des Sliders (SI); das Feld erlaubt auch größere Werte */
  max: number;
  kind: QuantityKind;
  locale: Locale;
  label: string;
  testid?: string | undefined;
  /** Anzeigeeinheit des Eingabefelds (z. B. „W“ statt „W/m“) */
  unit?: string | undefined;
  /** Szenentiefe in m */
  depth?: number;
  onCommit: (v: number) => void;
  onScrub: (v: number) => void;
} = $props();

let track = $state<HTMLElement | null>(null);
let drag: number | null = $state(null);
const shown = $derived(drag ?? value);
const pct = $derived(Math.max(0, Math.min(100, (shown / max) * 100)));

function at(e: PointerEvent): number {
  const r = (track as HTMLElement).getBoundingClientRect();
  const f = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
  return Number((f * max).toPrecision(3));
}
function down(e: PointerEvent) {
  (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  drag = at(e);
  onScrub(drag);
}
function move(e: PointerEvent) {
  if (drag === null) return;
  drag = at(e);
  onScrub(drag);
}
function up() {
  if (drag === null) return;
  const v = drag;
  drag = null;
  onCommit(v);
}
function key(e: KeyboardEvent) {
  const d =
    e.key === "ArrowRight" || e.key === "ArrowUp"
      ? 1
      : e.key === "ArrowLeft" || e.key === "ArrowDown"
        ? -1
        : 0;
  if (!d) return;
  e.preventDefault();
  e.stopPropagation();
  onCommit(Math.max(0, Number((value + (d * max) / 100).toPrecision(6))));
}
</script>

<div class="num-slider">
  <div
    class="slider"
    role="slider"
    tabindex="0"
    aria-label={label}
    aria-valuemin={0}
    aria-valuemax={max}
    aria-valuenow={shown}
    bind:this={track}
    onpointerdown={down}
    onpointermove={move}
    onpointerup={up}
    onpointercancel={up}
    onkeydown={key}
  >
    <div class="track"><div class="fill" style:width="{pct}%"></div></div>
    <div class="thumb" style:left="{pct}%"></div>
  </div>
  <UnitInput value={shown} {kind} {locale} {label} {testid} {unit} {depth} {onCommit} />
</div>
