<script lang="ts">
// Farbwähler (Task_25): Palette unterscheidbarer Materialfarben und Hex-Eingabe (#RRGGBB). Eigene
// Komponente statt <input type="color">: gleiche Darstellung in allen Browsern, Tastatur und Tokens.
import { AUTO_PALETTE } from "../../core/materials/appearance";
import { COLOR_RE } from "../../core/scene/types";
import type { Translate } from "../i18n/translate";

let {
  t,
  value,
  palette = AUTO_PALETTE,
  onPick,
  onClose,
}: {
  t: Translate;
  /** aktuelle Farbe #RRGGBB */
  value: string;
  palette?: readonly string[];
  onPick: (hex: string) => void;
  onClose: () => void;
} = $props();

let draft = $state("");
let invalid = $state(false);
let root = $state<HTMLElement | null>(null);

$effect(() => {
  draft = value;
});

function commit() {
  const v = draft.trim();
  const hex = v.startsWith("#") ? v : `#${v}`;
  if (!COLOR_RE.test(hex)) {
    invalid = true;
    return;
  }
  invalid = false;
  onPick(hex.toUpperCase());
}

$effect(() => {
  const away = (e: PointerEvent) => {
    if (
      root &&
      !root.contains(e.target as Node) &&
      !(root.parentElement?.contains(e.target as Node) ?? false)
    )
      onClose();
  };
  window.addEventListener("pointerdown", away, true);
  return () => window.removeEventListener("pointerdown", away, true);
});
</script>

<div
  class="menu color-picker"
  role="dialog"
  tabindex="-1"
  aria-label={t("appearance.color")}
  data-testid="color-picker"
  bind:this={root}
  onkeydown={(e) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      onClose();
    }
  }}
>
  <div class="cp-grid" role="group" aria-label={t("appearance.palette")}>
    {#each palette as c (c)}
      <button
        type="button"
        class="cp-swatch"
        style:background={c}
        data-color={c}
        aria-label={c}
        title={c}
        aria-pressed={c.toUpperCase() === value.toUpperCase()}
        onclick={() => onPick(c.toUpperCase())}
      ></button>
    {/each}
  </div>
  <label class="cp-hex">
    <span class="label">{t("appearance.hex")}</span>
    <span class="input-wrap" class:is-error={invalid}><input
      class="input"
      type="text"
      spellcheck="false"
      maxlength="7"
      data-testid="color-hex"
      aria-invalid={invalid}
      title={invalid ? t("appearance.hexInvalid") : undefined}
      bind:value={draft}
      oninput={() => (invalid = false)}
      onkeydown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          commit();
        }
      }}
      onblur={() => draft !== value && commit()}
    /></span>
  </label>
</div>

<style>
  .color-picker {
    position: absolute;
    left: 0;
    top: calc(100% + var(--space-1));
    min-width: 0;
    width: 184px;
    display: grid;
    gap: var(--space-2);
    padding: var(--space-2);
  }
  .cp-grid {
    display: grid;
    grid-template-columns: repeat(6, 1fr);
    gap: var(--space-1);
  }
  .cp-swatch {
    width: 24px;
    height: 24px;
    padding: 0;
    border: 1px solid var(--border-control);
    border-radius: var(--radius-sm);
    cursor: pointer;
  }
  .cp-swatch[aria-pressed="true"] {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }
  .cp-swatch:focus-visible {
    outline: 2px solid var(--focus-ring);
    outline-offset: 2px;
  }
  .cp-hex {
    display: flex;
    align-items: center;
    gap: var(--space-2);
  }
  .cp-hex .input-wrap {
    width: 96px;
  }
</style>
