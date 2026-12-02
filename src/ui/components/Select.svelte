<script lang="ts" generics="V extends string | number">
// Dropdown nach Design-System (`.select[aria-expanded]` + `.menu > .menu-item[aria-selected]`), statt
// nativem <select>. Tastatur: Pfeile, Pos1/Ende, Enter/Leertaste wählt, Esc schließt.
import Icon from "./Icon.svelte";

let {
  value = $bindable(),
  options,
  disabled = false,
  label = "",
  testid = undefined,
  onchange = () => {},
}: {
  value: V;
  /** swatch: CSS-Hintergrund eines Mini-Verlaufs vor dem Namen (Farbskalen, Task_10) */
  options: readonly { value: V; label: string; trail?: string; swatch?: string }[];
  disabled?: boolean;
  label?: string;
  testid?: string | undefined;
  onchange?: (v: V) => void;
} = $props();

let open = $state(false);
let active = $state(0);
let root = $state<HTMLElement | null>(null);
const current = $derived(options.find((o) => o.value === value));

function toggle() {
  if (disabled) return;
  open = !open;
  active = Math.max(
    0,
    options.findIndex((o) => o.value === value),
  );
}
function choose(v: V) {
  open = false;
  if (v !== value) {
    value = v;
    onchange(v);
  }
}
function onKey(e: KeyboardEvent) {
  if (disabled) return;
  if (!open && (e.key === "ArrowDown" || e.key === "ArrowUp" || e.key === "Enter" || e.key === " ")) {
    e.preventDefault();
    toggle();
    return;
  }
  if (!open) return;
  e.preventDefault();
  e.stopPropagation();
  if (e.key === "Escape") open = false;
  else if (e.key === "ArrowDown") active = Math.min(options.length - 1, active + 1);
  else if (e.key === "ArrowUp") active = Math.max(0, active - 1);
  else if (e.key === "Home") active = 0;
  else if (e.key === "End") active = options.length - 1;
  else if (e.key === "Enter" || e.key === " ") {
    const o = options[active];
    if (o) choose(o.value);
  }
}
function onWindowDown(e: PointerEvent) {
  if (open && root && !root.contains(e.target as Node)) open = false;
}
</script>

<svelte:window onpointerdown={onWindowDown} />

<div class="sel-anchor" bind:this={root}>
  <button
    class="select"
    type="button"
    aria-haspopup="listbox"
    aria-expanded={open}
    aria-label={label || undefined}
    data-testid={testid}
    {disabled}
    onclick={toggle}
    onkeydown={onKey}
  >
    <span class="sel-value">{#if current?.swatch}<span class="ramp-swatch" style:background={current.swatch}></span>{/if}{current?.label ?? ""}{#if current?.trail}<span class="sel-trail">{current.trail}</span>{/if}</span>
    <Icon name="chevDown" />
  </button>
  {#if open}
    <div class="menu sel-menu" role="listbox" aria-label={label || undefined} tabindex="-1">
      {#each options as o, i}
        <div
          class="menu-item"
          class:is-hover={i === active}
          role="option"
          tabindex="-1"
          aria-selected={o.value === value}
          data-value={String(o.value)}
          onpointerenter={() => (active = i)}
          onclick={() => choose(o.value)}
          onkeydown={onKey}
        >
          {#if o.swatch}<span class="ramp-swatch" style:background={o.swatch}></span>{/if}{o.label}{#if o.trail}<span class="trail">{o.trail}</span>{/if}
        </div>
      {/each}
    </div>
  {/if}
</div>

<style>
  .sel-anchor {
    position: relative;
    min-width: 0;
  }
  .sel-value {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .sel-trail {
    margin-left: var(--space-1);
    color: var(--text-muted);
  }
  .sel-menu {
    position: absolute;
    top: calc(100% + var(--space-1));
    left: 0;
    right: 0;
  }
</style>
