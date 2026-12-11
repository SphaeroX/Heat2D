// Beschriftung und Zahlen der Vergleichstabelle im Bericht (Task_54) – wie die Vergleichsansicht (Task_52):
// Temperaturen in der Anzeigeeinheit mit 2 Nachkommastellen, Temperaturdifferenzen in K (bzw. °F), Leistungen je
// Meter Tiefe (W/m), Bilanzfehler in %, Δ relativ mit 1 Nachkommastelle.
import type { CompareRow, CompareTable } from "../../core/project/compare";
import { compareCsv } from "../../core/project/compare";
import { formatNumberLocale, formatQuantityValue, type TempUnit, toUnit } from "../../core/units/units";
import type { ReportLanguage, ReportTextKey } from "../texts";
import { reportText } from "../texts";

const NBSP = "\u00a0";

export type T = (key: ReportTextKey, vars?: Record<string, string | number>) => string;

export const textsOf =
  (lang: ReportLanguage): T =>
  (key, vars) =>
    reportText(lang, key, vars);

const isTemp = (r: Pick<CompareRow, "quantity">) => r.quantity === "temperature";
const isRelError = (r: Pick<CompareRow, "key">) => r.key === "balance.relError";

/** Beschriftung einer Zeile (Körper- und Sensornamen aus dem Ergebnis) */
export function rowLabel(t: T, r: Pick<CompareRow, "group" | "stat" | "name">): string {
  if (r.group === "field")
    return `${t("cmp.row.field")} · ${t(`cmp.stat.${r.stat as "max" | "mean" | "min"}`)}`;
  if (r.group === "body") return `${r.name} · ${t(`cmp.stat.${r.stat as "max" | "mean" | "min"}`)}`;
  if (r.group === "balance") return t(`cmp.balance.${r.stat as "supplied" | "removed" | "relError"}`);
  return r.name;
}

/** Einheit einer Zeile in der Anzeige */
export function rowUnit(temp: TempUnit, r: Pick<CompareRow, "quantity" | "key">): string {
  if (r.quantity === "temperature") return temp;
  if (r.quantity === "power") return "W/m";
  if (r.quantity === "speed") return "m/s";
  return isRelError(r) ? "%" : "";
}

/** SI → Zahl in der Anzeigeeinheit (CSV, Δ) */
export function shownValue(temp: TempUnit, r: Pick<CompareRow, "quantity" | "key">, si: number): number {
  if (isTemp(r)) return toUnit(si, "temperature", temp);
  return isRelError(r) ? 100 * si : si;
}

/** Wert mit Einheit; „–“ ohne Wert */
export function valueText(
  lang: ReportLanguage,
  temp: TempUnit,
  r: Pick<CompareRow, "quantity" | "key">,
  v: number | null,
): string {
  if (v === null || !Number.isFinite(v)) return "–";
  if (isTemp(r))
    return formatQuantityValue(v, "temperature", lang, { unit: temp, digits: 2, withUnit: true });
  const unit = rowUnit(temp, r);
  const n = formatNumberLocale(isRelError(r) ? 100 * v : Number(v.toPrecision(6)), lang, "auto");
  return unit ? `${n}${NBSP}${unit}` : n;
}

const signed = (s: string, v: number) => (v > 0 ? `+${s}` : s);

/** Δ absolut mit Einheit (Temperaturdifferenz in K bzw. °F) */
export function deltaText(
  lang: ReportLanguage,
  temp: TempUnit,
  r: Pick<CompareRow, "quantity" | "key">,
  d: number | null,
): string {
  if (d === null || !Number.isFinite(d)) return "–";
  if (isTemp(r)) {
    const f = temp === "°F";
    const v = f ? 1.8 * d : d;
    return `${signed(formatNumberLocale(v, lang, 2), v)}${NBSP}${f ? "°F" : "K"}`;
  }
  const unit = rowUnit(temp, r);
  const v = isRelError(r) ? 100 * d : Number(d.toPrecision(6));
  const n = signed(formatNumberLocale(v, lang, "auto"), v);
  return unit ? `${n}${NBSP}${unit}` : n;
}

/** Δ relativ in % (1 Nachkommastelle); „–“ ohne Bezugswert */
export function relText(lang: ReportLanguage, rel: number | null): string {
  if (rel === null || !Number.isFinite(rel)) return "–";
  const p = 100 * rel;
  return `${signed(formatNumberLocale(p, lang, 1), p)}${NBSP}%`;
}

/** Vergleichstabelle als CSV in Anzeigeeinheiten (wie „CSV“ der Vergleichsansicht) */
export function compareCsvText(
  table: CompareTable,
  lang: ReportLanguage,
  temp: TempUnit,
  caseName: (id: string) => string,
): string {
  const t = textsOf(lang);
  return compareCsv(table, {
    caseName,
    label: (r) => rowLabel(t, r),
    unit: (r) => rowUnit(temp, r),
    value: (r, v) => shownValue(temp, r, v),
    header: {
      key: t("cmp.metric"),
      quantity: t("cmp.quantity"),
      unit: t("cmp.unit"),
      delta: "Δ",
      rel: "Δ %",
    },
  });
}
