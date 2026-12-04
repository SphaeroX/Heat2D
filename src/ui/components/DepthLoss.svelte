<script lang="ts">
// Wärmeverlust in die Tiefe (Task_36) im Szenen-Tab; docs/design.md, „Tiefenverlust und Randprofile“.
import type { Command } from "../../core/scene/commands";
import { DEPTH_BIOT_LIMIT, depthBiot } from "../../core/scene/depth-loss";
import type { SceneDocument } from "../../core/scene/types";
import type { DisplayUnits } from "../display-units";
import { depthLossChanges } from "../editor/boundary";
import type { Locale, Translate } from "../i18n/translate";
import UnitInput from "./UnitInput.svelte";

let {
  t,
  locale,
  units,
  doc,
  onCommand,
}: {
  t: Translate;
  locale: Locale;
  units: DisplayUnits;
  doc: SceneDocument;
  onCommand: (c: Command) => void;
} = $props();

const dl = $derived(doc.depthLoss);
const bi = $derived(depthBiot(doc));
const fmt = (v: number) => new Intl.NumberFormat(locale, { maximumSignificantDigits: 2 }).format(v);
const set = (c: Parameters<typeof depthLossChanges>[1]) =>
  onCommand({ type: "updateScene", changes: depthLossChanges(doc, c) });
</script>

<div class="field-row">
  <span class="label">{t("depthLoss.label")}</span>
  <div class="segmented" role="group" aria-label={t("depthLoss.label")} data-testid="depth-loss">
    <button type="button" aria-pressed={!dl} data-testid="depth-loss-off" onclick={() => dl && set(false)}>{t("inspector.flowOff")}</button>
    <button type="button" aria-pressed={!!dl} data-testid="depth-loss-on" onclick={() => !dl && set(true)}>{t("inspector.flowOn")}</button>
  </div>
</div>
{#if dl}
  <div class="bnd-params">
    <div class="field-row"><span class="label" title={t("depthLoss.hTitle")}>{t("boundary.h")}</span>
      <UnitInput value={dl.h} kind="heatTransferCoefficient" {locale} min={0} label={t("depthLoss.hTitle")} testid="depth-loss-h" onCommit={(v) => set({ h: v })} />
    </div>
    <div class="field-row"><span class="label">{t("boundary.Tinf")}</span>
      <UnitInput value={dl.Tinf} kind="temperature" unit={units.temperature} {locale} label={`${t("depthLoss.label")} ${t("boundary.Tinf")}`} testid="depth-loss-Tinf" onCommit={(v) => set({ Tinf: v })} />
    </div>
  </div>
  {#if bi}
    <p class="help depth-biot" class:is-warn={bi.value > DEPTH_BIOT_LIMIT} data-testid="depth-biot" data-warn={bi.value > DEPTH_BIOT_LIMIT}>
      {t(bi.value > DEPTH_BIOT_LIMIT ? "depthLoss.biotWarn" : "depthLoss.biotOk", { bi: fmt(bi.value), m: doc.materials[bi.material]?.name ?? bi.material })}
    </p>
  {/if}
{/if}
<p class="help">{t("depthLoss.hint")}</p>
