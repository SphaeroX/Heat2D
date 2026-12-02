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

/** Zahl mit Einheit, z. B. „71,4 °C“. Einheiten sind sprachunabhängig (SI). */
export function formatQuantity(value: number, unit: string, locale: Locale, digits = 1): string {
  if (!Number.isFinite(value)) return EMPTY;
  return `${formatNumber(value, locale, digits)}${NBSP}${unit}`;
}
