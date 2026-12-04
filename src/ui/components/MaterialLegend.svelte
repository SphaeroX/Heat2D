<script lang="ts">
// Materiallegende der Ansicht „Material“ (Task_25): verwendete Materialien (Hintergrund zuerst, dann in
// Zeichenreihenfolge, jedes einmal) mit Farbfeld und Namen.
import { materialAppearance } from "../../core/materials/appearance";
import { expandScene } from "../../core/scene/container";
import type { SceneDocument } from "../../core/scene/types";
import type { Translate } from "../i18n/translate";

let { t, doc }: { t: Translate; doc: SceneDocument } = $props();

const entries = $derived.by(() => {
  const keys = [doc.background.material, ...expandScene(doc).shapes.map((s) => s.material)];
  const seen = new Set<string>();
  const out: { key: string; name: string; color: string }[] = [];
  for (const k of keys) {
    const m = doc.materials[k];
    if (!m || seen.has(k)) continue;
    seen.add(k);
    out.push({ key: k, name: m.name, color: materialAppearance(k, m, doc.materials).color });
  }
  return out;
});
</script>

<div class="ed-matlegend legend" data-testid="material-legend" role="list" aria-label={t("view.materials")}>
  {#each entries as e (e.key)}
    <div class="ml-item" role="listitem" data-material={e.key}>
      <span class="swatch ml-swatch" style:background={e.color}></span><span>{e.name}</span>
    </div>
  {/each}
</div>

<style>
  .ed-matlegend {
    position: absolute;
    left: var(--space-2);
    bottom: var(--space-2);
    max-width: 240px;
    max-height: 40%;
    overflow: auto;
    padding: var(--space-1-5) var(--space-2);
    background: var(--bg-raised);
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-md);
    box-shadow: var(--shadow-1);
    z-index: var(--z-overlay);
  }
  .ml-item {
    display: flex;
    align-items: center;
    gap: var(--space-1-5);
    min-width: 0;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .ml-swatch {
    border: 1px solid var(--border-control);
  }
</style>
