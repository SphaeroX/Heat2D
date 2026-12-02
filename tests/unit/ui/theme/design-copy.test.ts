import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

// editor.css übernimmt die Design-Blöcke wörtlich (docs/design.md). Geprüft wird der Block aus Task_08.

const root = resolve(import.meta.dirname, "../../../..");
const MARK = "/* === Materialbibliothek und Ränder (Task_08";

function block(text: string): string {
  const a = text.indexOf(MARK);
  if (a < 0) return "fehlt";
  const rest = text.slice(a + MARK.length);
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
});
