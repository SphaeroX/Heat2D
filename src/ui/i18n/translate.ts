import { de, type MessageKey } from "./de";
import { en } from "./en";

export type Locale = "de" | "en";
export const LOCALES: readonly Locale[] = ["de", "en"];
export const LOCALE_STORAGE_KEY = "heat2d.locale";

const DICTS: Record<Locale, Record<MessageKey, string>> = { de, en };

export type Translate = (key: MessageKey, params?: Record<string, string | number>) => string;

export function createTranslator(locale: Locale): Translate {
  const dict = DICTS[locale];
  return (key, params) => {
    const text = dict[key];
    if (!params) return text;
    return text.replace(/\{(\w+)\}/g, (m, name: string) => (name in params ? String(params[name]) : m));
  };
}

/** Browser- oder gespeicherte Sprache → unterstützte Sprache. Ohne Angabe Deutsch. */
export function parseLocale(tag: string | null | undefined): Locale {
  if (!tag) return "de";
  return tag.toLowerCase().startsWith("de") ? "de" : "en";
}
