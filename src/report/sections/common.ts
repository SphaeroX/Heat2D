// Gemeinsame Hilfen der Berichtsabschnitte (Task_29): Kontext, Zellen und Längen-/Temperaturtexte über die
// App-Formatierer (src/core/format) – kein zweiter Rechen- oder Formatierweg.
import { formatPower, formatSensorValue, type MeasureUnits } from "../../core/format/measure";
import { formatNumberLocale } from "../../core/units/units";
import type { Cell, ReportInput } from "../model";
import type { ReportOptions } from "../options";
import { type ReportLanguage, type ReportTextKey, reportText } from "../texts";

export const NBSP = " ";

export interface SectionContext {
  input: ReportInput;
  options: ReportOptions;
  lang: ReportLanguage;
  units: MeasureUnits;
  /** Kurzbericht: nur das Wesentliche je Abschnitt */
  short: boolean;
  t(key: ReportTextKey, vars?: Record<string, string | number>): string;
}

export function sectionContext(input: ReportInput, options: ReportOptions): SectionContext {
  const lang = options.language;
  return {
    input,
    options,
    lang,
    units: input.units,
    short: options.template === "short",
    t: (key, vars) => reportText(lang, key, vars),
  };
}

export const cell = (text: string, si?: number, unit?: string): Cell =>
  si === undefined ? { text } : unit === undefined ? { text, si } : { text, si, unit };

/** Zahl ohne Rundungsrauschen (6 signifikante Stellen), Sprachformat */
export const num = (v: number, lang: ReportLanguage): string =>
  formatNumberLocale(Number(v.toPrecision(6)), lang, "auto");

/** Länge in mm */
export const mm = (m: number, lang: ReportLanguage): string => num(m * 1000, lang);

export const lengthCell = (m: number, lang: ReportLanguage): Cell => cell(`${mm(m, lang)}${NBSP}mm`, m, "m");

/** Temperatur in der Anzeigeeinheit (wie die Sensorliste, 1 Nachkommastelle) */
export const tempText = (ctx: SectionContext, K: number): string =>
  formatSensorValue("thermometer", K, ctx.units, ctx.lang);

export const tempCell = (ctx: SectionContext, K: number): Cell => cell(tempText(ctx, K), K, "K");

/** Leistung je Meter Tiefe in der Anzeigeeinheit (W/m bzw. W) */
export const powerCell = (ctx: SectionContext, Wm: number): Cell =>
  cell(formatPower(Wm, ctx.units, ctx.lang), Wm, "W/m");
