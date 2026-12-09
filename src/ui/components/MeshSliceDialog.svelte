<script lang="ts">
// 3D-Modell schneiden (Task_47): Achse X/Y/Z wählen, Ebene per Regler oder Ziehen in der Seitenansicht
// verschieben, Schnittfläche live; „Weiter“ übergibt die Schnittkontur als ImportSource an den
// Übernahme-Dialog (Task_44). Gestaltung: docs/design.md „3D-Modell schneiden“, nur Tokens.
import type { Axis, Mesh } from "../../core/mesh/read";
import { silhouetteMask } from "../../core/mesh/silhouette";
import {
  AXIS_INDEX,
  planeAxes,
  type Slice,
  sliceMesh,
  sliceStats,
  sliceToSource,
} from "../../core/mesh/slice";
import type { ImportSource } from "../../core/scene/import/types";
import { formatInteger, formatNumber } from "../i18n/format";
import type { Locale, Translate } from "../i18n/translate";
import Icon from "./Icon.svelte";
import Select from "./Select.svelte";

let {
  t,
  locale,
  mesh,
  name,
  onNext,
  onClose,
}: {
  t: Translate;
  locale: Locale;
  mesh: Mesh;
  name: string;
  onNext: (source: ImportSource) => void;
  onClose: () => void;
} = $props();

const UNITS = { mm: 0.001, cm: 0.01, m: 1, in: 0.0254 } as const;
type Unit = keyof typeof UNITS;
const unitOptions = (Object.keys(UNITS) as Unit[]).map((u) => ({ value: u, label: u }));

// svelte-ignore state_referenced_locally
const b = mesh.bounds;
/** Koordinate i der Hülle */
const lo3 = (i: number) => b.min[i] as number;
const hi3 = (i: number) => b.max[i] as number;
const mid = (a: Axis) => (lo3(AXIS_INDEX[a]) + hi3(AXIS_INDEX[a])) / 2;
// Standard: Y-Schnitt (Seitenansicht bei „Z oben“), Ebene mittig
let axis = $state<Axis>("y");
let pos = $state(mid("y"));
let unit = $state<Unit>("mm");
// svelte-ignore state_referenced_locally
let slice = $state.raw<Slice>(sliceMesh(mesh, "y", mid("y")));
const stats = $derived(sliceStats(slice));
const lo = $derived(lo3(AXIS_INDEX[axis]));
const hi = $derived(hi3(AXIS_INDEX[axis]));
const step = $derived((hi - lo) / 1000 || 1);

function setAxis(a: Axis) {
  axis = a;
  pos = mid(a);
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
  const line = () => {
    ctx.beginPath();
    if (lineVertical) {
      const x = view.ox + view.s * pos;
      ctx.moveTo(x, 0);
      ctx.lineTo(x, c.clientHeight);
    } else {
      const y = view.oy - view.s * pos;
      ctx.moveTo(0, y);
      ctx.lineTo(c.clientWidth, y);
    }
    ctx.stroke();
  };
  ctx.strokeStyle = css.getPropertyValue("--overlay-halo").trim() || "black";
  ctx.lineWidth = 4;
  line();
  ctx.strokeStyle = css.getPropertyValue("--overlay-ink").trim() || "white";
  ctx.lineWidth = 2;
  line();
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
  const fresh = sliceMesh(mesh, axis, pos);
  const src = sliceToSource(fresh, UNITS[unit]);
  onNext({ ...src, outlines: src.outlines.map((o) => ({ ...o, name })) });
}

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
  <div class="dialog dialog--import dialog--mesh" role="dialog" aria-modal="true" aria-label={t("mesh.title")} data-testid="mesh-dialog">
    <div class="dialog-head">
      {t("mesh.title")}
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
              <button type="button" aria-pressed={axis === a} data-testid={`mesh-axis-${a}`} onclick={() => setAxis(a)}>{a.toUpperCase()}</button>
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
          <Select bind:value={unit} options={unitOptions} label={t("mesh.unit")} testid="mesh-unit" />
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
        <p class="help">{t("mesh.hint")}</p>
      </div>
    </div>
    <div class="dialog-foot">
      <button class="btn" type="button" onclick={onClose}>{t("xform.cancel")}</button>
      <button class="btn btn--primary" type="button" disabled={slice.loops.length === 0} data-testid="mesh-next" onclick={next}>
        {t("mesh.next")}
      </button>
    </div>
  </div>
</div>
