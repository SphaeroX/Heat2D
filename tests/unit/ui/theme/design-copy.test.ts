import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

// editor.css übernimmt die Design-Blöcke wörtlich (docs/design.md). Geprüft werden die Blöcke aus
// Task_08, Task_09 und Task_10.

const root = resolve(import.meta.dirname, "../../../..");
const MARK = "/* === Materialbibliothek und Ränder (Task_08";
const MARK9 = "/* === Sensoren und Messwerte (Task_09";
const MARK10 = "/* === Visualisierung Wärme (Task_10";

function block(text: string, mark = MARK): string {
  const a = text.indexOf(mark);
  if (a < 0) return "fehlt";
  const rest = text.slice(a + mark.length);
  const b = rest.indexOf("/* ===");
  return (b < 0 ? rest : rest.slice(0, b)).trim();
}

describe("Design-Kopie", () => {
  it("Block „Materialbibliothek und Ränder“ in editor.css = Entwurf, nur Tokens (keine Hex-Farben)", () => {
    const design = block(readFileSync(resolve(root, "docs/design/haupt-editor.html"), "utf8"));
    const code = block(readFileSync(resolve(root, "src/ui/theme/editor.css"), "utf8"));
    expect(code).not.toBe("fehlt");
    expect(code).toBe(design);
    expect(code).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });

  it("Block „Sensoren und Messwerte“ (Task_09) in editor.css = Entwurf, nur Tokens", () => {
    const design = block(readFileSync(resolve(root, "docs/design/haupt-editor.html"), "utf8"), MARK9);
    const code = block(readFileSync(resolve(root, "src/ui/theme/editor.css"), "utf8"), MARK9);
    expect(code).not.toBe("fehlt");
    expect(code).toBe(design);
    expect(code).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });

  it("Block „Visualisierung Wärme“ (Task_10) in editor.css = Entwurf, nur Tokens", () => {
    const design = block(readFileSync(resolve(root, "docs/design/haupt-editor.html"), "utf8"), MARK10);
    const code = block(readFileSync(resolve(root, "src/ui/theme/editor.css"), "utf8"), MARK10);
    expect(code).not.toBe("fehlt");
    expect(code).toBe(design);
    expect(code).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });
});
