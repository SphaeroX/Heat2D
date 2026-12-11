import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

// Block „Optimieren“ (Task_55): editor.css übernimmt den Design-Block wörtlich, nur Tokens.
const root = resolve(import.meta.dirname, "../../../..");
const MARK = "/* === Optimieren (Task_55";

function block(text: string): string {
  const a = text.indexOf(MARK);
  if (a < 0) return "fehlt";
  const rest = text.slice(a + MARK.length);
  const b = rest.indexOf("/* ===");
  return (b < 0 ? rest : rest.slice(0, b))
    .replace(/<\/style>[\s\S]*$/, "")
    .replace(/\r\n/g, "\n")
    .trim();
}

describe("Design-Kopie Optimieren", () => {
  it("Block in editor.css = Entwurf, nur Tokens; bester Punkt als Form, ungültige als Kreuz", () => {
    const design = block(readFileSync(resolve(root, "docs/design/haupt-editor.html"), "utf8"));
    const code = block(readFileSync(resolve(root, "src/ui/theme/editor.css"), "utf8"));
    expect(code).not.toBe("fehlt");
    expect(code).toBe(design);
    expect(code).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    for (const cls of [
      ".dialog--optimize",
      ".ed-opt-var",
      ".ed-opt-pt",
      ".ed-opt-pt.is-best",
      ".ed-opt-pt-invalid",
      ".ed-opt-best-line",
      ".ed-opt-table",
      ".ed-opt-map",
    ])
      expect(code).toContain(cls);
    // bester bisher: Treppe gestrichelt (Muster, nicht nur Farbe)
    expect(code).toMatch(/\.ed-opt-best-line \{[^}]*stroke-dasharray/);
    expect(code).toMatch(/\[data-density="touch"\] \.ed-opt-var \{[^}]*var\(--touch-target\)/);
  });
});
