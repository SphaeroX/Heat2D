<script lang="ts">
// Dialog „Optimieren“ (Task_55): Stellgrößen mit Grenzen (Anzeigeeinheiten, Vorschlag um den aktuellen Wert),
// Zielgröße und Richtung bzw. Sollwert, Nebenbedingungen, Verfahren (Optimierer | Parameterstudie), Budget; während
// des Laufs Verlaufsgraph, Tabelle der Auswertungen, bei der Studie Antwortkurve bzw. -karte; „Übernehmen“.
// Logik: src/ui/optimize-view.ts; Gestaltung: docs/design.md, „Optimieren“; nur Tokens.
import {
  bindingQuantity,
  type OptimizeEntry,
  type OptimizeInput,
  type OptimizeState,
} from "../../api/optimize-run";
import type { Binding } from "../../core/optimize/bindings";
import type { Sense } from "../../core/optimize/types";
import type { RunSettings } from "../../core/project/results";
import type { SceneDocument } from "../../core/scene/types";
import {
  DEFAULT_UNIT,
  formatNumberLocale,
  fromUnit,
  parseNumber,
  type QuantityKind,
  type TempUnit,
  toUnit,
} from "../../core/units/units";
import { buildLut, COLORMAPS, type ColormapName } from "../../render/colormap";
import type { Translate } from "../i18n/translate";
import {
  historyPlot,
  type ObjectiveChoice,
  objectiveChoices,
  responseCurve,
  responseMap,
  suggestRange,
  type TargetChoice,
  targetChoices,
} from "../optimize-view";
import Icon from "./Icon.svelte";

let {
  t,
  locale,
  tempUnit,
  colormap,
  doc,
  baseName,
  run,
  opt,
  onStart,
  onCancel,
  onAdopt,
  onClose,
}: {
  t: Translate;
  locale: "de" | "en";
  tempUnit: TempUnit;
  colormap: ColormapName;
  /** Szene der Ausgangsvariante (aktive Variante) */
  doc: SceneDocument;
  baseName: string;
  run: RunSettings;
  /** Stand des laufenden bzw. letzten Laufs */
  opt: OptimizeState | null;
  onStart: (input: OptimizeInput) => void;
  onCancel: () => void;
  onAdopt: (opts: { evaluations?: number[] }) => void;
  onClose: () => void;
} = $props();

const running = $derived(opt?.running === true);
const targets = $derived(targetChoices(doc));
const objectives = $derived(objectiveChoices(doc));

// ---------------------------------------------------------------- Einheiten
function unitOf(q: QuantityKind | null): string {
  if (!q) return "";
  return q === "temperature" ? tempUnit : DEFAULT_UNIT[q];
}
const show = (si: number, q: QuantityKind | null) =>
  formatNumberLocale(+(q ? toUnit(si, q, unitOf(q)) : si).toPrecision(6), locale, "auto");
function read(text: string, q: QuantityKind | null): number | null {
  const v = parseNumber(text, locale);
  if (v === null) return null;
  return q ? fromUnit(v, q, unitOf(q)) : v;
}

// ---------------------------------------------------------------- Aufgabe
let method = $state<"optimize" | "study">("optimize");
interface VarRow {
  key: number;
  id: string;
  lo: string;
  hi: string;
  levels: string;
}
let nextKey = 1;
function rowFor(id: string): VarRow {
  const c = targets.find((x) => x.id === id) as TargetChoice;
  const r = suggestRange(doc, c.binding);
  const q = bindingQuantity(c.binding);
  return { key: nextKey++, id, lo: show(r.lo, q), hi: show(r.hi, q), levels: "5" };
}
let vars = $state<VarRow[]>([]);
$effect(() => {
  if (vars.length === 0 && targets.length > 0) vars = [rowFor(targets[0]?.id as string)];
});
const maxVars = $derived(method === "study" ? 3 : 6);
const choiceOf = (id: string) => targets.find((x) => x.id === id);
const qOf = (id: string) => {
  const c = choiceOf(id);
  return c ? bindingQuantity(c.binding) : null;
};
function setTarget(row: VarRow, id: string) {
  const fresh = rowFor(id);
  vars = vars.map((v) => (v.key === row.key ? { ...fresh, key: row.key, levels: row.levels } : v));
}
function addVar() {
  const used = new Set(vars.map((v) => v.id));
  const c = targets.find((x) => !used.has(x.id)) ?? targets[0];
  if (c) vars = [...vars, rowFor(c.id)];
}

let objKey = $state("field.max");
let sense = $state<Sense>("min");
let targetText = $state("");
const objChoice = $derived(objectives.find((o) => o.key === objKey));
const objIsTemp = (o: ObjectiveChoice | undefined) =>
  !!o && (o.group === "field" || o.group === "body" || (o.group === "sensor" && sensorIsTemp(o.key)));
function sensorIsTemp(key: string): boolean {
  const s = (doc.sensors ?? []).find((x) => `sensor.${x.id}` === key);
  return !!s && (s.kind === "thermometer" || s.kind === "areaMean");
}
const rowQ = (key: string): QuantityKind | null =>
  objIsTemp(objectives.find((o) => o.key === key)) ? "temperature" : null;

interface ConRow {
  key: number;
  row: string;
  op: "<=" | ">=";
  limit: string;
}
let cons = $state<ConRow[]>([]);
function addCon() {
  cons = [...cons, { key: nextKey++, row: "field.max", op: "<=", limit: "" }];
}

let budgetText = $state<string | number>("");
let countRed = $state(false);

function bindingLabel(c: TargetChoice | undefined): string {
  if (!c) return "";
  const kind = t(`opt.kind.${c.kind}`);
  if (c.kind === "boundary")
    return `${kind} ${t(`opt.side.${c.name as "west"}`)} · ${t(`opt.field.${c.field as "h"}`)}`;
  if (c.kind === "materialValue") return `${kind} ${c.name} · ${t(`opt.field.${c.field as "k"}`)}`;
  return `${kind} · ${c.name}`;
}
function objLabel(o: ObjectiveChoice): string {
  if (o.group === "field") return `${t("res.field")} · ${t(`res.stat.${o.stat as "max"}`)}`;
  if (o.group === "body") return `${o.name} · ${t(`res.stat.${o.stat as "max"}`)}`;
  if (o.group === "balance") return t(`res.balance.${o.stat as "supplied"}`);
  return o.name;
}
const groups = $derived([
  {
    label: t("opt.groupShapes"),
    items: targets.filter((c) => c.kind !== "boundary" && c.kind !== "materialValue"),
  },
  { label: t("opt.groupBoundary"), items: targets.filter((c) => c.kind === "boundary") },
  { label: t("opt.groupMaterials"), items: targets.filter((c) => c.kind === "materialValue") },
]);

let error = $state("");
function start() {
  error = "";
  const variables: OptimizeInput["variables"] = [];
  for (const v of vars) {
    const c = choiceOf(v.id);
    if (!c) continue;
    if (c.binding.kind === "material") {
      variables.push({ target: c.binding as Binding });
      continue;
    }
    const q = bindingQuantity(c.binding);
    const lo = read(v.lo, q);
    const hi = read(v.hi, q);
    if (lo === null || hi === null || !(hi > lo)) {
      error = t("opt.errRange", { name: bindingLabel(c) });
      return;
    }
    const levels = Math.round(Number(v.levels));
    variables.push({ target: c.binding as Binding, lo, hi, ...(method === "study" ? { levels } : {}) });
  }
  const objective: OptimizeInput["objective"] = { key: objKey, sense };
  if (sense === "target") {
    const v = read(targetText, rowQ(objKey));
    if (v === null) {
      error = t("opt.errTarget");
      return;
    }
    objective.target = v;
  }
  const constraints: NonNullable<OptimizeInput["constraints"]> = [];
  for (const c of cons) {
    const v = read(c.limit, rowQ(c.row));
    if (v === null) {
      error = t("opt.errLimit");
      return;
    }
    constraints.push({ key: c.row, op: c.op, limit: v });
  }
  const input: OptimizeInput = { method, variables, objective, constraints, countRed };
  const b = Math.round(Number(budgetText));
  if (method === "optimize" && String(budgetText).trim() !== "" && b > 0) input.budget = b;
  onStart(input);
}

// ---------------------------------------------------------------- Ergebnis
const evals = $derived(opt?.evaluations ?? []);
const best = $derived(evals.find((e) => e.n === opt?.best) ?? null);
const valueQ = $derived<QuantityKind | null>(
  opt?.objectiveRow
    ? opt.objectiveRow.quantity === "temperature"
      ? "temperature"
      : opt.objectiveRow.quantity === "power"
        ? "power"
        : null
    : opt
      ? rowQ(opt.objective.key)
      : null,
);
const fmtValue = (v: number | null) =>
  v === null ? "–" : `${show(v, valueQ)}${unitOf(valueQ) ? ` ${unitOf(valueQ)}` : ""}`;
function fmtX(e: OptimizeEntry, i: number): string {
  const v = opt?.variables[i];
  if (!v) return "";
  if (v.kind === "discrete") {
    const key = v.options?.[e.x[i] as number] ?? "";
    return doc.materials[key]?.name ?? key;
  }
  const c = opt ? opt.variables[i] : undefined;
  const q = c ? qOfUnit(c.unit) : null;
  return `${show(e.x[i] as number, q)}${q ? ` ${unitOf(q)}` : ""}`;
}
function qOfUnit(unit: string): QuantityKind | null {
  return unit === "m"
    ? "length"
    : unit === "rad"
      ? "angle"
      : unit === "K"
        ? "temperature"
        : unit === "W/m"
          ? "power"
          : unit === "W/(m²·K)"
            ? "heatTransferCoefficient"
            : unit === "W/(m·K)"
              ? "conductivity"
              : unit === "kg/m³"
                ? "density"
                : unit === "J/(kg·K)"
                  ? "specificHeat"
                  : null;
}
const PLOT = { width: 480, height: 140 };
const history = $derived(opt ? historyPlot(evals, { ...PLOT, sense: opt.objective.sense }) : null);
const study1 = $derived(
  opt?.method === "study" && opt.variables.length === 1 && opt.variables[0]?.kind === "continuous",
);
const study2 = $derived(
  opt?.method === "study" &&
    opt.variables.length === 2 &&
    opt.variables.every((v) => v.kind === "continuous"),
);
const curve = $derived(study1 ? responseCurve(evals, 0, PLOT) : null);
const map = $derived(study2 ? responseMap(evals, [0, 1]) : null);
const lut = $derived(buildLut(COLORMAPS[colormap]));
function mapColor(tv: number): string {
  const k = Math.round(tv * 255) * 4;
  return `rgb(${lut[k]} ${lut[k + 1]} ${lut[k + 2]})`;
}
const progressText = $derived(
  opt?.running ? t("opt.progress", { n: evals.length, budget: opt.budget || "…" }) : "",
);
const hints = $derived.by(() => {
  if (!opt || opt.running) return [] as string[];
  const out: string[] = [];
  opt.diagnosis.forEach((d, i) => {
    const v = opt.variables[i];
    if (v?.kind !== "continuous" || !d.gridLimited) return;
    const q = qOfUnit(v.unit);
    const u = (x: number) => `${show(x, q)}${q ? ` ${unitOf(q)}` : ""}`;
    out.push(
      d.uncertainty === null
        ? t("opt.gridHintOpen", { name: v.label, r: u(v.resolution), nx: doc.grid.nx, ny: doc.grid.ny })
        : t("opt.gridHint", {
            name: v.label,
            r: u(v.resolution),
            u: u(d.uncertainty),
            nx: doc.grid.nx,
            ny: doc.grid.ny,
          }),
    );
  });
  return out;
});
let picked = $state<number[]>([]);
function togglePick(n: number) {
  picked = picked.includes(n) ? picked.filter((x) => x !== n) : [...picked, n];
}
const LEVEL_BADGE: Record<string, string> = { ok: "badge--ok", warn: "badge--warn", red: "badge--error" };

// Fokus im Dialog halten (Escape schließt), auch wenn der Abbrechen-Knopf nach dem Lauf verschwindet
let box = $state<HTMLElement | null>(null);
$effect(() => {
  if (!running && box && !box.contains(document.activeElement)) box.focus();
});
function onKey(e: KeyboardEvent) {
  if (e.key === "Escape") {
    e.preventDefault();
    onClose();
  }
}
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="ed-scrim" onkeydown={onKey} onpointerdown={(e) => e.target === e.currentTarget && onClose()}>
  <div class="dialog dialog--optimize" role="dialog" aria-modal="true" tabindex="-1" bind:this={box} aria-label={t("opt.title")} data-testid="optimize-dialog">
    <div class="dialog-head">
      {t("opt.title")}
      <button class="icon-btn" type="button" aria-label={t("opt.close")} title={t("opt.close")} data-testid="optimize-close" onclick={onClose}>
        <Icon name="close" />
      </button>
    </div>
    <div class="dialog-body ed-opt">
      <fieldset class="ed-opt-setup" disabled={running}>
        <div class="ed-opt-line">
          <span class="ed-cmp-label">{t("opt.method")}</span>
          <div class="segmented" role="group" aria-label={t("opt.method")}>
            <button type="button" aria-pressed={method === "optimize"} data-testid="optimize-method-optimize" onclick={() => (method = "optimize")}>{t("opt.methodOptimize")}</button>
            <button type="button" aria-pressed={method === "study"} data-testid="optimize-method-study" onclick={() => (method = "study")}>{t("opt.methodStudy")}</button>
          </div>
          <span class="help">{t("opt.base", { name: baseName })}</span>
        </div>

        <h3 class="ed-cmp-h">{t("opt.vars")}</h3>
        <div class="ed-opt-vars">
          {#each vars as v (v.key)}
            {@const c = choiceOf(v.id)}
            <div class="ed-opt-var" data-testid="optimize-var">
              <select class="select" aria-label={t("opt.var")} data-testid="optimize-var-target" value={v.id} onchange={(e) => setTarget(v, (e.currentTarget as HTMLSelectElement).value)}>
                {#each groups as g (g.label)}
                  {#if g.items.length > 0}
                    <optgroup label={g.label}>
                      {#each g.items as o (o.id)}<option value={o.id}>{bindingLabel(o)}</option>{/each}
                    </optgroup>
                  {/if}
                {/each}
              </select>
              {#if c?.binding.kind === "material"}
                <span class="help ed-opt-list">{t("opt.allMaterials", { n: Object.keys(doc.materials).length })}</span>
              {:else}
                <span class="input-wrap"><input class="input" type="text" inputmode="decimal" aria-label={t("opt.lo")} placeholder={t("opt.lo")} data-testid="optimize-var-lo" bind:value={v.lo} /><span class="unit">{unitOf(qOf(v.id))}</span></span>
                <span class="input-wrap"><input class="input" type="text" inputmode="decimal" aria-label={t("opt.hi")} placeholder={t("opt.hi")} data-testid="optimize-var-hi" bind:value={v.hi} /><span class="unit">{unitOf(qOf(v.id))}</span></span>
                {#if method === "study"}
                  <span class="input-wrap ed-opt-levels"><input class="input" type="number" min="2" max="101" aria-label={t("opt.levels")} data-testid="optimize-var-levels" bind:value={v.levels} /><span class="unit">{t("opt.levels")}</span></span>
                {/if}
              {/if}
              <button class="icon-btn" type="button" aria-label={t("opt.removeVar")} title={t("opt.removeVar")} disabled={vars.length <= 1} onclick={() => (vars = vars.filter((x) => x.key !== v.key))}>
                <Icon name="close" />
              </button>
            </div>
          {/each}
          <button class="btn btn--ghost btn--sm ed-opt-add" type="button" disabled={vars.length >= maxVars} data-testid="optimize-add-var" onclick={addVar}>
            <Icon name="plus" />{t("opt.addVar")}
          </button>
        </div>

        <h3 class="ed-cmp-h">{t("opt.objective")}</h3>
        <div class="ed-opt-line">
          <select class="select" aria-label={t("opt.objective")} data-testid="optimize-objective" bind:value={objKey}>
            {#each objectives as o (o.key)}<option value={o.key}>{objLabel(o)}</option>{/each}
          </select>
          <div class="segmented" role="group" aria-label={t("opt.sense")}>
            {#each ["min", "max", "target"] as const as s (s)}
              <button type="button" aria-pressed={sense === s} data-testid={`optimize-sense-${s}`} onclick={() => (sense = s)}>{t(`opt.sense.${s}`)}</button>
            {/each}
          </div>
          {#if sense === "target"}
            <span class="input-wrap"><input class="input" type="text" inputmode="decimal" aria-label={t("opt.targetValue")} placeholder={t("opt.targetValue")} data-testid="optimize-target" bind:value={targetText} /><span class="unit">{unitOf(rowQ(objKey))}</span></span>
          {/if}
          {#if objChoice?.group === "balance"}<span class="help">{t("opt.balanceHint")}</span>{/if}
        </div>

        <h3 class="ed-cmp-h">{t("opt.constraints")}</h3>
        <div class="ed-opt-vars">
          {#each cons as c (c.key)}
            <div class="ed-opt-var" data-testid="optimize-constraint">
              <select class="select" aria-label={t("opt.constraint")} bind:value={c.row}>
                {#each objectives as o (o.key)}<option value={o.key}>{objLabel(o)}</option>{/each}
              </select>
              <select class="select ed-opt-op" aria-label={t("opt.op")} bind:value={c.op}>
                <option value="<=">≤</option>
                <option value=">=">≥</option>
              </select>
              <span class="input-wrap"><input class="input" type="text" inputmode="decimal" aria-label={t("opt.limit")} placeholder={t("opt.limit")} bind:value={c.limit} /><span class="unit">{unitOf(rowQ(c.row))}</span></span>
              <button class="icon-btn" type="button" aria-label={t("opt.removeConstraint")} title={t("opt.removeConstraint")} onclick={() => (cons = cons.filter((x) => x.key !== c.key))}>
                <Icon name="close" />
              </button>
            </div>
          {/each}
          <button class="btn btn--ghost btn--sm ed-opt-add" type="button" data-testid="optimize-add-constraint" onclick={addCon}>
            <Icon name="plus" />{t("opt.addConstraint")}
          </button>
        </div>

        <div class="ed-opt-line ed-opt-run">
          {#if method === "optimize"}
            <label class="ed-cmp-field">
              <span class="ed-cmp-label">{t("opt.budget")}</span>
              <span class="input-wrap ed-opt-budget"><input class="input" type="number" min="1" placeholder={t("opt.budgetAuto")} data-testid="optimize-budget" bind:value={budgetText} /></span>
            </label>
          {/if}
          <label class="ed-opt-check"><input type="checkbox" bind:checked={countRed} data-testid="optimize-count-red" />{t("opt.countRed")}</label>
          <span class="help">{t("opt.runNote", { kind: t(run.kind === "steady" ? "res.steady" : "res.duration"), mode: t(run.mode === "accurate" ? "res.modeAccurate" : "res.modeInteractive") })}</span>
        </div>
      </fieldset>
      <div class="ed-opt-line">
        <span class="ed-cmp-spacer"></span>
        {#if running}
          <span class="ed-cmp-progress" role="status" data-testid="optimize-progress">
            {#if opt?.budget}<progress max={opt.budget} value={evals.length}></progress>{/if}
            {progressText}
          </span>
          <button class="btn" type="button" data-testid="optimize-cancel" onclick={onCancel}>{t("opt.cancel")}</button>
        {:else}
          <button class="btn btn--primary" type="button" data-testid="optimize-start" onclick={start}>{t("opt.start")}</button>
        {/if}
      </div>
      {#if error}<p class="help ed-cmp-failed" role="alert">{error}</p>{/if}
      {#if opt?.error}<p class="help ed-cmp-failed" role="alert">{opt.error}</p>{/if}

      {#if opt && evals.length > 0}
        <section class="ed-opt-results" aria-label={t("opt.result")}>
          <div class="ed-opt-summary" data-testid="optimize-summary">
            {#if opt.reason}<span class="ed-opt-reason" data-reason={opt.reason}>{t(`opt.reason.${opt.reason}`)}</span>{/if}
            {#if best}
              <span>{t("opt.bestSummary", { n: best.n, value: fmtValue(best.value) })}</span>
              <span class="help">{opt.variables.map((v, i) => `${v.label} = ${fmtX(best, i)}`).join(" · ")}</span>
            {/if}
          </div>
          {#each opt.warnings as w (w)}<p class="help ed-opt-warn">{w}</p>{/each}
          {#each hints as h (h)}<p class="help ed-opt-hint" data-testid="optimize-grid-hint">{h}</p>{/each}
          {#if !opt.running && opt.method === "optimize" && best}<p class="help">{t("opt.localHint")}</p>{/if}

          <h3 class="ed-cmp-h">{t("opt.history")}</h3>
          {#if history}
            <figure class="ed-opt-fig" data-testid="optimize-history">
              <svg viewBox={`-6 -6 ${PLOT.width + 12} ${PLOT.height + 12}`} role="img" aria-label={t("opt.historyHint")}>
                <rect class="ed-cmp-plot" x="0" y="0" width={PLOT.width} height={PLOT.height}></rect>
                {#if history.best}<path class="ed-opt-best-line" d={history.best}></path>{/if}
                {#each history.points as p (p.n)}
                  {#if p.invalid}
                    <path class="ed-opt-pt-invalid" d={`M${p.x - 3} ${p.y - 3}l6 6m0 -6l-6 6`}></path>
                  {:else}
                    <circle class="ed-opt-pt" class:is-best={p.isBest} cx={p.x} cy={p.y} r={p.isBest ? 3.5 : 2.5}></circle>
                  {/if}
                {/each}
              </svg>
              <figcaption class="ed-cmp-axis num">
                <span>{history.range ? `${fmtValue(history.range[0])} … ${fmtValue(history.range[1])}` : ""}</span>
                <span>{t("opt.historyHint")}</span>
              </figcaption>
            </figure>
          {/if}

          {#if curve && curve.points.length > 0}
            <h3 class="ed-cmp-h">{t("opt.response")}</h3>
            <figure class="ed-opt-fig" data-testid="optimize-curve">
              <svg viewBox={`-6 -6 ${PLOT.width + 12} ${PLOT.height + 12}`} role="img" aria-label={t("opt.response")}>
                <rect class="ed-cmp-plot" x="0" y="0" width={PLOT.width} height={PLOT.height}></rect>
                <path class="ed-cmp-line" data-series="1" d={curve.path}></path>
                {#each curve.points as p (p.n)}<circle class="ed-opt-pt" class:is-best={p.n === opt.best} cx={p.x} cy={p.y} r="2.5"></circle>{/each}
              </svg>
              <figcaption class="ed-cmp-axis num">
                <span>{opt.variables[0]?.label}: {fmtX({ ...evals[0], x: [curve.xRange[0]] } as OptimizeEntry, 0)} … {fmtX({ ...evals[0], x: [curve.xRange[1]] } as OptimizeEntry, 0)}</span>
                <span>{fmtValue(curve.yRange[0])} … {fmtValue(curve.yRange[1])}</span>
              </figcaption>
            </figure>
          {/if}
          {#if map && map.xs.length > 0 && map.ys.length > 0}
            <h3 class="ed-cmp-h">{t("opt.responseMap")}</h3>
            <figure class="ed-opt-fig" data-testid="optimize-map">
              <svg viewBox={`0 0 ${map.xs.length} ${map.ys.length}`} preserveAspectRatio="none" class="ed-opt-map" role="img" aria-label={t("opt.responseMap")}>
                {#each map.cells as c (c.n)}
                  {#if c.t === null}
                    <rect class="ed-opt-gap" x={c.i} y={map.ys.length - 1 - c.j} width="1" height="1"></rect>
                  {:else}
                    <rect x={c.i} y={map.ys.length - 1 - c.j} width="1" height="1" fill={mapColor(c.t)}></rect>
                  {/if}
                {/each}
                {#each map.cells.filter((c) => c.n === opt.best) as c (c.n)}
                  <rect class="ed-opt-map-best" x={c.i + 0.1} y={map.ys.length - 0.9 - c.j} width="0.8" height="0.8"></rect>
                {/each}
              </svg>
              <figcaption class="ed-cmp-axis num">
                <span>→ {opt.variables[0]?.label} · ↑ {opt.variables[1]?.label}</span>
                {#if map.range}<span>{fmtValue(map.range[0])} … {fmtValue(map.range[1])}</span>{/if}
              </figcaption>
            </figure>
          {/if}

          <div class="ed-opt-line">
            <h3 class="ed-cmp-h">{t("opt.table")}</h3>
            <span class="ed-cmp-spacer"></span>
            <button class="btn btn--ghost btn--sm" type="button" disabled={running || picked.length === 0} data-testid="optimize-adopt-selected" onclick={() => onAdopt({ evaluations: [...picked] })}>
              {t("opt.adoptSelected", { n: picked.length })}
            </button>
            <button class="btn btn--primary btn--sm" type="button" disabled={running || !best || best.invalid} data-testid="optimize-adopt" onclick={() => onAdopt({})}>
              {t("opt.adoptBest")}
            </button>
          </div>
          <div class="ed-cmp-scroll ed-opt-scroll">
            <table class="ed-cmp-table ed-opt-table" data-testid="optimize-table">
              <thead>
                <tr>
                  <th scope="col"><span class="ed-sr">{t("opt.select")}</span></th>
                  <th scope="col">#</th>
                  {#each opt.variables as v (v.label)}<th scope="col">{v.label}</th>{/each}
                  <th scope="col">{t("opt.col.value")}</th>
                  <th scope="col">{t("opt.col.level")}</th>
                  <th scope="col">{t("opt.col.phase")}</th>
                </tr>
              </thead>
              <tbody>
                {#each [...evals].reverse() as e (e.n)}
                  <tr class:is-invalid={e.invalid} data-testid="optimize-row">
                    <td><input type="checkbox" aria-label={`${t("opt.select")} ${e.n}`} disabled={e.invalid || running} checked={picked.includes(e.n)} onchange={() => togglePick(e.n)} /></td>
                    <th scope="row" class="num">{e.n}</th>
                    {#each opt.variables as v, i (v.label)}<td class="num">{fmtX(e, i)}</td>{/each}
                    <td class:is-best={e.n === opt.best}>
                      <span class="ed-cmp-value">{e.invalid && e.value === null ? t("opt.invalid") : fmtValue(e.value)}</span>
                      {#if e.n === opt.best}<span class="ed-cmp-best"><span aria-hidden="true">★</span> {t("res.best")}</span>{/if}
                      {#if e.invalid}<span class="ed-cmp-delta">{e.reason ?? t("opt.invalid")}</span>{/if}
                    </td>
                    <td>{#if e.level}<span class="badge {LEVEL_BADGE[e.level]}"><span class="dot"></span><span class="b-state">{t(`opt.level.${e.level}`)}</span></span>{/if}</td>
                    <td class="ed-opt-phase">{t(`opt.phase.${e.phase as "scan"}`)}</td>
                  </tr>
                {/each}
              </tbody>
            </table>
          </div>
        </section>
      {:else if !running}
        <p class="help" data-testid="optimize-empty">{t("opt.empty")}</p>
      {/if}
    </div>
  </div>
</div>
