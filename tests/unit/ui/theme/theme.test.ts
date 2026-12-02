import { describe, expect, it } from "vitest";
import { nextThemePreference, parseThemePreference, resolveTheme } from "../../../../src/ui/theme/theme";

describe("Theme-Auflösung", () => {
  it("Standard ohne gespeicherte Einstellung ist dunkel (Design-Grundsatz 8)", () => {
    expect(parseThemePreference(null)).toBe("dark");
    expect(parseThemePreference("unsinn")).toBe("dark");
  });

  it("gespeicherte Werte werden übernommen", () => {
    expect(parseThemePreference("light")).toBe("light");
    expect(parseThemePreference("system")).toBe("system");
  });

  it("System folgt prefers-color-scheme", () => {
    expect(resolveTheme("system", true)).toBe("dark");
    expect(resolveTheme("system", false)).toBe("light");
    expect(resolveTheme("light", true)).toBe("light");
    expect(resolveTheme("dark", false)).toBe("dark");
  });

  it("Umschalter wechselt zwischen dunkel und hell", () => {
    expect(nextThemePreference("dark", true)).toBe("light");
    expect(nextThemePreference("light", true)).toBe("dark");
    expect(nextThemePreference("system", false)).toBe("dark");
  });
});
