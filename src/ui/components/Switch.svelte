<script lang="ts">
// Schalter nach Design-System (`.switch[role=switch][aria-checked] > .knob` + Beschriftung).
// Klick, Leertaste und Enter schalten; deaktiviert mit `aria-disabled` und `.is-disabled`.
import type { Snippet } from "svelte";

let {
  checked,
  disabled = false,
  testid = undefined,
  title = undefined,
  onchange = () => {},
  children,
}: {
  checked: boolean;
  disabled?: boolean;
  testid?: string | undefined;
  title?: string | undefined;
  onchange?: (v: boolean) => void;
  children: Snippet;
} = $props();

function toggle() {
  if (!disabled) onchange(!checked);
}
function onKey(e: KeyboardEvent) {
  if (e.key === " " || e.key === "Enter") {
    e.preventDefault();
    e.stopPropagation();
    toggle();
  }
}
</script>

<span
  class="switch"
  class:is-disabled={disabled}
  role="switch"
  aria-checked={checked}
  aria-disabled={disabled ? "true" : undefined}
  tabindex={disabled ? -1 : 0}
  data-testid={testid}
  {title}
  onclick={toggle}
  onkeydown={onKey}
>
  <span class="knob"></span>{@render children()}
</span>
