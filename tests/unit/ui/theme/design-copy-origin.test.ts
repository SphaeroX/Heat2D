import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

// Block „Ursprung und Änderungen“ (Task_51): editor.css übernimmt den Design-Block wörtlich, nur Tokens.
const root = resolve(import.meta.dirname, "../../../..");
const MARK = "/* === Ursprung und Änderungen (Task_51";

function block(text: string): string {
  const a = text.indexOf(MARK);
  if (a < 0) return "fehlt";
  const rest = text.slice(a + MARK.length);
  const b = rest.indexOf("/* ===");
  return (b < 0 ? rest : rest.slice(0, b)).trim();
}

describe("Design-Kopie Ursprung und Änderungen", () => {
  it("Block in editor.css = Entwurf, nur Tokens; Geisterkontur achromatisch und gestrichelt", () => {
    const design = block(readFileSync(resolve(root, "docs/design/haupt-editor.html"), "utf8"));
    const code = block(readFileSync(resolve(root, "src/ui/theme/editor.css"), "utf8"));
    expect(code).not.toBe("fehlt");
    expect(code).toBe(design);
    expect(code).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    const ghost = code.match(/\.ol-ghost \{[^}]*\}/)?.[0] ?? "";
    expect(ghost).toContain("var(--overlay-ink)");
    expect(ghost).toContain("stroke-dasharray");
    expect(ghost).not.toContain("--accent");
    for (const cls of [".ed-changes", ".ed-change", ".ed-case-count", ".ol-ghost-halo"])
      expect(code).toContain(cls);
    expect(code).toMatch(/\[data-density="touch"\] \.ed-change-main \{[^}]*var\(--touch-target\)/);
  });
});
