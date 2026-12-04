<script lang="ts">
// Zeile „Darstellung“ (Task_25): Farbfeld mit Farbwähler, Muster-Auswahl und „Zurücksetzen“ für ein
// Material der Szene. Ändert nur die Darstellung (Physik bleibt); jede Änderung ist ein Undo-Schritt.
import { materialAppearance } from "../../core/materials/appearance";
import { type Material, TEXTURES, type TextureId } from "../../core/scene/types";
import type { MessageKey } from "../i18n/de";
import type { Translate } from "../i18n/translate";
import ColorPicker from "./ColorPicker.svelte";
import Icon from "./Icon.svelte";
import Select from "./Select.svelte";

let {
  t,
  materialKey,
  material,
  materials,
  disabled = false,
  testid = "appearance",
  onChange,
}: {
  t: Translate;
  materialKey: string;
  material: Material;
  materials: Readonly<Record<string, Material>>;
  disabled?: boolean;
  /** Präfix der Test-IDs */
  testid?: string;
  /** Teiländerung oder `null` = Bibliotheks-/Kategoriedarstellung wiederherstellen */
  onChange: (patch: { color?: string; texture?: TextureId } | null) => void;
} = $props();

const ap = $derived(materialAppearance(materialKey, material, materials));
const own = $derived(material.color !== undefined || material.texture !== undefined);
const textureOptions = $derived(TEXTURES.map((v) => ({ value: v, label: t(`texture.${v}` as MessageKey) })));
const sourceKey = $derived(
  ap.source === "own"
    ? "appearance.sourceOwn"
    : ap.source === "library"
      ? "appearance.sourceLibrary"
      : "appearance.sourceAuto",
);
let open = $state(false);
</script>

<div class="field-row appearance" data-testid={testid}>
  <span class="label">{t("appearance.label")}</span>
  <div class="ap-controls">
    <span class="ap-anchor">
      <button
        type="button"
        class="ap-swatch"
        style:background={ap.color}
        data-testid={`${testid}-swatch`}
        data-color={ap.color}
        data-source={ap.source}
        aria-label={`${t("appearance.color")}: ${ap.color} (${t(sourceKey)})`}
        title={`${t("appearance.colorHint")} – ${ap.color}, ${t(sourceKey)}`}
        aria-expanded={open}
        aria-haspopup="dialog"
        {disabled}
        onclick={() => (open = !open)}
      ></button>
      {#if open}
        <ColorPicker
          {t}
          value={ap.color}
          onPick={(c) => {
            open = false;
            if (c !== ap.color || material.color === undefined) onChange({ color: c });
          }}
          onClose={() => (open = false)}
        />
      {/if}
    </span>
    <Select
      value={ap.texture}
      options={textureOptions}
      label={t("appearance.texture")}
      testid={`${testid}-texture`}
      {disabled}
      onchange={(v) => onChange({ texture: v })}
    />
    <button
      class="icon-btn"
      type="button"
      data-testid={`${testid}-reset`}
      aria-label={t("appearance.reset")}
      title={`${t("appearance.reset")}: ${t("appearance.resetHint")}`}
      disabled={disabled || !own}
      onclick={() => onChange(null)}
    >
      <Icon name="undo" />
    </button>
  </div>
</div>

<style>
  .ap-controls {
    display: flex;
    align-items: center;
    gap: var(--space-1-5);
    min-width: 0;
  }
  .ap-controls :global(.select) {
    flex: 1;
    min-width: 0;
  }
  .ap-anchor {
    position: relative;
    display: inline-flex;
    flex: none;
  }
  .ap-swatch {
    width: var(--control-h);
    height: var(--control-h);
    padding: 0;
    border: 1px solid var(--border-control);
    border-radius: var(--radius-sm);
    cursor: pointer;
  }
  .ap-swatch:focus-visible {
    outline: var(--focus-width) solid var(--focus-ring);
    outline-offset: 1px;
  }
  .ap-swatch:disabled {
    cursor: default;
    opacity: 0.5;
  }
</style>
