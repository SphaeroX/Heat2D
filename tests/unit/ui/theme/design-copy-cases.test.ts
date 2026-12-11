import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

// Block „Varianten“ (Task_50): editor.css übernimmt den Design-Block wörtlich, nur Tokens.
const root = resolve(import.meta.dirname, "../../../..");
const MARK = "/* === Varianten (Task_50";

function block(text: string): string {
  const a = text.indexOf(MARK);
  if (a < 0) return "fehlt";
  const rest = text.slice(a + MARK.length);
  const b = rest.indexOf("/* ===");
  return (b < 0 ? rest : rest.slice(0, b)).trim();
}

describe("Design-Kopie Varianten", () => {
  it("Block „Varianten“ in editor.css = Entwurf, nur Tokens", () => {
    const design = block(readFileSync(resolve(root, "docs/design/haupt-editor.html"), "utf8"));
    const code = block(readFileSync(resolve(root, "src/ui/theme/editor.css"), "utf8"));
    expect(code).not.toBe("fehlt");
    expect(code).toBe(design);
    expect(code).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    for (const cls of [".ed-cases", ".ed-case", ".ed-case-from", ".ed-case-mark", ".has-cases"])
      expect(code).toContain(cls);
    // Touch-Dichte: Reiter mindestens so hoch wie das Touch-Ziel
    expect(code).toMatch(/\[data-density="touch"\] \.ed-case \{[^}]*var\(--touch-target\)/);
  });
});
