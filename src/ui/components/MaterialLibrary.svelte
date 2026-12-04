<script lang="ts">
// Materialbibliothek als modaler Dialog (docs/design.md, „Materialbibliothek und Ränder“): Suche, Kategorien,
// Stoffwerte mit Quelle je Wert, Zuweisen an ein Teil bzw. den Hintergrund, eigene Materialien der Szene
// anlegen/bearbeiten/löschen. Jede Änderung ist ein Kommando (onCommand); die Simulation läuft weiter.
import { onMount } from "svelte";
import { materialAppearance } from "../../core/materials/appearance";
import {
  CATEGORIES,
  foldText,
  LIBRARY,
  type LibraryMaterial,
  libraryMaterial,
  type MaterialCategory,
  matchLibrary,
  searchMaterials,
} from "../../core/materials/library";
import type { Command } from "../../core/scene/commands";
import { DEFAULT_EMISSIVITY, type Material, type SceneDocument } from "../../core/scene/types";
import { parseNumber } from "../../core/units/units";
import {
  assignLibraryMaterial,
  assignMaterialKey,
  customMaterialCommand,
  deleteMaterialCommand,
  type MaterialTarget,
  materialUsers,
} from "../editor/materials";
import type { MessageKey } from "../i18n/de";
import { formatInteger, formatNumber, formatQuantity } from "../i18n/format";
import type { Locale, Translate } from "../i18n/translate";
import Icon from "./Icon.svelte";
import NumberInput from "./NumberInput.svelte";
import Select from "./Select.svelte";
import UnitInput from "./UnitInput.svelte";

let {
  t,
  locale,
  doc,
  target,
  onCommand,
  onClose,
}: {
  t: Translate;
  locale: Locale;
  doc: SceneDocument;
  target: MaterialTarget;
  onCommand: (cmd: Command) => void;
  onClose: () => void;
} = $props();

const CAT_KEY: Record<MaterialCategory, MessageKey> = {
  metal: "library.cat.metal",
  electronics: "library.cat.electronics",
  "glass-ceramic": "library.cat.glassCeramic",
  building: "library.cat.building",
  insulation: "library.cat.insulation",
  wood: "library.cat.wood",
  natural: "library.cat.natural",
  plastic: "library.cat.plastic",
  fluid: "library.cat.fluid",
};

type Sel = { kind: "lib"; id: string } | { kind: "own"; key: string } | { kind: "new" };
type Cat = "" | MaterialCategory | "own";

const currentKey = (() => {
  if (target.kind === "background") return doc.background.material;
  const id = target.id;
  return doc.shapes.find((s) => s.id === id)?.material ?? "";
})();

function initialSel(): Sel {
  const m = doc.materials[currentKey];
  if (!m) return { kind: "lib", id: LIBRARY.materials[0]?.id ?? "" };
  const lib = matchLibrary(currentKey, m);
  return lib ? { kind: "lib", id: lib.id } : { kind: "own", key: currentKey };
}

let query = $state("");
let category = $state<Cat>("");
let sel = $state<Sel>(initialSel());
let draft = $state<Material | null>(null);
let search = $state<HTMLInputElement | null>(null);

const catOptions = $derived<{ value: Cat; label: string }[]>([
  { value: "", label: t("library.all") },
  ...CATEGORIES.map((c) => ({ value: c as Cat, label: t(CAT_KEY[c]) })),
  { value: "own", label: t("library.cat.own") },
]);
const libHits = $derived(
  category === "own" ? [] : searchMaterials(LIBRARY, { query, category: category || undefined, locale }),
);
const groups = $derived(
  CATEGORIES.map((c) => ({ c, items: libHits.filter((m) => m.category === c) })).filter(
    (g) => g.items.length,
  ),
);
const own = $derived(
  category === "" || category === "own"
    ? Object.entries(doc.materials)
        .filter(([k, m]) => !matchLibrary(k, m))
        .filter(([, m]) =>
          foldText(query)
            .split(/\s+/)
            .every((q) => foldText(m.name).includes(q)),
        )
        .sort((a, b) => a[1].name.localeCompare(b[1].name, locale))
    : [],
);
const flat = $derived<Sel[]>([
  ...groups.flatMap((g) => g.items.map((m): Sel => ({ kind: "lib", id: m.id }))),
  ...own.map(([key]): Sel => ({ kind: "own", key })),
]);
const libSel = $derived(sel.kind === "lib" ? libraryMaterial(sel.id) : undefined);
const ownSel = $derived(sel.kind === "own" ? doc.materials[sel.key] : undefined);
const editing = $derived(sel.kind === "new" || sel.kind === "own");
/** Farbe des bearbeiteten eigenen Materials (Task_25); neue bekommen ihre Farbe beim Übernehmen */
const draftColor = $derived.by(() => {
  const cur = sel.kind === "own" ? doc.materials[sel.key] : undefined;
  return sel.kind === "own" && cur ? materialAppearance(sel.key, cur, doc.materials).color : null;
});
const draftValid = $derived(
  !!draft &&
    draft.name.trim().length > 0 &&
    draft.k > 0 &&
    draft.rho > 0 &&
    draft.cp > 0 &&
    (draft.solarAbsorptance ?? 0) + (draft.solarTransmittance ?? 0) <= 1,
);
const canAssign = $derived((sel.kind === "lib" && !!libSel) || (sel.kind === "own" && !!ownSel));

$effect(() => {
  // Formular folgt der Auswahl eines eigenen Materials
  const s = sel;
  if (s.kind === "own") {
    const m = doc.materials[s.key];
    draft = m ? { ...m } : null;
  }
});

onMount(() => search?.focus());

const isSel = (s: Sel) =>
  (s.kind === "lib" && sel.kind === "lib" && s.id === sel.id) ||
  (s.kind === "own" && sel.kind === "own" && s.key === sel.key);

function sourcesOf(m: LibraryMaterial) {
  const labels: Record<string, string> = { k: "λ", rho: "ρ", cp: "cₚ", emissivity: "ε" };
  const out = new Map<string, { props: string[]; locators: string[] }>();
  for (const [p, r] of Object.entries(m.refs)) {
    if (!r) continue;
    const e = out.get(r.source) ?? { props: [], locators: [] };
    e.props.push(labels[p] ?? p);
    if (!e.locators.includes(r.locator)) e.locators.push(r.locator);
    out.set(r.source, e);
  }
  return [...out.entries()].map(([id, e]) => ({ ...e, src: LIBRARY.sources[id] }));
}

const kDigits = (k: number) => (k < 0.1 ? 3 : k < 10 ? 2 : k < 100 ? 1 : 0);

function assign() {
  if (sel.kind === "lib" && libSel) onCommand(assignLibraryMaterial(doc, target, libSel, locale));
  else if (sel.kind === "own" && ownSel) onCommand(assignMaterialKey(target, sel.key));
  else return;
  onClose();
}
function startCopy(m: LibraryMaterial) {
  draft = {
    name: t("library.copyName", { name: m.name[locale] }),
    k: m.k,
    rho: m.rho,
    cp: m.cp,
    phase: m.phase,
    ...(m.emissivity !== null && m.phase === "solid" ? { emissivity: m.emissivity } : {}),
    ...(m.solarAbsorptance !== undefined ? { solarAbsorptance: m.solarAbsorptance } : {}),
    ...(m.solarTransmittance !== undefined ? { solarTransmittance: m.solarTransmittance } : {}),
  };
  sel = { kind: "new" };
}
let epsError = $state(false);
/** ε eines eigenen Materials (leer = Standardwert 0,9); nur 0…1 */
function setDraftEps(text: string) {
  if (!draft) return;
  if (text.trim() === "") {
    delete draft.emissivity;
    epsError = false;
    return;
  }
  const v = parseNumber(text, locale);
  epsError = v === null || v < 0 || v > 1;
  if (!epsError) draft.emissivity = v as number;
}
function startNew() {
  draft = { name: t("library.newName"), k: 1, rho: 1000, cp: 1000, phase: "solid" };
  sel = { kind: "new" };
}
function applyDraft() {
  if (!draft || !draftValid) return;
  const m: Material = { ...draft, name: draft.name.trim() };
  const cmd = customMaterialCommand(doc, sel.kind === "own" ? sel.key : null, m);
  onCommand(cmd);
  if (cmd.type === "setMaterial") sel = { kind: "own", key: cmd.id };
}
function remove() {
  if (sel.kind !== "own") return;
  onCommand(deleteMaterialCommand(sel.key));
  sel = { kind: "lib", id: LIBRARY.materials[0]?.id ?? "" };
}
function onKey(e: KeyboardEvent) {
  e.stopPropagation();
  if (e.key === "Escape") {
    e.preventDefault();
    onClose();
    return;
  }
  const inInput = (e.target as Element | null)?.closest?.("input:not([data-lib-search])");
  if (inInput) return;
  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    e.preventDefault();
    const i = flat.findIndex(isSel);
    const next = flat[Math.max(0, Math.min(flat.length - 1, i + (e.key === "ArrowDown" ? 1 : -1)))];
    if (next) sel = next;
  } else if (e.key === "Enter" && (e.target as Element | null)?.closest?.("[data-lib-search], .lib-list")) {
    e.preventDefault();
    assign();
  }
}
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="ed-scrim" data-testid="library-scrim" onkeydown={onKey} onpointerdown={(e) => e.target === e.currentTarget && onClose()}>
  <div class="dialog dialog--wide" role="dialog" aria-modal="true" aria-label={t("library.title")} data-testid="library">
    <div class="dialog-head">
      {t("library.title")}
      <button class="icon-btn" type="button" aria-label={t("library.close")} data-testid="library-close" onclick={onClose}><Icon name="close" /></button>
    </div>
    <div class="dialog-body">
      <div class="lib-tools">
        <div class="input-wrap">
          <Icon name="zoom" />
          <input
            class="input"
            type="search"
            data-lib-search
            data-testid="library-search"
            placeholder={t("library.search")}
            aria-label={t("library.search")}
            bind:value={query}
            bind:this={search}
          />
        </div>
        <Select bind:value={category} options={catOptions} label={t("library.all")} testid="library-category" />
      </div>
      <div class="lib-cols">
        <div class="list lib-list" role="listbox" aria-label={t("library.title")} tabindex="-1" data-testid="library-list">
          {#each groups as g (g.c)}
            <div class="lib-group">{t(CAT_KEY[g.c])}</div>
            {#each g.items as m (m.id)}
              <div
                class="list-item"
                role="option"
                tabindex="-1"
                aria-selected={sel.kind === "lib" && sel.id === m.id}
                data-material={m.id}
                onclick={() => (sel = { kind: "lib", id: m.id })}
                ondblclick={assign}
                onkeydown={() => {}}
              >
                <span class="swatch" style:background={m.color}></span><span>{m.name[locale]}</span>
                <span class="meta">{formatNumber(m.k, locale, kDigits(m.k))}</span>
              </div>
            {/each}
          {/each}
          {#if own.length}
            <div class="lib-group">{t("library.cat.own")}</div>
            {#each own as [key, m] (key)}
              {@const oc = materialAppearance(key, m, doc.materials).color}
              <div
                class="list-item"
                role="option"
                tabindex="-1"
                aria-selected={sel.kind === "own" && sel.key === key}
                data-material={key}
                onclick={() => (sel = { kind: "own", key })}
                ondblclick={assign}
                onkeydown={() => {}}
              >
                <span class="swatch" style:background={oc} data-color={oc}></span><span>{m.name}</span>
                <span class="meta">{formatNumber(m.k, locale, kDigits(m.k))}</span>
              </div>
            {/each}
          {/if}
          {#if !groups.length && !own.length}<div class="ed-empty">{t("library.empty")}</div>{/if}
        </div>

        {#if editing && draft}
          <div class="lib-detail" data-testid="library-edit">
            <h4><span class="swatch" class:own-swatch={!draftColor} style:background={draftColor}></span>{draft.name || t("library.newName")}</h4>
            <div class="field-row">
              <span class="label">{t("library.name")}</span>
              <div class="input-wrap">
                <input
                  class="input"
                  aria-label={t("library.name")}
                  data-testid="own-name"
                  value={draft.name}
                  oninput={(e) => draft && (draft.name = (e.currentTarget as HTMLInputElement).value)}
                />
              </div>
            </div>
            <div class="field-row"><span class="label">λ</span>
              <UnitInput value={draft.k} kind="conductivity" {locale} digits={kDigits(draft.k)} label={t("library.k")} min={1e-9} testid="own-k" onCommit={(v) => draft && (draft.k = v)} />
            </div>
            <div class="field-row"><span class="label">ρ</span>
              <UnitInput value={draft.rho} kind="density" {locale} digits={draft.rho < 10 ? 3 : 0} label={t("library.rho")} min={1e-9} testid="own-rho" onCommit={(v) => draft && (draft.rho = v)} />
            </div>
            <div class="field-row"><span class="label">c<sub>p</sub></span>
              <UnitInput value={draft.cp} kind="specificHeat" {locale} digits={0} label={t("library.cp")} min={1e-9} testid="own-cp" onCommit={(v) => draft && (draft.cp = v)} />
            </div>
            {#if draft.phase === "solid"}
              <div class="field-row"><span class="label">ε</span>
                <div class="input-wrap" class:is-error={epsError}>
                  <input
                    class="input input--num"
                    aria-label={t("library.eps")}
                    data-testid="own-eps"
                    value={draft.emissivity === undefined ? "" : formatNumber(draft.emissivity, locale, 2)}
                    placeholder={formatNumber(DEFAULT_EMISSIVITY, locale, 2)}
                    onchange={(e) => setDraftEps((e.currentTarget as HTMLInputElement).value)}
                  />
                </div>
              </div>
              <div class="field-row"><span class="label">α<sub>s</sub></span>
                <NumberInput value={draft.solarAbsorptance} {locale} min={0} max={1} placeholder="0,60" label={t("library.solarAbsorptance")} testid="own-alpha" onCommit={(v) => draft && (draft.solarAbsorptance = v)} onClear={() => draft && delete draft.solarAbsorptance} />
              </div>
              <div class="field-row"><span class="label">τ<sub>s</sub></span>
                <NumberInput value={draft.solarTransmittance} {locale} min={0} max={1} placeholder="0" label={t("library.solarTransmittance")} testid="own-tau" onCommit={(v) => draft && (draft.solarTransmittance = v)} onClear={() => draft && delete draft.solarTransmittance} />
              </div>
              <div class="field-row"><span class="label" title={t("library.solarSpecularLong")}>s<sub>s</sub></span>
                <NumberInput value={draft.solarSpecular} {locale} min={0} max={1} placeholder="0" label={t("library.solarSpecular")} testid="own-specular" onCommit={(v) => draft && (draft.solarSpecular = v)} onClear={() => draft && delete draft.solarSpecular} />
              </div>
            {/if}
            <div class="field-row"><span class="label">{t("library.phase")}</span>
              <div class="segmented" role="group" aria-label={t("library.phase")}>
                <button type="button" aria-pressed={draft.phase === "solid"} onclick={() => draft && (draft.phase = "solid")}>{t("library.solid")}</button>
                <button type="button" aria-pressed={draft.phase === "fluid"} onclick={() => draft && (draft.phase = "fluid")}>{t("library.fluid")}</button>
              </div>
            </div>
            <div class="lib-actions">
              <button class="btn btn--sm" type="button" disabled={!draftValid} data-testid="own-apply" onclick={applyDraft}><Icon name="check" />{t("library.apply")}</button>
              {#if sel.kind === "own"}
                {@const n = materialUsers(doc, sel.key)}
                <button class="btn btn--danger btn--sm" type="button" disabled={n > 0} data-testid="own-delete" onclick={remove}><Icon name="trash" />{t("library.delete")}</button>
                {#if n > 0}<span class="help">{t("library.inUse", { n: formatInteger(n, locale) })}</span>{/if}
              {/if}
            </div>
            <p class="help">{t("library.ownHint")}</p>
          </div>
        {:else if libSel}
          {@const m = libSel}
          <div class="lib-detail" data-testid="library-detail">
            <h4><span class="swatch" style:background={m.color}></span>{m.name[locale]}<span class="badge badge--outline">{t(CAT_KEY[m.category])}</span></h4>
            <div class="ed-prop"><span>{t("library.k")}</span><b>{formatQuantity(m.k, "W/(m·K)", locale, kDigits(m.k))}</b></div>
            <div class="ed-prop"><span>{t("library.rho")}</span><b>{formatQuantity(m.rho, "kg/m³", locale, m.rho < 10 ? 3 : 0)}</b></div>
            <div class="ed-prop"><span>{t("library.cp")} c<sub>p</sub></span><b>{formatQuantity(m.cp, "J/(kg·K)", locale, 0)}</b></div>
            <div class="ed-prop"><span>{t("library.eps")}</span><b>{m.emissivity === null ? t("library.unknown") : formatNumber(m.emissivity, locale, 2)}</b></div>
            <div class="ed-prop"><span>{t("library.validity")}</span><b class="validity">{m.validity}</b></div>
            {#if m.phase === "fluid"}<p class="help">{t("library.fluidHint")}</p>{/if}
            <ul class="lib-src" data-testid="library-sources">
              <li><b>{t("library.sources")}</b></li>
              {#each sourcesOf(m) as s}
                <li>
                  {s.props.join(", ")}:
                  <a href={s.src?.url} target="_blank" rel="noopener noreferrer">{s.src?.publisher ? `${s.src.publisher} – ` : ""}{s.src?.title}</a>{s.locators.length ? `, ${s.locators.join("; ")}` : ""}
                </li>
              {/each}
              {#if m.note}<li>{m.note}</li>{/if}
            </ul>
            <button class="btn btn--ghost btn--sm lib-link" type="button" data-testid="library-copy" onclick={() => startCopy(m)}><Icon name="material" />{t("library.copy")}</button>
          </div>
        {/if}
      </div>
    </div>
    <div class="dialog-foot">
      <button class="btn" type="button" data-testid="library-new" onclick={startNew}><Icon name="plus" />{t("library.newOwn")}</button>
      <span class="ed-spacer"></span>
      <button class="btn" type="button" onclick={onClose}>{t("library.cancel")}</button>
      <button class="btn btn--primary" type="button" disabled={!canAssign} data-testid="library-assign" onclick={assign}>{t("library.assign")}</button>
    </div>
  </div>
</div>

<style>
  .own-swatch {
    background: var(--text-muted);
  }
  .lib-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
  }
  .lib-link {
    justify-self: start;
    color: var(--accent-text);
  }
  .validity {
    text-align: right;
    margin-left: var(--space-3);
  }
  .help {
    margin: 0;
  }
</style>
