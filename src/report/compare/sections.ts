// Abschnitte des Vergleichsberichts (Task_54). Zahlen nur aus den festgehaltenen Ergebnissen (`CaseResult`) und
// der Vergleichstabelle (`compareTable`, = case.compare); Texte über den Berichts-Textkatalog (DE/EN).

import { formatInteger, formatSimTime } from "../../core/format/number";
import type { CompareRow, CompareTable } from "../../core/project/compare";
import { sortCases } from "../../core/project/compare";
import type { ResolvedChoice } from "../../core/project/compare-choice";
import { diffScenes, type SceneDiff } from "../../core/project/diff";
import { differenceField } from "../../core/project/field";
import { sliceCaseName } from "../../core/project/mesh-slices";
import { type CaseResult, type ResultStatus, resultField } from "../../core/project/results";
import { isMeshSliceOrigin } from "../../core/project/slice-origin";
import type { ProjectCase } from "../../core/project/types";
import type { ScaledField } from "../../core/scene/color-scales";
import { formatNumberLocale, formatQuantityValue } from "../../core/units/units";
import { scaleDisplay } from "../../render/scale-display";
import type { AccuracyLevel } from "../../sim/balance";
import type { Block, Cell, ListItem, ReportAttachment, ReportSection } from "../model";
import { levelKey, verdictRow } from "../sections/accuracy";
import { reportDate } from "../sections/scene";
import type { CompareImageSet } from "./figures";
import { COMPARE_PLOT, compareSensorSvg } from "./graph";
import { legendRange, legendSvg } from "./legend";
import type { ChangeText, CompareReportInput, CompareReportOptions } from "./model";
import { deltaText, relText, rowLabel, rowUnit, type T, valueText } from "./rows";
import { sensorCurves } from "./view";

const NBSP = "\u00a0";
/** Varianten je Tabellenstück (A4 hoch, 8,5 pt) */
export const CASES_PER_TABLE = 5;

export interface CompareContext {
  input: CompareReportInput;
  options: CompareReportOptions;
  lang: "de" | "en";
  t: T;
  /** Vergleichstabelle nach der Auswahl (Kennwert-Gruppen, Sensoren; Task_85) */
  table: CompareTable;
  /** ungefilterte Tabelle für die Rangfolge nach der Zielgröße */
  rankTable: CompareTable;
  /** vervollständigte Auswahl (Bildgrößen, Sensoren, Gruppen) */
  choice: ResolvedChoice;
  /** gezeigte Varianten in Reihenfolge */
  cases: ProjectCase[];
  status: Record<string, ResultStatus>;
  name(id: string | null): string;
}

const cell = (text: string, si?: number | null, unit?: string): Cell => {
  const c: Cell = { text };
  if (si !== undefined && si !== null && Number.isFinite(si)) {
    c.si = si;
    if (unit !== undefined) c.unit = unit;
  }
  return c;
};

const SI_UNIT: Record<CompareRow["quantity"], string> = {
  temperature: "K",
  power: "W/m",
  speed: "m/s",
  ratio: "",
};
const siUnit = (r: CompareRow) => SI_UNIT[r.quantity] || undefined;

const STATUS_LEVEL: Record<ResultStatus, AccuracyLevel> = { current: "ok", stale: "warn", missing: "none" };

function statusCell(ctx: CompareContext, id: string): Cell {
  const s = ctx.status[id] ?? "missing";
  return { text: ctx.t(`cmp.status.${s}`), level: STATUS_LEVEL[s] };
}

function accuracyCell(ctx: CompareContext, r: CaseResult | undefined): Cell {
  const level = r?.accuracy.level ?? "none";
  return { text: ctx.t(levelKey[level]), level };
}

/** Kopfzeile einer Variantenspalte: Name, „Bezug“, Status ungleich aktuell */
function columnName(ctx: CompareContext, id: string): string {
  const tags: string[] = [];
  if (id === ctx.table.reference) tags.push(ctx.t("cmp.refTag"));
  const s = ctx.status[id] ?? "missing";
  if (s !== "current") tags.push(ctx.t(`cmp.status.${s}`));
  return tags.length ? `${ctx.name(id)} (${tags.join(", ")})` : ctx.name(id);
}

function runText(ctx: CompareContext): string {
  const run = ctx.input.project.run ?? { kind: "steady", mode: "interactive" };
  return run.kind === "duration"
    ? ctx.t("cmp.runDuration", { t: formatSimTime(run.duration ?? 0, ctx.lang) })
    : ctx.t("cmp.runSteady");
}
const modeText = (ctx: CompareContext) =>
  ctx.t((ctx.input.project.run?.mode ?? "interactive") === "accurate" ? "mode.accurate" : "mode.interactive");

function stateText(ctx: CompareContext, r: CaseResult): string {
  if (r.settings.kind === "steady") return ctx.t(r.steady ? "cmp.steadyOk" : "cmp.steadyFail");
  return ctx.t("cmp.transientAt", { t: formatSimTime(r.time, ctx.lang) });
}
const backendText = (ctx: CompareContext, r: CaseResult) =>
  ctx.t(r.backend === "cpu" ? "cmp.backendCpu" : "cmp.backendGpu");
const gridText = (ctx: CompareContext, r: CaseResult) =>
  `${formatInteger(r.grid.nx, ctx.lang)} × ${formatInteger(r.grid.ny, ctx.lang)}`;

// ------------------------------------------------------------------ 1. Kopf

export function headSection(ctx: CompareContext): ReportSection {
  const { t, input, lang } = ctx;
  const rows: Extract<Block, { kind: "kv" }>["rows"] = [];
  if (ctx.options.author.trim())
    rows.push({ key: "author", label: t("head.author"), value: cell(ctx.options.author) });
  rows.push({ key: "date", label: t("head.date"), value: cell(reportDate(input.now, lang)) });
  rows.push({ key: "project", label: t("cmp.project"), value: cell(input.project.name) });
  rows.push({ key: "cases", label: t("cmp.cases"), value: cell(ctx.cases.map((c) => c.name).join(", ")) });
  rows.push({ key: "run", label: t("cmp.run"), value: cell(`${runText(ctx)} · ${modeText(ctx)}`) });
  rows.push({ key: "app", label: t("head.app"), value: cell(`Heat2D ${input.app.version}`) });
  rows.push({ key: "checksum", label: t("cmp.checksum"), value: cell(input.checksum.slice(0, 12)) });
  const runs: Cell[][] = ctx.cases.map((c) => {
    const r = c.result;
    return [
      cell(c.name),
      statusCell(ctx, c.id),
      cell(r ? stateText(ctx, r) : t("common.none")),
      cell(r ? backendText(ctx, r) : t("common.none")),
      cell(r ? gridText(ctx, r) : t("common.none")),
      accuracyCell(ctx, r),
    ];
  });
  const columns = [
    t("cmp.case"),
    t("cmp.status"),
    t("cmp.state"),
    t("cmp.backend"),
    t("scene.grid"),
    t("cmp.accuracy"),
  ];
  return {
    id: "head",
    title: t("cmp.section.head"),
    blocks: [
      { kind: "kv", rows },
      { kind: "table", id: "runs", columns, numeric: columns.map((_, i) => i === 4), rows: runs },
    ],
  };
}

// ------------------------------------------------------------------ 2. Übersicht

function chunks<X>(xs: readonly X[], n: number): X[][] {
  const out: X[][] = [];
  for (let i = 0; i < xs.length; i += n) out.push(xs.slice(i, i + n));
  return out;
}

export function overviewSection(ctx: CompareContext): ReportSection {
  const { t, lang, table, input } = ctx;
  const temp = input.units.temperature;
  const blocks: Block[] = [];
  const target = input.target;
  const targetRow = target ? ctx.rankTable.rows.find((r) => r.key === target.key) : undefined;
  const kv: Extract<Block, { kind: "kv" }>["rows"] = [
    { key: "reference", label: t("cmp.reference"), value: cell(ctx.name(table.reference)) },
  ];
  if (target && targetRow) {
    const unit = rowUnit(temp, targetRow);
    kv.push({
      key: "target",
      label: t("cmp.target"),
      value: cell(
        `${rowLabel(t, targetRow)}${unit ? ` (${unit})` : ""} · ${t(`cmp.dir.${target.direction}`)}`,
      ),
    });
  }
  blocks.push({ kind: "kv", rows: kv });

  if (!target) blocks.push({ kind: "text", text: t("cmp.noTarget") });
  else if (!targetRow) blocks.push({ kind: "text", text: t("cmp.targetUnknown", { key: target.key }) });
  else {
    const order = sortCases(ctx.rankTable, targetRow.key, target.direction === "max" ? "desc" : "asc");
    const better = (a: number, b: number) => (target.direction === "max" ? a > b : a < b);
    const values = targetRow.cells.filter((c) => c.value !== null).map((c) => c.value as number);
    const rows = order.map((id) => {
      const c = targetRow.cells.find((x) => x.id === id);
      const v = c?.value ?? null;
      const rank = v === null ? null : 1 + values.filter((w) => better(w, v)).length;
      const isRef = id === table.reference;
      const value: Cell = { ...cell(valueText(lang, temp, targetRow, v), v, siUnit(targetRow)) };
      if (c?.best) value.mark = "best";
      return [
        cell(rank === null ? "–" : formatInteger(rank, lang), rank),
        cell(ctx.name(id)),
        value,
        isRef || !c ? cell("–") : cell(deltaText(lang, temp, targetRow, c.delta), c.delta, siUnit(targetRow)),
        isRef || !c ? cell("–") : cell(relText(lang, c.rel), c.rel),
        statusCell(ctx, id),
        accuracyCell(ctx, ctx.cases.find((x) => x.id === id)?.result),
      ];
    });
    blocks.push({
      kind: "text",
      text: t("cmp.ranking", { target: rowLabel(t, targetRow), dir: t(`cmp.dir.${target.direction}`) }),
    });
    const columns = [
      t("cmp.rank"),
      t("cmp.case"),
      t("cmp.value"),
      t("cmp.delta"),
      t("cmp.rel"),
      t("cmp.status"),
      t("cmp.accuracy"),
    ];
    blocks.push({
      kind: "table",
      id: "ranking",
      columns,
      numeric: columns.map((_, i) => i === 0 || (i >= 2 && i <= 4)),
      rows,
    });
  }

  if (table.rows.length === 0) return { id: "overview", title: t("cmp.section.overview"), blocks };
  blocks.push({ kind: "text", text: t("cmp.values") });
  const head = (r: CompareRow): Cell[] => [{ text: rowLabel(t, r), key: r.key }, cell(rowUnit(temp, r))];
  chunks(table.cases, CASES_PER_TABLE).forEach((part, k) => {
    const idx = part.map((c) => table.cases.indexOf(c));
    blocks.push({
      kind: "table",
      id: `compare-${k + 1}`,
      columns: [t("cmp.metric"), t("cmp.unit"), ...part.map((c) => columnName(ctx, c.id))],
      numeric: [false, false, ...part.map(() => true)],
      rows: table.rows.map((r) => [
        ...head(r),
        ...idx.map((i) => {
          const c = r.cells[i];
          const out = cell(valueText(lang, temp, r, c?.value ?? null), c?.value ?? null, siUnit(r));
          if (c?.best) out.mark = "best";
          return out;
        }),
      ]),
    });
  });
  const others = table.cases.filter((c) => !c.reference);
  if (others.length > 0) {
    blocks.push({ kind: "text", text: t("cmp.deltas", { name: ctx.name(table.reference) }) });
    chunks(others, CASES_PER_TABLE).forEach((part, k) => {
      const idx = part.map((c) => table.cases.indexOf(c));
      blocks.push({
        kind: "table",
        id: `compare-delta-${k + 1}`,
        columns: [t("cmp.metric"), t("cmp.unit"), ...part.map((c) => columnName(ctx, c.id))],
        numeric: [false, false, ...part.map(() => true)],
        rows: table.rows.map((r) => [
          ...head(r),
          ...idx.map((i) => {
            const c = r.cells[i];
            if (!c || c.delta === null) return cell("–");
            return cell(`${deltaText(lang, temp, r, c.delta)} (${relText(lang, c.rel)})`, c.delta, siUnit(r));
          }),
        ]),
      });
    });
  }
  return { id: "overview", title: t("cmp.section.overview"), blocks };
}

// ------------------------------------------------------------------ 3. je Variante

const UNIT_LABEL: Record<string, string> = { "0.001": "mm", "0.01": "cm", "1": "m", "0.0254": "in" };

function originText(ctx: CompareContext, c: ProjectCase): string {
  const { t, lang } = ctx;
  const parts: string[] = [];
  const o = c.origin;
  if (o && isMeshSliceOrigin(o)) {
    const unit = UNIT_LABEL[String(o.unit)] ?? `× ${formatNumberLocale(o.unit, lang, "auto")} m`;
    parts.push(
      t("cmp.originSlice", { slice: sliceCaseName(o.axis, o.position, unit, lang), model: o.model.name }),
    );
  } else if (o) parts.push(t("cmp.originOther", { kind: o.kind }));
  if (c.basedOn !== undefined) {
    const base = ctx.input.project.cases.find((x) => x.id === c.basedOn);
    parts.push(base ? t("cmp.originCopy", { name: base.name }) : t("cmp.originGone", { id: c.basedOn }));
  }
  return parts.length ? parts.join("; ") : t("cmp.originRoot");
}

/** Kurzform der Änderungen ohne die Textzeilen der App: Name und Art je Eintrag */
export function changeSummary(t: T, d: SceneDiff): ChangeText[] {
  const status = (s: "added" | "removed" | "changed") => t(`cmp.chg.${s}`);
  const out: ChangeText[] = [];
  for (const s of d.shapes)
    out.push({
      name: s.name,
      status: s.status,
      details:
        s.status === "changed"
          ? [
              [
                ...new Set(s.changes.map((c) => (c.kind === "property" ? c.field : t(`cmp.chg.${c.kind}`)))),
              ].join(", "),
            ]
          : [status(s.status)],
    });
  for (const s of d.sensors) out.push({ name: s.name, status: s.status, details: [status(s.status)] });
  for (const c of d.scene)
    out.push({
      name: t("cmp.chg.scene", { field: c.field }),
      status: "changed",
      details: [status("changed")],
    });
  for (const o of d.objects) out.push({ name: o.name, status: o.status, details: [status(o.status)] });
  return out;
}

function changesBlocks(ctx: CompareContext, c: ProjectCase): Block[] {
  const { t } = ctx;
  const base = c.basedOn !== undefined ? ctx.input.project.cases.find((x) => x.id === c.basedOn) : undefined;
  if (!base) return [{ kind: "text", text: t("cmp.changesNoBase") }];
  const diff = diffScenes(base.scene, c.scene);
  const rows = ctx.input.describeChanges
    ? ctx.input.describeChanges(diff, base.scene, c.scene, ctx.lang)
    : changeSummary(t, diff);
  if (rows.length === 0) return [{ kind: "text", text: t("cmp.changesNone", { name: base.name }) }];
  const items: ListItem[] = rows.map((r) => ({ text: `${r.name}: ${r.details.join("; ")}` }));
  return [
    { kind: "text", text: t("cmp.changes", { name: base.name }) },
    { kind: "list", items },
  ];
}

function sensorText(ctx: CompareContext, unit: string, v: number | null): string {
  if (v === null || !Number.isFinite(v)) return "–";
  if (unit === "K")
    return formatQuantityValue(v, "temperature", ctx.lang, {
      unit: ctx.input.units.temperature,
      digits: 2,
      withUnit: true,
    });
  return `${formatNumberLocale(Number(v.toPrecision(6)), ctx.lang, "auto")}${NBSP}${unit}`;
}

export function caseSection(ctx: CompareContext, c: ProjectCase): ReportSection {
  const { t, lang, table, input } = ctx;
  const temp = input.units.temperature;
  const r = c.result;
  const status = ctx.status[c.id] ?? "missing";
  const blocks: Block[] = [];
  const kv: Extract<Block, { kind: "kv" }>["rows"] = [
    { key: "origin", label: t("cmp.origin"), value: cell(originText(ctx, c)) },
    { key: "status", label: t("cmp.status"), value: cell(t(`cmp.status.${status}`)) },
  ];
  if (r) {
    kv.push(
      { key: "state", label: t("cmp.state"), value: cell(stateText(ctx, r)) },
      { key: "backend", label: t("cmp.backend"), value: cell(backendText(ctx, r)) },
      { key: "grid", label: t("scene.grid"), value: cell(gridText(ctx, r)) },
    );
  }
  blocks.push({ kind: "kv", rows: kv });
  if (c.note.trim()) blocks.push({ kind: "text", text: `${t("cmp.note")}: ${c.note.trim()}` });
  if (status === "stale")
    blocks.push({ kind: "text", text: t("cmp.warn.stale", { name: c.name }), tone: "warn" });
  blocks.push(...changesBlocks(ctx, c));
  if (!r) {
    blocks.push({ kind: "text", text: t("cmp.noResult"), tone: "warn" });
    return { id: `case-${c.id}`, title: t("cmp.section.case", { name: c.name }), blocks };
  }
  const fig = input.figureIndex.field[c.id];
  const f = fig === undefined ? undefined : input.figures[fig];
  if (fig !== undefined && f)
    blocks.push({
      kind: "figure",
      index: fig,
      caption: t("cmp.figCaption", {
        name: c.name,
        scale: f.scale,
        lo: sensorText(ctx, "K", f.lo),
        hi: sensorText(ctx, "K", f.hi),
      }),
    });
  else blocks.push({ kind: "text", text: t("cmp.figNone") });

  const k = table.cases.findIndex((x) => x.id === c.id);
  const valueRows = table.rows
    .filter((row) => row.group === "field" || row.group === "body" || row.group === "metric")
    .map((row) => {
      const v = row.cells[k]?.value ?? null;
      return [{ text: rowLabel(t, row), key: row.key }, cell(valueText(lang, temp, row, v), v, siUnit(row))];
    })
    .filter((row) => row[1]?.si !== undefined);
  blocks.push({
    kind: "table",
    id: "case-values",
    columns: [t("cmp.caseValues"), t("cmp.value")],
    numeric: [false, true],
    rows: valueRows,
  });
  const sensors = ctx.choice.groups.includes("sensor")
    ? r.sensors.filter((s) => !ctx.choice.sensors || ctx.choice.sensors.includes(s.id))
    : [];
  if (sensors.length > 0) {
    const cols = [t("sensors.name"), t("cmp.final"), t("sensors.mean"), t("sensors.min"), t("sensors.max")];
    blocks.push({
      kind: "table",
      id: "case-sensors",
      columns: cols,
      numeric: cols.map((_, i) => i > 0),
      rows: sensors.map((s) => [
        { text: s.name, key: `sensor.${s.id}` },
        cell(sensorText(ctx, s.unit, s.value), s.value, s.unit),
        cell(sensorText(ctx, s.unit, s.mean), s.mean, s.unit),
        cell(sensorText(ctx, s.unit, s.min), s.min, s.unit),
        cell(sensorText(ctx, s.unit, s.max), s.max, s.unit),
      ]),
    });
  }
  const b = r.balance;
  const power = (v: number) => `${formatNumberLocale(Number(v.toPrecision(4)), lang, "auto")}${NBSP}W/m`;
  const showBalance = ctx.choice.groups.includes("balance"); // Task_85: Gruppe „Bilanz“
  if (showBalance && b)
    blocks.push({
      kind: "kv",
      rows: [
        { key: "supplied", label: t("balance.supplied"), value: cell(power(b.supplied), b.supplied, "W/m") },
        { key: "removed", label: t("balance.removed"), value: cell(power(b.removed), b.removed, "W/m") },
        { key: "stored", label: t("balance.stored"), value: cell(power(b.stored), b.stored, "W/m") },
        { key: "error", label: t("balance.error"), value: cell(power(b.error), b.error, "W/m") },
        {
          key: "relError",
          label: t("accuracy.relError"),
          value: cell(b.relError === null ? "–" : relText(lang, b.relError).replace(/^\+/, ""), b.relError),
        },
      ],
    });
  else if (showBalance) blocks.push({ kind: "text", text: t("cmp.noBalance") });
  const a = r.accuracy;
  if (a.level !== "none")
    blocks.push({
      kind: "verdict",
      level: a.level,
      label: `${t("accuracy.verdict")}: ${t(levelKey[a.level])}`,
      rows: a.checks.map((ch) => {
        const row = verdictRow(t, lang, r.settings.mode, {
          key: ch.key,
          level: ch.level,
          value: ch.value ?? Number.NaN,
        } as Parameters<typeof verdictRow>[3]);
        return ch.value === null ? { ...row, value: cell("–") } : row;
      }),
    });
  else blocks.push({ kind: "text", text: t("accuracy.none") });
  return { id: `case-${c.id}`, title: t("cmp.section.case", { name: c.name }), blocks };
}

// ------------------------------------------------------------------ 4. Differenzfelder, Sensoren

export function differencesSection(ctx: CompareContext): ReportSection {
  const { t, input, table } = ctx;
  const blocks: Block[] = [];
  const fields = ctx.choice.fields;
  const ref = ctx.cases.find((c) => c.id === table.reference);
  const fb = ref?.result ? resultField(ref.result) : null;
  const others = ctx.cases.filter((c) => c.id !== table.reference);
  if (others.length === 0) blocks.push({ kind: "text", text: t("cmp.diffNone") });
  else if (fields.length === 0) blocks.push({ kind: "text", text: t("cmp.diffNoFields") });
  for (const c of fields.includes("temperature") ? others : []) {
    const k = input.figureIndex.diff[c.id];
    const f = k === undefined ? undefined : input.figures[k];
    if (k !== undefined && f) {
      const span = input.units.temperature === "°F" ? 1.8 * f.hi : f.hi;
      const v = `±${formatNumberLocale(span, ctx.lang, 2)}${NBSP}${input.units.temperature === "°F" ? "°F" : "K"}`;
      blocks.push({
        kind: "figure",
        index: k,
        caption: t("cmp.diffCaption", { a: c.name, b: ctx.name(table.reference), v }),
      });
      continue;
    }
    const fa = c.result ? resultField(c.result) : null;
    const domain = fa && fb && !differenceField(fa, fb).ok;
    blocks.push({ kind: "text", text: t(domain ? "cmp.diffDomain" : "cmp.diffMissing", { a: c.name }) });
  }
  // Task_85: Differenzbilder der übrigen gewählten Größen nebeneinander
  for (const set of input.images ?? [])
    if (set.field !== "temperature" && fields.includes(set.field) && others.length > 0)
      blocks.push(diffGrid(ctx, set, others));
  return { id: "differences", title: t("cmp.section.differences"), blocks };
}

/** Abstand ±v in der Anzeigeeinheit der Größe (Temperatur, Taupunkt: K bzw. °F) */
function spanText(ctx: CompareContext, field: ScaledField, v: number): string {
  const temp = ctx.input.units.temperature;
  const d = scaleDisplay(field, temp, { min: -v, max: v });
  const x = d.toDisplay(v) - d.toDisplay(0);
  const unit = (field === "temperature" || field === "dewPoint") && temp !== "°F" ? "K" : d.unit;
  return `±${formatNumberLocale(Number(x.toPrecision(3)), ctx.lang, "auto")}${NBSP}${unit}`;
}

const qtyText = (ctx: CompareContext, f: ScaledField) => ctx.t(`cmp.qty.${f}`);

function diffGrid(ctx: CompareContext, set: CompareImageSet, others: readonly ProjectCase[]): Block {
  const { t, input } = ctx;
  const b = ctx.name(ctx.table.reference);
  return {
    kind: "figures",
    id: `diff-${set.field}`,
    items: others.map((c) => {
      const k = set.diff[c.id];
      if (typeof k === "number")
        return {
          index: k,
          caption: t("cmp.diffItem", {
            a: c.name,
            b,
            v: spanText(ctx, set.field, input.figures[k]?.hi ?? 0).slice(1),
          }),
        };
      if (k === "domain") return { index: null, caption: t("cmp.diffItemDomain", { a: c.name }) };
      return { index: null, caption: t(c.result ? "cmp.imgNoField" : "cmp.imgMissing", { name: c.name }) };
    }),
    caption: t("cmp.diffGridCaption", { qty: qtyText(ctx, set.field), ref: b }),
  };
}

// ------------------------------------------------------------------ Bildvergleich (Task_85)

/** Feldbilder je gewählter Größe nebeneinander mit Legende (gemeinsame bzw. feste Skala); null ohne Bildsätze */
export function imagesSection(ctx: CompareContext): ReportSection | null {
  const { t, lang, input } = ctx;
  const sets = (input.images ?? []).filter((s) => ctx.choice.fields.includes(s.field));
  if (sets.length === 0) return null;
  const blocks: Block[] = [];
  for (const set of sets) {
    const qty = qtyText(ctx, set.field);
    if (!set.scale) {
      blocks.push({ kind: "text", text: t("cmp.imgNone", { qty }) });
      continue;
    }
    const mode = t(set.scale.fixed ? "cmp.scaleFixed" : "cmp.scaleAuto");
    blocks.push({
      kind: "figures",
      id: `images-${set.field}`,
      items: ctx.cases.map((c) => {
        const k = set.images[c.id];
        if (k === undefined)
          return {
            index: null,
            caption: t(c.result ? "cmp.imgNoField" : "cmp.imgMissing", { name: c.name }),
          };
        const stale = ctx.status[c.id] === "stale";
        return { index: k, caption: stale ? `${c.name} · ${t("cmp.status.stale")}` : c.name };
      }),
      caption: t("cmp.imagesCaption", { qty, mode }),
    });
    const r = legendRange(set.field, input.units.temperature, set.scale.min, set.scale.max, lang);
    const g = legendSvg({
      colormap: set.colormap,
      label: t("cmp.legendLabel", { qty, unit: r.unit, mode }),
      lo: r.lo,
      hi: r.hi,
    });
    blocks.push({
      kind: "svg",
      id: `legend-${set.field}`,
      ...g,
      caption: t("cmp.legendCaption", { qty, mode, lo: r.lo, hi: r.hi }),
    });
    if (set.scale.mixed)
      blocks.push({
        kind: "text",
        text: t(set.scale.fixed ? "cmp.scaleMixedRef" : "cmp.scaleMixedAuto"),
        tone: "warn",
      });
  }
  return { id: "images", title: t("cmp.section.images"), blocks };
}

export function sensorsSection(ctx: CompareContext): ReportSection {
  const { t, input } = ctx;
  const shown = ctx.choice.sensors;
  const curves = sensorCurves(
    ctx.cases.map((c) => ({ id: c.id, name: c.name, ...(c.result ? { result: c.result } : {}) })),
    COMPARE_PLOT,
  ).filter((c) => !shown || shown.includes(c.id));
  const blocks: Block[] = [];
  for (const c of curves) {
    if (!c.lines.some((l) => l.d.includes("L"))) continue;
    const g = compareSensorSvg(c, input.units.temperature, ctx.lang, t("sensors.time"));
    blocks.push({
      kind: "svg",
      id: `sensor-${c.id}`,
      ...g,
      caption: t("cmp.sensorCaption", {
        name: c.name,
        unit: c.unit === "K" ? input.units.temperature : c.unit,
      }),
    });
  }
  if (blocks.length === 0) blocks.push({ kind: "text", text: t("cmp.sensorsNone") });
  return { id: "sensors", title: t("cmp.section.sensors"), blocks };
}

// ------------------------------------------------------------------ 5. Annahmen, Notizen, Anhang

export function assumptionsSection(ctx: CompareContext): ReportSection {
  const { t } = ctx;
  const items: ListItem[] = [
    { text: t("cmp.assume.same", { run: runText(ctx), mode: modeText(ctx) }) },
    { text: t("cmp.assume.values") },
    { text: t("cmp.assume.diff") },
    { text: t("cmp.assume.series") },
    { text: t("cmp.assume.power") },
    { text: t("assume.properties") },
    { text: t("assume.contact") },
    { text: t("assume.grid") },
    { text: t("assume.noStandard") },
  ];
  return { id: "assumptions", title: t("section.assumptions"), blocks: [{ kind: "list", items }] };
}

export function notesSection(ctx: CompareContext): ReportSection | null {
  const text = ctx.options.notes.trim();
  if (!text) return null;
  return { id: "notes", title: ctx.t("section.notes"), blocks: [{ kind: "text", text }] };
}

export function appendixSection(ctx: CompareContext, attachments: ReportAttachment[]): ReportSection {
  const { t } = ctx;
  const label = (a: ReportAttachment) =>
    a.mimeType === "text/csv" ? t("cmp.appendix.csv") : t("cmp.appendix.project");
  return {
    id: "appendix",
    title: t("section.appendix"),
    blocks: [{ kind: "list", items: attachments.map((a) => ({ text: `${a.name} – ${label(a)}` })) }],
  };
}

/** Pflichthinweise: 2D-Satz, veraltete/fehlende Ergebnisse, Ampel nicht „gut“ – in jeder Vorlage */
export function compareWarnings(ctx: CompareContext): string[] {
  const { t } = ctx;
  const w = [t("warn.depth2d")];
  for (const c of ctx.cases) {
    const s = ctx.status[c.id] ?? "missing";
    if (s === "stale") w.push(t("cmp.warn.stale", { name: c.name }));
    if (s === "missing") w.push(t("cmp.warn.missing", { name: c.name }));
    const lvl = c.result?.accuracy.level;
    if (lvl === "warn" || lvl === "error")
      w.push(t("cmp.warn.accuracy", { name: c.name, level: t(levelKey[lvl]) }));
  }
  return w;
}
