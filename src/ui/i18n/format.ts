import type { Locale } from "./translate";

/** Schmales geschütztes Leerzeichen (U+202F): Tausendertrenner im Deutschen (docs/design.md). */
const NNBSP = " ";
/** Geschütztes Leerzeichen zwischen Zahl und Einheit. */
const NBSP = " ";
const MINUS = "−";
const EMPTY = "–";

const INTL_LOCALE: Record<Locale, string> = { de: "de-DE", en: "en-GB" };

const cache = new Map<string, Intl.NumberFormat>();
function formatter(locale: Locale, digits: number): Intl.NumberFormat {
  const key = `${locale}:${digits}`;
  let f = cache.get(key);
  if (!f) {
    f = new Intl.NumberFormat(INTL_LOCALE[locale], {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
      useGrouping: true,
    });
    cache.set(key, f);
  }
  return f;
}

/** Zahl mit fester Nachkommastellenzahl; DE: Dezimalkomma und U+202F als Tausendertrenner. */
export function formatNumber(value: number, locale: Locale, digits = 1): string {
  if (!Number.isFinite(value)) return EMPTY;
  const parts = formatter(locale, digits).formatToParts(value);
  return parts
    .map((p) => {
      if (p.type === "group") return locale === "de" ? NNBSP : ",";
      if (p.type === "minusSign") return MINUS;
      return p.value;
    })
    .join("");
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
