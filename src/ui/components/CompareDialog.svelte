<script lang="ts">
// Vergleichsansicht der Varianten (Task_52): Lauf-Einstellungen und „Alle rechnen“, Tabelle (Kennwerte × Varianten
// mit Δ zur Bezugsvariante, bester Wert je Richtung als Form + Text, Sortierung, Status und Ampel je Variante),
// Feldbilder mit gemeinsamer Farbskala, Differenzfeld (divergierend um 0 K), Sensorkurven mit Strichmustern, CSV.
// Task_84: Feldbilder und Differenzfeld je Größe (Temperatur, |u|, ω, Energie, Markierung, Feuchte – soweit die
// Ergebnisse Felder haben), feste Skala aus den Szenen der Varianten (`compareScale`), sonst gemeinsamer Auto-Bereich.
// Task_85: dieselbe Auswahl wie der Vergleichsbericht (`compare.choice`): Kennwert-Gruppen und Sensoren für Tabelle
// und Kurven (hier umschaltbar, im Projekt gespeichert), erste gewählte Bildgröße als Startwert der Größe.
// Gestaltung: docs/design.md, „Ergebnisse und Vergleich“; nur Tokens.

import { untrack } from "svelte";
import type { CaseRunState } from "../../api/case-results";
import { formatAxisRange } from "../../core/format/number";
import type { RowGroup } from "../../core/project/compare";
import {
  type CompareRow,
  compareCsv,
  compareTable,
  type Direction,
  sortCases,
} from "../../core/project/compare";
import { choiceTableFilter, ROW_GROUPS } from "../../core/project/compare-choice";
import { differenceField } from "../../core/project/field";
import type { CaseResult, ResultStatus, RunSettings } from "../../core/project/results";
import { RESULT_FIELD_NAMES, resultGrid } from "../../core/project/results";
import type { CompareSettings } from "../../core/project/types";
import type { ColorScales, ScaledField } from "../../core/scene/color-scales";
import { formatNumberLocale, formatQuantityValue, type TempUnit, toUnit } from "../../core/units/units";
import {
  buildLut,
  COLORMAPS,
  type ColormapName,
  colormapGradient,
  DIFF_COLORMAP,
} from "../../render/colormap";
import {
  compareColormap,
  compareScale,
  diffPixels,
  fieldPixels,
  nextDirection,
  sensorCurves,
} from "../compare-view";
import type { Translate } from "../i18n/translate";
import { scaleDisplay } from "../scale-display";
import Icon from "./Icon.svelte";

export interface CompareCaseInput {
  id: string;
  name: string;
  status: ResultStatus;
  result?: CaseResult;
  /** Task_84: feste Farbskalen der Szene dieser Variante */
  colorScales?: ColorScales;
}

let {
  t,
  locale,
  tempUnit,
  colormap,
  cases,
  run,
  compare,
  runState,
  onRunAll,
  onCancel,
  onSetRun,
  onSetCompare,
  onCsv,
  onReport,
  onClose,
}: {
  t: Translate;
  locale: "de" | "en";
  tempUnit: TempUnit;
  colormap: ColormapName;
  cases: readonly CompareCaseInput[];
  run: RunSettings;
  compare: CompareSettings;
  runState: CaseRunState | null;
  onRunAll: () => void;
  onCancel: () => void;
  onSetRun: (r: RunSettings) => void;
  onSetCompare: (c: CompareSettings) => void;
  onCsv: (text: string) => void;
  /** Task_54: Vergleichsbericht öffnen; Zielgröße = Sortierzeile (Richtung der Zeile, neutral → kleiner besser) */
  onReport?: (target: { key: string; direction: "min" | "max" } | null) => void;
  onClose: () => void;
} = $props();

function openReport() {
  const r = table.rows.find((x) => x.key === sortKey);
  onReport?.(r ? { key: r.key, direction: r.direction === "max" ? "max" : "min" } : null);
}

let sortKey = $state("");
const table = $derived(
  compareTable(
    cases.map((c) => ({
      id: c.id,
      name: c.name,
      status: c.status,
      ...(c.result ? { result: c.result } : {}),
    })),
    {
      ...(compare.reference ? { reference: compare.reference } : {}),
      ...(compare.directions ? { directions: compare.directions } : {}),
      ...choiceTableFilter(compare.choice),
    },
  ),
);
// ---------------------------------------------------------------- Auswahl (Task_85)
const groups = $derived(compare.choice?.groups ?? [...ROW_GROUPS]);
const chosenSensors = $derived(compare.choice?.sensors ?? null);
/** Sensoren aller Ergebnisse (Reihenfolge des ersten Auftretens) */
const sensorOptions = $derived.by(() => {
  const out: { id: string; name: string }[] = [];
  for (const c of cases)
    for (const s of c.result?.sensors ?? [])
      if (!out.some((x) => x.id === s.id)) out.push({ id: s.id, name: s.name });
  return out;
});
function setChoice(next: { groups?: RowGroup[]; sensors?: string[] | null }) {
  const { groups: g, sensors: s, ...rest } = compare.choice ?? {};
  const ng = next.groups ?? g;
  const ns = next.sensors === undefined ? s : next.sensors;
  const choice = {
    ...rest,
    ...(ng && ng.length < ROW_GROUPS.length ? { groups: ng } : {}),
    ...(ns ? { sensors: ns } : {}),
  };
  onSetCompare({ ...compare, choice });
}
function toggleGroup(g: RowGroup, on: boolean) {
  setChoice({ groups: ROW_GROUPS.filter((x) => (x === g ? on : groups.includes(x))) });
}
function toggleSensor(id: string, on: boolean) {
  const all = sensorOptions.map((s) => s.id);
  const cur = chosenSensors ?? all;
  const next = all.filter((x) => (x === id ? on : cur.includes(x)));
  setChoice({ sensors: next.length === all.length ? null : next });
}
const order = $derived(sortKey ? sortCases(table, sortKey) : table.cases.map((c) => c.id));
const cols = $derived(order.map((id) => table.cases.findIndex((c) => c.id === id)));
const nameOf = (id: string | null) => cases.find((c) => c.id === id)?.name ?? "";
const anyResult = $derived(cases.some((c) => c.result));
const running = $derived(runState?.running === true);

// ---------------------------------------------------------------- Beschriftung und Zahlen
const isTemp = (r: CompareRow) => r.quantity === "temperature";
function rowLabel(r: CompareRow): string {
  const stat = t(`res.stat.${r.stat as "max" | "mean" | "min"}`);
  if (r.group === "field") return `${t("res.field")} · ${stat}`;
  if (r.group === "body") return `${r.name} · ${stat}`;
  if (r.group === "balance") return t(`res.balance.${r.stat as "supplied" | "removed" | "relError"}`);
  return r.name;
}
function rowUnit(r: CompareRow): string {
  if (r.quantity === "temperature") return tempUnit;
  if (r.quantity === "power") return "W/m";
  if (r.quantity === "speed") return "m/s";
  return r.key === "balance.relError" ? "%" : "";
}
function fmt(r: CompareRow, v: number | null): string {
  if (v === null) return "–";
  if (isTemp(r)) return formatQuantityValue(v, "temperature", locale, { unit: tempUnit, digits: 2 });
  if (r.key === "balance.relError") return formatNumberLocale(100 * v, locale, "auto");
  return formatNumberLocale(v, locale, "auto");
}
/** Δ in der Anzeigeeinheit (Temperaturabstand: K bzw. °F) */
function fmtDelta(r: CompareRow, d: number | null, rel: number | null): string {
  if (d === null) return "";
  const v = isTemp(r) && tempUnit === "°F" ? d * 1.8 : r.key === "balance.relError" ? 100 * d : d;
  const sign = v > 0 ? "+" : "";
  const abs = `${sign}${formatNumberLocale(v, locale, isTemp(r) ? 2 : "auto")}`;
  const pct = rel === null ? "–" : `${rel > 0 ? "+" : ""}${formatNumberLocale(100 * rel, locale, 1)} %`;
  return `Δ ${abs} (${pct})`;
}
const DIR_SYMBOL: Record<Direction, string> = { neutral: "·", min: "↓", max: "↑" };
function toggleDirection(r: CompareRow) {
  const directions = { ...(compare.directions ?? {}) };
  const next = nextDirection(r.direction);
  if (next === "neutral") delete directions[r.key];
  else directions[r.key] = next;
  onSetCompare({ ...compare, directions });
}
const LEVEL_BADGE: Record<string, string> = {
  ok: "badge--ok",
  warn: "badge--warn",
  error: "badge--error",
  none: "badge--outline",
};

// ---------------------------------------------------------------- Lauf-Einstellungen
let durationText = $state("");
$effect(() => {
  durationText = run.duration !== undefined ? formatNumberLocale(run.duration, locale, "auto") : "60";
});
function setKind(kind: "steady" | "duration") {
  if (kind === "steady") onSetRun({ kind, mode: run.mode });
  else onSetRun({ kind, duration: run.duration ?? 60, mode: run.mode });
}
function commitDuration() {
  const v = Number(durationText.replace(/\s/g, "").replace(",", "."));
  if (v > 0 && Number.isFinite(v)) onSetRun({ kind: "duration", duration: v, mode: run.mode });
  else durationText = formatNumberLocale(run.duration ?? 60, locale, "auto");
}
const progressText = $derived.by(() => {
  const s = runState;
  if (!s?.running) return "";
  const i = s.done.length + 1;
  return t("res.progress", { name: nameOf(s.current), i, n: s.ids.length });
});

// ---------------------------------------------------------------- Feldbilder und Differenzfeld
const shownResults = $derived(order.map((id) => cases.find((c) => c.id === id)));
/** Größen mit Ergebnisfeld in mindestens einer Variante (Temperatur immer) */
const fieldOptions = $derived<ScaledField[]>([
  "temperature",
  ...RESULT_FIELD_NAMES.filter((f) => cases.some((c) => c.result?.fields?.[f])),
]);
let fieldChoice = $state<ScaledField>(untrack(() => compare.choice?.fields?.[0] ?? "temperature"));
const field = $derived<ScaledField>(fieldOptions.includes(fieldChoice) ? fieldChoice : "temperature");
const FIELD_LABEL: Record<ScaledField, string> = {
  temperature: "view.fieldTemperature",
  energy: "view.fieldEnergy",
  speed: "view.fieldSpeed",
  vorticity: "view.fieldVorticity",
  marker: "view.fieldMarker",
  humidity: "view.fieldHumidity",
  mixingRatio: "view.fieldMixingRatio",
  dewPoint: "view.fieldDewPoint",
};
const fieldLabel = (f: ScaledField) => t(FIELD_LABEL[f] as Parameters<Translate>[0]);
const gridOf = (r: CaseResult | undefined) =>
  !r ? null : field === "temperature" ? r.temperature : (r.fields?.[field] ?? null);
const scale = $derived(
  compareScale(
    shownResults
      .filter((c): c is CompareCaseInput => !!c)
      .map((c) => ({ id: c.id, grid: gridOf(c.result), scales: c.colorScales })),
    field,
    table.reference,
  ),
);
const range = $derived(scale ? { minK: scale.min, maxK: scale.max } : null);
const lut = $derived(buildLut(COLORMAPS[compareColormap(field, colormap)]));
const diffLut = buildLut(DIFF_COLORMAP, 255);
function paint(canvas: HTMLCanvasElement, px: Uint8ClampedArray, nx: number, ny: number) {
  canvas.width = nx;
  canvas.height = ny;
  canvas.getContext("2d")?.putImageData(new ImageData(px as Uint8ClampedArray<ArrayBuffer>, nx, ny), 0, 0);
}
function fieldImage(
  canvas: HTMLCanvasElement,
  arg: { r: CaseResult; field: ScaledField; range: { minK: number; maxK: number }; lut: Uint8Array },
) {
  const draw = (a: typeof arg) => {
    const f = resultGrid(a.r, a.field);
    if (f) paint(canvas, fieldPixels(f, a.range, a.lut), f.nx, f.ny);
  };
  draw(arg);
  return { update: draw };
}
let diffId = $state("");
const diffTarget = $derived(
  diffId && diffId !== table.reference ? diffId : (order.find((id) => id !== table.reference) ?? ""),
);
const diff = $derived.by(() => {
  const a = cases.find((c) => c.id === diffTarget)?.result;
  const b = cases.find((c) => c.id === table.reference)?.result;
  const fa = a ? resultGrid(a, field) : null;
  const fb = b ? resultGrid(b, field) : null;
  if (!fa || !fb) return { kind: "missing" as const };
  const d = differenceField(fa, fb);
  return d.ok ? { kind: "ok" as const, field: d.field, maxAbs: d.maxAbs } : { kind: "domain" as const };
});
function diffImage(
  canvas: HTMLCanvasElement,
  d: { field: { nx: number; ny: number; data: Float64Array }; maxAbs: number },
) {
  const draw = (x: typeof d) => paint(canvas, diffPixels(x.field, x.maxAbs, diffLut), x.field.nx, x.field.ny);
  draw(d);
  return { update: draw };
}
/** Anzeigeeinheit der gewählten Größe (wie Legende und Skalen-Popover) */
const display = $derived(
  scaleDisplay(field, tempUnit, scale ? { min: scale.min, max: scale.max } : { min: 0, max: 1 }),
);
const legendText = $derived.by(() => {
  if (!scale) return null;
  const [a, b] = formatAxisRange(display.toDisplay(scale.min), display.toDisplay(scale.max), locale);
  return { min: `${a}\u00a0${display.unit}`, max: `${b}\u00a0${display.unit}` };
});
/** Abstand in der Anzeigeeinheit (Temperatur: K bzw. °F) */
const spanText = (v: number) => {
  const d = display.toDisplay(v) - display.toDisplay(0);
  const unit = (field === "temperature" || field === "dewPoint") && tempUnit !== "°F" ? "K" : display.unit;
  return `±${formatNumberLocale(d, locale, "auto")}\u00a0${unit}`;
};
const aspect = (r: CaseResult | undefined) =>
  r?.temperature ? `${r.temperature.width} / ${r.temperature.height}` : "1";

// ---------------------------------------------------------------- Sensorkurven
const CURVE = { width: 320, height: 120 };
const curves = $derived(
  sensorCurves(
    shownResults
      .filter((c): c is CompareCaseInput => !!c)
      .map((c) => ({ id: c.id, name: c.name, ...(c.result ? { result: c.result } : {}) })),
    CURVE,
  ).filter((s) => !chosenSensors || chosenSensors.includes(s.id)),
);
/** Achsenbereich „a … b“ gerundet (Task_83: sonst z. B. „0,128455892205238“), Temperatur in der Anzeigeeinheit */
function curveRange(unit: string, y: readonly [number, number]): string {
  const conv = (v: number) => (unit === "K" ? toUnit(v, "temperature", tempUnit) : v);
  const [a, b] = formatAxisRange(conv(y[0]), conv(y[1]), locale);
  return `${a} … ${b}`;
}

function exportCsv() {
  onCsv(
    compareCsv(table, {
      caseName: (id) => nameOf(id),
      label: rowLabel,
      unit: rowUnit,
      value: (r, v) =>
        isTemp(r) ? toUnit(v, "temperature", tempUnit) : r.key === "balance.relError" ? 100 * v : v,
      header: {
        key: t("res.metric"),
        quantity: t("res.quantity"),
        unit: t("res.unit"),
        delta: "Δ",
        rel: "Δ %",
      },
    }),
  );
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
  <div class="dialog dialog--compare" role="dialog" aria-modal="true" aria-label={t("res.title")} data-testid="compare-dialog">
    <div class="dialog-head">
      {t("res.title")}
      <button class="icon-btn" type="button" aria-label={t("res.close")} title={t("res.close")} data-testid="compare-close" onclick={onClose}>
        <Icon name="close" />
      </button>
    </div>
    <div class="dialog-body ed-cmp">
      <div class="ed-cmp-run">
        <span class="ed-cmp-label">{t("res.kind")}</span>
        <div class="segmented" role="group" aria-label={t("res.kind")}>
          <button type="button" aria-pressed={run.kind === "steady"} data-testid="compare-kind-steady" onclick={() => setKind("steady")}>{t("res.steady")}</button>
          <button type="button" aria-pressed={run.kind === "duration"} data-testid="compare-kind-duration" onclick={() => setKind("duration")}>{t("res.duration")}</button>
        </div>
        {#if run.kind === "duration"}
          <span class="input-wrap ed-cmp-duration"><input
            class="input"
            type="text"
            inputmode="decimal"
            aria-label={t("res.durationLabel")}
            data-testid="compare-duration"
            bind:value={durationText}
            onchange={commitDuration}
          /><span class="unit">s</span></span>
        {/if}
        <span class="ed-cmp-label">{t("res.mode")}</span>
        <div class="segmented" role="group" aria-label={t("res.mode")}>
          <button type="button" aria-pressed={run.mode === "interactive"} onclick={() => onSetRun({ ...run, mode: "interactive" })}>{t("res.modeInteractive")}</button>
          <button type="button" aria-pressed={run.mode === "accurate"} onclick={() => onSetRun({ ...run, mode: "accurate" })}>{t("res.modeAccurate")}</button>
        </div>
        <span class="ed-cmp-spacer"></span>
        {#if running}
          <span class="ed-cmp-progress" role="status" data-testid="compare-progress">
            <progress max={runState?.ids.length ?? 1} value={runState?.done.length ?? 0}></progress>
            {progressText}
          </span>
          <button class="btn" type="button" data-testid="compare-cancel" onclick={onCancel}>{t("res.cancel")}</button>
        {:else}
          <button class="btn btn--primary" type="button" data-testid="compare-run-all" onclick={onRunAll}>{t("res.runAll")}</button>
        {/if}
      </div>
      {#if runState && !runState.running && runState.done.some((d) => d.status === "failed")}
        <p class="help ed-cmp-failed" role="alert">
          {#each runState.done.filter((d) => d.status === "failed") as f (f.id)}{t("res.failed", { name: nameOf(f.id), error: f.error ?? "" })} {/each}
        </p>
      {/if}

      {#if !anyResult}
        <p class="help" data-testid="compare-empty">{t("res.empty")}</p>
      {:else}
        <div class="ed-cmp-ctl">
          <label class="ed-cmp-field">
            <span class="ed-cmp-label">{t("res.reference")}</span>
            <select class="select" data-testid="compare-reference" value={table.reference ?? ""} onchange={(e) => onSetCompare({ ...compare, reference: (e.currentTarget as HTMLSelectElement).value })}>
              {#each cases as c (c.id)}<option value={c.id}>{c.name}</option>{/each}
            </select>
          </label>
          <label class="ed-cmp-field">
            <span class="ed-cmp-label">{t("res.sortBy")}</span>
            <select class="select" data-testid="compare-sort" bind:value={sortKey}>
              <option value="">{t("res.sortNone")}</option>
              {#each table.rows as r (r.key)}<option value={r.key}>{rowLabel(r)}</option>{/each}
            </select>
          </label>
          <span class="ed-cmp-spacer"></span>
          <button class="btn btn--ghost btn--sm" type="button" title={t("res.csvHint")} data-testid="compare-csv" onclick={exportCsv}>
            <Icon name="download" />{t("res.csv")}
          </button>
          {#if onReport}
            <button class="btn btn--ghost btn--sm" type="button" title={t("res.reportHint")} data-testid="compare-report" onclick={openReport}>
              <Icon name="text" />{t("res.report")}
            </button>
          {/if}
        </div>

        <div class="ed-cmp-ctl" data-testid="compare-groups">
          <span class="ed-cmp-label">{t("res.groups")}</span>
          {#each ROW_GROUPS as g (g)}
            <label class="check"><input type="checkbox" checked={groups.includes(g)} data-testid={`compare-group-${g}`} onchange={(e) => toggleGroup(g, (e.currentTarget as HTMLInputElement).checked)} />{t(`res.group.${g}`)}</label>
          {/each}
        </div>
        {#if sensorOptions.length > 0}
          <div class="ed-cmp-ctl" data-testid="compare-sensors">
            <span class="ed-cmp-label">{t("res.sensors")}</span>
            {#each sensorOptions as s (s.id)}
              <label class="check"><input type="checkbox" checked={!chosenSensors || chosenSensors.includes(s.id)} data-testid={`compare-sensor-${s.id}`} onchange={(e) => toggleSensor(s.id, (e.currentTarget as HTMLInputElement).checked)} />{s.name}</label>
            {/each}
          </div>
        {/if}

        <div class="ed-cmp-scroll">
          <table class="ed-cmp-table" data-testid="compare-table">
            <thead>
              <tr>
                <th scope="col">{t("res.metric")}</th>
                {#each cols as k (k)}
                  {@const c = table.cases[k]}
                  {#if c}
                    <th scope="col" class:is-ref={c.reference} data-status={c.status} data-testid="compare-col">
                      <span class="ed-cmp-case">{c.name}</span>
                      {#if c.reference}<span class="ed-cmp-ref">{t("res.referenceTag")}</span>{/if}
                      <span class="ed-cmp-colmeta">
                        <span class="ed-cmp-status" data-status={c.status}>{t(`res.status.${c.status}`)}</span>
                        {#if c.accuracy}
                          <span class="badge {LEVEL_BADGE[c.accuracy]}" data-testid="compare-accuracy"><span class="dot"></span><span class="b-state">{t(`res.level.${c.accuracy}`)}</span></span>
                        {/if}
                      </span>
                    </th>
                  {/if}
                {/each}
              </tr>
            </thead>
            <tbody>
              {#each table.rows as r (r.key)}
                <tr data-row={r.key}>
                  <th scope="row">
                    <span class="ed-cmp-rowhead">
                      <span class="ed-cmp-rowlabel">{rowLabel(r)}{#if rowUnit(r)}<span class="u"> {rowUnit(r)}</span>{/if}</span>
                      <button class="btn btn--ghost btn--sm ed-cmp-dir" type="button" data-dir={r.direction} title={t("res.dirHint")} aria-label={`${t("res.dirHint")}: ${t(`res.dir.${r.direction}`)}`} data-testid="compare-dir" onclick={() => toggleDirection(r)}>
                        <span aria-hidden="true">{DIR_SYMBOL[r.direction]}</span>{r.direction === "neutral" ? "" : t(`res.dir.${r.direction}`)}
                      </button>
                    </span>
                  </th>
                  {#each cols as k (k)}
                    {@const cell = r.cells[k]}
                    {@const c = table.cases[k]}
                    {#if cell && c}
                      <td class:is-ref={c.reference} class:is-best={cell.best} data-testid="compare-cell">
                        <span class="ed-cmp-value">{fmt(r, cell.value)}</span>
                        {#if cell.best}<span class="ed-cmp-best"><span aria-hidden="true">★</span> {t("res.best")}</span>{/if}
                        {#if !c.reference && cell.delta !== null}<span class="ed-cmp-delta" data-testid="compare-delta">{fmtDelta(r, cell.delta, cell.rel)}</span>{/if}
                      </td>
                    {/if}
                  {/each}
                </tr>
              {/each}
            </tbody>
          </table>
        </div>

        <h3 class="ed-cmp-h">{t("res.images")}</h3>
        <div class="ed-cmp-ctl">
          <label class="ed-cmp-field">
            <span class="ed-cmp-label">{t("res.fieldQuantity")}</span>
            <select class="select" data-testid="compare-field" value={field} onchange={(e) => (fieldChoice = (e.currentTarget as HTMLSelectElement).value as ScaledField)}>
              {#each fieldOptions as f (f)}<option value={f}>{fieldLabel(f)}</option>{/each}
            </select>
          </label>
          {#if scale?.mixed}
            <span class="help" data-testid="compare-scale-mixed">{t(scale.fixed ? "res.scaleMixedRef" : "res.scaleMixedAuto")}</span>
          {/if}
        </div>
        <div class="ed-cmp-figs">
          {#each shownResults as c (c?.id)}
            {#if c}
              <figure class="ed-cmp-fig" data-testid="compare-image">
                {#if c.result && gridOf(c.result) && range}
                  <canvas class="ed-cmp-canvas" style:aspect-ratio={aspect(c.result)} use:fieldImage={{ r: c.result, field, range, lut }}></canvas>
                {:else}
                  <div class="ed-cmp-none" style:aspect-ratio={aspect(c.result)}>{t(c.result ? "res.noField" : "res.status.missing")}</div>
                {/if}
                <figcaption>{c.name}{#if c.status === "stale"} · {t("res.status.stale")}{/if}</figcaption>
              </figure>
            {/if}
          {/each}
        </div>
        {#if scale && legendText}
          <div class="ed-cmp-legend" data-testid="compare-legend" data-fixed={scale.fixed ? "true" : "false"}>
            <span class="ed-cmp-scalemode">{#if scale.fixed}<Icon name="lock" />{/if}{t(scale.fixed ? "res.scaleFixed" : "res.scaleAuto")}</span>
            <span class="num">{legendText.min}</span>
            <span class="ed-cmp-ramp" style:background={colormapGradient(compareColormap(field, colormap), "to right")}></span>
            <span class="num">{legendText.max}</span>
          </div>
        {/if}

        <h3 class="ed-cmp-h">{t("res.diff")}</h3>
        <div class="ed-cmp-ctl">
          <label class="ed-cmp-field">
            <span class="ed-cmp-label">{t("res.diffCase")}</span>
            <select class="select" data-testid="compare-diff-case" value={diffTarget} onchange={(e) => (diffId = (e.currentTarget as HTMLSelectElement).value)}>
              {#each cases.filter((c) => c.id !== table.reference) as c (c.id)}<option value={c.id}>{c.name}</option>{/each}
            </select>
          </label>
          <span class="help">{t("res.diffOf", { a: nameOf(diffTarget), b: nameOf(table.reference) })}</span>
        </div>
        {#if diff.kind === "ok"}
          <figure class="ed-cmp-fig ed-cmp-fig--diff" data-testid="compare-diff">
            <canvas class="ed-cmp-canvas" style:aspect-ratio={`${diff.field.width} / ${diff.field.height}`} use:diffImage={{ field: diff.field, maxAbs: diff.maxAbs }}></canvas>
            <div class="ed-cmp-legend">
              <span class="num">−{spanText(diff.maxAbs).slice(1)}</span>
              <span class="ed-cmp-ramp" style:background={`linear-gradient(to right, ${DIFF_COLORMAP.join(", ")})`}></span>
              <span class="num">+{spanText(diff.maxAbs).slice(1)}</span>
            </div>
            <figcaption>{t("res.diffMax", { v: spanText(diff.maxAbs) })}</figcaption>
          </figure>
        {:else}
          <p class="help" data-testid="compare-diff-none">{diff.kind === "domain" ? t("res.diffDomain") : t("res.diffMissing")}</p>
        {/if}

        {#if curves.length > 0}
          <h3 class="ed-cmp-h">{t("res.curves")}</h3>
          <div class="ed-cmp-curves">
            {#each curves as s (s.id)}
              <figure class="ed-cmp-curve" data-testid="compare-curve">
                <figcaption>{s.name} <span class="u">{s.unit === "K" ? tempUnit : s.unit}</span></figcaption>
                <svg viewBox={`-4 -4 ${CURVE.width + 8} ${CURVE.height + 8}`} role="img" aria-label={s.name}>
                  <rect class="ed-cmp-plot" x="0" y="0" width={CURVE.width} height={CURVE.height}></rect>
                  {#each s.lines as l (l.id)}
                    <path class="ed-cmp-line" data-series={l.series} d={l.d} stroke-dasharray={l.dash || undefined}></path>
                  {/each}
                </svg>
                <div class="ed-cmp-axis num"><span>{curveRange(s.unit, s.y)}</span><span>t {curveRange("s", s.t)} s</span></div>
                <ul class="ed-cmp-keys">
                  {#each s.lines as l (l.id)}
                    <li><svg class="ed-cmp-key" viewBox="0 0 24 6" aria-hidden="true"><path class="ed-cmp-line" data-series={l.series} d="M0 3H24" stroke-dasharray={l.dash || undefined}></path></svg>{l.name}</li>
                  {/each}
                </ul>
              </figure>
            {/each}
          </div>
        {/if}
      {/if}
    </div>
  </div>
</div>
