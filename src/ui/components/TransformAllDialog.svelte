<script lang="ts">
// „Alles verschieben/skalieren“ (Task_42): Maßstab in %, Verschiebung, Bezugspunkt; ein Schritt der Historie
// über das API-Kommando scene.transformAll. Gestaltung: Dialog aus dem Design-System, nur Tokens.
import type { Locale, Translate } from "../i18n/translate";
import Icon from "./Icon.svelte";
import NumberInput from "./NumberInput.svelte";
import UnitInput from "./UnitInput.svelte";

let {
  t,
  locale,
  onApply,
  onClose,
}: {
  t: Translate;
  locale: Locale;
  onApply: (p: { scale: number; dx: number; dy: number; origin: "center" | "zero" }) => void;
  onClose: () => void;
} = $props();

let percent = $state(100);
let dx = $state(0);
let dy = $state(0);
let origin = $state<"center" | "zero">("center");
const identity = $derived(percent === 100 && dx === 0 && dy === 0);

function onKey(e: KeyboardEvent) {
  if (e.key === "Escape") {
    e.preventDefault();
    onClose();
  }
}
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="ed-scrim" onkeydown={onKey} onpointerdown={(e) => e.target === e.currentTarget && onClose()}>
  <div class="dialog ed-xform" role="dialog" aria-modal="true" aria-label={t("xform.title")} data-testid="xform-dialog">
    <div class="dialog-head">
      {t("xform.title")}
      <button class="icon-btn" type="button" aria-label={t("console.close")} data-testid="xform-close" onclick={onClose}>
        <Icon name="close" />
      </button>
    </div>
    <div class="dialog-body">
      <p class="help">{t("xform.help")}</p>
      <div class="field-row">
        <span class="label">{t("xform.scale")}</span>
        <NumberInput value={percent} {locale} unit="%" digits={0} min={1} max={10000} label={t("xform.scale")} testid="xform-scale" onCommit={(v) => (percent = v)} />
      </div>
      <div class="field-row">
        <span class="label">{t("xform.origin")}</span>
        <div class="segmented" role="group" aria-label={t("xform.origin")}>
          <button type="button" aria-pressed={origin === "center"} data-testid="xform-origin-center" onclick={() => (origin = "center")}>{t("xform.originCenter")}</button>
          <button type="button" aria-pressed={origin === "zero"} data-testid="xform-origin-zero" onclick={() => (origin = "zero")}>{t("xform.originZero")}</button>
        </div>
      </div>
      <div class="field-row">
        <span class="label">{t("xform.move")}</span>
        <div class="ed-pair">
          <UnitInput value={dx} kind="length" {locale} prefix="x" label="dx" testid="xform-dx" onCommit={(v) => (dx = v)} />
          <UnitInput value={dy} kind="length" {locale} prefix="y" label="dy" testid="xform-dy" onCommit={(v) => (dy = v)} />
        </div>
      </div>
    </div>
    <div class="dialog-foot">
      <button class="btn" type="button" onclick={onClose}>{t("xform.cancel")}</button>
      <button
        class="btn btn--primary"
        type="button"
        disabled={identity}
        data-testid="xform-apply"
        onclick={() => onApply({ scale: percent / 100, dx, dy, origin })}
      >
        {t("xform.apply")}
      </button>
    </div>
  </div>
</div>
