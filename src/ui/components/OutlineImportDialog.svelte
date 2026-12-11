<script lang="ts">
// Umrisse als Körper importieren (Task_44): quellenneutraler Dialog über der Übernahme-Pipeline
// (src/core/scene/import/outlines.ts). Bekommt eine ImportSource (SVG oder Konturerkennung, Task_45) und
// liefert beim Übernehmen den fertigen Plan; die Vorschau rechnet denselben Plan entprellt neu.
// Gestaltung: docs/design.md „Umrisse als Körper importieren“, nur Tokens.
import {
  type GroupOptions,
  ImportError,
  type ImportOptions,
  type ImportPlan,
  type ImportSource,
  planImport,
} from "../../core/scene/import/outlines";
import { segmentsOf } from "../../core/scene/path";
import type { SceneDocument } from "../../core/scene/types";
import type { MessageKey } from "../i18n/de";
import { formatInteger, formatNumber } from "../i18n/format";
import type { Locale, Translate } from "../i18n/translate";
import Icon from "./Icon.svelte";
import Select from "./Select.svelte";
import Switch from "./Switch.svelte";
import UnitInput from "./UnitInput.svelte";

let {
  t,
  locale,
  doc,
  source,
  sourceName,
  initial = {},
  series = 0,
  targets = false,
  onApply,
  onClose,
}: {
  t: Translate;
  locale: Locale;
  doc: SceneDocument;
  source: ImportSource;
  sourceName: string;
  /** Vorgaben (z. B. Lage und Größe eines SVG-Bilds bei „In Körper umwandeln“) */
  initial?: Partial<ImportOptions>;
  /** Task_53: Anzahl der Schnitte einer Serie (> 0: Hinweis „n Schnitte → n Varianten“, Vorschau zeigt den ersten) */
  series?: number;
  /** Task_53: Ziel wählbar (aktive oder neue Variante), z. B. ein einzelner Modellschnitt */
  targets?: boolean;
  /** `options`: Einstellungen des Dialogs (für weitere Schnitte einer Serie), `target`: gewähltes Ziel */
  onApply: (plan: ImportPlan, options: Partial<ImportOptions>, target: "active" | "case") => void;
  onClose: () => void;
} = $props();

type Mode = "fit" | "trueSize" | "reference";
// svelte-ignore state_referenced_locally
const init = initial;
let mode = $state<Mode>(
  init.placement?.mode === "reference"
    ? "reference"
    : init.placement?.mode === "trueSize"
      ? "trueSize"
      : "fit",
);
// svelte-ignore state_referenced_locally
let matrix = $state(init.placement?.mode === "matrix" ? init.placement : null);
let refAxis = $state<"width" | "height">("width");
let refLength = $state(1);
// svelte-ignore state_referenced_locally
let anchor = $state<ImportOptions["anchor"]>(init.anchor ?? "center");
let strokeMode = $state<ImportOptions["strokeMode"]>("fill");
let openWalls = $state(false);
let merge = $state(init.merge ?? true);
let simplify = $state<number | null>(null);
let groups = $state<Record<string, GroupOptions>>({});
let target = $state<"active" | "case">("active");

const cell = $derived(Math.min(doc.domain.width / doc.grid.nx, doc.domain.height / doc.grid.ny));
const options = $derived<Partial<ImportOptions>>({
  placement:
    matrix ??
    (mode === "fit"
      ? { mode: "fit", margin: 0.1 }
      : mode === "trueSize"
        ? { mode: "trueSize" }
        : { mode: "reference", axis: refAxis, length: refLength }),
  anchor,
  strokeMode,
  openStrokes: openWalls ? "wall" : "skip",
  merge,
  simplify,
  groups: $state.snapshot(groups),
});

// Plan entprellt neu rechnen (große Dateien), Fehler als Meldung
let plan = $state.raw<ImportPlan | null>(null);
let error = $state<string | null>(null);
$effect(() => {
  const o = options;
  const timer = setTimeout(() => {
    try {
      plan = planImport(doc, source, o);
      error = null;
    } catch (e) {
      if (!(e instanceof ImportError)) throw e;
      plan = null;
      error = e.message;
    }
  }, 120);
  return () => clearTimeout(timer);
});

const materialOptions = $derived(
  Object.entries(doc.materials).map(([k, m]) => ({ value: k, label: m.name ?? k })),
);
const roleOptions = $derived([
  { value: "none", label: t("import.role.none") },
  { value: "fixed", label: t("import.role.fixed") },
]);
const strokeOptions = $derived([
  { value: "fill" as const, label: t("import.stroke.fill") },
  { value: "wall" as const, label: t("import.stroke.wall") },
  { value: "skip" as const, label: t("import.stroke.skip") },
]);

function setGroup(key: string, patch: Partial<GroupOptions>) {
  groups = { ...groups, [key]: { ...groups[key], ...patch } };
}
const T_DEFAULT = 293.15;
function setRole(key: string, kind: string) {
  const T = groups[key]?.initialTemperature ?? T_DEFAULT;
  setGroup(key, { role: kind === "fixed" ? { kind: "fixed", temperature: T } : { kind: "none" } });
}
function setTemperature(key: string, T: number) {
  const fixed = groups[key]?.role?.kind === "fixed";
  setGroup(key, { initialTemperature: T, ...(fixed ? { role: { kind: "fixed", temperature: T } } : {}) });
}

/** Gruppenfarbe: Füllfarbe der Datei, sonst eine feste Folge aus den Tokens */
const SWATCHES = ["var(--accent)", "var(--warn)", "var(--text-secondary)", "var(--text-muted)"];
function swatch(key: string, i: number): string {
  return /^#[0-9a-f]{6}$/i.test(key) ? key : (SWATCHES[i % SWATCHES.length] as string);
}

const WARN_KEY: Record<string, MessageKey> = {
  ignored: "import.warn.ignored",
  outside: "import.warn.outside",
  thin: "import.warn.thin",
  tooSmall: "import.warn.tooSmall",
  split: "import.warn.split",
  simplified: "import.warn.simplified",
  openStroke: "import.warn.openStroke",
  strokeSkipped: "import.warn.strokeSkipped",
  strokeApprox: "import.warn.strokeApprox",
  lines: "import.warn.lines",
  invalid: "import.warn.invalid",
};

// Vorschau: Gebiet, vorhandene Formen blass, geplante Formen in Gruppenfarbe
let canvas = $state<HTMLCanvasElement | null>(null);
$effect(() => {
  const c = canvas;
  const p = plan;
  if (!c) return;
  const ctx = c.getContext("2d");
  if (!ctx) return;
  const css = getComputedStyle(c);
  const W = c.clientWidth || 480;
  const H = c.clientHeight || 360;
  const dpr = window.devicePixelRatio || 1;
  c.width = Math.round(W * dpr);
  c.height = Math.round(H * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);
  const { width: dw, height: dh } = doc.domain;
  const s = Math.min((W - 16) / dw, (H - 16) / dh);
  const ox = (W - s * dw) / 2;
  const oy = (H + s * dh) / 2;
  const X = (x: number) => ox + s * x;
  const Y = (y: number) => oy - s * y;
  ctx.strokeStyle = css.getPropertyValue("--border-control") || "gray";
  ctx.lineWidth = 1;
  ctx.strokeRect(X(0), Y(dh), s * dw, s * dh);
  const keys = p?.groups.map((g) => g.key) ?? [];
  for (const shape of p?.shapes ?? []) {
    const g = shape.geometry;
    ctx.beginPath();
    for (const contour of g.contours) {
      const segs = segmentsOf(contour);
      const first = segs[0];
      if (!first) continue;
      ctx.moveTo(X(first[0] + shape.transform.x), Y(first[1] + shape.transform.y));
      for (const k of segs)
        ctx.bezierCurveTo(
          X(k[2] + shape.transform.x),
          Y(k[3] + shape.transform.y),
          X(k[4] + shape.transform.x),
          Y(k[5] + shape.transform.y),
          X(k[6] + shape.transform.x),
          Y(k[7] + shape.transform.y),
        );
      ctx.closePath();
    }
    const color = swatch(shape.group, keys.indexOf(shape.group));
    ctx.fillStyle = color.startsWith("var(") ? css.getPropertyValue(color.slice(4, -1)) : color;
    ctx.globalAlpha = 0.75;
    ctx.fill("evenodd");
    ctx.globalAlpha = 1;
    ctx.strokeStyle = css.getPropertyValue("--text-primary") || "black";
    ctx.stroke();
  }
});

function onKey(e: KeyboardEvent) {
  if (e.key === "Escape") {
    e.preventDefault();
    onClose();
  }
}
const fmtLen = (m: number) => `${formatNumber(m * 1000, locale, m < 0.01 ? 2 : 1)} mm`;
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="ed-scrim" onkeydown={onKey} onpointerdown={(e) => e.target === e.currentTarget && onClose()}>
  <div class="dialog dialog--import" role="dialog" aria-modal="true" aria-label={t("import.title")} data-testid="import-dialog">
    <div class="dialog-head">
      {t("import.title")}
      <button class="icon-btn" type="button" aria-label={t("console.close")} data-testid="import-close" onclick={onClose}>
        <Icon name="close" />
      </button>
    </div>
    <div class="dialog-body">
      <div class="ed-import-preview">
        <canvas bind:this={canvas} data-testid="import-preview" aria-label={t("import.preview")}></canvas>
        <span class="ed-import-source" title={sourceName}>{sourceName}</span>
        {#if plan}
          <div class="ed-import-stats" data-testid="import-stats">
            <span>{t("import.stats.shapes", { n: formatInteger(plan.stats.shapes, locale) })}</span>
            <span>{t("import.stats.parts", { n: formatInteger(plan.stats.parts, locale) })}</span>
            <span>{t("import.stats.holes", { n: formatInteger(plan.stats.holes, locale) })}</span>
            <span>{t("import.stats.nodes", { n: formatInteger(plan.stats.nodes, locale) })}</span>
            <span>{t("import.stats.size", { w: fmtLen(plan.bounds.x1 - plan.bounds.x0), h: fmtLen(plan.bounds.y1 - plan.bounds.y0) })}</span>
          </div>
        {/if}
        {#if error}
          <p class="help" role="alert" data-testid="import-error">{error}</p>
        {:else if plan && plan.warnings.length > 0}
          <ul class="ed-import-warn" data-testid="import-warnings">
            {#each plan.warnings as w (w.code + (w.detail ?? ""))}
              <li>{t(WARN_KEY[w.code] ?? "import.warn.invalid", { n: formatInteger(w.count, locale), what: w.detail ?? "" })}</li>
            {/each}
          </ul>
        {/if}
        {#if series > 0}
          <p class="help" data-testid="import-target-series">{t("import.targetSeries", { n: formatInteger(series, locale) })}</p>
        {:else if targets}
          <div class="field-row">
            <span class="label">{t("import.target")}</span>
            <div class="segmented" role="group" aria-label={t("import.target")}>
              <button type="button" aria-pressed={target === "active"} data-testid="import-target-active" onclick={() => (target = "active")}>{t("import.targetActive")}</button>
              <button type="button" aria-pressed={target === "case"} data-testid="import-target-case" onclick={() => (target = "case")}>{t("import.targetCase")}</button>
            </div>
          </div>
        {/if}
      </div>
      <div class="ed-import-settings">
        {#if !matrix}
          <div class="field-row">
            <span class="label">{t("import.scale")}</span>
            <div class="segmented" role="group" aria-label={t("import.scale")}>
              <button type="button" aria-pressed={mode === "fit"} data-testid="import-fit" onclick={() => (mode = "fit")}>{t("import.fit")}</button>
              <button
                type="button"
                aria-pressed={mode === "trueSize"}
                disabled={source.unit === null}
                title={source.unit === null ? t("import.noUnit") : undefined}
                data-testid="import-true-size"
                onclick={() => (mode = "trueSize")}
              >{t("import.trueSize")}</button>
              <button type="button" aria-pressed={mode === "reference"} data-testid="import-reference" onclick={() => (mode = "reference")}>{t("import.reference")}</button>
            </div>
          </div>
          {#if mode === "reference"}
            <div class="field-row">
              <div class="segmented" role="group" aria-label={t("import.refAxis")}>
                <button type="button" aria-pressed={refAxis === "width"} onclick={() => (refAxis = "width")}>{t("import.width")}</button>
                <button type="button" aria-pressed={refAxis === "height"} onclick={() => (refAxis = "height")}>{t("import.height")}</button>
              </div>
              <UnitInput value={refLength} kind="length" {locale} min={1e-6} label={t("import.refLength")} testid="import-ref-length" onCommit={(v) => (refLength = v)} />
            </div>
          {/if}
          <div class="field-row">
            <span class="label">{t("import.anchor")}</span>
            <div class="segmented" role="group" aria-label={t("import.anchor")}>
              <button type="button" aria-pressed={anchor === "center"} onclick={() => (anchor = "center")}>{t("import.anchorCenter")}</button>
              <button type="button" aria-pressed={anchor === "bottom"} data-testid="import-bottom" onclick={() => (anchor = "bottom")}>{t("import.anchorBottom")}</button>
            </div>
          </div>
        {:else}
          <div class="field-row">
            <span class="label">{t("import.scale")}</span>
            <button class="btn btn--sm" type="button" onclick={() => (matrix = null)}>{t("import.keepImage")}</button>
          </div>
        {/if}
        <div class="field-row">
          <span class="label">{t("import.strokes")}</span>
          <Select bind:value={strokeMode} options={strokeOptions} label={t("import.strokes")} testid="import-stroke" />
        </div>
        <Switch checked={openWalls} testid="import-open-walls" onchange={(v) => (openWalls = v)}>{t("import.openWalls")}</Switch>
        <Switch checked={merge} testid="import-merge" onchange={(v) => (merge = v)}>{t("import.merge")}</Switch>
        <div class="field-row">
          <span class="label" title={t("import.simplifyHelp")}>{t("import.simplify")}</span>
          <UnitInput value={simplify ?? cell / 2} kind="length" {locale} min={0} digits={2} label={t("import.simplify")} testid="import-simplify" onCommit={(v) => (simplify = v)} />
        </div>
        <ul class="ed-import-groups" data-testid="import-groups">
          {#each plan?.groups ?? [] as g, i (g.key)}
            <li class="ed-import-group" class:is-off={!g.include} data-testid="import-group">
              <span class="swatch" style:background={swatch(g.key, i)}></span>
              <span class="name" title={g.label}>{g.label} · {formatInteger(g.outlines, locale)}</span>
              <div class="controls">
                <Select
                  value={g.material}
                  options={materialOptions}
                  label={t("import.material")}
                  testid="import-group-material"
                  onchange={(v) => setGroup(g.key, { material: v })}
                />
                <Switch checked={g.include} title={t("import.include")} onchange={(v) => setGroup(g.key, { include: v })}>{t("import.include")}</Switch>
                <Select value={g.role.kind === "fixed" ? "fixed" : "none"} options={roleOptions} label={t("import.role")} onchange={(v) => setRole(g.key, v)} />
                <UnitInput
                  value={g.initialTemperature ?? (g.role.kind === "fixed" ? g.role.temperature : T_DEFAULT)}
                  kind="temperature"
                  {locale}
                  label={t("import.temperature")}
                  onCommit={(v) => setTemperature(g.key, v)}
                />
              </div>
            </li>
          {/each}
        </ul>
      </div>
    </div>
    <div class="dialog-foot">
      <button class="btn" type="button" onclick={onClose}>{t("xform.cancel")}</button>
      <button
        class="btn btn--primary"
        type="button"
        disabled={!plan || plan.shapes.length === 0}
        data-testid="import-apply"
        onclick={() => plan && onApply(plan, $state.snapshot(options) as Partial<ImportOptions>, target)}
      >
        {t("import.apply")}
      </button>
    </div>
  </div>
</div>
