<script lang="ts">
// Bericht erstellen (Task_29): Titel, Autor, Notizen, Sprache, Papier, Vorlage, Abschnitte, Format, Logo;
// Vorschau = HTML-Formatierer im iframe (srcdoc, sandbox ohne Skripte). Die Momentaufnahme wird beim Öffnen
// einmal gezogen; Erzeugen und Speichern laufen über denselben Weg wie das Kommando report.create.
// Gestaltung: Dialog-Komponenten aus dem Design-System, nur Tokens (docs/design.md, „Berichte“).
import { onMount, untrack } from "svelte";
import { formatSimTime } from "../../core/format/number";
import { buildReport } from "../../report/build";
import { reportHtml } from "../../report/format/html";
import {
  type Paper,
  type ReportInput,
  type ReportModel,
  SECTION_IDS,
  type SectionId,
  TEMPLATES,
} from "../../report/model";
import { orderSections, type ReportFormat, type ReportSettings } from "../../report/options";
import type { Translate } from "../i18n/translate";
import Icon from "./Icon.svelte";

type Logo = { png: Uint8Array; width: number; height: number } | null;
type FileFormat = Exclude<ReportFormat, "json">;

let {
  t,
  locale,
  sceneName,
  settings,
  logo,
  snapshot,
  render,
  save,
  onSettings,
  onLogo,
  onClose,
}: {
  t: Translate;
  locale: "de" | "en";
  sceneName: string;
  settings: ReportSettings;
  logo: Logo;
  snapshot: () => Promise<ReportInput>;
  render: (
    m: ReportModel,
    f: FileFormat,
  ) => Promise<{ fileName: string; mimeType: string; bytes: Uint8Array }>;
  save: (name: string, mime: string, bytes: Uint8Array) => Promise<"saved" | "downloaded" | "cancelled">;
  onSettings: (s: ReportSettings) => void;
  onLogo: (l: Logo) => void;
  onClose: () => void;
} = $props();

const init = untrack(() => settings);
let title = $state(untrack(() => sceneName));
let author = $state(init.author);
let notes = $state("");
let language = $state<"de" | "en">(init.language ?? untrack(() => locale));
let paper = $state<Paper>(init.paper);
let template = $state<"short" | "full">(init.template);
let sections = $state<SectionId[]>([...init.sections]);
let format = $state<FileFormat>(init.format);
let input = $state<ReportInput | null>(null);
let busy = $state(false);
let status = $state("");
let error = $state("");

onMount(() => {
  snapshot().then(
    (i) => (input = i),
    (e: Error) => (error = t("report.error", { msg: e.message })),
  );
});

const options = $derived({
  language,
  paper,
  template,
  sections: orderSections(sections),
  title,
  author,
  notes,
  logo,
});
const model = $derived(input ? buildReport(input, options) : null);
const html = $derived(model ? reportHtml(model) : "");

// Auswahl merken (Browser-Einstellung), sobald sie sich ändert
let first = true;
$effect(() => {
  const s = { language, paper, template, sections: orderSections(sections), format, author };
  if (first) {
    first = false;
    return;
  }
  untrack(() => onSettings(s));
});

function setTemplate(v: "short" | "full") {
  template = v;
  sections = [...TEMPLATES[v]];
}

function toggle(id: SectionId, on: boolean) {
  sections = on ? orderSections([...sections, id]) : sections.filter((s) => s !== id);
}

async function chooseLogo(e: Event) {
  const f = (e.currentTarget as HTMLInputElement).files?.[0];
  if (!f) return;
  try {
    const bmp = await createImageBitmap(f);
    onLogo({ png: new Uint8Array(await f.arrayBuffer()), width: bmp.width, height: bmp.height });
  } catch (err) {
    error = t("report.error", { msg: (err as Error).message });
  }
}

const kb = (n: number) =>
  n >= 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1e3))} kB`;

async function create() {
  if (!model) return;
  busy = true;
  error = "";
  status = t("report.working");
  try {
    const r = await render(model, format);
    const res = await save(r.fileName, r.mimeType, r.bytes);
    status =
      res === "cancelled"
        ? ""
        : `${t(res === "saved" ? "report.saved" : "report.downloaded", { name: r.fileName })} · ${t("report.size", { size: kb(r.bytes.length) })}`;
  } catch (e) {
    status = "";
    error = t("report.error", { msg: (e as Error).message });
  } finally {
    busy = false;
  }
}

function onKey(e: KeyboardEvent) {
  if (e.key === "Escape") {
    e.preventDefault();
    onClose();
  }
}
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="ed-scrim" onkeydown={onKey} onpointerdown={(e) => e.target === e.currentTarget && onClose()}>
  <div class="dialog dialog--report" role="dialog" aria-modal="true" aria-label={t("report.title")} data-testid="report-dialog">
    <div class="dialog-head">
      {t("report.title")}
      <button class="icon-btn" type="button" aria-label={t("console.close")} data-testid="report-close" onclick={onClose}>
        <Icon name="close" />
      </button>
    </div>
    <div class="dialog-body report-body">
      <form class="form" onsubmit={(e) => e.preventDefault()}>
        <label class="field">
          <span class="label">{t("report.fieldTitle")}</span>
          <span class="input-wrap"><input class="input" bind:value={title} data-testid="report-title" /></span>
        </label>
        <label class="field">
          <span class="label">{t("report.author")}</span>
          <span class="input-wrap"><input class="input" bind:value={author} data-testid="report-author" /></span>
        </label>
        <label class="field">
          <span class="label">{t("report.notes")}</span>
          <textarea class="code" rows="3" bind:value={notes} data-testid="report-notes"></textarea>
          <span class="help">{t("report.notesHint")}</span>
        </label>
        <div class="grid2">
          <label class="field">
            <span class="label">{t("report.language")}</span>
            <select class="select" bind:value={language} data-testid="report-language">
              <option value="de">Deutsch</option>
              <option value="en">English</option>
            </select>
          </label>
          <label class="field">
            <span class="label">{t("report.paper")}</span>
            <select class="select" bind:value={paper} data-testid="report-paper">
              <option value="A4">A4</option>
              <option value="Letter">Letter</option>
            </select>
          </label>
          <label class="field">
            <span class="label">{t("report.template")}</span>
            <select
              class="select"
              value={template}
              onchange={(e) => setTemplate((e.currentTarget as HTMLSelectElement).value as "short" | "full")}
              data-testid="report-template"
            >
              <option value="short">{t("report.templateShort")}</option>
              <option value="full">{t("report.templateFull")}</option>
            </select>
          </label>
          <label class="field">
            <span class="label">{t("report.format")}</span>
            <select class="select" bind:value={format} data-testid="report-format">
              <option value="pdf">{t("report.formatPdf")}</option>
              <option value="html">{t("report.formatHtml")}</option>
              <option value="markdown">{t("report.formatMarkdown")}</option>
            </select>
          </label>
        </div>
        <fieldset class="field">
          <legend class="label">{t("report.sections")}</legend>
          <div class="checks">
            {#each SECTION_IDS as id (id)}
              <label class="check">
                <input
                  type="checkbox"
                  checked={sections.includes(id)}
                  onchange={(e) => toggle(id, (e.currentTarget as HTMLInputElement).checked)}
                  data-testid={`report-section-${id}`}
                />
                {t(`report.section.${id}`)}
              </label>
            {/each}
          </div>
          <span class="help">{t("report.mandatory")}</span>
        </fieldset>
        <div class="row">
          <span class="label">{t("report.logo")}</span>
          <label class="btn btn--sm">
            {t("report.logoChoose")}
            <input class="sr-only" type="file" accept="image/png" onchange={chooseLogo} data-testid="report-logo" />
          </label>
          {#if logo}
            <button class="btn btn--sm" type="button" onclick={() => onLogo(null)} data-testid="report-logo-remove">{t("report.logoRemove")}</button>
          {/if}
        </div>
      </form>
      <div class="preview">
        <div class="preview-head">
          <span class="label">{t("report.preview")}</span>
          {#if input?.stats}<span class="help">{t("report.snapshot", { t: formatSimTime(input.stats.simTime, locale) })}</span>{/if}
        </div>
        <iframe title={t("report.preview")} sandbox="" srcdoc={html} data-testid="report-preview"></iframe>
      </div>
    </div>
    <div class="dialog-foot">
      <span class="grow help" aria-live="polite" data-testid="report-status">
        {#if error}<span class="err">{error}</span>{:else}{status}{/if}
      </span>
      <button class="btn" type="button" onclick={onClose} data-testid="report-cancel">{t("report.cancel")}</button>
      <button class="btn btn--primary" type="button" disabled={!model || busy} onclick={create} data-testid="report-save">
        {t("report.save")}
      </button>
    </div>
  </div>
</div>

<style>
  .dialog--report {
    width: min(1120px, calc(100vw - 2 * var(--space-6)));
    max-height: calc(100vh - 2 * var(--space-6));
    display: flex;
    flex-direction: column;
  }
  .report-body {
    display: grid;
    grid-template-columns: 340px 1fr;
    gap: var(--space-4);
    min-height: 0;
    flex: 1;
    overflow: hidden;
  }
  .form {
    display: grid;
    gap: var(--space-3);
    align-content: start;
    overflow: auto;
    padding-right: var(--space-1);
  }
  .field {
    display: grid;
    gap: var(--space-1);
    border: 0;
    margin: 0;
    padding: 0;
    min-width: 0;
  }
  .label {
    color: var(--text-secondary);
    font-size: var(--fs-sm);
  }
  .grid2 {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: var(--space-2) var(--space-3);
  }
  .checks {
    display: grid;
    grid-template-columns: 1fr;
    gap: var(--space-1);
  }
  .row {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    flex-wrap: wrap;
  }
  .code {
    resize: vertical;
    padding: var(--space-1-5) var(--space-2);
    border: 1px solid var(--border-control);
    border-radius: var(--radius-sm);
    background: var(--bg-sunken);
    color: var(--text-primary);
    font: inherit;
    font-size: var(--fs-sm);
  }
  .preview {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    min-height: 0;
  }
  .preview-head {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
  }
  iframe {
    flex: 1;
    min-height: 420px;
    width: 100%;
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-sm);
    background: var(--bg-sunken); /* die Vorschau selbst ist immer hell (eigenes Stylesheet des Berichts) */
  }
  .dialog-foot {
    display: flex;
    align-items: center;
    gap: var(--space-2);
  }
  .grow {
    flex: 1;
    min-width: 0;
  }
  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
  .err {
    color: var(--error);
  }
</style>
