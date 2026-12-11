// Abschnitt „Optimierung“ des Vergleichsberichts (Task_55): Aufgabe, Stellgrößen mit Grenzen und Ergebnis in
// Anzeigeeinheiten, Konvergenzgraph (Zielwert je Auswertung, bester bisher als gestrichelte Treppe), die besten
// gültigen Auswertungen mit markiertem Optimum und ehrliche Grenzen (lokales Optimum, Gitter begrenzt die Feinheit).
// SVG nur mit Attributen und REPORT_THEME-Farben, damit HTML, Markdown-ZIP und pdfmake dasselbe Bild zeigen.
import { formatNumberLocale, type QuantityKind, toUnit } from "../../core/units/units";
import { xmlEscape } from "../graph-svg";
import type { Cell, ListItem, ReportSection } from "../model";
import { REPORT_THEME } from "../theme";
import type { CompareOptimization } from "./model";
import { rowLabel, valueText } from "./rows";
import type { CompareContext } from "./sections";

const NBSP = " ";
/** Zeilen der Tabelle „beste Auswertungen“ */
const BEST_ROWS = 10;

type Variable = CompareOptimization["variables"][number];
type Evaluation = CompareOptimization["evaluations"][number];

/** SI-Einheit der Stellgröße → Größe der Anzeige (Länge in mm, Winkel in °, Temperatur in der Berichtseinheit) */
const QUANTITY: Record<string, QuantityKind> = {
  m: "length",
  rad: "angle",
  K: "temperature",
};
const DISPLAY: Partial<Record<QuantityKind, string>> = { length: "mm", angle: "°" };

function varText(ctx: CompareContext, v: Variable, si: number, diff = false): string {
  if (v.kind === "discrete") return v.options?.[Math.round(si)] ?? String(Math.round(si));
  const q = QUANTITY[v.unit];
  const temp = ctx.input.units.temperature;
  let unit = v.unit;
  let x = si;
  if (q === "temperature") {
    // Schritte und Unsicherheiten sind Differenzen: K (bzw. °F-Spanne)
    unit = diff ? (temp === "°F" ? "°F" : "K") : temp;
    x = diff ? (temp === "°F" ? (si * 9) / 5 : si) : toUnit(si, "temperature", temp);
  } else if (q) {
    unit = DISPLAY[q] ?? v.unit;
    x = toUnit(si, q, unit);
  }
  const n = formatNumberLocale(Number(x.toPrecision(4)), ctx.lang, "auto");
  return unit ? `${n}${NBSP}${unit}` : n;
}

/** Zielfunktion zum Sortieren (kleiner = besser) */
function score(o: CompareOptimization, e: Evaluation): number {
  const v = e.value as number;
  if (o.objective.sense === "max") return -v;
  if (o.objective.sense === "target") return Math.abs(v - (o.objective.target ?? 0));
  return v;
}

function ranked(o: CompareOptimization): Evaluation[] {
  return o.evaluations
    .filter((e) => !e.invalid && e.value !== null)
    .sort(
      (a, b) =>
        Number(b.n === o.best) - Number(a.n === o.best) ||
        Number(b.feasible) - Number(a.feasible) ||
        score(o, a) - score(o, b) ||
        a.n - b.n,
    );
}

const f2 = (v: number) => Number(v.toFixed(2));
const PAD = { left: 64, right: 12, top: 10, bottom: 28 };

/** Konvergenzgraph: Punkte je Auswertung (ungültige als ×), bester bisher als gestrichelte Treppe */
export function convergenceSvg(
  ctx: CompareContext,
  o: CompareOptimization,
): { svg: string; width: number; height: number } {
  const C = REPORT_THEME.color;
  const fs = REPORT_THEME.size.small;
  const { width, height } = REPORT_THEME.graph;
  const x0 = PAD.left;
  const y0 = PAD.top;
  const x1 = width - PAD.right;
  const y1 = height - PAD.bottom;
  const ev = o.evaluations;
  const vals = ev.filter((e) => !e.invalid && e.value !== null).map((e) => e.value as number);
  const lo = vals.length ? Math.min(...vals) : 0;
  const hi = vals.length ? Math.max(...vals) : 1;
  const xAt = (i: number) => (ev.length > 1 ? x0 + (i * (x1 - x0)) / (ev.length - 1) : (x0 + x1) / 2);
  const yAt = (v: number) => (hi > lo ? y1 - ((v - lo) / (hi - lo)) * (y1 - y0) : (y0 + y1) / 2);
  const row = ctx.input.optimization?.objectiveRow;
  const label = (v: number) =>
    row
      ? valueText(ctx.lang, ctx.input.units.temperature, row, v)
      : formatNumberLocale(Number(v.toPrecision(4)), ctx.lang, "auto");
  const out: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="Roboto, Helvetica, Arial, sans-serif" font-size="${fs}">`,
    `<rect x="0" y="0" width="${width}" height="${height}" fill="#FFFFFF"/>`,
    `<rect x="${x0}" y="${y0}" width="${x1 - x0}" height="${y1 - y0}" fill="none" stroke="${C.border}" stroke-width="0.75"/>`,
    `<text x="${x0 - 4}" y="${f2(y0 + fs / 3)}" fill="${C.textSecondary}" text-anchor="end">${xmlEscape(label(hi))}</text>`,
    `<text x="${x0 - 4}" y="${f2(y1 + fs / 3)}" fill="${C.textSecondary}" text-anchor="end">${xmlEscape(label(lo))}</text>`,
    `<text x="${x0}" y="${y1 + 14}" fill="${C.textSecondary}" text-anchor="start">1</text>`,
    `<text x="${x1}" y="${y1 + 14}" fill="${C.textSecondary}" text-anchor="end">${ev.length}</text>`,
    `<text x="${(x0 + x1) / 2}" y="${y1 + 14}" fill="${C.textSecondary}" text-anchor="middle">${xmlEscape(ctx.t("cmp.opt.axis"))}</text>`,
  ];
  // bester bisher
  const byN = new Map(ev.map((e) => [e.n, e]));
  let d = "";
  let last: number | null = null;
  ev.forEach((e, i) => {
    const b = byN.get(e.bestSoFar);
    if (!b || b.invalid || b.value === null) return;
    const y = f2(yAt(b.value));
    const x = f2(xAt(i));
    if (last === null) d = `M${x} ${y}`;
    else if (y !== last) d += `H${x}V${y}`;
    last = y;
  });
  if (d) {
    d += `H${f2(x1)}`;
    out.push(
      `<path d="${d}" fill="none" stroke="${C.accent}" stroke-width="1.25" stroke-dasharray="${REPORT_THEME.dash[1]}"/>`,
    );
  }
  ev.forEach((e, i) => {
    const x = f2(xAt(i));
    if (e.invalid || e.value === null) {
      const y = f2(y1 - 3);
      out.push(
        `<path d="M${f2(x - 2.5)} ${f2(y - 2.5)}L${f2(x + 2.5)} ${f2(y + 2.5)}M${f2(x + 2.5)} ${f2(y - 2.5)}L${f2(x - 2.5)} ${f2(y + 2.5)}" fill="none" stroke="${C.error}" stroke-width="1"/>`,
      );
    } else {
      const best = e.n === o.best;
      out.push(
        `<circle cx="${x}" cy="${f2(yAt(e.value))}" r="${best ? 3.5 : 2}" fill="${best ? C.ok : C.series[0]}"${best ? ` stroke="${C.text}" stroke-width="0.75"` : ""}/>`,
      );
    }
  });
  out.push("</svg>");
  return { svg: out.join(""), width, height };
}

export function optimizationSection(ctx: CompareContext): ReportSection | null {
  const o = ctx.input.optimization;
  if (!o || o.evaluations.length === 0) return null;
  const { t } = ctx;
  const temp = ctx.input.units.temperature;
  const row = o.objectiveRow;
  const objLabel = row ? rowLabel(t, row) : o.objective.key;
  const value = (v: number | null) =>
    row
      ? valueText(ctx.lang, temp, row, v)
      : v === null
        ? "–"
        : formatNumberLocale(Number(v.toPrecision(6)), ctx.lang, "auto");
  const valid = o.evaluations.filter((e) => !e.invalid).length;
  const best = o.evaluations.find((e) => e.n === o.best) ?? null;
  const sense =
    o.objective.sense === "target"
      ? t("cmp.opt.sense.target", { value: value(o.objective.target ?? null) })
      : t(`cmp.opt.sense.${o.objective.sense}`);
  const kv: { key: string; label: string; value: Cell }[] = [
    { key: "method", label: t("cmp.opt.method"), value: { text: t(`cmp.opt.method.${o.method}`) } },
    { key: "base", label: t("cmp.opt.base"), value: { text: `„${o.baseName}“` } },
    { key: "objective", label: t("cmp.opt.objective"), value: { text: `${objLabel} (${sense})` } },
  ];
  if (o.constraints.length > 0)
    kv.push({
      key: "constraints",
      label: t("cmp.opt.constraints"),
      value: {
        text: o.constraints
          .map(
            (c) =>
              `${c.key} ${c.op === "<=" ? "≤" : "≥"} ${formatNumberLocale(Number(c.limit.toPrecision(6)), ctx.lang, "auto")}`,
          )
          .join("; "),
      },
    });
  kv.push({
    key: "evaluations",
    label: t("cmp.opt.evaluations"),
    value: { text: t("cmp.opt.evaluationsValue", { n: o.evaluations.length, valid }) },
  });
  if (o.reason)
    kv.push({ key: "reason", label: t("cmp.opt.reason"), value: { text: t(`cmp.opt.reason.${o.reason}`) } });
  if (best)
    kv.push({
      key: "best",
      label: t("cmp.opt.best"),
      value: { text: t("cmp.opt.bestValue", { n: best.n, value: value(best.value) }) },
    });

  const vars = o.variables.map((v, i): Cell[] => {
    const d = o.diagnosis[i];
    const cont = v.kind === "continuous";
    return [
      { text: v.label },
      {
        text: cont
          ? `${varText(ctx, v, v.lo)} … ${varText(ctx, v, v.hi)}`
          : t("cmp.opt.options", { n: v.options?.length ?? v.steps }),
      },
      { text: cont ? varText(ctx, v, v.resolution, true) : "–" },
      { text: best ? varText(ctx, v, best.x[i] as number) : "–" },
      { text: cont && d?.uncertainty != null ? `±${varText(ctx, v, d.uncertainty, true)}` : "–" },
    ];
  });

  const top = ranked(o).slice(0, BEST_ROWS);
  const bestRows = top.map((e): Cell[] => {
    const v: Cell = { text: value(e.value) };
    if (e.n === o.best) v.mark = "best";
    const r: Cell[] = [
      { text: String(e.n) },
      ...o.variables.map((x, i) => ({ text: varText(ctx, x, e.x[i] as number) })),
      v,
    ];
    if (o.constraints.length > 0) r.push({ text: t(e.feasible ? "common.yes" : "common.no") });
    return r;
  });

  const g = convergenceSvg(ctx, o);
  const limits: ListItem[] = [
    { text: t(o.method === "study" ? "cmp.opt.limit.study" : "cmp.opt.limit.local") },
    { text: t("cmp.opt.limit.grid", { nx: o.grid.nx, ny: o.grid.ny }) },
    { text: t("cmp.opt.limit.same") },
  ];
  o.variables.forEach((v, i) => {
    const d = o.diagnosis[i];
    if (v.kind === "continuous" && d?.gridLimited)
      limits.push({
        text:
          d.uncertainty != null
            ? t("cmp.opt.limit.var", { name: v.label, u: `±${varText(ctx, v, d.uncertainty, true)}` })
            : t("cmp.opt.limit.varOpen", { name: v.label }),
      });
  });

  return {
    id: "optimization",
    title: t("cmp.section.optimization"),
    blocks: [
      { kind: "kv", rows: kv },
      {
        kind: "table",
        id: "opt-vars",
        columns: [
          t("cmp.opt.col.variable"),
          t("cmp.opt.col.range"),
          t("cmp.opt.col.step"),
          t("cmp.opt.col.best"),
          t("cmp.opt.col.uncertainty"),
        ],
        numeric: [false, true, true, true, true],
        rows: vars,
      },
      { kind: "svg", id: "opt-history", ...g, caption: t("cmp.opt.historyCaption", { name: objLabel }) },
      {
        kind: "table",
        id: "opt-best",
        columns: [
          "#",
          ...o.variables.map((v) => v.label),
          objLabel,
          ...(o.constraints.length > 0 ? [t("cmp.opt.col.feasible")] : []),
        ],
        numeric: [true, ...o.variables.map(() => true), true, ...(o.constraints.length > 0 ? [false] : [])],
        rows: bestRows,
      },
      { kind: "list", items: limits },
    ],
  };
}
