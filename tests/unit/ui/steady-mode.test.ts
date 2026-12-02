import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { shortcutFor } from "../../../src/ui/editor/shortcuts";
import { formatScientific } from "../../../src/ui/i18n/format";
import { loadMode, MODE_STORAGE_KEY, saveMode } from "../../../src/ui/mode-setting";

// Task_11: Strg+Enter, Rückwärtsfehler-Anzeige, Modus als Browser-Einstellung, Design-Block.

const key = (k: string, mods: Partial<{ ctrlKey: boolean; metaKey: boolean }> = {}) => ({
  key: k,
  ctrlKey: false,
  shiftKey: false,
  altKey: false,
  metaKey: false,
  ...mods,
});

describe("Kürzel „stationär lösen“", () => {
  it("Strg+Enter bzw. Cmd+Enter = steady, Enter allein bleibt enter", () => {
    expect(shortcutFor(key("Enter", { ctrlKey: true }))).toEqual({ kind: "steady" });
    expect(shortcutFor(key("Enter", { metaKey: true }))).toEqual({ kind: "steady" });
    expect(shortcutFor(key("Enter"))).toEqual({ kind: "enter" });
  });
});

describe("formatScientific", () => {
  it("Mantisse mit Sprachformat und hochgestelltem Exponenten", () => {
    expect(formatScientific(8.2e-6, "de")).toBe("8,2 · 10⁻⁶");
    expect(formatScientific(8.2e-6, "en")).toBe("8.2 · 10⁻⁶");
    expect(formatScientific(1.25e12, "de", 2)).toBe("1,25 · 10¹²");
    expect(formatScientific(9.96e-5, "en")).toBe("1.0 · 10⁻⁴");
    expect(formatScientific(0, "de")).toBe("0");
    expect(formatScientific(Number.NaN, "de")).toBe("–");
  });
});

describe("Modus als Browser-Einstellung", () => {
  it("speichert und lädt; Unbekanntes und fehlender Speicher ergeben Interaktiv", () => {
    const m = new Map<string, string>();
    const store = {
      getItem: (k: string) => m.get(k) ?? null,
      setItem: (k: string, v: string) => void m.set(k, v),
    };
    expect(loadMode(store)).toBe("interactive");
    saveMode(store, "accurate");
    expect(m.get(MODE_STORAGE_KEY)).toBe("accurate");
    expect(loadMode(store)).toBe("accurate");
    m.set(MODE_STORAGE_KEY, "turbo");
    expect(loadMode(store)).toBe("interactive");
    expect(loadMode(null)).toBe("interactive");
    const broken = {
      getItem: () => {
        throw new Error("gesperrt");
      },
      setItem: () => {
        throw new Error("gesperrt");
      },
    };
    expect(loadMode(broken)).toBe("interactive");
    expect(() => saveMode(broken, "accurate")).not.toThrow();
  });
});

describe("Design-Kopie Task_11", () => {
  const root = resolve(import.meta.dirname, "../../..");
  const MARK = "/* === Stationär lösen und Modi (Task_11";
  const block = (text: string) => {
    const a = text.indexOf(MARK);
    if (a < 0) return "fehlt";
    const rest = text.slice(a + MARK.length);
    const b = rest.indexOf("/* ===");
    return (b < 0 ? rest : rest.slice(0, b)).trim().replace(/\r\n/g, "\n");
  };
  it("Block „Stationär lösen und Modi“ in editor.css = Entwurf, nur Tokens", () => {
    const design = block(readFileSync(resolve(root, "docs/design/haupt-editor.html"), "utf8"));
    const code = block(readFileSync(resolve(root, "src/ui/theme/editor.css"), "utf8"));
    expect(code).not.toBe("fehlt");
    expect(code).toBe(design);
    expect(code).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });
});
