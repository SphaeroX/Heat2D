<script lang="ts">
// Live-Graph der Sensorverläufe (Komponente `.graph` aus docs/design.md): SVG mit Gitter, Achsen in
// Anzeigeeinheiten (Temperatur links, Leistung rechts, gestrichelt), Downsampling auf die Pixelbreite.
// Mausrad zoomt die Zeitachse (friert die Ansicht ein), Doppelklick kehrt zu „live“ zurück.
import type { Sensor } from "../../core/scene/types";
import { formatNumberLocale, type TempUnit } from "../../core/units/units";
import type { SensorLog } from "../../sim/sensors/log";
import type { Locale, Translate } from "../i18n/translate";
import { buildGraph, formatSpan, type GraphRange } from "../measure/graph";

let {
  t,
  locale,
  log,
  revision,
  sensors,
  units,
  range = "all",
  frozen = $bindable(null),
  spark = false,
  cursor = null,
}: {
  t: Translate;
  locale: Locale;
  log: SensorLog;
  /** Anstoß zum Neuzeichnen (wächst mit jeder neuen Zeile) */
  revision: number;
  sensors: readonly Sensor[];
  units: { temperature: TempUnit; power: "W/m" | "W"; depth: number };
  range?: GraphRange;
  /** eingefrorener Zeitraum [t0, t1] (Zoom/Pause); null = live */
  frozen?: [number, number] | null;
  /** Sparkline ohne Achsen (Tablet-Leiste) */
  spark?: boolean;
  /** gewählter Zeitpunkt im Verlauf (Task_26), s; null = Gegenwart (kein Cursor) */
  cursor?: number | null;
} = $props();

let w = $state(0);
const clipId = `graph-clip-${Math.random().toString(36).slice(2, 9)}`;
let h = $state(0);
const pad = $derived(
  spark ? { left: 2, right: 2, top: 2, bottom: 2 } : { left: 34, right: 34, top: 20, bottom: 14 },
);
const model = $derived.by(() => {
  void revision;
  return buildGraph({
    log,
    sensors,
    units,
    width: w,
    height: h,
    range,
    frozen,
    padding: pad,
  });
});
const pts = (p: [number, number][]) => p.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
const yOf = (lo: number, hi: number, v: number) =>
  pad.top + (1 - (v - lo) / (hi - lo)) * Math.max(1, h - pad.top - pad.bottom);
const tick = (v: number, step: number) =>
  formatNumberLocale(v, locale, step >= 1 ? 0 : Math.min(3, Math.ceil(-Math.log10(step))));
const stepOf = (ticks: number[]) => (ticks.length > 1 ? (ticks[1] as number) - (ticks[0] as number) : 1);

function onWheel(e: WheelEvent) {
  if (spark || model.empty) return;
  e.preventDefault();
  const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
  const fx = Math.min(
    1,
    Math.max(0, (e.clientX - r.left - pad.left) / Math.max(1, w - pad.left - pad.right)),
  );
  const [t0, t1] = [model.t0, model.t1];
  const at = t0 + fx * (t1 - t0);
  const f = Math.exp((e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY) * 0.0015);
  const span = Math.max(1e-6, (t1 - t0) * f);
  frozen = [at - fx * span, at - fx * span + span];
}
</script>

<div
  class="graph"
  class:graph--spark={spark}
  bind:clientWidth={w}
  bind:clientHeight={h}
  data-testid={spark ? "sparkline" : "sensor-graph"}
  title={spark ? undefined : t("graph.zoomHint")}
  role="img"
  aria-label={t("graph.label")}
  onwheel={onWheel}
  ondblclick={() => (frozen = null)}
>
  {#if w > 0 && h > 0}
    <svg viewBox="0 0 {w} {h}" width={w} height={h} aria-hidden="true">
      <defs>
        <clipPath id={clipId}><rect x={pad.left} y={0} width={Math.max(0, w - pad.left - pad.right)} height={h} /></clipPath>
      </defs>
      {#if !spark && model.left}
        {@const L = model.left}
        <g class="grid">
          {#each L.ticks as v}<line x1={pad.left} x2={w - pad.right} y1={yOf(L.lo, L.hi, v)} y2={yOf(L.lo, L.hi, v)} />{/each}
        </g>
        <g class="axis">
          {#each L.ticks as v}<text x={pad.left - 4} y={yOf(L.lo, L.hi, v) + 3} text-anchor="end">{tick(v, stepOf(L.ticks))}</text>{/each}
          <text x={pad.left - 4} y={9} text-anchor="end">{L.unit}</text>
        </g>
      {/if}
      {#if !spark && model.right}
        {@const R = model.right}
        {#if !model.left}
          <g class="grid">
            {#each R.ticks as v}<line x1={pad.left} x2={w - pad.right} y1={yOf(R.lo, R.hi, v)} y2={yOf(R.lo, R.hi, v)} />{/each}
          </g>
        {/if}
        <g class="axis axis--right">
          {#each R.ticks as v}<text x={w - pad.right + 4} y={yOf(R.lo, R.hi, v) + 3}>{tick(v, stepOf(R.ticks))}</text>{/each}
          <text x={w - pad.right + 4} y={9}>{R.unit}</text>
        </g>
      {/if}
      {#if !spark && !model.empty}
        <g class="axis">
          <text x={pad.left} y={h - 2}>{frozen ? formatSpan(model.t0, locale) : `−${formatSpan(model.t1 - model.t0, locale)}`}</text>
          <text x={w - pad.right} y={h - 2} text-anchor="end">{frozen ? formatSpan(model.t1, locale) : t("graph.now")}</text>
        </g>
      {/if}
      <g clip-path="url(#{clipId})">
      {#each model.series as s (s.id)}
        <polyline
          class="series"
          class:series--right={s.axis === "right"}
          stroke="var(--series-{s.color})"
          points={pts(s.points)}
          data-series={s.id}
        />
      {/each}
      </g>
      {#if cursor !== null && !model.empty && cursor >= model.t0 && cursor <= model.t1}
        {@const cx = pad.left + ((cursor - model.t0) / Math.max(1e-12, model.t1 - model.t0)) * Math.max(1, w - pad.left - pad.right)}
        <line class="graph-cursor" data-testid="graph-cursor" x1={cx} x2={cx} y1={pad.top} y2={h - pad.bottom} />
      {/if}
    </svg>
  {/if}
</div>

<style>
  .graph {
    width: 100%;
    height: 100%;
  }
  .graph svg {
    position: absolute;
    inset: 0;
  }
</style>
