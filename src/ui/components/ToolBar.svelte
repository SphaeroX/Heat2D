<script lang="ts">
import type { Tool } from "../editor/controller";
import type { MessageKey } from "../i18n/de";
import type { Translate } from "../i18n/translate";
import type { IconName } from "../icons";
import Icon from "./Icon.svelte";

let {
  t,
  tool,
  onTool,
  horizontal = false,
}: { t: Translate; tool: Tool; onTool: (t: Tool) => void; horizontal?: boolean } = $props();

// Werkzeuge nach docs/design.md (Haupt-Editor). Sensor folgt in Task_09 (deaktiviert).
type Entry = { icon: IconName; key: MessageKey; tool?: Tool; flyout?: boolean };
const groups: Entry[][] = [
  [
    { icon: "select", key: "toolbar.select.tooltip", tool: "select" },
    { icon: "rect", key: "toolbar.rect.tooltip", tool: "rect" },
    { icon: "ellipse", key: "toolbar.ellipse.tooltip", tool: "ellipse" },
    { icon: "polygon", key: "toolbar.polygon.tooltip", tool: "polygon" },
  ],
  [{ icon: "thermo", key: "toolbar.sensor.tooltip", flyout: true }],
  [
    { icon: "hand", key: "toolbar.hand.tooltip", tool: "hand" },
    { icon: "zoom", key: "toolbar.zoom.tooltip", tool: "zoom" },
  ],
];
const order = groups.flat().filter((e) => e.tool) as (Entry & { tool: Tool })[];
let el = $state<HTMLElement | null>(null);

// Roving Tabindex: Pfeiltasten wechseln das Werkzeug
function onKey(e: KeyboardEvent) {
  const next = horizontal ? ["ArrowRight", "ArrowDown"] : ["ArrowDown", "ArrowRight"];
  const prev = horizontal ? ["ArrowLeft", "ArrowUp"] : ["ArrowUp", "ArrowLeft"];
  const i = order.findIndex((o) => o.tool === tool);
  let j = -1;
  if (next.includes(e.key)) j = (i + 1) % order.length;
  else if (prev.includes(e.key)) j = (i - 1 + order.length) % order.length;
  if (j < 0) return;
  e.preventDefault();
  e.stopPropagation();
  const target = order[j] as Entry & { tool: Tool };
  onTool(target.tool);
  queueMicrotask(() => el?.querySelector<HTMLElement>(`[data-tool=${target.tool}]`)?.focus());
}
</script>

<div
  class="toolbar"
  class:toolbar--h={horizontal}
  class:ed-tools={!horizontal}
  role="toolbar"
  aria-label={t("toolbar.label")}
  aria-orientation={horizontal ? "horizontal" : "vertical"}
  tabindex="-1"
  bind:this={el}
  onkeydown={onKey}
>
  {#each groups as group, gi}
    {#if gi > 0}<div class={horizontal ? "sep-v" : "sep-h tool-sep"}></div>{/if}
    {#each group as e}
      <button
        class="tool"
        type="button"
        aria-pressed={e.tool === tool}
        aria-label={t(e.key)}
        title={t(e.key)}
        data-tool={e.tool}
        tabindex={e.tool === tool ? 0 : -1}
        disabled={!e.tool}
        onclick={() => e.tool && onTool(e.tool)}
      >
        <Icon name={e.icon} />
        {#if e.flyout}<span class="flyout-mark"></span>{/if}
      </button>
    {/each}
  {/each}
</div>

<style>
  .tool-sep {
    width: var(--space-6);
  }
</style>
