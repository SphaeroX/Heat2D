import { formatNumberLocale, type NumberLocale as Locale } from "../units/units";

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

const SUPERSCRIPT: Record<string, string> = {
  "-": "⁻",
  "0": "⁰",
  "1": "¹",
  "2": "²",
  "3": "³",
  "4": "⁴",
  "5": "⁵",
  "6": "⁶",
  "7": "⁷",
  "8": "⁸",
  "9": "⁹",
};

/** Wissenschaftliche Schreibweise „8,2 · 10⁻⁶“ (z. B. Rückwärtsfehler des Lösers, Task_11). */
export function formatScientific(value: number, locale: Locale, digits = 1): string {
  if (!Number.isFinite(value)) return EMPTY;
  if (value === 0) return "0";
  const [m, e] = value.toExponential(digits).split("e") as [string, string];
  const exp = String(Number(e))
    .split("")
    .map((c) => SUPERSCRIPT[c] ?? c)
    .join("");
  return `${formatNumber(Number(m), locale, digits)} · 10${exp}`;
}

/**
 * Nachkommastellen für die Beschriftung einer Achse von `lo` bis `hi` (Task_83): drei signifikante Stellen des
 * größeren Betrags, mindestens aber eine signifikante Stelle der Spanne (Anfang und Ende unterscheiden sich).
 */
export function axisDecimals(lo: number, hi: number): number {
  const mag = Math.max(Math.abs(lo), Math.abs(hi));
  if (!(mag > 0) || !Number.isFinite(mag)) return 0;
  let d = 2 - Math.floor(Math.log10(mag));
  const span = Math.abs(hi - lo);
  if (span > 0 && Number.isFinite(span)) d = Math.max(d, Math.ceil(-Math.log10(span)));
  return Math.min(Math.max(d, 0), 12);
}

/** Anfang und Ende einer Achse als Text im Sprachformat mit gemeinsamer Nachkommastellenzahl (`axisDecimals`). */
export function formatAxisRange(lo: number, hi: number, locale: Locale): [string, string] {
  const d = axisDecimals(Number.isFinite(lo) ? lo : 0, Number.isFinite(hi) ? hi : 0);
  return [formatNumberLocale(lo, locale, d), formatNumberLocale(hi, locale, d)];
}
