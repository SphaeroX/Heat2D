// Abschnitt „Energiebilanz und Genauigkeit“ (Task_29) und die Pflichthinweise des Berichts. Werte nur über die
// Funktionen der App (`summarizeBalance`, `accuracyOf`, `flowNumbers`, `runtimeWarnings`).
import { formatPercent, formatPower } from "../../core/format/measure";
import { formatInteger, formatNumber, formatScientific, formatSimTime } from "../../core/format/number";
import type { AccuracyCheck, AccuracyVerdict, BalanceSummary } from "../../sim/balance";
import { summarizeBalance } from "../../sim/balance";
import { accuracyOf, type FlowNumbers, flowNumbers } from "../../sim/metrics";
import { type AccuracyMode, MODES, runtimeWarnings } from "../../sim/modes";
import type { Block, ReportSection, VerdictRow } from "../model";
import { cell, num, powerCell, type SectionContext } from "./common";
import { currentValue } from "./sensors";

export interface Derived {
  balance: BalanceSummary | null;
  verdict: AccuracyVerdict | null;
  flow: FlowNumbers | null;
}

/** abgeleitete Größen einmal je Bericht (dieselben Aufrufe wie balance.get/metrics.get) */
export function derive(ctx: SectionContext): Derived {
  const { input } = ctx;
  const s = input.stats;
  const e = s?.energy;
  const balance = e && e.time > 0 ? summarizeBalance(e) : null;
  const verdict = s ? accuracyOf(input.doc, s, balance, input.mode) : null;
  const flow = s ? flowNumbers(input.doc, s, (id) => currentValue(ctx, id)) : null;
  return { balance, verdict, flow };
}

export const levelKey = {
  ok: "level.ok",
  warn: "level.warn",
  error: "level.error",
  none: "accuracy.levelNone",
} as const;

function checkRow(ctx: SectionContext, c: AccuracyCheck): VerdictRow {
  return verdictRow(ctx.t, ctx.lang, ctx.input.mode, c);
}

/** Zeile der Ampeltabelle für ein Kriterium (Schwellen des Modus); auch für Ergebnisse je Variante (Task_54) */
export function verdictRow(
  t: SectionContext["t"],
  lang: SectionContext["lang"],
  mode: AccuracyMode,
  c: AccuracyCheck,
): VerdictRow {
  const th = MODES[mode].thresholds;
  const pct = (v: number) => formatPercent(v, lang);
  let label: string;
  let value: string;
  let threshold: string;
  switch (c.key) {
    case "balance":
      label = t("balance.error");
      value = pct(c.value);
      threshold = `≤ ${pct(th.balance.ok)} / ≤ ${pct(th.balance.warn)}`;
      break;
    case "timeStep":
      label = t("balance.timeStep");
      value = `${formatNumber(c.value, lang, c.value < 10 ? 1 : 0)} × Δt_pos`;
      threshold = `≤ ${formatInteger(th.timeStep.ok, lang)} / ≤ ${formatInteger(th.timeStep.warn, lang)}`;
      break;
    case "resolution":
      label = t("balance.resolution");
      value = t("accuracy.layerValue", { n: formatInteger(c.value, lang) });
      threshold = `≥ ${formatInteger(th.resolution.ok, lang)} / ≥ ${formatInteger(th.resolution.warn, lang)}`;
      break;
    case "implicitStep":
      label = t("accuracy.implicitStep");
      value = pct(c.value);
      threshold = `≤ ${pct(th.implicitStep.ok)} / ≤ ${pct(th.implicitStep.warn)}`;
      break;
    default:
      label = t("accuracy.solver");
      value = t(c.level === "error" ? "accuracy.solverFailed" : "accuracy.solverOk");
      threshold = t("common.none");
  }
  return {
    key: c.key,
    label,
    value: cell(value, c.value),
    threshold,
    level: c.level,
    levelLabel: t(levelKey[c.level]),
  };
}

export function accuracySection(ctx: SectionContext, der: Derived): ReportSection {
  const { t, lang } = ctx;
  const blocks: Block[] = [];
  const v = der.verdict;
  if (v && v.level !== "none")
    blocks.push({
      kind: "verdict",
      level: v.level,
      label: `${t("accuracy.verdict")}: ${t(levelKey[v.level])}`,
      rows: v.checks.map((c) => checkRow(ctx, c)),
    });
  else blocks.push({ kind: "text", text: t("accuracy.none") });

  const b = der.balance;
  if (!b) blocks.push({ kind: "text", text: t("accuracy.noBalance") });
  else {
    const rel = {
      key: "relError",
      label: t("accuracy.relError"),
      value: cell(formatPercent(b.relError, lang), b.relError),
    };
    const err = {
      key: "error",
      label: t("balance.error"),
      value: cell(
        `${formatPower(b.errorPower, ctx.units, lang)} (${formatPercent(b.relError, lang)})`,
        b.errorPower,
        "W/m",
      ),
    };
    blocks.push({
      kind: "kv",
      rows: ctx.short
        ? [err]
        : [
            { key: "supplied", label: t("balance.supplied"), value: powerCell(ctx, b.suppliedPower) },
            { key: "removed", label: t("balance.removed"), value: powerCell(ctx, b.removedPower) },
            { key: "stored", label: t("balance.stored"), value: powerCell(ctx, b.storedPower) },
            err,
            rel,
            { key: "floor", label: t("accuracy.floor"), value: cell(formatPercent(b.floor, lang), b.floor) },
            {
              key: "window",
              label: t("accuracy.window"),
              value: cell(formatSimTime(b.window, lang), b.window, "s"),
            },
          ],
    });
  }

  const f = der.flow;
  if (f && !ctx.short) {
    const r = f.regime;
    const sci = (x: number) =>
      Math.abs(x) >= 1e4 || (Math.abs(x) < 0.01 && x !== 0)
        ? formatScientific(x, lang, 2)
        : num(Number(x.toPrecision(3)), lang);
    const rows = [
      { key: "pr", label: "Pr", value: cell(sci(r.pr), r.pr) },
      { key: "ra", label: "Ra", value: cell(sci(r.ra), r.ra) },
      { key: "re", label: "Re", value: cell(sci(r.re), r.re) },
      { key: "gr", label: "Gr", value: cell(sci(r.gr), r.gr) },
      {
        key: "layer",
        label: t("accuracy.layer"),
        value: cell(
          Number.isFinite(r.layerCells)
            ? t("accuracy.layerValue", { n: num(Number(r.layerCells.toFixed(1)), lang) })
            : t("common.none"),
          r.layerCells,
        ),
      },
      { key: "regime", label: t("accuracy.regime"), value: cell(t(`regime.${r.regime}`)) },
      ...f.nu.map((n) => ({
        key: `nu:${n.id}`,
        label: `Nu (${n.name})`,
        value: cell(sci(n.value), n.value),
      })),
    ];
    blocks.push({ kind: "text", text: t("accuracy.numbers") });
    blocks.push({ kind: "kv", rows });
  }
  return { id: "accuracy", title: t("section.accuracy"), blocks };
}

/** Pflichthinweise: 2D-Satz immer; Ampel nicht „gut“, Laufzeitwarnungen, Regime – in jeder Vorlage */
export function mandatoryWarnings(ctx: SectionContext, der: Derived): string[] {
  const { input, t, lang } = ctx;
  const depth = input.doc.depth ?? 1;
  const w = [
    ctx.units.power === "W" && depth !== 1
      ? t("warn.depth2dScaled", { depth: `${num(depth, lang)} m` })
      : t("warn.depth2d"),
  ];
  if (!input.stats) w.push(t("warn.noRuntime"));
  const lvl = der.verdict?.level;
  if (lvl === "warn") w.push(t("warn.accuracyCheck", { level: t("level.warn") }));
  if (lvl === "error") w.push(t("warn.accuracyUnreliable", { level: t("level.error") }));
  for (const rw of runtimeWarnings({
    flow: !!input.doc.flow,
    unsupported: !!input.stats?.flow?.unsupported,
    timeMode: input.timeMode,
  }))
    if (rw === "convectionOff") w.push(t("warn.convectionOff"));
  const r = der.flow?.regime;
  if (r?.boussinesqWarning) w.push(t("warn.boussinesq"));
  if (r?.regime === "turbulent") w.push(t("warn.turbulent"));
  if (input.steady && !input.steady.converged) w.push(t("warn.steadyFailed"));
  if ((input.stats?.solver?.failed ?? 0) > 0) w.push(t("warn.solverFailed"));
  return w;
}
