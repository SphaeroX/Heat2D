import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

// Block „Passpunkt-Spline“ (Task_57): editor.css übernimmt den Design-Block wörtlich, nur Tokens.
const root = resolve(import.meta.dirname, "../../../..");
const MARK = "/* === Passpunkt-Spline (Task_57";

function block(text: string): string {
  const a = text.indexOf(MARK);
  if (a < 0) return "fehlt";
  const rest = text.slice(a + MARK.length);
  const b = rest.indexOf("/* ===");
  return (b < 0 ? rest : rest.slice(0, b)).trim();
}

describe("Design-Kopie Passpunkt-Spline", () => {
  it("Block „Passpunkt-Spline“ in editor.css = Entwurf, nur Tokens", () => {
    const design = block(readFileSync(resolve(root, "docs/design/haupt-editor.html"), "utf8"));
    const code = block(readFileSync(resolve(root, "src/ui/theme/editor.css"), "utf8"));
    expect(code).not.toBe("fehlt");
    expect(code).toBe(design);
    expect(code).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(code).toContain(".ol-fit");
    expect(code).toContain(".ed-tool-hint");
  });
});
