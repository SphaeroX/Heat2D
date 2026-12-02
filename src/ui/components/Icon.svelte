<script lang="ts">
import { ICONS, type IconName } from "../icons";

let { name, extra = "" }: { name: IconName; extra?: string } = $props();
</script>

<svg class="icon {extra}" viewBox="0 0 16 16" aria-hidden="true">{@html ICONS[name]}</svg>
