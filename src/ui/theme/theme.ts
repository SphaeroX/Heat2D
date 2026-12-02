/** Theme-Einstellung des Nutzers („System/Dunkel/Hell“, docs/design.md Grundsatz 8). */
export type ThemePreference = "system" | "dark" | "light";
/** Tatsächlich angewandtes Theme (Wert von `data-theme`). */
export type Theme = "dark" | "light";

export const THEME_STORAGE_KEY = "heat2d.theme";

/** Gespeicherten Wert lesen; unbekannt oder leer → dunkel (Standard beim ersten Start). */
export function parseThemePreference(stored: string | null | undefined): ThemePreference {
  return stored === "system" || stored === "light" || stored === "dark" ? stored : "dark";
}

export function resolveTheme(pref: ThemePreference, systemPrefersDark: boolean): Theme {
  if (pref === "system") return systemPrefersDark ? "dark" : "light";
  return pref;
}

/** Der Umschalter in der Kopfleiste wechselt das sichtbare Theme. */
export function nextThemePreference(pref: ThemePreference, systemPrefersDark: boolean): ThemePreference {
  return resolveTheme(pref, systemPrefersDark) === "dark" ? "light" : "dark";
}
