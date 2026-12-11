import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

// Block „Ergebnisse und Vergleich“ (Task_52): editor.css übernimmt den Design-Block wörtlich, nur Tokens.
const root = resolve(import.meta.dirname, "../../../..");
const MARK = "/* === Ergebnisse und Vergleich (Task_52";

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

describe("Design-Kopie Ergebnisse und Vergleich", () => {
  it("Block in editor.css = Entwurf, nur Tokens, Form + Text für Status und besten Wert", () => {
    const design = block(readFileSync(resolve(root, "docs/design/haupt-editor.html"), "utf8"));
    const code = block(readFileSync(resolve(root, "src/ui/theme/editor.css"), "utf8"));
    expect(code).not.toBe("fehlt");
    expect(code).toBe(design);
    expect(code).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    for (const cls of [
      ".ed-case-res",
      ".dialog--compare",
      ".ed-cmp-table",
      ".is-best",
      ".ed-cmp-best",
      ".ed-cmp-line",
    ])
      expect(code).toContain(cls);
    // Status „veraltet“ als Dreieck (Form), nicht nur Farbe
    expect(code).toMatch(/\.ed-case-res\[data-status="stale"\] \{[^}]*border-bottom/);
    // Kurven: alle sechs Serienfarben
    for (let i = 1; i <= 6; i++) expect(code).toContain(`var(--series-${i})`);
    expect(code).toMatch(/\[data-density="touch"\] \.ed-cmp-dir \{[^}]*var\(--touch-target\)/);
  });
});
