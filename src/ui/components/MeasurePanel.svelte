<script lang="ts">
// Unteres Panel (docs/design.md, „Sensoren, Graph, Energiebilanz“; Task_09): Sensorliste mit Kennfarbe
// und Wert, Live-Graph mit Zeitraum/Pause/CSV, Energiebilanz mit Genauigkeitskriterien.
import type { Sensor } from "../../core/scene/types";
import type { AccuracyLevel, AccuracyVerdict, BalanceSummary, WaterSummary } from "../../sim/balance";
import type { RegimeKind, RegimeResult } from "../../sim/regime";
import type { SensorLog } from "../../sim/sensors/log";
import { formatInteger, formatNumber } from "../i18n/format";
import type { Locale, Translate } from "../i18n/translate";
import { formatPercent, formatPower, formatSensorValue, type MeasureUnits } from "../measure/format";
import { formatSpan, GRAPH_RANGES, type GraphRange, seriesColor } from "../measure/graph";
import Icon from "./Icon.svelte";
import Select from "./Select.svelte";
import SensorGraph from "./SensorGraph.svelte";

let {
  t,
  locale,
  sensors,
  values,
  log,
  revision,
  historyCursor = null,
  units,
  balance,
  water = null,
  verdict,
  selectedSensor = null,
  onSelectSensor = () => {},
  onAddSensor = () => {},
  onExportCsv = () => {},
  collapsible = false,
  collapsed = $bindable(false),
  numbers = null,
  directions = undefined,
  parts = undefined,
  thermostats = [],
}: {
  t: Translate;
  locale: Locale;
  sensors: readonly Sensor[];
  /** letzte Werte je Sensor-ID (SI) */
  values: ReadonlyMap<string, number>;
  log: SensorLog;
  revision: number;
  /** Zeitpunkt im Verlauf (Task_26) für den Graph-Cursor, null = Gegenwart */
  historyCursor?: number | null;
  units: MeasureUnits;
  balance: BalanceSummary | null;
  /** Wasserbilanz (Task_61), null ohne Luftfeuchte */
  water?: WaterSummary | null;
  verdict: AccuracyVerdict;
  selectedSensor?: string | null;
  onSelectSensor?: (id: string) => void;
  onAddSensor?: () => void;
  onExportCsv?: () => void;
  collapsible?: boolean;
  collapsed?: boolean;
  /** Kennzahlen der Strömung (Task_14); null ohne gekoppelte Strömung */
  numbers?: { regime: RegimeResult; nu: { name: string; value: number }[] } | null;
  /** Richtungen der Anemometer je Sensor-ID (rad, Task_15) */
  directions?: ReadonlyMap<string, number>;
  /** Anteile der Wärmestromsensoren je ID (Leitung, Strömung, Strahlung in W/m, Task_37) */
  parts?: ReadonlyMap<string, readonly [number, number, number]>;
  /** Thermostate (Task_17): Name der Wärmequelle, Sensor, Stellgröße 0…1 */
  thermostats?: readonly { name: string; sensor: string; output: number }[];
} = $props();

const REGIME: Record<
  RegimeKind,
  { cls: string; key: "regime.laminar" | "regime.underresolved" | "regime.turbulent" }
> = {
  laminar: { cls: "badge--ok", key: "regime.laminar" },
  underresolved: { cls: "badge--warn", key: "regime.underresolved" },
  turbulent: { cls: "badge--error", key: "regime.turbulent" },
};
const sci = (v: number) => {
  if (!Number.isFinite(v)) return "–";
  if (v === 0) return "0";
  const e = Math.floor(Math.log10(Math.abs(v)));
  if (e >= -1 && e < 4) return formatNumber(v, locale, e >= 2 ? 0 : 2);
  return `${formatNumber(v / 10 ** e, locale, 2)}·10${String(e)
    .replace(/-/g, "⁻")
    .replace(/\d/g, (d) => "⁰¹²³⁴⁵⁶⁷⁸⁹"[Number(d)] as string)}`;
};

let range = $state<GraphRange>("all");
let frozen = $state<[number, number] | null>(null);
/** Verlauf enthält Werte (hängt von `revision` ab, weil der Verlauf selbst nicht reaktiv ist) */
const hasData = $derived(revision >= 0 && log.length > 0);

const rangeOptions = $derived(
  GRAPH_RANGES.map((r) => ({
    value: r === "all" ? "all" : String(r),
    label:
      r === "all"
        ? t("graph.all")
        : r === 60
          ? t("graph.last1m")
          : r === 300
            ? t("graph.last5m")
            : t("graph.last1h"),
  })),
);
const value = (s: Sensor) =>
  formatSensorValue(s, values.get(s.id) ?? Number.NaN, units, locale, directions?.get(s.id));
/** Anteilszeile (Task_37), nur wenn Strömung oder Strahlung beitragen */
const partsText = (s: Sensor) => {
  const p = s.kind === "heatFlux" ? parts?.get(s.id) : undefined;
  if (!p || (p[1] === 0 && p[2] === 0)) return null;
  const f = (v: number) => formatSensorValue("heatFlux", v, units, locale);
  return t("sensor.parts", { c: f(p[0]), a: f(p[1]), r: f(p[2]) });
};
const LEVEL_CLASS: Record<AccuracyLevel, string> = {
  ok: "badge--ok",
  warn: "badge--warn",
  error: "badge--error",
  none: "",
};
const check = (k: "balance" | "timeStep" | "resolution") => verdict.checks.find((c) => c.key === k);
function togglePause() {
  if (frozen) {
    frozen = null;
    return;
  }
  const tt = log.times();
  if (tt.length === 0) return;
  const last = tt[tt.length - 1] as number;
  const first = tt[0] as number;
  frozen = range === "all" ? [first, last] : [last - range, last];
}
const bar = $derived.by(() => {
  if (!balance) return null;
  const total = Math.max(balance.supplied, balance.removed + Math.max(0, balance.storedChange), 1e-300);
  const pct = (v: number) => `${Math.min(100, Math.max(0, (100 * v) / total)).toFixed(2)}%`;
  return {
    removed: pct(balance.removed),
    stored: pct(Math.abs(balance.storedChange)),
    error: pct(Math.abs(balance.imbalance)),
  };
});
</script>

<section class="ed-bottom" data-testid="measure-panel">
  <div>
    <div class="panel-head">
      {#if collapsible}
        <button
          class="icon-btn"
          type="button"
          aria-expanded={!collapsed}
          aria-label={t("bottom.collapse")}
          title={t("bottom.collapse")}
          data-testid="bottom-collapse"
          onclick={() => (collapsed = !collapsed)}
        >
          <Icon name={collapsed ? "chevUp" : "chevDown"} />
        </button>
      {/if}
      {t("bottom.sensors")}<span class="spacer"></span>
      <button class="icon-btn" type="button" aria-label={t("bottom.addSensor")} title={t("bottom.addSensor")} data-testid="add-sensor" onclick={onAddSensor}>
        <Icon name="plus" />
      </button>
    </div>
    {#if !collapsed}
      {#if sensors.length === 0}
        <div class="ed-empty"><Icon name="thermo" /><b>{t("bottom.sensorsEmpty")}</b><span>{t("bottom.sensorsHint")}</span></div>
      {:else}
        <div class="list ed-sensorlist" role="listbox" aria-label={t("bottom.sensors")} data-testid="sensor-list">
          {#each sensors as s, i (s.id)}
            {@const pt = partsText(s)}
            <div
              class="list-item"
              class:has-parts={pt !== null}
              role="option"
              tabindex="0"
              aria-selected={s.id === selectedSensor}
              data-sensor={s.id}
              onclick={() => onSelectSensor(s.id)}
              onkeydown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onSelectSensor(s.id))}
            >
              <span class="swatch" style:background="var(--series-{seriesColor(i)})"></span>
              <span class="id">{s.id}</span>
              <span class="name">{s.name}</span>
              <span class="meta" data-testid="sensor-value">{value(s)}</span>
              {#if pt}<span class="sensor-parts" data-testid="sensor-parts">{pt}</span>{/if}
            </div>
          {/each}
        </div>
      {/if}
    {/if}
  </div>
  <div>
    <div class="panel-head">
      {t("bottom.graph")}<span class="spacer"></span>
      <span class="graph-tools">
        <Select
          value={range === "all" ? "all" : String(range)}
          options={rangeOptions}
          label={t("graph.range")}
          testid="graph-range"
          onchange={(v) => {
            range = v === "all" ? "all" : Number(v);
            frozen = null;
          }}
        />
        <button class="icon-btn" type="button" aria-pressed={frozen !== null} aria-label={frozen ? t("graph.resume") : t("graph.pause")} title={frozen ? t("graph.resume") : t("graph.pause")} data-testid="graph-pause" onclick={togglePause} disabled={sensors.length === 0}>
          <Icon name={frozen ? "play" : "pause"} />
        </button>
        <button class="icon-btn" type="button" aria-label={t("graph.csv")} title={t("graph.csv")} data-testid="graph-csv" onclick={onExportCsv} disabled={!hasData}>
          <Icon name="download" />
        </button>
      </span>
    </div>
    {#if !collapsed}
      <div class="ed-graphbox">
        <div class="graph-wrap">
          <SensorGraph {t} {locale} {log} {revision} {sensors} {units} {range} cursor={historyCursor} bind:frozen />
          {#if !hasData || sensors.length === 0}<div class="ed-empty graph-empty">{t("bottom.graphEmpty")}</div>{/if}
        </div>
        {#if sensors.length > 0}
          <div class="graph-legend">
            {#each sensors as s, i (s.id)}
              <span><i class={s.kind === "heatFlux" ? "swatch swatch--dash" : "swatch swatch--line"} style:background={s.kind === "heatFlux" ? undefined : `var(--series-${seriesColor(i)})`} style:color="var(--series-{seriesColor(i)})"></i>{s.id} <b>{value(s)}</b></span>
            {/each}
          </div>
        {/if}
      </div>
    {/if}
  </div>
  <div>
    <div class="panel-head">
      {t("bottom.balance")}<span class="spacer"></span>
      {#if balance && Number.isFinite(balance.relError)}
        {@const c = check("balance")}
        <span class="badge {LEVEL_CLASS[c?.level ?? 'none']} head-badge" data-testid="balance-badge"><span class="dot"></span>{formatPercent(balance.relError, locale)}</span>
      {/if}
    </div>
    {#if !collapsed}
      {#if !balance}
        <div class="ed-empty"><Icon name="balance" /><span>{t("bottom.balanceEmpty")}</span></div>
      {:else}
        {@const c = check("balance")}
        {@const ts = check("timeStep")}
        {@const rs = check("resolution")}
        <div class="ed-balance" data-testid="balance" title={t("balance.window", { t: formatSpan(balance.window, locale) })}>
          <div class="row"><span class="label">{t("balance.supplied")}</span><span class="num" data-testid="balance-supplied">{formatPower(balance.suppliedPower, units, locale)}</span></div>
          {#if balance.brush}
            <div class="row row--sub"><span class="label">{t("balance.brush")}</span><span class="num" data-testid="balance-brush">{formatPower(balance.brushPower ?? 0, units, locale)}</span></div>
          {/if}
          {#if balance.particles !== undefined && balance.window > 0}
            <div class="row row--sub"><span class="label">{t("balance.particles")}</span><span class="num" data-testid="balance-particles">{formatPower(balance.particles / balance.window, units, locale)}</span></div>
          {/if}
          {#if balance.mechanical !== undefined && balance.window > 0}
            <div class="row row--sub"><span class="label">{t("balance.mechanical")}</span><span class="num" data-testid="balance-mechanical">{formatPower(balance.mechanical / balance.window, units, locale)}</span></div>
          {/if}
          <div class="row"><span class="label">{t("balance.removed")}</span><span class="num">{formatPower(balance.removedPower, units, locale)}</span></div>
          {#if balance.depth !== undefined && balance.window > 0}
            <div class="row row--sub"><span class="label">{t("balance.depth")}</span><span class="num" data-testid="balance-depth">{formatPower(-balance.depth / balance.window, units, locale)}</span></div>
          {/if}
          <div class="row"><span class="label">{t("balance.stored")}</span><span class="num">{formatPower(balance.storedPower, units, locale)}</span></div>
          {#if bar}
            <div class="ed-bar" aria-hidden="true">
              <span style:width={bar.removed} style:background="var(--series-1)"></span>
              <span style:width={bar.stored} style:background="var(--series-3)"></span>
              <span style:width={bar.error} style:background="var(--{c?.level === 'error' ? 'error' : c?.level === 'warn' ? 'warn' : 'ok'})"></span>
            </div>
          {/if}
          <div class="row">
            <span class="label">{t("balance.error")}</span>
            <span class="badge {LEVEL_CLASS[c?.level ?? 'none']}" data-testid="balance-error"><span class="dot"></span><span class="num">{formatPower(balance.errorPower, units, locale)} ({formatPercent(balance.relError, locale)})</span></span>
          </div>
          <div class="row row--crit">
            <span>{t("balance.timeStep")}</span>
            {#if ts && Number.isFinite(ts.value)}
              <span class="badge {LEVEL_CLASS[ts.level]}"><span class="dot"></span><span class="num">{t("balance.timeStepValue", { v: formatNumber(ts.value, locale, ts.value < 10 ? 1 : 0) })}</span></span>
            {:else}<span class="num">–</span>{/if}
          </div>
          <div class="row row--crit">
            <span>{t("balance.resolution")}</span>
            {#if rs && Number.isFinite(rs.value)}
              <span class="badge {LEVEL_CLASS[rs.level]}"><span class="dot"></span><span class="num">{t("balance.resolutionValue", { v: formatInteger(rs.value, locale) })}</span></span>
            {:else}<span class="num">{t("balance.noBodies")}</span>{/if}
          </div>
        </div>
      {/if}
      {#if water}
        {@const g = (kg: number) => `${formatNumber(kg * 1000, locale, Math.abs(kg) < 0.01 ? 3 : 1)} g/m`}
        <div class="ed-balance" data-testid="water-balance" title={t("water.hint")}>
          <div class="row"><span class="label">{t("water.title")}</span></div>
          <div class="row row--sub"><span class="label">{t("water.stored")}</span><span class="num" data-testid="water-stored">{g(water.mass)}</span></div>
          <div class="row row--sub"><span class="label">{t("water.exchanged")}</span><span class="num" data-testid="water-exchanged">{g(water.exchanged)}</span></div>
        </div>
      {/if}
      {#if thermostats.length > 0}
        <div class="ed-balance" data-testid="thermostats">
          <div class="row"><span class="label">{t("measure.thermostats")}</span></div>
          {#each thermostats as th (th.name + th.sensor)}
            <div class="row"><span class="label">{th.name} ← {th.sensor}</span><span class="num" data-testid="thermostat-output">{formatNumber(100 * th.output, locale, 0)} %</span></div>
          {/each}
        </div>
      {/if}
      {#if numbers}
        {@const rg = REGIME[numbers.regime.regime]}
        <div class="ed-balance" data-testid="numbers">
          <div class="row"><span class="label">{t("measure.numbers")}</span></div>
          <div class="row row--crit">
            <span>{t("regime.label")}</span>
            <span class="badge {rg.cls}" data-testid="regime" data-regime={numbers.regime.regime}><span class="dot"></span>{t(rg.key)}</span>
          </div>
          <div class="row"><span class="label">Ra</span><span class="num" data-testid="num-ra">{sci(numbers.regime.ra)}</span></div>
          <div class="row"><span class="label">Re</span><span class="num" data-testid="num-re">{sci(numbers.regime.re)}</span></div>
          <div class="row"><span class="label">Pr</span><span class="num">{formatNumber(numbers.regime.pr, locale, 2)}</span></div>
          {#each numbers.nu as n (n.name)}
            <div class="row"><span class="label">{t("regime.nu", { name: n.name })}</span><span class="num">{Number.isFinite(n.value) ? formatNumber(n.value, locale, 2) : "–"}</span></div>
          {/each}
          {#if numbers.regime.boussinesqWarning}
            <div class="row row--crit"><span class="badge badge--warn" data-testid="boussinesq"><span class="dot"></span>{t("regime.boussinesq")}</span></div>
          {/if}
        </div>
      {/if}
    {/if}
  </div>
</section>

<style>
  .graph-wrap {
    position: relative;
    min-height: 0;
  }
  .graph-empty {
    position: absolute;
    inset: 0;
  }
  .head-badge {
    height: 20px;
  }
</style>
