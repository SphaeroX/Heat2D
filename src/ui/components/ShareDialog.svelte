<script lang="ts" module>
export type ExportKind = "png" | "video" | "historyVideo" | "sensors" | "fieldCsv" | "fieldVtk";
</script>

<script lang="ts">
// Teilen und Exportieren (Task_20): Link (Szene komprimiert im URL-Fragment), iframe-Snippet für die
// Einbettung, Export als PNG (Feld mit Legende), Video, Sensor-CSV und Feldexport (CSV, VTK).
// Gestaltung: Dialog-Komponenten aus dem Design-System, nur Tokens.
import { onMount } from "svelte";
import type { Translate } from "../i18n/translate";
import Icon from "./Icon.svelte";

let {
  t,
  makeUrl,
  onExport,
  videoSupported,
  historyFrames = 0,
  onClose,
  droppedImages = 0,
  activeCaseName = null,
}: {
  t: Translate;
  /** Link erzeugen (wirft mit verständlicher Meldung, z. B. Szene zu groß) */
  makeUrl: (embed: { controls: boolean; sensors: boolean } | null) => Promise<string>;
  onExport: (kind: ExportKind, seconds: number) => Promise<void>;
  videoSupported: boolean;
  /** Positionen im Verlaufspuffer (Task_43: Video aus dem Puffer; 0 = keins) */
  historyFrames?: number;
  onClose: () => void;
  /** eigene Bilder, die nur in der Datei stehen und im Link fehlen (Task_34) */
  droppedImages?: number;
  /** Projekt mit mehreren Varianten (Task_50): Name der aktiven Variante, die der Link enthält; sonst null */
  activeCaseName?: string | null;
} = $props();

let url = $state("");
let error = $state("");
let copied = $state<"" | "link" | "embed">("");
let controls = $state(true);
let sensors = $state(false);
let width = $state(800);
let height = $state(450);
let embedUrl = $state("");
let seconds = $state(5);
let busy = $state<ExportKind | null>(null);
let status = $state("");

const snippet = $derived(
  embedUrl
    ? `<iframe src="${embedUrl.replace(/&/g, "&amp;").replace(/"/g, "&quot;")}" width="${width}" height="${height}" style="border:0" title="Heat2D" allow="fullscreen"></iframe>`
    : "",
);

async function refresh() {
  try {
    url = await makeUrl(null);
    embedUrl = await makeUrl({ controls, sensors });
    error = "";
  } catch (e) {
    url = "";
    embedUrl = "";
    error = (e as Error).message;
  }
}
onMount(() => {
  void refresh();
});
let sizedFor = false;
$effect(() => {
  // mit Messwerten braucht die Einbettung mehr Höhe (Messbereich 212 px)
  if (sensors !== sizedFor) {
    sizedFor = sensors;
    if (sensors && height < 640) height = 640;
    if (!sensors && height === 640) height = 450;
  }
});
$effect(() => {
  // Einbettungsoptionen geändert → neuer Einbettungslink
  void controls;
  void sensors;
  if (url) void makeUrl({ controls, sensors }).then((u) => (embedUrl = u));
});

async function copy(text: string, what: "link" | "embed") {
  try {
    await navigator.clipboard.writeText(text);
    copied = what;
    setTimeout(() => (copied = ""), 2000);
  } catch {
    copied = "";
  }
}

async function run(kind: ExportKind) {
  busy = kind;
  status =
    kind === "video"
      ? t("share.recording", { s: seconds })
      : kind === "historyVideo"
        ? t("share.historyRecording", { n: historyFrames })
        : "";
  try {
    await onExport(kind, seconds);
    status = t("share.exported");
  } catch (e) {
    status = (e as Error).message;
  } finally {
    busy = null;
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
  <div class="dialog dialog--share" role="dialog" aria-modal="true" aria-label={t("share.title")} data-testid="share-dialog">
    <div class="dialog-head">
      {t("share.title")}
      <button class="icon-btn" type="button" aria-label={t("console.close")} data-testid="share-close" onclick={onClose}>
        <Icon name="close" />
      </button>
    </div>
    <div class="dialog-body">
      <section>
        <h4>{t("share.link")}</h4>
        {#if error}
          <p class="help help--error" data-testid="share-error">{error}</p>
        {:else}
          <div class="row">
            <div class="input-wrap grow">
              <input class="input mono" readonly value={url} aria-label={t("share.link")} data-testid="share-link" />
            </div>
            <button class="btn" type="button" disabled={!url} data-testid="share-copy" onclick={() => copy(url, "link")}>
              {copied === "link" ? t("share.copied") : t("share.copy")}
            </button>
          </div>
          <p class="help">{t("share.linkHelp", { n: url.length })}</p>
          {#if droppedImages > 0}<p class="help" data-testid="share-images-dropped">{t("share.imagesDropped", { n: droppedImages })}</p>{/if}
        {/if}
        {#if activeCaseName !== null}<p class="help" data-testid="share-cases-note">{t("share.casesNote", { name: activeCaseName })}</p>{/if}
      </section>
      <section>
        <h4>{t("share.embed")}</h4>
        <div class="row">
          <label class="check"><input type="checkbox" bind:checked={controls} data-testid="embed-controls" /> {t("share.embedControls")}</label>
          <label class="check"><input type="checkbox" bind:checked={sensors} data-testid="embed-sensors" /> {t("share.embedSensors")}</label>
          <span class="grow"></span>
          <div class="input-wrap size"><input class="input input--num" type="number" min="200" max="3000" bind:value={width} aria-label={t("share.width")} data-testid="embed-w" /><span class="unit">px</span></div>
          ×
          <div class="input-wrap size"><input class="input input--num" type="number" min="150" max="3000" bind:value={height} aria-label={t("share.height")} data-testid="embed-h" /><span class="unit">px</span></div>
        </div>
        <div class="row">
          <textarea class="code mono grow" rows="3" readonly value={snippet} aria-label={t("share.embed")} data-testid="embed-snippet"></textarea>
          <button class="btn" type="button" disabled={!snippet} data-testid="embed-copy" onclick={() => copy(snippet, "embed")}>
            {copied === "embed" ? t("share.copied") : t("share.copy")}
          </button>
        </div>
      </section>
      <section>
        <h4>{t("share.export")}</h4>
        <div class="row wrap">
          <button class="btn" type="button" disabled={busy !== null} data-testid="export-png" onclick={() => run("png")}>{t("share.png")}</button>
          <button class="btn" type="button" disabled={busy !== null} data-testid="export-sensors" onclick={() => run("sensors")}>{t("share.sensorsCsv")}</button>
          <button class="btn" type="button" disabled={busy !== null} data-testid="export-field-csv" onclick={() => run("fieldCsv")}>{t("share.fieldCsv")}</button>
          <button class="btn" type="button" disabled={busy !== null} data-testid="export-field-vtk" onclick={() => run("fieldVtk")}>{t("share.fieldVtk")}</button>
        </div>
        <div class="row">
          <button class="btn" type="button" disabled={busy !== null || !videoSupported} title={videoSupported ? undefined : t("share.videoUnsupported")} data-testid="export-video" onclick={() => run("video")}>
            {t("share.video")}
          </button>
          <div class="input-wrap size"><input class="input input--num" type="number" min="1" max="120" bind:value={seconds} aria-label={t("share.videoSeconds")} data-testid="video-seconds" /><span class="unit">s</span></div>
          <span class="help">{t("share.videoHelp")}</span>
        </div>
        <div class="row">
          <button
            class="btn"
            type="button"
            disabled={busy !== null || !videoSupported || historyFrames < 2}
            title={videoSupported ? undefined : t("share.videoUnsupported")}
            data-testid="export-history-video"
            onclick={() => run("historyVideo")}
          >
            {t("share.historyVideo")}
          </button>
          <span class="help">{historyFrames < 2 ? t("share.historyVideoEmpty") : t("share.historyVideoHelp", { n: historyFrames })}</span>
        </div>
        {#if status}<p class="help" data-testid="export-status" aria-live="polite">{status}</p>{/if}
      </section>
    </div>
  </div>
</div>

<style>
  .dialog--share {
    width: 640px;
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
  p {
    margin: 0;
  }
  .row {
    display: flex;
    align-items: center;
    gap: var(--space-2);
  }
  .wrap {
    flex-wrap: wrap;
  }
  .grow {
    flex: 1;
    min-width: 0;
  }
  .size {
    width: 96px;
  }
  .code {
    resize: none;
    padding: var(--space-1-5) var(--space-2);
    border: 1px solid var(--border-control);
    border-radius: var(--radius-sm);
    background: var(--bg-sunken);
    color: var(--text-primary);
    font-size: var(--fs-sm);
  }
</style>
