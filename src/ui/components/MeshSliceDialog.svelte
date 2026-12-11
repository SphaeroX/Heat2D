<script lang="ts">
// 3D-Modell schneiden (Task_47): Achse X/Y/Z wählen, Ebene per Regler oder Ziehen in der Seitenansicht
// verschieben, Schnittfläche live; „Weiter“ übergibt die Schnittkontur als ImportSource an den
// Übernahme-Dialog (Task_44). Task_53: Liste „Schnitte“ (Ebene hinzufügen, Serie, umbenennen/entfernen) → je
// Schnitt eine Variante mit gemeinsamer Einpassung; Modus „Schnitt neu legen“ (Achse fest, nur Lage).
// Gestaltung: docs/design.md „3D-Modell schneiden“ und „Schnittserie“, nur Tokens.
import type { Axis, Mesh } from "../../core/mesh/read";
import { evenPositions, type SeriesEdges, type SeriesItem, sliceSeries } from "../../core/mesh/series";
import { silhouetteMask } from "../../core/mesh/silhouette";
import {
  AXIS_INDEX,
  planeAxes,
  type Slice,
  sliceMesh,
  sliceStats,
  sliceToSource,
} from "../../core/mesh/slice";
import { sliceCaseName } from "../../core/project/mesh-slices";
import { MODEL_EMBED_MAX_BYTES, modelBytes } from "../../core/project/models";
import type { ImportSource } from "../../core/scene/import/types";
import { formatInteger, formatNumber } from "../i18n/format";
import type { Locale, Translate } from "../i18n/translate";
import Icon from "./Icon.svelte";
import NumberInput from "./NumberInput.svelte";
import Select from "./Select.svelte";
import Switch from "./Switch.svelte";

/** Ergebnis der Liste „Schnitte“ (Task_53): Schnitte mit gemeinsamem Bezugsrahmen je Achse */
export interface MeshSeries {
  items: SeriesItem[];
  /** Name je Eintrag von `items` */
  names: string[];
  /** Meter je Modelleinheit und ihr Kürzel */
  unit: number;
  unitLabel: string;
  /** Modell in die Projektdatei einbetten */
  embed: boolean;
  /** übersprungene leere Ebenen */
  empty: number;
}

let {
  t,
  locale,
  mesh,
  name,
  reslice = null,
  onNext,
  onReslice = undefined,
  onClose,
}: {
  t: Translate;
  locale: Locale;
  mesh: Mesh;
  name: string;
  /** „Schnitt neu legen“ (Task_53): Achse fest, Lage verschiebbar, keine Liste */
  reslice?: { axis: Axis; position: number; unit: number } | null;
  /** `series` null: einzelner Schnitt wie bisher (Task_47) */
  onNext: (
    source: ImportSource,
    series: MeshSeries | null,
    single?: { axis: Axis; position: number; unit: number; unitLabel: string; embed: boolean },
  ) => void;
  onReslice?: ((position: number) => void) | undefined;
  onClose: () => void;
} = $props();

const UNITS = { mm: 0.001, cm: 0.01, m: 1, in: 0.0254 } as const;
type Unit = keyof typeof UNITS;
/** Kürzel zu Meter je Einheit (Standard mm) */
const unitOf = (m: number): Unit => (Object.keys(UNITS) as Unit[]).find((u) => UNITS[u] === m) ?? "mm";
const unitOptions = (Object.keys(UNITS) as Unit[]).map((u) => ({ value: u, label: u }));

// svelte-ignore state_referenced_locally
const b = mesh.bounds;
/** Koordinate i der Hülle */
const lo3 = (i: number) => b.min[i] as number;
const hi3 = (i: number) => b.max[i] as number;
const mid = (a: Axis) => (lo3(AXIS_INDEX[a]) + hi3(AXIS_INDEX[a])) / 2;
// Standard: Y-Schnitt (Seitenansicht bei „Z oben“), Ebene mittig; „Schnitt neu legen“: Ebene der Variante
// svelte-ignore state_referenced_locally
const init = reslice;
let axis = $state<Axis>(init?.axis ?? "y");
let pos = $state(init?.position ?? mid("y"));
let unit = $state<Unit>(init ? unitOf(init.unit) : "mm");
// svelte-ignore state_referenced_locally
let slice = $state.raw<Slice>(sliceMesh(mesh, axis, pos));
const stats = $derived(sliceStats(slice));
const lo = $derived(lo3(AXIS_INDEX[axis]));
const hi = $derived(hi3(AXIS_INDEX[axis]));
const step = $derived((hi - lo) / 1000 || 1);

function setAxis(a: Axis) {
  axis = a;
  pos = mid(a);
  seriesFrom = lo3(AXIS_INDEX[a]);
  seriesTo = hi3(AXIS_INDEX[a]);
  current = null;
}

// Liste „Schnitte“ (Task_53): Name null = automatisch aus Achse und Lage in der Modelleinheit
interface Plane {
  axis: Axis;
  position: number;
  name: string | null;
}
let planes = $state<Plane[]>([]);
let current = $state<number | null>(null);
let seriesCount = $state(3);
// svelte-ignore state_referenced_locally
let seriesFrom = $state(lo3(AXIS_INDEX[axis]));
// svelte-ignore state_referenced_locally
let seriesTo = $state(hi3(AXIS_INDEX[axis]));
let seriesEdges = $state<SeriesEdges>("exclude");
// svelte-ignore state_referenced_locally
const bytes = modelBytes(mesh);
const tooBig = bytes > MODEL_EMBED_MAX_BYTES;
let embed = $state(!tooBig);
const kib = (b: number) => `${formatInteger(Math.ceil(b / 1024), locale)} KiB`;
const planeName = (p: Plane) => p.name ?? sliceCaseName(p.axis, p.position, unit, locale);
/** leere Ebenen der Liste (Schnitt außerhalb des Modells) */
const emptyPlanes = $derived(
  new Set(planes.flatMap((p, i) => (sliceMesh(mesh, p.axis, p.position).loops.length === 0 ? [i] : []))),
);
const edgeOptions = $derived([
  { value: "exclude" as const, label: t("mesh.edges.exclude") },
  { value: "include" as const, label: t("mesh.edges.include") },
  { value: "centered" as const, label: t("mesh.edges.centered") },
]);
/** Lage auf die angezeigten Nachkommastellen runden (Namen „Y = 40 mm“ statt „Y = 39,987 mm“) */
const rounded = (x: number) => Number(x.toFixed(digits));
function addPlane() {
  planes = [...planes, { axis, position: rounded(pos), name: null }];
  current = planes.length - 1;
}
function addSeries() {
  const ps = evenPositions(seriesFrom, seriesTo, seriesCount, seriesEdges);
  planes = [...planes, ...ps.map((position) => ({ axis, position, name: null }))];
  current = null;
}
function removePlane(i: number) {
  planes = planes.filter((_, k) => k !== i);
  current = null;
}
function showPlane(i: number) {
  const p = planes[i];
  if (!p) return;
  axis = p.axis;
  pos = p.position;
  current = i;
}
function renamePlane(i: number, text: string) {
  const v = text.trim();
  planes = planes.map((p, k) => (k === i ? { ...p, name: v === "" ? null : v } : p));
}

// Schnitt höchstens einmal je Bild neu rechnen
$effect(() => {
  const a = axis;
  const p = pos;
  const id = requestAnimationFrame(() => {
    slice = sliceMesh(mesh, a, p);
  });
  return () => cancelAnimationFrame(id);
});

/** Seitenansicht: waagerecht die Schnittachse (bei Z: x), senkrecht z (bei Z: z, Linie waagerecht). */
const side = $derived<[number, number]>(axis === "z" ? [0, 2] : [AXIS_INDEX[axis], 2]);
const lineVertical = $derived(axis !== "z");

let sideCanvas = $state<HTMLCanvasElement | null>(null);
let mainCanvas = $state<HTMLCanvasElement | null>(null);
let size = $state(0); // Zähler für ResizeObserver

$effect(() => {
  const els = [sideCanvas, mainCanvas].filter((c): c is HTMLCanvasElement => !!c);
  const ro = new ResizeObserver(() => size++);
  for (const c of els) ro.observe(c);
  return () => ro.disconnect();
});

interface View {
  s: number;
  ox: number;
  oy: number;
}
/** Abbildung Modell (h, v) → Canvas-Pixel (CSS), Rand 12 px, v nach oben. */
function fitView(c: HTMLCanvasElement, h: number, v: number): View {
  const w = c.clientWidth;
  const H = c.clientHeight;
  const hw = hi3(h) - lo3(h) || 1;
  const vw = hi3(v) - lo3(v) || 1;
  const s = Math.min((w - 24) / hw, (H - 24) / vw);
  return { s, ox: (w - s * hw) / 2 - s * lo3(h), oy: (H + s * vw) / 2 + s * lo3(v) };
}

function prepare(c: HTMLCanvasElement): CanvasRenderingContext2D | null {
  const dpr = window.devicePixelRatio || 1;
  c.width = Math.max(1, Math.round(c.clientWidth * dpr));
  c.height = Math.max(1, Math.round(c.clientHeight * dpr));
  const ctx = c.getContext("2d");
  ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx?.clearRect(0, 0, c.clientWidth, c.clientHeight);
  return ctx;
}

/**
 * Silhouette (Projektion aller Dreiecke) als Bild in Gerätepixeln: Pixelmaske aus dem Kern, eingefärbt,
 * je Ansicht, Canvasgröße und Farbe zwischengespeichert. Ein Canvas-Pfad mit einem Teilpfad je Dreieck
 * brauchte in Chrome bei ~70 000 Dreiecken über 20 s je Bild; so kostet ein Bild nur noch drawImage.
 */
const silCache = new Map<string, HTMLCanvasElement>();
function silhouette(ctx: CanvasRenderingContext2D, c: HTMLCanvasElement, view: View, h: number, v: number) {
  const W = c.width;
  const H = c.height;
  const color = String(ctx.fillStyle);
  const key = `${h},${v},${W},${H},${color}`;
  let img = silCache.get(key);
  if (!img) {
    const k = W / Math.max(1, c.clientWidth);
    const mask = silhouetteMask(mesh, h, v, { s: view.s * k, ox: view.ox * k, oy: view.oy * k }, W, H);
    img = document.createElement("canvas");
    img.width = W;
    img.height = H;
    const g = img.getContext("2d");
    if (!g) return;
    const data = g.createImageData(W, H);
    for (let i = 0; i < mask.length; i++) if (mask[i]) data.data[4 * i + 3] = 255;
    g.putImageData(data, 0, 0);
    g.globalCompositeOperation = "source-in";
    g.fillStyle = color;
    g.fillRect(0, 0, W, H);
    if (silCache.size >= 8) silCache.clear();
    silCache.set(key, img);
  }
  ctx.drawImage(img, 0, 0, c.clientWidth, c.clientHeight);
}

$effect(() => {
  void size;
  const c = sideCanvas;
  if (!c) return;
  const ctx = prepare(c);
  if (!ctx) return;
  const css = getComputedStyle(c);
  const [h, v] = side;
  const view = fitView(c, h, v);
  ctx.fillStyle = css.getPropertyValue("--text-disabled").trim() || "gray";
  silhouette(ctx, c, view, h, v);
  // Schnittlinie mit Halo
  const line = (at: number) => {
    ctx.beginPath();
    if (lineVertical) {
      const x = view.ox + view.s * at;
      ctx.moveTo(x, 0);
      ctx.lineTo(x, c.clientHeight);
    } else {
      const y = view.oy - view.s * at;
      ctx.moveTo(0, y);
      ctx.lineTo(c.clientWidth, y);
    }
    ctx.stroke();
  };
  // Ebenen der Liste (Task_53) fein, die aktuelle kräftig
  const halo = css.getPropertyValue("--overlay-halo").trim() || "black";
  const ink = css.getPropertyValue("--overlay-ink").trim() || "white";
  for (const p of planes) {
    if (p.axis !== axis) continue;
    ctx.globalAlpha = 0.7;
    ctx.strokeStyle = halo;
    ctx.lineWidth = 3;
    line(p.position);
    ctx.strokeStyle = ink;
    ctx.lineWidth = 1;
    line(p.position);
    ctx.globalAlpha = 1;
  }
  ctx.strokeStyle = halo;
  ctx.lineWidth = 4;
  line(pos);
  ctx.strokeStyle = ink;
  ctx.lineWidth = 2;
  line(pos);
});

$effect(() => {
  void size;
  const c = mainCanvas;
  const s = slice;
  if (!c) return;
  const ctx = prepare(c);
  if (!ctx) return;
  const css = getComputedStyle(c);
  const [u, v] = planeAxes(axis);
  const view = fitView(c, u, v);
  ctx.globalAlpha = 0.35;
  ctx.fillStyle = css.getPropertyValue("--text-disabled").trim() || "gray";
  silhouette(ctx, c, view, u, v);
  ctx.globalAlpha = 1;
  ctx.beginPath();
  for (const l of s.loops) {
    for (let i = 0; i < l.length; i += 2) {
      const x = view.ox + view.s * (l[i] as number);
      const y = view.oy - view.s * (l[i + 1] as number);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  }
  ctx.fillStyle = css.getPropertyValue("--overlay-ink").trim() || "white";
  ctx.fill("evenodd");
  ctx.strokeStyle = css.getPropertyValue("--overlay-halo").trim() || "black";
  ctx.lineWidth = 1.5;
  ctx.stroke();
});

let dragging = false;
function dragTo(e: PointerEvent) {
  const c = sideCanvas;
  if (!c) return;
  const r = c.getBoundingClientRect();
  const [h, v] = side;
  const view = fitView(c, h, v);
  const m = lineVertical ? (e.clientX - r.left - view.ox) / view.s : (view.oy - (e.clientY - r.top)) / view.s;
  pos = Math.min(hi, Math.max(lo, m));
}
function onDown(e: PointerEvent) {
  dragging = true;
  (e.currentTarget as HTMLCanvasElement).setPointerCapture(e.pointerId);
  dragTo(e);
}
function onMove(e: PointerEvent) {
  if (dragging) dragTo(e);
}
function onUp() {
  dragging = false;
}

function next() {
  if (reslice) {
    onReslice?.(pos);
    return;
  }
  if (planes.length === 0) {
    const fresh = sliceMesh(mesh, axis, pos);
    const src = sliceToSource(fresh, UNITS[unit]);
    onNext({ ...src, outlines: src.outlines.map((o) => ({ ...o, name })) }, null, {
      axis,
      position: rounded(pos),
      unit: UNITS[unit],
      unitLabel: unit,
      embed: embed && !tooBig,
    });
    return;
  }
  const r = sliceSeries(mesh, planes, { unit: UNITS[unit] });
  const first = r.items[0];
  if (!first) return;
  const named = (s: ImportSource): ImportSource => ({
    ...s,
    outlines: s.outlines.map((o) => ({ ...o, name })),
  });
  const items = r.items.map((it) => ({ ...it, source: named(it.source) }));
  onNext(items[0]?.source as ImportSource, {
    items,
    names: r.items.map((it) => planeName(planes[it.index] as Plane)),
    unit: UNITS[unit],
    unitLabel: unit,
    embed: embed && !tooBig,
    empty: r.empty.length,
  });
}
const nextDisabled = $derived(
  planes.length > 0 && !reslice ? emptyPlanes.size === planes.length : slice.loops.length === 0,
);

function onKey(e: KeyboardEvent) {
  if (e.key === "Escape") {
    e.preventDefault();
    onClose();
  }
}
const dims = $derived(
  [0, 1, 2].map((a) => formatNumber(hi3(a) - lo3(a), locale, 1)) as [string, string, string],
);
const digits = $derived(Math.max(0, Math.min(4, 2 - Math.floor(Math.log10(hi - lo || 1)))));
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="ed-scrim" onkeydown={onKey} onpointerdown={(e) => e.target === e.currentTarget && onClose()}>
  <div class="dialog dialog--import dialog--mesh" role="dialog" aria-modal="true" aria-label={reslice ? t("mesh.resliceTitle") : t("mesh.title")} data-testid="mesh-dialog">
    <div class="dialog-head">
      {reslice ? t("mesh.resliceTitle") : t("mesh.title")}
      <button class="icon-btn" type="button" aria-label={t("console.close")} data-testid="mesh-close" onclick={onClose}>
        <Icon name="close" />
      </button>
    </div>
    <div class="dialog-body">
      <div class="ed-mesh-work">
        <div class="ed-mesh-pane">
          <span class="label">{t("mesh.side")}</span>
          <canvas
            bind:this={sideCanvas}
            class="ed-mesh-canvas ed-mesh-side"
            class:is-vertical={lineVertical}
            data-testid="mesh-side"
            aria-label={t("mesh.side")}
            onpointerdown={onDown}
            onpointermove={onMove}
            onpointerup={onUp}
            onpointercancel={onUp}
          ></canvas>
        </div>
        <div class="ed-mesh-pane">
          <span class="label">{t("mesh.section")}</span>
          <canvas bind:this={mainCanvas} class="ed-mesh-canvas" data-testid="mesh-section" aria-label={t("mesh.section")}></canvas>
        </div>
      </div>
      <div class="ed-import-settings">
        <span class="ed-import-source" title={name}>{name}</span>
        <p class="help" data-testid="mesh-info">
          {t("mesh.info", {
            tris: formatInteger(mesh.indices.length / 3, locale),
            w: dims[0],
            d: dims[1],
            h: dims[2],
            unit,
          })}
        </p>
        <div class="field-row">
          <span class="label">{t("mesh.axis")}</span>
          <div class="segmented" role="group" aria-label={t("mesh.axis")} data-testid="mesh-axis">
            {#each ["x", "y", "z"] as const as a (a)}
              <button type="button" aria-pressed={axis === a} disabled={!!reslice && a !== axis} data-testid={`mesh-axis-${a}`} onclick={() => setAxis(a)}>{a.toUpperCase()}</button>
            {/each}
          </div>
        </div>
        <div class="field-row">
          <span class="label">{t("mesh.position")}</span>
          <div class="ed-trace-slider">
            <input
              class="ed-trace-range"
              type="range"
              min={lo}
              max={hi}
              {step}
              value={pos}
              aria-label={t("mesh.position")}
              data-testid="mesh-position"
              oninput={(e) => (pos = Number((e.currentTarget as HTMLInputElement).value))}
            />
            <span class="ed-trace-value" data-testid="mesh-position-value">{axis} = {formatNumber(pos, locale, digits)} {unit}</span>
          </div>
        </div>
        <div class="field-row">
          <span class="label">{t("mesh.unit")}</span>
          <Select bind:value={unit} options={unitOptions} label={t("mesh.unit")} testid="mesh-unit" disabled={!!reslice} />
        </div>
        <div class="ed-import-stats" data-testid="mesh-stats">
          <span>{t("import.stats.parts", { n: formatInteger(stats.parts, locale) })}</span>
          <span>{t("import.stats.holes", { n: formatInteger(stats.holes, locale) })}</span>
          <span>{t("import.stats.nodes", { n: formatInteger(stats.nodes, locale) })}</span>
        </div>
        {#if slice.loops.length === 0}
          <p class="help ed-import-warn" role="alert" data-testid="mesh-empty">{t("mesh.empty")}</p>
        {/if}
        {#if slice.open > 0}
          <p class="help ed-import-warn" role="alert" data-testid="mesh-open">{t("mesh.open", { n: formatInteger(slice.open, locale) })}</p>
        {/if}
        {#if reslice}
          <p class="help">{t("mesh.resliceHint")}</p>
        {:else}
          <p class="help">{t("mesh.hint")}</p>
          <section class="ed-mesh-slices" aria-label={t("mesh.slices")} data-testid="mesh-slices">
            <div class="ed-mesh-slices-head">
              <span>{t("mesh.slices")} · {formatInteger(planes.length, locale)}</span>
              <button class="btn btn--sm" type="button" disabled={slice.loops.length === 0} data-testid="mesh-add" onclick={addPlane}>
                <Icon name="plus" />{t("mesh.addPlane")}
              </button>
            </div>
            <div class="ed-mesh-series">
              <label>{t("mesh.seriesCount")}<NumberInput value={seriesCount} {locale} digits={0} min={1} max={50} label={t("mesh.seriesCount")} testid="mesh-series-count" onCommit={(v) => (seriesCount = Math.round(v))} /></label>
              <label>{t("mesh.seriesFrom")}<NumberInput value={seriesFrom} {locale} unit={unit} digits={digits} label={t("mesh.seriesFrom")} testid="mesh-series-from" onCommit={(v) => (seriesFrom = v)} /></label>
              <label>{t("mesh.seriesTo")}<NumberInput value={seriesTo} {locale} unit={unit} digits={digits} label={t("mesh.seriesTo")} testid="mesh-series-to" onCommit={(v) => (seriesTo = v)} /></label>
            </div>
            <div class="ed-mesh-series-actions">
              <Select bind:value={seriesEdges} options={edgeOptions} label={t("mesh.seriesEdges")} testid="mesh-series-edges" />
              <button class="btn btn--sm" type="button" data-testid="mesh-series-create" onclick={addSeries}>{t("mesh.seriesCreate")}</button>
            </div>
            {#if planes.length === 0}
              <p class="help" data-testid="mesh-slices-empty">{t("mesh.slicesEmpty")}</p>
            {:else}
              <ul class="ed-mesh-planes" data-testid="mesh-planes">
                {#each planes as p, i (i)}
                  <li class="ed-mesh-plane" class:is-current={current === i} class:is-empty={emptyPlanes.has(i)} data-testid="mesh-plane">
                    <span class="input-wrap"><input
                      class="input"
                      type="text"
                      aria-label={t("mesh.planeName")}
                      data-testid="mesh-plane-name"
                      value={planeName(p)}
                      onchange={(e) => renamePlane(i, (e.currentTarget as HTMLInputElement).value)}
                    /></span>
                    <button class="ed-mesh-plane-pos" type="button" title={t("mesh.planeShow")} onclick={() => showPlane(i)}>
                      {p.axis} = {formatNumber(p.position, locale, digits)}{emptyPlanes.has(i) ? ` · ${t("mesh.planeEmpty")}` : ""}
                    </button>
                    <button class="icon-btn" type="button" aria-label={t("mesh.planeRemove")} title={t("mesh.planeRemove")} data-testid="mesh-plane-remove" onclick={() => removePlane(i)}>
                      <Icon name="close" />
                    </button>
                  </li>
                {/each}
              </ul>
              <p class="help">{t("mesh.slicesHint")}</p>
              {#if emptyPlanes.size > 0}
                <p class="help ed-import-warn" role="alert" data-testid="mesh-planes-empty">{t("mesh.emptySkipped", { n: formatInteger(emptyPlanes.size, locale) })}</p>
              {/if}
            {/if}
            <Switch checked={embed && !tooBig} disabled={tooBig} testid="mesh-embed" onchange={(v) => (embed = v)}>{t("mesh.embed")}</Switch>
            <p class="help" data-testid="mesh-embed-help">
              {tooBig
                ? t("mesh.embedTooBig", { size: kib(bytes), max: kib(MODEL_EMBED_MAX_BYTES) })
                : t("mesh.embedHelp", { size: kib(bytes) })}
            </p>
          </section>
        {/if}
      </div>
    </div>
    <div class="dialog-foot">
      <button class="btn" type="button" onclick={onClose}>{t("xform.cancel")}</button>
      {#if reslice}
        <button class="btn btn--primary" type="button" disabled={slice.loops.length === 0} data-testid="mesh-reslice-apply" onclick={next}>
          {t("mesh.resliceApply")}
        </button>
      {:else}
        <button class="btn btn--primary" type="button" disabled={nextDisabled} data-testid="mesh-next" onclick={next}>
          {planes.length > 0 ? t("mesh.nextN", { n: formatInteger(planes.length - emptyPlanes.size, locale) }) : t("mesh.next")}
        </button>
      {/if}
    </div>
  </div>
</div>
