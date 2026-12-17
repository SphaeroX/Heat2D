<script lang="ts">
// Inspector eines Feldobjekts (Task_34, docs/design.md „Beschriftungen und Bilder“): Text, Beschriftung,
// Bild, Feldgraph. Jede Änderung ist ein Kommando `updateAnnotation`; Scrubben zeigt Zwischenstände.
import { CLIPART_NAMES, type ClipartName } from "../../core/scene/clipart";
import type { AnnotationChanges, Command } from "../../core/scene/commands";
import { sceneSensors } from "../../core/scene/sensors";
import type { Annotation, SceneDocument } from "../../core/scene/types";
import { backgroundChanges, readImageFile } from "../editor/annotations";
import type { MessageKey } from "../i18n/de";
import type { Locale, Translate } from "../i18n/translate";
import type { IconName } from "../icons";
import Icon from "./Icon.svelte";
import NumberInput from "./NumberInput.svelte";
import Select from "./Select.svelte";
import Switch from "./Switch.svelte";
import UnitInput from "./UnitInput.svelte";

let {
  t,
  locale,
  doc,
  annotation: a,
  onCommand,
  onPreview,
  onConvert = undefined,
  onTrace = undefined,
  onScale = undefined,
}: {
  t: Translate;
  locale: Locale;
  doc: SceneDocument;
  annotation: Annotation;
  onCommand: (cmd: Command) => void;
  onPreview: (cmd: Command | null) => void;
  /** SVG-Bild in Körper umwandeln (Task_44): öffnet den Import-Dialog mit Lage und Größe des Bilds */
  onConvert?: ((a: Annotation & { kind: "image" }) => void) | undefined;
  /** Umrisse aus PNG/JPEG erkennen (Task_45): öffnet den Erkennungsdialog */
  onTrace?: ((a: Annotation & { kind: "image" }) => void) | undefined;
  /** Maßstab über Bezugsmaß (Task_76): zwei Punkte im Feld setzen, dann die wahre Länge eingeben */
  onScale?: ((id: string) => void) | undefined;
} = $props();

const KIND: Record<Annotation["kind"], { icon: IconName; key: MessageKey }> = {
  text: { icon: "text", key: "annot.kind.text" },
  label: { icon: "text", key: "annot.kind.label" },
  image: { icon: "image", key: "annot.kind.image" },
  graph: { icon: "chart", key: "annot.kind.graph" },
};
const ALIGN = ["start", "middle", "end"] as const;
let draft = $state<string | null>(null);
let imageError = $state<MessageKey | null>(null);
let fileInput = $state<HTMLInputElement | null>(null);

function change(changes: AnnotationChanges, preview = false) {
  const cmd: Command = { type: "updateAnnotation", id: a.id, changes };
  preview ? onPreview(cmd) : onCommand(cmd);
}
function commitText() {
  if (draft === null) return;
  const v = draft;
  draft = null;
  if (!v.trim()) return;
  if (a.kind === "text" && v !== a.text) change({ text: v });
  if (a.kind === "label" && v !== a.template) change({ template: v });
}
async function loadImage(e: Event) {
  const f = (e.currentTarget as HTMLInputElement).files?.[0];
  (e.currentTarget as HTMLInputElement).value = "";
  if (!f || a.kind !== "image") return;
  try {
    const { src, aspect } = await readImageFile(f);
    imageError = null;
    change({ src, height: a.width / aspect });
  } catch (err) {
    imageError = (err as Error).message === "size" ? "annot.imageTooBig" : "annot.imageError";
  }
}
const sourceValue = $derived(a.kind === "image" && a.src.startsWith("clipart:") ? a.src.slice(8) : "own");
const sourceOptions = $derived([
  ...CLIPART_NAMES.map((n) => ({ value: n as string, label: t(`clipart.${n}` as MessageKey) })),
  { value: "own", label: t("annot.ownImage") },
]);
const shapeOptions = $derived(doc.shapes.map((s) => ({ value: s.id, label: s.name })));
const sensors = $derived(sceneSensors(doc));
</script>

<div class="ed-objhead">
  <Icon name={KIND[a.kind].icon} />
  <span class="annot-title">{t(KIND[a.kind].key)}</span>
  <span class="badge badge--outline">{a.id}</span>
</div>
<div class="section" data-testid="annotation-inspector" data-kind={a.kind}>
  <button class="section-head" type="button" aria-expanded="true">
    <Icon name="chevDown" extra="chev" />{t("annot.content")}
  </button>
  <div class="section-body">
    {#if a.kind === "text" || a.kind === "label"}
      <div class="field-row">
        <span class="label">{t(a.kind === "text" ? "annot.text" : "annot.template")}</span>
        <div class="input-wrap">
          <input
            class="input"
            aria-label={t(a.kind === "text" ? "annot.text" : "annot.template")}
            data-testid="annot-text"
            value={draft ?? (a.kind === "text" ? a.text : a.template)}
            oninput={(e) => (draft = (e.currentTarget as HTMLInputElement).value)}
            onkeydown={(e) => {
              e.stopPropagation();
              if (e.key === "Enter") commitText();
              if (e.key === "Escape") draft = null;
            }}
            onblur={commitText}
          />
        </div>
      </div>
      {#if a.kind === "label"}
        <p class="help">{t("annot.templateHint")}</p>
        <div class="field-row">
          <span class="label">{t("annot.shape")}</span>
          <Select value={a.shape} options={shapeOptions} label={t("annot.shape")} testid="annot-shape" onchange={(v) => change({ shape: v, dx: 0, dy: 0 })} />
        </div>
        {#if !doc.shapes.some((s) => s.id === a.shape)}<p class="help">{t("annot.missingShape")}</p>{/if}
      {/if}
      <div class="field-row">
        <span class="label">{t("annot.size")}</span>
        <UnitInput value={a.size} kind="length" {locale} label={t("annot.size")} min={1e-6} testid="annot-size" onCommit={(v) => change({ size: v })} onScrub={(v) => change({ size: v }, true)} />
      </div>
      {#if a.kind === "text"}
        <div class="field-row">
          <span class="label">{t("annot.align")}</span>
          <Select value={a.align ?? "start"} options={ALIGN.map((v) => ({ value: v, label: t(`annot.align.${v}`) }))} label={t("annot.align")} testid="annot-align" onchange={(v) => change({ align: v })} />
        </div>
      {/if}
    {:else if a.kind === "image"}
      <div class="field-row">
        <span class="label">{t("annot.source")}</span>
        <Select
          value={sourceValue}
          options={sourceOptions}
          label={t("annot.source")}
          testid="annot-source"
          onchange={(v) => (v === "own" ? fileInput?.click() : change({ src: `clipart:${v as ClipartName}`, height: a.width }))}
        />
      </div>
      <div class="annot-actions">
        <button class="btn btn--sm" type="button" data-testid="annot-load" onclick={() => fileInput?.click()}>
          <Icon name="image" />{t("annot.loadImage")}
        </button>
        <button class="btn btn--sm" type="button" data-testid="annot-background" onclick={() => change(backgroundChanges(doc))}>
          {t("annot.asBackground")}
        </button>
        {#if onConvert && a.src.startsWith("data:image/svg+xml")}
          <button class="btn btn--sm" type="button" data-testid="annot-convert" onclick={() => a.kind === "image" && onConvert?.(a)}>
            {t("import.convert")}
          </button>
        {/if}
        {#if onTrace && /^data:image\/(png|jpeg)/.test(a.src)}
          <button class="btn btn--sm" type="button" data-testid="annot-trace" onclick={() => a.kind === "image" && onTrace?.(a)}>
            {t("trace.open")}
          </button>
        {/if}
      </div>
      <input bind:this={fileInput} type="file" accept="image/png,image/jpeg,image/svg+xml" hidden data-testid="annot-file" onchange={loadImage} />
      {#if imageError}<p class="help annot-error" role="alert">{t(imageError)}</p>{/if}
      <div class="field-row">
        <span class="label">{t("annot.opacity")}</span>
        <NumberInput value={Math.round((a.opacity ?? 1) * 100)} {locale} unit="%" digits={0} min={0} max={100} label={t("annot.opacity")} testid="annot-opacity" onCommit={(v) => change({ opacity: Math.min(1, Math.max(0, v / 100)) })} />
      </div>
      <div class="field-row">
        <span class="label">{t("annot.layer")}</span>
        <Select value={a.layer ?? "front"} options={[{ value: "front", label: t("annot.layer.front") }, { value: "back", label: t("annot.layer.back") }]} label={t("annot.layer")} testid="annot-layer" onchange={(v) => change({ layer: v })} />
      </div>
      <p class="help">{t(a.layer === "back" ? "annot.backgroundHint" : "annot.fileOnly")}</p>
      <div class="field-row">
        <span class="label">{t("annot.trace")}</span>
        <Switch checked={a.locked === true} title={t("annot.lockHint")} testid="annot-lock" onchange={(v) => change({ locked: v ? true : undefined })}>{t("annot.lock")}</Switch>
      </div>
      {#if onScale}
        <div class="annot-actions">
          <button class="btn btn--sm" type="button" title={t("annot.scaleRefHint")} data-testid="annot-scale" onclick={() => onScale?.(a.id)}>
            <Icon name="fit" />{t("annot.scaleRef")}
          </button>
        </div>
      {/if}
    {:else if a.kind === "graph"}
      <div class="field-row">
        <span class="label">{t("annot.sensors")}</span>
        <div class="annot-sensors">
          {#each sensors as s}
            <label class="annot-check">
              <input
                type="checkbox"
                data-testid={`annot-sensor-${s.id}`}
                checked={!a.sensors || a.sensors.includes(s.id)}
                onchange={(e) => {
                  const on = (e.currentTarget as HTMLInputElement).checked;
                  const cur = a.sensors ?? sensors.map((x) => x.id);
                  const next = on ? [...cur, s.id] : cur.filter((x) => x !== s.id);
                  change({ sensors: next.length === sensors.length ? undefined : next } as AnnotationChanges);
                }}
              />{s.name}
            </label>
          {/each}
        </div>
      </div>
      <p class="help">{t("annot.graphHint")}</p>
    {/if}
  </div>
</div>
<div class="section">
  <button class="section-head" type="button" aria-expanded="true">
    <Icon name="chevDown" extra="chev" />{t("inspector.geometry")}<span class="trail">mm</span>
  </button>
  <div class="section-body">
    {#if a.kind === "label"}
      <div class="field-row">
        <span class="label">{t("annot.offset")}</span>
        <div class="ed-pair">
          <UnitInput value={a.dx ?? 0} kind="length" {locale} prefix="X" label="dX" testid="annot-dx" onCommit={(v) => change({ dx: v })} onScrub={(v) => change({ dx: v }, true)} />
          <UnitInput value={a.dy ?? 0} kind="length" {locale} prefix="Y" label="dY" testid="annot-dy" onCommit={(v) => change({ dy: v })} onScrub={(v) => change({ dy: v }, true)} />
        </div>
      </div>
    {:else}
      <div class="field-row">
        <span class="label">{t("inspector.position")}</span>
        <div class="ed-pair">
          <UnitInput value={a.x} kind="length" {locale} prefix="X" label="X" testid="annot-x" onCommit={(v) => change({ x: v })} onScrub={(v) => change({ x: v }, true)} />
          <UnitInput value={a.y} kind="length" {locale} prefix="Y" label="Y" testid="annot-y" onCommit={(v) => change({ y: v })} onScrub={(v) => change({ y: v }, true)} />
        </div>
      </div>
      {#if a.kind === "image" || a.kind === "graph"}
        <div class="field-row">
          <span class="label">{t("inspector.size")}</span>
          <div class="ed-pair">
            <UnitInput value={a.width} kind="length" {locale} prefix={t("inspector.prefixW")} label={t("inspector.width")} min={1e-6} testid="annot-w" onCommit={(v) => change({ width: v })} onScrub={(v) => change({ width: v }, true)} />
            <UnitInput value={a.height} kind="length" {locale} prefix={t("inspector.prefixH")} label={t("inspector.height")} min={1e-6} testid="annot-h" onCommit={(v) => change({ height: v })} onScrub={(v) => change({ height: v }, true)} />
          </div>
        </div>
      {/if}
    {/if}
  </div>
</div>
