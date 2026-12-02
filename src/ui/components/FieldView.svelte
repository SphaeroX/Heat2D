<script lang="ts">
// Simulationsfeld mit Zoom/Schwenken und Overlay (Isothermen/Wärmestrompfeile als GPU-Canvas in
// Bildschirmauflösung, darüber Konturen, Auswahl mit acht Griffen, Polygon-Entwurf, Maß-Chip, Sensoren
// mit Wert-Chip). Zeiger-Ereignisse gehen an den EditorController; Overlays sind
// achromatisch (docs/design.md), Kennfarbe nur als Quadrat im Sensor-Chip.
import { localToWorld } from "../../core/scene/geometry";
import { sceneSensors } from "../../core/scene/sensors";
import type { SceneDocument, Sensor, Shape } from "../../core/scene/types";
import type { EditorController, PointerInput } from "../editor/controller";
import { localBox } from "../editor/shape-ops";
import { screenToWorld, type View, worldToScreen } from "../editor/viewport";
import { formatNumber } from "../i18n/format";
import type { Locale, Translate } from "../i18n/translate";
import { seriesColor } from "../measure/graph";

let {
  t,
  locale,
  doc,
  selectedId,
  controller,
  view,
  canvas = $bindable(null),
  overlayCanvas = $bindable(null),
  onResize,
  onPointer = () => {},
  onDoubleTap = () => {},
  selectedSensor = null,
  sensorText = new Map(),
}: {
  t: Translate;
  locale: Locale;
  doc: SceneDocument;
  selectedId: string | null;
  controller: EditorController;
  view: View;
  canvas?: HTMLCanvasElement | null;
  /** Canvas für Isothermen und Wärmestrompfeile in Bildschirmauflösung (Task_10) */
  overlayCanvas?: HTMLCanvasElement | null;
  /** Größe des Viewports in CSS-Pixeln */
  onResize: (w: number, h: number) => void;
  /** Weltposition des Zeigers (null = außerhalb) */
  onPointer?: (w: [number, number] | null) => void;
  onDoubleTap?: (id: string | null) => void;
  selectedSensor?: string | null;
  /** angezeigter Wert je Sensor-ID (mit Einheit) */
  sensorText?: ReadonlyMap<string, string>;
} = $props();

let host = $state<HTMLElement | null>(null);
let hostW = $state(0);
const sensors = $derived(sceneSensors(doc));
/** Linie, Pfeil (Richtung der Normalen) bzw. Rechteck eines Sensors in Bildschirmkoordinaten. */
function sensorShape(s: Sensor): { line?: string; arrow?: string; area?: string } {
  if (s.kind === "heatFlux") {
    const tx = -Math.sin(s.angle);
    const ty = Math.cos(s.angle);
    const h = s.length / 2;
    const a = worldToScreen(view, [s.x - tx * h, s.y - ty * h]);
    const b = worldToScreen(view, [s.x + tx * h, s.y + ty * h]);
    // Pfeil bei drei Vierteln der Linie (nicht unter dem Wert-Chip am Pin)
    const c: [number, number] = [a[0] + 0.75 * (b[0] - a[0]), a[1] + 0.75 * (b[1] - a[1])];
    // Normale in Bildschirmrichtung (y nach unten)
    const nx = Math.cos(s.angle);
    const ny = -Math.sin(s.angle);
    const tip: [number, number] = [c[0] + nx * 12, c[1] + ny * 12];
    const bx = c[0] + nx * 4;
    const by = c[1] + ny * 4;
    const arrow = [tip, [bx - ny * 4, by + nx * 4] as const, [bx + ny * 4, by - nx * 4] as const]
      .map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`)
      .join(" ");
    return { line: `${a[0]},${a[1]} ${b[0]},${b[1]}`, arrow };
  }
  if (s.kind === "areaMean") {
    const a = worldToScreen(view, [s.x - s.width / 2, s.y - s.height / 2]);
    const b = worldToScreen(view, [s.x + s.width / 2, s.y + s.height / 2]);
    return { area: `${a[0]},${a[1]} ${b[0]},${a[1]} ${b[0]},${b[1]} ${a[0]},${b[1]}` };
  }
  return {};
}
let tick = $state(0);
let cursor = $state("default");

$effect(() => controller.subscribe(() => tick++));
$effect(() => {
  const el = host;
  if (!el) return;
  const ro = new ResizeObserver(() => onResize(el.clientWidth, el.clientHeight));
  ro.observe(el);
  onResize(el.clientWidth, el.clientHeight);
  return () => ro.disconnect();
});

const box = $derived({
  left: view.ox,
  top: view.oy - doc.domain.height * view.scale,
  width: doc.domain.width * view.scale,
  height: doc.domain.height * view.scale,
});
const overlay = $derived.by(() => {
  void tick;
  void view;
  return controller.overlay();
});
const selected = $derived(doc.shapes.find((s) => s.id === selectedId) ?? null);

function outline(s: Shape): string {
  const g = s.geometry;
  const pts: readonly (readonly [number, number])[] =
    g.kind === "polygon"
      ? g.points
      : g.kind === "rect"
        ? [
            [-g.width / 2, -g.height / 2],
            [g.width / 2, -g.height / 2],
            [g.width / 2, g.height / 2],
            [-g.width / 2, g.height / 2],
          ]
        : Array.from({ length: 72 }, (_, k) => {
            const a = (k / 72) * 2 * Math.PI;
            return [(g.width / 2) * Math.cos(a), (g.height / 2) * Math.sin(a)] as const;
          });
  return pts
    .map((p) => worldToScreen(view, localToWorld(s.transform, p)))
    .map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`)
    .join(" ");
}

const selBox = $derived.by(() => {
  if (!selected) return null;
  const b = localBox(selected);
  const c = worldToScreen(view, localToWorld(selected.transform, [(b.u0 + b.u1) / 2, (b.v0 + b.v1) / 2]));
  const w = (b.u1 - b.u0) * view.scale;
  const h = (b.v1 - b.v0) * view.scale;
  return { left: c[0] - w / 2, top: c[1] - h / 2, w, h, deg: (-selected.transform.rotation * 180) / Math.PI };
});

function input(e: PointerEvent | MouseEvent): PointerInput {
  const r = (host as HTMLElement).getBoundingClientRect();
  const pe = e as PointerEvent;
  const type = pe.pointerType === "touch" || pe.pointerType === "pen" ? pe.pointerType : "mouse";
  return {
    id: pe.pointerId ?? 1,
    x: e.clientX - r.left,
    y: e.clientY - r.top,
    type,
    shift: e.shiftKey,
    alt: e.altKey,
  };
}
function down(e: PointerEvent) {
  if (e.button !== 0 && e.pointerType === "mouse") return;
  try {
    host?.setPointerCapture(e.pointerId);
  } catch {
    // synthetische Ereignisse (Tests) haben keinen aktiven Zeiger
  }
  // Eingabefelder im Inspector übernehmen ihren Wert beim Verlassen
  (document.activeElement as HTMLElement | null)?.blur?.();
  controller.down(input(e));
}
function move(e: PointerEvent) {
  const p = input(e);
  controller.move(p);
  cursor = controller.cursorAt(p);
  onPointer(screenToWorld(view, [p.x, p.y]));
}
function up(e: PointerEvent) {
  controller.up(input(e));
}
function dbl(e: MouseEvent) {
  onDoubleTap(controller.doubleClick(input(e)));
}
function wheel(e: WheelEvent) {
  e.preventDefault();
  const p = input(e);
  controller.wheel(p.x, p.y, e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY);
}
const dimText = (m: number) => formatNumber(m * 1000, locale, 1);
</script>

<div
  class="ed-viewport"
  bind:this={host}
  bind:clientWidth={hostW}
  style:cursor
  role="application"
  aria-label={t("view.fieldLabel")}
  tabindex="-1"
  data-testid="field-viewport"
  onpointerdown={down}
  onpointermove={move}
  onpointerup={up}
  onpointercancel={up}
  onpointerleave={() => onPointer(null)}
  ondblclick={dbl}
  onwheel={wheel}
>
  <div
    class="ed-field"
    style:left="{box.left}px"
    style:top="{box.top}px"
    style:width="{box.width}px"
    style:height="{box.height}px"
  >
    <canvas bind:this={canvas}></canvas>
  </div>
  <canvas class="ed-overlay-gl" bind:this={overlayCanvas} aria-hidden="true" data-testid="overlay-canvas"></canvas>
  <svg class="ed-overlay" aria-hidden="true">
    {#each doc.shapes as s (s.id)}
      {@const pts = outline(s)}
      <polygon class="ol-halo" points={pts} />
      <polygon class="ol-ink" class:ol-fixed={s.role.kind === "fixed"} points={pts} data-shape={s.id} />
    {/each}
    {#each sensors as s (s.id)}
      {@const g = sensorShape(s)}
      {#if g.line}
        <polyline class="ol-halo" points={g.line} />
        <polyline class="ol-ink" points={g.line} data-sensor-line={s.id} />
        <polygon class="ol-arrow" points={g.arrow} />
      {:else if g.area}
        <polygon class="ol-halo" points={g.area} />
        <polygon class="ol-ink ol-area" points={g.area} data-sensor-area={s.id} />
      {/if}
    {/each}
    {#if overlay.polygon}
      {@const pl = [...overlay.polygon.points, ...(overlay.polygon.rubber ? [overlay.polygon.rubber] : [])]
        .map(([x, y]) => `${x},${y}`)
        .join(" ")}
      <polyline class="ol-halo" points={pl} />
      <polyline class="ol-ink ol-draft" points={pl} />
      {#each overlay.polygon.points as [x, y], i}
        <rect class="ol-vertex" class:is-first={i === 0 && overlay.polygon.canClose} x={x - 4} y={y - 4} width="8" height="8" />
      {/each}
    {/if}
  </svg>
  <div class="ed-sensors">
    {#each sensors as s, i (s.id)}
      {@const c = worldToScreen(view, [s.x, s.y])}
      <div
        class="sensor"
        class:sensor--flux={s.kind === "heatFlux"}
        class:sensor--area={s.kind === "areaMean"}
        class:sensor--flip={c[0] > hostW - 140}
        class:is-selected={s.id === selectedSensor}
        style:left="{c[0]}px"
        style:top="{c[1]}px"
        data-testid="sensor-marker"
        data-sensor={s.id}
      >
        <span class="pin"></span>
        <span class="chip"><span class="swatch" style:background="var(--series-{seriesColor(i)})"></span><span class="id">{s.id}</span> {sensorText.get(s.id) ?? "–"}</span>
      </div>
    {/each}
  </div>
  {#if selBox}
    <div
      class="sel-box"
      data-testid="sel-box"
      style:left="{selBox.left}px"
      style:top="{selBox.top}px"
      style:width="{selBox.w}px"
      style:height="{selBox.h}px"
      style:transform="rotate({selBox.deg}deg)"
    >
      <i class="h tl"></i><i class="h tr"></i><i class="h bl"></i><i class="h br"></i>
      <i class="h t"></i><i class="h b"></i><i class="h l"></i><i class="h r"></i>
    </div>
  {/if}
  {#if overlay.dims}
    <span class="ed-dim" data-testid="dims" style:left="{overlay.dims.at[0]}px" style:top="{overlay.dims.at[1]}px">
      {dimText(overlay.dims.w)} × {dimText(overlay.dims.h)} mm
    </span>
  {/if}
</div>
