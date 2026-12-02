<script lang="ts">
import { formatInteger } from "../i18n/format";
import type { Locale, Translate } from "../i18n/translate";
import Icon from "./Icon.svelte";

let {
  t,
  locale,
  gridSize = $bindable(),
  stepsPerFrame = $bindable(),
  gridOptions,
  stepOptions,
  disabled,
}: {
  t: Translate;
  locale: Locale;
  gridSize: number;
  stepsPerFrame: number;
  gridOptions: readonly number[];
  stepOptions: readonly number[];
  disabled: boolean;
} = $props();

let tab = $state<"object" | "scene">("scene");
</script>

<aside class="ed-insp panel">
  <div class="tabs" role="tablist">
    <button class="tab" role="tab" type="button" aria-selected={tab === "object"} onclick={() => (tab = "object")}>
      {t("inspector.object")}
    </button>
    <button class="tab" role="tab" type="button" aria-selected={tab === "scene"} onclick={() => (tab = "scene")}>
      {t("inspector.scene")}
    </button>
  </div>
  <div class="ed-insp-body">
    {#if tab === "scene"}
      <div class="section">
        <button class="section-head" type="button" aria-expanded="true">
          <Icon name="chevDown" extra="chev" />{t("inspector.field")}
        </button>
        <div class="section-body">
          <label class="field-row">
            <span class="label">{t("inspector.resolution")}</span>
            <select class="select" bind:value={gridSize} {disabled} data-testid="grid-size">
              {#each gridOptions as g}
                <option value={g}>{formatInteger(g, locale)} × {formatInteger(g, locale)}</option>
              {/each}
            </select>
          </label>
          <label class="field-row">
            <span class="label">{t("inspector.substeps")}</span>
            <select class="select" bind:value={stepsPerFrame} {disabled} data-testid="steps-per-frame">
              {#each stepOptions as s}
                <option value={s}>{formatInteger(s, locale)}</option>
              {/each}
            </select>
          </label>
          <p class="help">{t("inspector.placeholder")}</p>
        </div>
      </div>
    {:else}
      <div class="ed-empty">
        <Icon name="select" />
        <b>{t("inspector.objectEmpty")}</b>
        <span>{t("inspector.objectEmptyHint")}</span>
      </div>
    {/if}
  </div>
</aside>

<style>
  .ed-insp-body {
    display: flex;
    flex-direction: column;
  }
  .help {
    margin: 0;
  }
</style>
