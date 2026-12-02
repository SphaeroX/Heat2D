<script lang="ts">
// Menüknopf mit Popover (`.menu > .menu-item`, Kürzel als `.kbd`). Esc oder Klick daneben schließt.
import type { Snippet } from "svelte";

export interface MenuEntry {
  label: string;
  kbd?: string;
  disabled?: boolean;
  testid?: string;
  action: () => void;
}

let {
  entries,
  label,
  testid = undefined,
  btnClass = "btn btn--ghost btn--sm",
  align = "left",
  children,
}: {
  entries: readonly (MenuEntry | "sep")[];
  label: string;
  testid?: string | undefined;
  btnClass?: string;
  align?: "left" | "right";
  children: Snippet;
} = $props();

let open = $state(false);
let root = $state<HTMLElement | null>(null);
function pick(e: MenuEntry) {
  if (e.disabled) return;
  open = false;
  e.action();
}
function onKey(e: KeyboardEvent) {
  if (e.key === "Escape") {
    open = false;
    e.stopPropagation();
  }
}
function onWindowDown(e: PointerEvent) {
  if (open && root && !root.contains(e.target as Node)) open = false;
}
</script>

<svelte:window onpointerdown={onWindowDown} />

<div class="menu-anchor" bind:this={root}>
  <button
    class={btnClass}
    type="button"
    aria-haspopup="menu"
    aria-expanded={open}
    aria-label={label}
    title={label}
    data-testid={testid}
    onclick={() => (open = !open)}
    onkeydown={onKey}>{@render children()}</button>
  {#if open}
    <div class="menu pop-menu" class:pop-right={align === "right"} role="menu" tabindex="-1" onkeydown={onKey}>
      {#each entries as e}
        {#if e === "sep"}
          <div class="sep-h"></div>
        {:else}
          <button
            class="menu-item"
            class:is-disabled={e.disabled}
            type="button"
            role="menuitem"
            aria-disabled={e.disabled}
            data-testid={e.testid}
            onclick={() => pick(e)}
          >
            {e.label}{#if e.kbd}<span class="kbd">{e.kbd}</span>{/if}
          </button>
        {/if}
      {/each}
    </div>
  {/if}
</div>

<style>
  .menu-anchor {
    position: relative;
  }
  .pop-menu {
    position: absolute;
    top: calc(100% + var(--space-1));
    left: 0;
    min-width: 220px;
  }
  .pop-menu.pop-right {
    left: auto;
    right: 0;
  }
  /* Menüeinträge als Buttons: Aussehen kommt aus .menu-item (Design-System) */
  .pop-menu .menu-item {
    width: 100%;
    border: 0;
    background: none;
    font: inherit;
    text-align: left;
  }
  .pop-menu .menu-item:hover {
    background: var(--bg-hover);
  }
</style>
