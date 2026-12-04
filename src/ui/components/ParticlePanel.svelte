<script lang="ts">
// Partikel und Partikelquellen (Task_38) im Szenen-Tab; docs/design.md, „Partikel“. Je Objekt eine Karte mit
// Lage, Größe, Dichte (Quelle: Rate) und Löschen; oben die Schalter „Stöße untereinander“ und (Task_39)
// „Rückwirkung“; je Partikel Schalter „Wärme“ mit Temperatur.
import type { Command } from "../../core/scene/commands";
import { sceneFeeders, sceneParticles } from "../../core/scene/particles";
import type { SceneDocument } from "../../core/scene/types";
import type { Locale, Translate } from "../i18n/translate";
import Icon from "./Icon.svelte";
import NumberInput from "./NumberInput.svelte";
import Switch from "./Switch.svelte";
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

const particles = $derived(sceneParticles(doc));
const feeders = $derived(sceneFeeders(doc));
const upP = (id: string, changes: Record<string, number | undefined>) =>
  onCommand({ type: "updateParticle", id, changes });
const upF = (id: string, changes: Record<string, number | undefined>) =>
  onCommand({ type: "updateFeeder", id, changes });
</script>

<div class="field-row">
  <span class="label">{t("particles.collisions")}</span>
  <Switch
    checked={doc.particleCollisions !== false}
    testid="particle-collisions"
    onchange={(v) => onCommand({ type: "updateScene", changes: { particleCollisions: v ? null : false } })}
  >{t("particles.collisionsOn")}</Switch>
</div>
<div class="field-row">
  <span class="label">{t("particles.coupling")}</span>
  <Switch
    checked={doc.particleCoupling === true}
    testid="particle-coupling"
    onchange={(v) => onCommand({ type: "updateScene", changes: { particleCoupling: v ? true : null } })}
  >{t("particles.couplingOn")}</Switch>
</div>
{#each feeders as f (f.id)}
  <div class="ed-pcard" data-testid="feeder-card" data-id={f.id}>
    <div class="ed-pcard-head">
      <Icon name="feeder" /><span class="ed-pcard-title">{f.name}</span><span class="badge badge--outline">{f.id}</span>
      <button class="icon-btn" type="button" aria-label={t("inspector.delete")} title={t("inspector.delete")} data-testid="feeder-delete" onclick={() => onCommand({ type: "deleteFeeder", id: f.id })}><Icon name="trash" /></button>
    </div>
    <div class="ed-pair">
      <UnitInput value={f.x} kind="length" {locale} prefix="x" label={`${f.id} x`} testid="feeder-x" onCommit={(v) => upF(f.id, { x: v })} />
      <UnitInput value={f.y} kind="length" {locale} prefix="y" label={`${f.id} y`} testid="feeder-y" onCommit={(v) => upF(f.id, { y: v })} />
    </div>
    <div class="ed-pair">
      <NumberInput value={f.rate} {locale} unit="1/s" min={0} label={t("particles.rate")} testid="feeder-rate" onCommit={(v) => upF(f.id, { rate: v })} />
      <UnitInput value={f.diameter} kind="length" {locale} prefix="⌀" min={1e-6} label={t("particles.diameter")} testid="feeder-d" onCommit={(v) => upF(f.id, { diameter: v })} />
    </div>
    <div class="ed-pair ed-pheat">
      <Switch checked={f.temperature !== undefined} testid="feeder-thermal" onchange={(v) => upF(f.id, { temperature: v ? doc.initialTemperature : undefined })}>{t("particles.heat")}</Switch>
      {#if f.temperature !== undefined}
        <UnitInput value={f.temperature} kind="temperature" {locale} min={1e-3} label={t("particles.temperature")} testid="feeder-T" onCommit={(v) => upF(f.id, { temperature: v })} />
      {/if}
    </div>
  </div>
{/each}
{#each particles as p (p.id)}
  <div class="ed-pcard" data-testid="particle-card" data-id={p.id}>
    <div class="ed-pcard-head">
      <Icon name="particle" /><span class="ed-pcard-title">{p.name}</span><span class="badge badge--outline">{p.id}{p.motion ? ` · ${t("particles.driven")}` : ""}</span>
      <button class="icon-btn" type="button" aria-label={t("inspector.delete")} title={t("inspector.delete")} data-testid="particle-delete" onclick={() => onCommand({ type: "deleteParticle", id: p.id })}><Icon name="trash" /></button>
    </div>
    <div class="ed-pair">
      <UnitInput value={p.x} kind="length" {locale} prefix="x" label={`${p.id} x`} testid="particle-x" onCommit={(v) => upP(p.id, { x: v })} />
      <UnitInput value={p.y} kind="length" {locale} prefix="y" label={`${p.id} y`} testid="particle-y" onCommit={(v) => upP(p.id, { y: v })} />
    </div>
    <div class="ed-pair">
      <UnitInput value={p.diameter} kind="length" {locale} prefix="⌀" min={1e-6} label={t("particles.diameter")} testid="particle-d" onCommit={(v) => upP(p.id, { diameter: v })} />
      <UnitInput value={p.density} kind="density" {locale} prefix="ρ" min={1e-3} label={t("particles.density")} testid="particle-rho" onCommit={(v) => upP(p.id, { density: v })} />
    </div>
    <div class="ed-pair ed-pheat">
      <Switch checked={p.temperature !== undefined} testid="particle-thermal" onchange={(v) => upP(p.id, { temperature: v ? doc.initialTemperature : undefined })}>{t("particles.heat")}</Switch>
      {#if p.temperature !== undefined}
        <UnitInput value={p.temperature} kind="temperature" {locale} min={1e-3} label={t("particles.temperature")} testid="particle-T" onCommit={(v) => upP(p.id, { temperature: v })} />
      {/if}
    </div>
  </div>
{/each}
<p class="help">{t("particles.hint")}</p>
