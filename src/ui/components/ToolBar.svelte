<script lang="ts">
import type { MessageKey } from "../i18n/de";
import type { Translate } from "../i18n/translate";
import type { IconName } from "../icons";
import Icon from "./Icon.svelte";

let { t }: { t: Translate } = $props();

// Werkzeuge nach docs/design.md (Haupt-Editor); Funktion folgt in Task_07.
const groups: [IconName, MessageKey, boolean?][][] = [
  [
    ["select", "toolbar.select.tooltip"],
    ["rect", "toolbar.rect.tooltip"],
    ["ellipse", "toolbar.ellipse.tooltip"],
    ["polygon", "toolbar.polygon.tooltip"],
  ],
  [["thermo", "toolbar.sensor.tooltip", true]],
  [
    ["hand", "toolbar.hand.tooltip"],
    ["zoom", "toolbar.zoom.tooltip"],
  ],
];
</script>

<div class="toolbar ed-tools" role="toolbar" aria-label={t("toolbar.label")}>
  {#each groups as group, gi}
    {#if gi > 0}<div class="sep-h tool-sep"></div>{/if}
    {#each group as [icon, key, flyout]}
      <button class="tool" type="button" aria-pressed="false" aria-label={t(key)} title={t(key)} disabled>
        <Icon name={icon} />
        {#if flyout}<span class="flyout-mark"></span>{/if}
      </button>
    {/each}
  {/each}
</div>

<style>
  .tool-sep {
    width: var(--space-6);
  }
</style>
