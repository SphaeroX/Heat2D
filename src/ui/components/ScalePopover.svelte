<script lang="ts">
// Popover der Farbskala an der Legende (Task_83): Automatisch/Fest, Min/Max in der Anzeigeeinheit, „Aktuellen
// Bereich übernehmen“, „Zurücksetzen“. Die Skala gilt je Anzeigegröße und liegt in der Szene (jede Änderung ein
// Schritt der Historie). Esc oder Klick daneben schließt; der Aufrufer gibt den Fokus an die Legende zurück.
// Task_84: im Projekt „Auf alle Varianten übertragen“ (case.applyColorScales).
import { onMount } from "svelte";
import type { ScaledField } from "../../core/scene/color-scales";
import type { TempUnit } from "../../core/units/units";
import type { ColorRange } from "../../render/scale";
import type { Locale, Translate } from "../i18n/translate";
import ScaleFields from "./ScaleFields.svelte";

let {
  t,
  locale,
  field,
  title,
  unit,
  range,
  fixed,
  onScale,
  onClose,
  onApplyAll,
  placement = "left",
}: {
  t: Translate;
  locale: Locale;
  field: ScaledField;
  /** Name der Größe wie im Legendentitel, z. B. „T“ oder „|u|“ */
  title: string;
  unit: TempUnit;
  range: ColorRange;
  fixed: boolean;
  onScale: (r: ColorRange | null) => void;
  onClose: () => void;
  /** Task_84: feste Skalen dieser Variante auf alle übrigen übertragen (nur im Projekt mit mehreren Varianten) */
  onApplyAll?: () => void;
  /** links neben der senkrechten Legende bzw. über der waagerechten */
  placement?: "left" | "above";
} = $props();

let box: HTMLDivElement | undefined = $state();
onMount(() => box?.focus());
</script>

<div
  bind:this={box}
  class="ed-scalepop ed-scalepop--{placement}"
  role="dialog"
  tabindex="-1"
  aria-label={t("scale.title", { q: title })}
  data-testid="scale-popover"
  onkeydown={(e) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      e.preventDefault();
      onClose();
    }
  }}
>
  <h4>{t("scale.title", { q: title })}</h4>
  <ScaleFields {t} {locale} {field} {unit} {range} {fixed} {onScale} />
  <p class="help">{t("scale.hint")}</p>
  <div class="ed-scalepop-actions">
    <button class="btn" type="button" data-testid="scale-take" title={t("scale.takeHint")} onclick={() => onScale({ ...range })}>{t("scale.take")}</button>
    <button class="btn" type="button" data-testid="scale-reset" disabled={!fixed} onclick={() => onScale(null)}>{t("scale.reset")}</button>
    {#if onApplyAll}
      <button class="btn btn--ghost" type="button" data-testid="scale-apply-all" title={t("scale.applyAllHint")} onclick={onApplyAll}>{t("scale.applyAll")}</button>
    {/if}
  </div>
</div>

<style>
  .ed-scalepop {
    position: absolute;
    z-index: var(--z-popover);
    width: 300px;
    display: grid;
    gap: var(--space-2);
    padding: var(--space-3);
    background: var(--bg-raised);
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-md);
    box-shadow: var(--shadow-2);
    color: var(--text-primary);
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
    white-space: normal;
  }
  .ed-scalepop--left {
    top: 0;
    right: calc(100% + var(--space-2));
  }
  .ed-scalepop--above {
    bottom: calc(100% + var(--space-2));
    left: 0;
  }
  .ed-scalepop:focus-visible {
    outline: var(--focus-width) solid var(--focus-ring);
    outline-offset: var(--focus-offset);
  }
  .ed-scalepop h4 {
    margin: 0;
    font-size: var(--fs-md);
    line-height: var(--lh-md);
    font-weight: var(--fw-semibold);
  }
  .ed-scalepop :global(.field-row) {
    grid-template-columns: 64px minmax(0, 1fr);
  }
  .ed-scalepop .help {
    margin: 0;
  }
  .ed-scalepop-actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
</style>
