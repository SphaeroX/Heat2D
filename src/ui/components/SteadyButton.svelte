<script lang="ts">
import { formatInteger } from "../i18n/format";
import type { Locale, Translate } from "../i18n/translate";
import Icon from "./Icon.svelte";

// „Stationär lösen“ (Task_11): während des Lösens „Abbrechen“ mit Fortschritt (Design-Block
// „Stationär lösen und Modi“ in docs/design/haupt-editor.html).
let {
  t,
  locale,
  ready,
  blockedReason = null,
  steady = null,
  onSteady,
}: {
  t: Translate;
  locale: Locale;
  ready: boolean;
  /** Grund, warum der Knopf gesperrt ist (Tooltip; z. B. Strömung an, Task_14) */
  blockedReason?: string | null;
  /** läuft: Fortschritt 0…1 */
  steady?: { progress: number } | null;
  /** Start bzw. Abbruch */
  onSteady: () => void;
} = $props();

const pct = $derived(
  steady ? `${formatInteger(steady.progress * 100, locale)}${locale === "de" ? " %" : "%"}` : "",
);
</script>

{#if steady}
  <button
    class="btn steady-run"
    type="button"
    data-testid="steady"
    data-running="true"
    aria-label={t("time.steadyRunning", { p: pct })}
    title={t("time.steadyRunning", { p: pct })}
    onclick={onSteady}
  >
    <Icon name="close" />{t("time.steadyCancel")} <span class="num">{pct}</span>
    <span class="steady-bar" style:width="{Math.round(steady.progress * 100)}%"></span>
  </button>
{:else}
  <button class="btn" type="button" data-testid="steady" disabled={!ready || !!blockedReason} title={blockedReason ?? `${t("time.steady")} (${locale === "de" ? "Strg" : "Ctrl"}+Enter)`} onclick={onSteady}>
    <Icon name="steady" />{t("time.steady")}
  </button>
{/if}
