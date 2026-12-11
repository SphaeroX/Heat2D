<script lang="ts">
// Variantenleiste (Task_50): Reiter der Varianten in einer Zeile (scrollt bei vielen), Ursprung „von A“, Aktionen
// für die aktive Variante. Bedienung: Klick/Eingabe wechselt, Doppelklick/F2 benennt um, Alt+←/→ und Ziehen
// (Maus, Stift, Touch) sortieren um, Entf löscht mit Rückfrage. Gestaltung: docs/design.md, „Varianten“; nur Tokens.
import { tick } from "svelte";
import type { Translate } from "../i18n/translate";
import Icon from "./Icon.svelte";

export interface CaseTab {
  id: string;
  name: string;
  note: string;
  basedOn?: string;
  /** Herkunft (Task_53: `mesh-slice` mit Modellname → Hinweis im Reiter-Titel und „Schnitt neu legen“) */
  origin?: { kind: string; model?: { name: string } };
}

let {
  t,
  cases,
  active,
  onSelect,
  onDuplicate,
  onAddEmpty,
  onRename,
  onNote,
  onDelete,
  onMove,
  onExport,
  changes = null,
  changesOpen = false,
  onChanges = undefined,
  originOn = false,
  onOrigin = undefined,
  status = undefined,
  onRun = undefined,
  onCompare = undefined,
  onOptimize = undefined,
  onReslice = undefined,
  runText = null,
  onCancelRun = undefined,
}: {
  t: Translate;
  cases: readonly CaseTab[];
  active: string;
  onSelect: (id: string) => void;
  onDuplicate: () => void;
  onAddEmpty: () => void;
  onRename: (id: string, name: string) => void;
  onNote: (id: string, note: string) => void;
  onDelete: (id: string) => void;
  onMove: (id: string, index: number) => void;
  onExport: (id: string) => void;
  /** Task_51: Zahl der Änderungen gegenüber der Vergleichsvariante (null: keine Vergleichsvariante) */
  changes?: number | null;
  /** Änderungsliste offen */
  changesOpen?: boolean;
  onChanges?: (() => void) | undefined;
  /** Überlagerung der Ursprungsvariante an */
  originOn?: boolean;
  onOrigin?: ((on: boolean) => void) | undefined;
  /** Task_52: Status des Ergebnisses je Variante (fehlt: keine Marke) */
  status?: Readonly<Record<string, "current" | "stale" | "missing">> | undefined;
  /** aktive Variante rechnen */
  onRun?: (() => void) | undefined;
  /** Vergleichsansicht öffnen */
  onCompare?: (() => void) | undefined;
  /** Task_55: Dialog „Optimieren“ öffnen */
  onOptimize?: (() => void) | undefined;
  /** Task_53: „Schnitt neu legen“ für die aktive Schnitt-Variante */
  onReslice?: (() => void) | undefined;
  /** Fortschritt eines laufenden Variantenlaufs (null: keiner) */
  runText?: string | null;
  onCancelRun?: (() => void) | undefined;
} = $props();

const nameOf = (id: string | undefined) => cases.find((c) => c.id === id)?.name ?? "";
const resOf = (id: string) => status?.[id] ?? "missing";
const resLabel = (id: string) => t("res.statusLabel", { status: t(`res.status.${resOf(id)}`) });
const activeCase = $derived(cases.find((c) => c.id === active));

let strip = $state<HTMLElement | null>(null);
/** Reiter mit Tastaturfokus (roving tabindex); Standard: aktive Variante */
let focusId = $state<string | null>(null);
const tabStop = $derived(focusId && cases.some((c) => c.id === focusId) ? focusId : active);

// Umbenennen inline
let renaming = $state<string | null>(null);
let draft = $state("");
async function startRename(id: string) {
  renaming = id;
  draft = nameOf(id);
  await tick();
  const el = strip?.querySelector<HTMLInputElement>("[data-testid=case-rename]");
  el?.focus();
  el?.select();
}
function commitRename() {
  const id = renaming;
  renaming = null;
  if (id && draft.trim() !== "" && draft !== nameOf(id)) onRename(id, draft.trim());
  void focusTab(id);
}
function cancelRename() {
  const id = renaming;
  renaming = null;
  void focusTab(id);
}

async function focusTab(id: string | null) {
  if (!id) return;
  focusId = id;
  await tick();
  strip?.querySelector<HTMLElement>(`[data-case="${CSS.escape(id)}"]`)?.focus();
}

function onTabKey(e: KeyboardEvent, id: string) {
  const i = cases.findIndex((c) => c.id === id);
  if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
    e.preventDefault();
    const d = e.key === "ArrowLeft" ? -1 : 1;
    if (e.altKey) {
      const to = i + d;
      if (to >= 0 && to < cases.length) {
        onMove(id, to);
        void focusTab(id);
      }
      return;
    }
    const next = cases[(i + d + cases.length) % cases.length];
    if (next) void focusTab(next.id);
  } else if (e.key === "Home" || e.key === "End") {
    e.preventDefault();
    const next = e.key === "Home" ? cases[0] : cases[cases.length - 1];
    if (next) void focusTab(next.id);
  } else if (e.key === "F2") {
    e.preventDefault();
    void startRename(id);
  } else if (e.key === "Delete") {
    e.preventDefault();
    deleting = id;
  }
}

// Ziehen zum Umsortieren (Zeigerereignisse: Maus, Stift, Touch)
const DRAG_PX = 6;
let drag = $state<{ id: string; pointer: number; x0: number; on: boolean; to: number } | null>(null);
let suppressClick = false;
/** Zielposition: Zahl der übrigen Reiter, deren Mitte links vom Zeiger liegt */
function dropIndex(id: string, x: number): number {
  let n = 0;
  for (const el of strip?.querySelectorAll<HTMLElement>("[data-case]") ?? []) {
    if (el.dataset.case === id) continue;
    const r = el.getBoundingClientRect();
    if (r.left + r.width / 2 < x) n++;
  }
  return n;
}
function onDown(e: PointerEvent, id: string) {
  if (renaming === id || (e.pointerType === "mouse" && e.button !== 0)) return;
  drag = { id, pointer: e.pointerId, x0: e.clientX, on: false, to: cases.findIndex((c) => c.id === id) };
}
function onMovePtr(e: PointerEvent) {
  const d = drag;
  if (!d || e.pointerId !== d.pointer) return;
  if (!d.on && Math.abs(e.clientX - d.x0) < DRAG_PX) return;
  if (!d.on) {
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {
      // synthetische oder schon beendete Zeiger: ohne Fangen weiter
    }
  }
  // am Rand der Leiste mitscrollen
  const r = strip?.getBoundingClientRect();
  if (strip && r) {
    if (e.clientX < r.left + 24) strip.scrollLeft -= 12;
    else if (e.clientX > r.right - 24) strip.scrollLeft += 12;
  }
  drag = { ...d, on: true, to: dropIndex(d.id, e.clientX) };
}
function onUp(e: PointerEvent) {
  const d = drag;
  if (!d || e.pointerId !== d.pointer) return;
  drag = null;
  if (!d.on) return;
  suppressClick = true;
  setTimeout(() => (suppressClick = false), 0);
  const from = cases.findIndex((c) => c.id === d.id);
  const to = dropIndex(d.id, e.clientX);
  if (to !== from) onMove(d.id, to);
}
function onTabClick(id: string) {
  if (suppressClick) return;
  focusId = id;
  onSelect(id);
}
/** Einfügemarke vor dem Reiter mit Index i (in der Liste ohne den gezogenen) */
function markBefore(i: number, id: string): boolean {
  const d = drag;
  if (!d?.on || d.id === id) return false;
  const others = cases.filter((c) => c.id !== d.id);
  return others[d.to]?.id === id && i >= 0;
}
const markEnd = $derived(
  !!drag?.on && drag.to >= cases.length - 1 && cases[cases.length - 1]?.id !== drag.id,
);

// Notiz und Löschen (Dialoge)
let noting = $state<string | null>(null);
let noteDraft = $state("");
function openNote() {
  noting = active;
  noteDraft = activeCase?.note ?? "";
}
function saveNote() {
  const id = noting;
  noting = null;
  if (id) onNote(id, noteDraft);
}
let deleting = $state<string | null>(null);
function confirmDelete() {
  const id = deleting;
  deleting = null;
  if (id) onDelete(id);
}
function onDialogKey(e: KeyboardEvent, close: () => void) {
  if (e.key === "Escape") {
    e.preventDefault();
    close();
  }
}
const tabTitle = (c: CaseTab) =>
  [
    c.basedOn ? t("case.from", { name: nameOf(c.basedOn) }) : "",
    c.origin?.kind === "mesh-slice" ? t("case.sliceOf", { model: c.origin.model?.name ?? "" }) : "",
    c.note,
    t("case.tabHint"),
  ]
    .filter((s) => s !== "")
    .join("\n");
</script>

<div class="ed-cases" role="toolbar" aria-label={t("case.bar")} data-testid="case-bar">
  <div class="ed-cases-strip" role="tablist" aria-label={t("case.bar")} bind:this={strip}>
    {#each cases as c, i (c.id)}
      {#if markBefore(i, c.id)}<span class="ed-case-mark" aria-hidden="true"></span>{/if}
      {#if renaming === c.id}
        <span class="input-wrap ed-case-input"><input
          class="input"
          type="text"
          aria-label={t("case.renameLabel")}
          data-testid="case-rename"
          bind:value={draft}
          onkeydown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              commitRename();
            } else if (e.key === "Escape") {
              e.preventDefault();
              cancelRename();
            }
          }}
          onblur={() => renaming === c.id && commitRename()}
        /></span>
      {:else}
        <button
          class="ed-case"
          class:is-dragging={drag?.on && drag.id === c.id}
          type="button"
          role="tab"
          aria-selected={c.id === active}
          tabindex={c.id === tabStop ? 0 : -1}
          title={tabTitle(c)}
          data-case={c.id}
          data-testid="case-tab"
          onclick={() => onTabClick(c.id)}
          ondblclick={() => void startRename(c.id)}
          onkeydown={(e) => onTabKey(e, c.id)}
          onpointerdown={(e) => onDown(e, c.id)}
          onpointermove={onMovePtr}
          onpointerup={onUp}
          onpointercancel={() => (drag = null)}
        >
          <span class="ed-case-name">{c.name}</span>
          {#if c.basedOn}<span class="ed-case-from">{t("case.from", { name: nameOf(c.basedOn) })}</span>{/if}
          {#if c.note}<span class="ed-case-dot" aria-hidden="true"></span>{/if}
          {#if resOf(c.id) !== "missing"}<span class="ed-case-res" data-status={resOf(c.id)} data-testid="case-result" title={resLabel(c.id)}><span class="ed-sr">{resLabel(c.id)}</span></span>{/if}
        </button>
      {/if}
    {/each}
    {#if markEnd}<span class="ed-case-mark" aria-hidden="true"></span>{/if}
  </div>
  <div class="ed-cases-actions">
    {#if runText}
      <span class="ed-case-run" role="status" data-testid="case-run-progress">{runText}</span>
      {#if onCancelRun}
        <button class="icon-btn" type="button" aria-label={t("res.cancel")} title={t("res.cancel")} data-testid="case-run-cancel" onclick={onCancelRun}>
          <Icon name="close" />
        </button>
      {/if}
    {:else if onRun}
      <button class="btn btn--ghost btn--sm" type="button" title={t("res.runHint")} data-testid="case-run" onclick={onRun}>
        {t("res.run")}
      </button>
    {/if}
    {#if onReslice && cases.find((c) => c.id === active)?.origin?.kind === "mesh-slice"}
      <button class="btn btn--ghost btn--sm" type="button" title={t("case.resliceHint")} data-testid="case-reslice" onclick={onReslice}>
        {t("case.reslice")}
      </button>
    {/if}
    {#if onCompare}
      <button class="btn btn--ghost btn--sm" type="button" title={t("res.compareHint")} data-testid="case-compare" onclick={onCompare}>
        {t("res.compare")}
      </button>
    {/if}
    {#if onOptimize}
      <button class="btn btn--ghost btn--sm" type="button" title={t("opt.openHint")} data-testid="case-optimize" onclick={onOptimize}>
        {t("opt.open")}
      </button>
    {/if}
    {#if onChanges}
      <button
        class="btn btn--ghost btn--sm ed-case-changes"
        type="button"
        aria-pressed={changesOpen}
        title={t("case.changesHint")}
        data-testid="case-changes"
        onclick={onChanges}
      >
        {t("case.changes")}
        {#if changes !== null}<span class="ed-case-count" class:is-zero={changes === 0} aria-label={t("case.changesCount", { n: changes })} data-testid="case-changes-count">{changes}</span>{/if}
      </button>
    {/if}
    {#if onOrigin}
      <button class="icon-btn" type="button" aria-pressed={originOn} aria-label={t("case.overlay")} title={t("case.overlayHint")} data-testid="case-overlay" onclick={() => onOrigin?.(!originOn)}>
        <Icon name="eye" />
      </button>
    {/if}
    <button class="btn btn--ghost btn--sm" type="button" title={t("case.duplicateHint")} data-testid="case-duplicate" onclick={onDuplicate}>
      {t("case.duplicate")}
    </button>
    <button class="icon-btn" type="button" aria-label={t("case.addEmpty")} title={t("case.addEmpty")} data-testid="case-add-empty" onclick={onAddEmpty}>
      <Icon name="plus" />
    </button>
    <button class="icon-btn" type="button" aria-label={t("case.note")} title={t("case.note")} data-testid="case-note" onclick={openNote}>
      <Icon name="text" />
    </button>
    <button class="icon-btn" type="button" aria-label={t("case.export")} title={t("case.export")} data-testid="case-export" onclick={() => onExport(active)}>
      <Icon name="download" />
    </button>
    <button class="icon-btn" type="button" aria-label={t("case.delete")} title={t("case.delete")} data-testid="case-delete" onclick={() => (deleting = active)}>
      <Icon name="trash" />
    </button>
  </div>
</div>

{#if noting}
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="ed-scrim" onkeydown={(e) => onDialogKey(e, () => (noting = null))} onpointerdown={(e) => e.target === e.currentTarget && (noting = null)}>
    <div class="dialog ed-case-dialog" role="dialog" aria-modal="true" aria-label={t("case.noteTitle", { name: nameOf(noting) })} data-testid="case-note-dialog">
      <div class="dialog-head">
        {t("case.noteTitle", { name: nameOf(noting) })}
        <button class="icon-btn" type="button" aria-label={t("case.cancel")} onclick={() => (noting = null)}>
          <Icon name="close" />
        </button>
      </div>
      <div class="dialog-body">
        <!-- svelte-ignore a11y_autofocus -->
        <span class="input-wrap ed-case-note"><textarea class="input" rows="5" aria-label={t("case.note")} data-testid="case-note-text" bind:value={noteDraft} autofocus></textarea></span>
      </div>
      <div class="dialog-foot">
        <button class="btn" type="button" onclick={() => (noting = null)}>{t("case.cancel")}</button>
        <button class="btn btn--primary" type="button" data-testid="case-note-save" onclick={saveNote}>{t("case.noteSave")}</button>
      </div>
    </div>
  </div>
{/if}

{#if deleting}
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="ed-scrim" onkeydown={(e) => onDialogKey(e, () => (deleting = null))} onpointerdown={(e) => e.target === e.currentTarget && (deleting = null)}>
    <div class="dialog ed-case-dialog" role="alertdialog" aria-modal="true" aria-label={t("case.deleteTitle")} data-testid="case-delete-dialog">
      <div class="dialog-head">{t("case.deleteTitle")}</div>
      <div class="dialog-body">
        <p class="help">{t("case.deleteText", { name: nameOf(deleting) })}</p>
      </div>
      <div class="dialog-foot">
        <!-- svelte-ignore a11y_autofocus -->
        <button class="btn" type="button" data-testid="case-delete-cancel" onclick={() => (deleting = null)} autofocus>{t("case.cancel")}</button>
        <button class="btn btn--danger" type="button" data-testid="case-delete-confirm" onclick={confirmDelete}>{t("case.deleteConfirm")}</button>
      </div>
    </div>
  </div>
{/if}
