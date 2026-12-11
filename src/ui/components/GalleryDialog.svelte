<script lang="ts">
// Galerie (Task_21): Beispielszenen nach Kategorien mit Erklärung (Öffnen lädt die Szene) und
// Validierungsgalerie (Benchmarks mit Soll, Ist, Abweichung, Ampel; Läufe auf dem GPU-Gerät der App).
// Gestaltung: Dialog, Tabs, Listen, Badges aus dem Design-System, nur Tokens.
import {
  CATEGORY_TITLE,
  GALLERY,
  type GalleryCategory,
  type GalleryExample,
  galleryCaseCount,
} from "../../gallery/examples";
import { LESSONS, type Lesson } from "../../gallery/lessons";
import type { AccuracyMode } from "../../sim/modes";
import { judge, tolFor, VALIDATION_CASES, type ValidationCase } from "../../validation/cases";
import { SOURCES } from "../../validation/references";
import { formatNumber } from "../i18n/format";
import type { Locale, Translate } from "../i18n/translate";
import Icon from "./Icon.svelte";

let {
  t,
  locale,
  device,
  mode,
  onOpen,
  onLesson,
  onClose,
}: {
  t: Translate;
  locale: Locale;
  /** GPU-Gerät der App (null im CPU-Modus) */
  device: GPUDevice | null;
  mode: AccuracyMode;
  onOpen: (ex: GalleryExample) => void;
  /** Lektion starten (Task_42) */
  onLesson: (l: Lesson) => void;
  onClose: () => void;
} = $props();

let tab = $state<"examples" | "lessons" | "validation">("examples");
const categories = Object.keys(CATEGORY_TITLE) as GalleryCategory[];

type Row = {
  state: "idle" | "running" | "done" | "error";
  progress: number;
  measured?: number;
  ok?: boolean;
  detail?: string;
  error?: string;
};
let rows = $state<Record<string, Row>>(
  Object.fromEntries(VALIDATION_CASES.map((c) => [c.id, { state: "idle", progress: 0 }])),
);
let abort: AbortController | null = null;
let queue = $state<string[]>([]);

const available = (c: ValidationCase) => !c.gpu || device !== null;

/** Prozent mit Vorzeichen (Abweichung, Toleranz, Fortschritt) */
const formatPercent = (v: number, _l: Locale) =>
  Number.isFinite(v) ? `${formatNumber(v * 100, locale, Math.abs(v * 100) < 10 ? 2 : 1)} %` : "–";

function fmt(v: number | undefined, unit: string): string {
  if (v === undefined || !Number.isFinite(v)) return "–";
  const a = Math.abs(v);
  const s =
    a !== 0 && (a < 1e-3 || a >= 1e5)
      ? v.toExponential(2).replace(".", locale === "de" ? "," : ".")
      : formatNumber(v, locale, a >= 100 ? 2 : 4);
  return unit ? `${s} ${unit}` : s;
}

async function runCase(c: ValidationCase) {
  abort = new AbortController();
  rows[c.id] = { state: "running", progress: 0 };
  try {
    const r = await c.run({
      device,
      mode,
      signal: abort.signal,
      onProgress: (f) => {
        const row = rows[c.id];
        if (row) row.progress = f;
      },
    });
    const j = judge({ target: c.target, tol: tolFor(c, mode) }, r.measured);
    rows[c.id] = {
      state: "done",
      progress: 1,
      measured: r.measured,
      ok: j.ok && r.extraOk !== false,
      ...(r.detail ? { detail: r.detail } : {}),
    };
  } catch (e) {
    rows[c.id] = { state: "error", progress: 0, error: (e as Error).message };
  } finally {
    abort = null;
  }
}

async function runList(ids: string[]) {
  queue = ids;
  while (queue.length) {
    const id = queue[0] as string;
    const c = VALIDATION_CASES.find((x) => x.id === id);
    if (c && available(c)) await runCase(c);
    queue = queue.slice(1);
    if (!abort && queue.length && rows[id]?.state === "error" && rows[id]?.error === "abgebrochen") break;
  }
  queue = [];
}

function stop() {
  queue = [];
  abort?.abort();
}

const busy = $derived(Object.values(rows).some((r) => r.state === "running"));
const quickIds = $derived(
  VALIDATION_CASES.filter((c) => available(c) && /< 1 s|≈ 20 s|≈ 30 s/.test(c.estimate)).map((c) => c.id),
);

function onKey(e: KeyboardEvent) {
  if (e.key === "Escape") {
    e.preventDefault();
    if (!busy) onClose();
  }
}
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="ed-scrim" onkeydown={onKey} onpointerdown={(e) => e.target === e.currentTarget && !busy && onClose()}>
  <div class="dialog dialog--wide gallery" role="dialog" aria-modal="true" aria-label={t("gallery.title")} data-testid="gallery">
    <div class="dialog-head">
      {t("gallery.title")}
      <button class="icon-btn" type="button" aria-label={t("console.close")} disabled={busy} data-testid="gallery-close" onclick={onClose}>
        <Icon name="close" />
      </button>
    </div>
    <div class="tabs" role="tablist">
      <button class="tab" role="tab" type="button" aria-selected={tab === "examples"} data-testid="gallery-tab-examples" onclick={() => (tab = "examples")}>{t("gallery.examples")}</button>
      <button class="tab" role="tab" type="button" aria-selected={tab === "lessons"} data-testid="gallery-tab-lessons" onclick={() => (tab = "lessons")}>{t("gallery.lessons")}</button>
      <button class="tab" role="tab" type="button" aria-selected={tab === "validation"} data-testid="gallery-tab-validation" onclick={() => (tab = "validation")}>{t("gallery.validation")}</button>
    </div>
    <div class="dialog-body body">
      {#if tab === "examples"}
        {#each categories as cat (cat)}
          <section>
            <h4>{CATEGORY_TITLE[cat][locale]}</h4>
            <div class="cards">
              {#each GALLERY.filter((g) => g.category === cat) as g (g.id)}
                <article class="card" data-testid="gallery-card">
                  <div class="card-head">
                    <span class="card-title">{g.title[locale]}</span>
                    {#if g.project !== undefined}<span class="badge badge--outline" title={t("gallery.casesHint")} data-testid="gallery-cases" data-example={g.id}>{t("gallery.cases", { n: galleryCaseCount(g) })}</span>{/if}
                    {#if g.gpu}<span class="badge badge--outline" title={t("gallery.flowHint")}>WebGPU</span>{/if}
                    {#if g.coarse}<span class="badge badge--outline" title={t("gallery.coarseHint")}>{t("gallery.coarse")}</span>{/if}
                  </div>
                  <p class="card-text">{g.text[locale]}</p>
                  <button
                    class="btn btn--sm"
                    type="button"
                    title={g.gpu && !device ? t("gallery.flowHint") : undefined}
                    data-testid={`gallery-open-${g.id}`}
                    onclick={() => onOpen(g)}
                  >
                    {t("gallery.open")}
                  </button>
                </article>
              {/each}
            </div>
          </section>
        {/each}
      {:else if tab === "lessons"}
        <div class="cards">
          {#each LESSONS as l (l.id)}
            <article class="card" data-testid="lesson-card">
              <div class="card-head">
                <span class="card-title">{l.title[locale]}</span>
                <span class="badge badge--outline">{t("gallery.lessonSteps", { n: l.steps.length })}</span>
              </div>
              <p class="card-text">{l.text[locale]}</p>
              <ol class="ed-lesson-steps">
                {#each l.steps as s, i (i)}<li>{s.title[locale]}</li>{/each}
              </ol>
              <button class="btn btn--sm btn--primary" type="button" data-testid={`lesson-start-${l.id}`} onclick={() => onLesson(l)}>
                {t("gallery.lessonStart")}
              </button>
            </article>
          {/each}
        </div>
      {:else}
        <div class="row">
          <p class="help grow">{t("gallery.validationHelp", { mode: t(mode === "accurate" ? "mode.accurate" : "mode.interactive") })}</p>
          {#if busy || queue.length}
            <button class="btn btn--danger btn--sm" type="button" data-testid="validation-stop" onclick={stop}>{t("gallery.stop")}</button>
          {:else}
            <button class="btn btn--sm" type="button" data-testid="validation-run-quick" onclick={() => runList(quickIds)}>{t("gallery.runQuick")}</button>
            <button class="btn btn--sm" type="button" data-testid="validation-run-all" onclick={() => runList(VALIDATION_CASES.filter(available).map((c) => c.id))}>{t("gallery.runAll")}</button>
          {/if}
        </div>
        <table class="vtable" data-testid="validation-table">
          <thead>
            <tr>
              <th>{t("gallery.case")}</th>
              <th>{t("gallery.target")}</th>
              <th>{t("gallery.measured")}</th>
              <th>{t("gallery.deviation")}</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {#each VALIDATION_CASES as c (c.id)}
              {@const r = rows[c.id] as Row}
              {@const tol = tolFor(c, mode)}
              {@const j = r.measured !== undefined ? judge({ target: c.target, tol }, r.measured) : null}
              <tr data-testid={`validation-${c.id}`} data-state={r.state} data-ok={r.ok === undefined ? undefined : String(r.ok)}>
                <td>
                  <div class="case-title">{c.title[locale]}</div>
                  <div class="help">{c.quantity[locale]} · {SOURCES[c.source]?.short} · {c.estimate}</div>
                  {#if r.detail}<div class="help mono">{r.detail}</div>{/if}
                  {#if r.state === "error"}<div class="help help--error">{r.error}</div>{/if}
                </td>
                <td class="num">
                  {#if tol.below !== undefined}&lt; {fmt(tol.below, c.unit)}
                  {:else if tol.above !== undefined}&gt; {fmt(tol.above, c.unit)}
                  {:else if c.maxDeviation}≤ {fmt(tol.abs, c.unit)}
                  {:else}{fmt(c.target, c.unit)}<span class="help"> ± {tol.rel !== undefined ? formatPercent(tol.rel, locale) : fmt(tol.abs, c.unit)}</span>{/if}
                </td>
                <td class="num">{fmt(r.measured, c.unit)}</td>
                <td class="num">
                  {#if j && tol.rel !== undefined}{formatPercent(j.deviation / c.target, locale)}
                  {:else if j && tol.abs !== undefined && !c.maxDeviation}{fmt(j.deviation, c.unit)}{:else}–{/if}
                </td>
                <td class="act">
                  {#if r.state === "running"}
                    <span class="badge badge--outline" data-testid="validation-progress">{formatPercent(r.progress, locale)}</span>
                  {:else if r.state === "done"}
                    <span class="badge {r.ok ? 'badge--ok' : 'badge--error'}">{r.ok ? t("gallery.pass") : t("gallery.fail")}</span>
                  {/if}
                  {#if r.state !== "running"}
                    <button class="btn btn--sm" type="button" disabled={busy || queue.length > 0 || !available(c)} title={available(c) ? undefined : t("gallery.gpuHint")} data-testid={`validation-run-${c.id}`} onclick={() => runList([c.id])}>
                      {t("gallery.run")}
                    </button>
                  {/if}
                </td>
              </tr>
            {/each}
          </tbody>
        </table>
      {/if}
    </div>
  </div>
</div>

<style>
  .gallery {
    width: 880px;
    height: min(720px, 100%);
  }
  .body {
    overflow: auto;
    grid-template-rows: none;
    align-content: start;
  }
  section {
    display: grid;
    gap: var(--space-2);
  }
  h4 {
    margin: 0;
    color: var(--text-primary);
    font-size: var(--fs-md);
    font-weight: var(--fw-semibold);
  }
  .cards {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(250px, 1fr));
    gap: var(--space-2);
  }
  .card {
    display: grid;
    grid-template-rows: auto 1fr auto;
    gap: var(--space-1-5);
    padding: var(--space-3);
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-md);
    background: var(--bg-panel);
  }
  .card .btn {
    justify-self: start;
  }
  .card-head {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    justify-content: space-between;
  }
  .card-title,
  .case-title {
    color: var(--text-primary);
    font-weight: var(--fw-semibold);
  }
  .card-text {
    margin: 0;
    font-size: var(--fs-sm);
  }
  .row {
    display: flex;
    align-items: center;
    gap: var(--space-2);
  }
  .grow {
    flex: 1;
    margin: 0;
  }
  .vtable {
    width: 100%;
    border-collapse: collapse;
    font-size: var(--fs-sm);
  }
  .vtable th {
    text-align: left;
    color: var(--text-muted);
    font-weight: var(--fw-medium);
    padding: var(--space-1) var(--space-2);
    border-bottom: 1px solid var(--border-subtle);
  }
  .vtable td {
    padding: var(--space-1-5) var(--space-2);
    border-bottom: 1px solid var(--border-subtle);
    vertical-align: top;
    color: var(--text-primary);
  }
  .num {
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  .act {
    white-space: nowrap;
    text-align: right;
  }
  .act .badge {
    margin-right: var(--space-1);
  }
</style>
