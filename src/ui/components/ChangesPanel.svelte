<script lang="ts">
// Änderungsliste (Task_51): „Änderungen gegenüber <Ursprung>“ als Tafel rechts oben im Feld. Vergleichsvariante
// wählbar, Überlagerung an/aus mit „nur geänderte“/„alle“, je Körper Zurücksetzen bzw. Wiederherstellen, Klick
// wählt den Körper aus. Gestaltung: docs/design.md, „Ursprung und Änderungen“; nur Tokens.
import type { ChangeRow } from "../editor/change-list";
import type { OriginMode } from "../editor/origin-overlay";
import type { Translate } from "../i18n/translate";
import Icon from "./Icon.svelte";
import Select from "./Select.svelte";
import Switch from "./Switch.svelte";

let {
  t,
  baseName,
  rows,
  compareTo,
  compareOptions,
  originOn,
  mode,
  selectedId = null,
  onClose,
  onCompare,
  onOrigin,
  onMode,
  onPick,
  onRevert,
}: {
  t: Translate;
  /** Name der Vergleichsvariante (null: keine) */
  baseName: string | null;
  rows: readonly ChangeRow[];
  /** gewählte Vergleichsvariante ("" = Ursprung) */
  compareTo: string;
  compareOptions: readonly { value: string; label: string }[];
  originOn: boolean;
  mode: OriginMode;
  selectedId?: string | null;
  onClose: () => void;
  onCompare: (id: string) => void;
  onOrigin: (on: boolean) => void;
  onMode: (m: OriginMode) => void;
  /** Klick auf einen Eintrag (Form auswählen und zeigen) */
  onPick: (row: ChangeRow) => void;
  /** Körper zurücksetzen bzw. wiederherstellen; `all`: auch Material und Rolle */
  onRevert: (ids: string[], all: boolean) => void;
} = $props();

let withProps = $state(false);
const revertable = $derived(rows.filter((r) => r.revertable));
let compareValue = $state("");
$effect(() => {
  compareValue = compareTo;
});
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<section
  class="panel ed-changes"
  aria-label={baseName ? t("case.changesTitle", { name: baseName }) : t("case.changes")}
  data-testid="changes-panel"
  onkeydown={(e) => {
    if (e.key === "Escape") {
      e.preventDefault();
      onClose();
    }
  }}
>
  <div class="panel-head">
    <span class="ed-change-name">{baseName ? t("case.changesTitle", { name: baseName }) : t("case.changes")}</span>
    <span class="spacer"></span>
    <button class="icon-btn" type="button" aria-label={t("case.close")} title={t("case.close")} data-testid="changes-close" onclick={onClose}>
      <Icon name="close" />
    </button>
  </div>
  <div class="ed-changes-ctl">
    <div class="field-row">
      <span class="label">{t("case.compareTo")}</span>
      <Select bind:value={compareValue} options={compareOptions} label={t("case.compareTo")} testid="changes-compare" onchange={(v) => onCompare(v)} />
    </div>
    <div class="field-row">
      <Switch checked={originOn} title={t("case.overlayHint")} testid="changes-overlay" onchange={onOrigin}>{t("case.overlay")}</Switch>
      <div class="segmented" role="group" aria-label={t("case.overlay")} data-testid="changes-mode">
        <button type="button" aria-pressed={mode === "changed"} data-testid="changes-mode-changed" onclick={() => onMode("changed")}>{t("case.overlayChanged")}</button>
        <button type="button" aria-pressed={mode === "all"} data-testid="changes-mode-all" onclick={() => onMode("all")}>{t("case.overlayAll")}</button>
      </div>
    </div>
  </div>
  {#if !baseName}
    <p class="help" data-testid="changes-no-origin">{t("case.noOrigin")}</p>
  {:else if rows.length === 0}
    <p class="help" data-testid="changes-empty">{t("case.changesNone", { name: baseName })}</p>
  {:else}
    <ul class="ed-changes-list" data-testid="changes-list">
      {#each rows as r (r.key)}
        <li class="ed-change" data-status={r.status} data-change={r.key} data-testid="change-row">
          <button
            class="ed-change-main"
            type="button"
            aria-current={r.group === "shape" && r.id === selectedId ? "true" : undefined}
            onclick={() => onPick(r)}
          >
            <span class="ed-change-head">
              <span class="ed-change-name">{r.name}</span>
            </span>
            {#each r.details as d}<span class="ed-change-detail">{d}</span>{/each}
          </button>
          {#if r.revertable}
            <button
              class="icon-btn"
              type="button"
              aria-label={r.status === "removed" ? t("case.restore") : t("case.revert")}
              title={r.status === "removed" ? t("case.restoreHint", { name: baseName }) : t("case.revertHint", { name: baseName })}
              data-testid="change-revert"
              onclick={() => onRevert([r.id], withProps)}
            >
              <Icon name="reset" />
            </button>
          {/if}
        </li>
      {/each}
    </ul>
    {#if revertable.length > 0}
      <div class="ed-changes-foot">
        <Switch checked={withProps} testid="changes-with-props" onchange={(v) => (withProps = v)}>{t("case.withProps")}</Switch>
        <button class="btn btn--sm" type="button" data-testid="changes-revert-all" onclick={() => onRevert(revertable.map((r) => r.id), withProps)}>
          {t("case.revertAll")}
        </button>
      </div>
    {/if}
  {/if}
</section>
