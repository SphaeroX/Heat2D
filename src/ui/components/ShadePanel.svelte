<script lang="ts">
// Verschatter (Task_41) im Szenen-Tab; docs/design.md, „Verschatter“. Je Verschatter eine Karte mit Lage, Größe,
// Durchlässigkeit τ, Geschwindigkeit in x und Löschen.
import type { Command, ShadeChanges } from "../../core/scene/commands";
import { sceneShades } from "../../core/scene/shades";
import type { SceneDocument, SunShade } from "../../core/scene/types";
import type { Locale, Translate } from "../i18n/translate";
import type { IconName } from "../icons";
import Icon from "./Icon.svelte";
import NumberInput from "./NumberInput.svelte";
import UnitInput from "./UnitInput.svelte";

let {
  t,
  locale,
  doc,
  onCommand,
}: {
  t: Translate;
  locale: Locale;
  doc: SceneDocument;
  onCommand: (c: Command) => void;
} = $props();

const shades = $derived(sceneShades(doc));
const ICON: Record<SunShade["kind"], IconName> = { cloud: "cloud", tree: "tree", custom: "area" };
const KIND = { cloud: "shades.kind.cloud", tree: "shades.kind.tree", custom: "shades.kind.custom" } as const;
const up = (id: string, changes: ShadeChanges) => onCommand({ type: "updateShade", id, changes });
const setVx = (s: SunShade, vx: number) =>
  up(s.id, { velocity: vx === 0 && !(s.velocity?.y ?? 0) ? undefined : { x: vx, y: s.velocity?.y ?? 0 } });
</script>

{#each shades as s (s.id)}
  <div class="ed-pcard" data-testid="shade-card" data-id={s.id}>
    <div class="ed-pcard-head">
      <Icon name={ICON[s.kind]} /><span class="ed-pcard-title">{s.name}</span><span class="badge badge--outline">{s.id} · {t(KIND[s.kind])}</span>
      <button class="icon-btn" type="button" aria-label={t("inspector.delete")} title={t("inspector.delete")} data-testid="shade-delete" onclick={() => onCommand({ type: "deleteShade", id: s.id })}><Icon name="trash" /></button>
    </div>
    <div class="ed-pair">
      <UnitInput value={s.x} kind="length" {locale} prefix="x" label={`${s.id} x`} testid="shade-x" onCommit={(v) => up(s.id, { x: v })} />
      <UnitInput value={s.y} kind="length" {locale} prefix="y" label={`${s.id} y`} testid="shade-y" onCommit={(v) => up(s.id, { y: v })} />
    </div>
    <div class="ed-pair">
      <UnitInput value={s.width} kind="length" {locale} prefix="B" min={1e-6} label={t("inspector.width")} testid="shade-w" onCommit={(v) => up(s.id, { width: v })} />
      <UnitInput value={s.height} kind="length" {locale} prefix="H" min={1e-6} label={t("inspector.height")} testid="shade-h" onCommit={(v) => up(s.id, { height: v })} />
    </div>
    <div class="ed-pair">
      <NumberInput value={s.transmittance} {locale} min={0} max={1} label={t("shades.transmittance")} testid="shade-tau" onCommit={(v) => up(s.id, { transmittance: v })} />
      <UnitInput value={s.velocity?.x ?? 0} kind="velocity" {locale} prefix="vₓ" label={t("shades.vx")} testid="shade-vx" onCommit={(v) => setVx(s, v)} />
    </div>
  </div>
{/each}
<p class="help">{doc.sun ? t("shades.hint") : t("shades.noSun")}</p>
