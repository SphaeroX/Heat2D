import { formatNumberLocale } from "../../core/units/units";
import type { Locale } from "./translate";

/** Geschütztes Leerzeichen zwischen Zahl und Einheit. */
const NBSP = " ";
const EMPTY = "–";

/** Zahl mit fester Nachkommastellenzahl; DE: Dezimalkomma und U+202F als Tausendertrenner (zentral: core/units). */
export function formatNumber(value: number, locale: Locale, digits = 1): string {
  return formatNumberLocale(value, locale, digits);
}

export function formatInteger(value: number, locale: Locale): string {
  return formatNumber(Math.round(value), locale, 0);
}

/** Simulierte Zeit als hh:mm:ss,d (DE) bzw. hh:mm:ss.d (EN); Stunden laufen über 24 hinaus. */
export function formatSimTime(seconds: number, locale: Locale): string {
  if (!Number.isFinite(seconds)) return EMPTY;
  const tenths = Math.round(Math.max(0, seconds) * 10);
  const d = tenths % 10;
  const s = Math.floor(tenths / 10);
  const pad = (v: number) => String(v).padStart(2, "0");
  const sep = locale === "de" ? "," : ".";
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}${sep}${d}`;
}

/** Zahl mit Einheit, z. B. „71,4 °C“. Einheiten sind sprachunabhängig (SI). */
export function formatQuantity(value: number, unit: string, locale: Locale, digits = 1): string {
  if (!Number.isFinite(value)) return EMPTY;
  return `${formatNumber(value, locale, digits)}${NBSP}${unit}`;
}
