import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

// Orakel: die Token-Tabellen in docs/design.md (abgenommenes Design, Task_01).
// Geprüft wird die zentrale Token-Datei src/ui/theme/tokens.css.

const root = resolve(import.meta.dirname, "../../../..");
const designMd = readFileSync(resolve(root, "docs/design.md"), "utf8");
const tokensCss = readFileSync(resolve(root, "src/ui/theme/tokens.css"), "utf8");

const norm = (v: string) => v.trim().replace(/\s+/g, " ").toLowerCase();

/** Liest die Tabellenzeilen eines Abschnitts (`### Titel`) aus docs/design.md. */
function tableRows(section: string): string[][] {
  const start = designMd.indexOf(`### ${section}`);
  if (start < 0) throw new Error(`Abschnitt fehlt: ${section}`);
  const rest = designMd.slice(start + 4);
  const end = rest.search(/\n#{2,3} /);
  const body = end < 0 ? rest : rest.slice(0, end);
  return body
    .split("\n")
    .filter((l) => l.startsWith("| `--"))
    .map((l) =>
      l
        .split("|")
        .slice(1, -1)
        .map((c) => c.trim().replace(/^`|`$/g, "")),
    );
}

/** Minimaler CSS-Parser: Selektor (inkl. umgebender @media) → Eigenschaften. */
function parseCss(css: string): Map<string, Map<string, string>> {
  const out = new Map<string, Map<string, string>>();
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const stack: string[] = [];
  let buf = "";
  for (const ch of clean) {
    if (ch === "{") {
      stack.push(buf.trim());
      buf = "";
    } else if (ch === "}") {
      const sel = stack.join(" ");
      const decls = out.get(sel) ?? new Map<string, string>();
      for (const d of buf.split(";")) {
        const i = d.indexOf(":");
        if (i > 0) decls.set(d.slice(0, i).trim(), d.slice(i + 1).trim());
      }
      if (decls.size > 0) out.set(sel, decls);
      stack.pop();
      buf = "";
    } else if (ch === ";" && stack.length > 0) {
      buf += ch;
    } else {
      buf += ch;
    }
  }
  return out;
}

const blocks = parseCss(tokensCss);
const block = (sel: string) => {
  const b = blocks.get(sel);
  if (!b) throw new Error(`Selektor fehlt in tokens.css: ${sel}`);
  return b;
};

describe("Design-Tokens (tokens.css ↔ docs/design.md)", () => {
  const themed = [...tableRows("Farb-Tokens"), ...tableRows("Schatten (Ebenen)")];

  it("die Tabellen in docs/design.md werden gefunden", () => {
    expect(themed.length).toBe(40);
    expect(tableRows("Theme-unabhängige Tokens").length).toBeGreaterThan(40);
  });

  it.each(themed)("%s: dunkel = %s", (name, dark) => {
    expect(norm(block(':root, [data-theme="dark"]').get(name) ?? "fehlt")).toBe(norm(dark ?? ""));
  });

  it.each(themed.map((r) => [r[0], r[2]]))("%s: hell = %s", (name, light) => {
    expect(norm(block('[data-theme="light"]').get(name ?? "") ?? "fehlt")).toBe(norm(light ?? ""));
  });

  it.each(tableRows("Theme-unabhängige Tokens"))("%s = %s", (name, value) => {
    expect(norm(block(":root").get(name) ?? "fehlt")).toBe(norm(value ?? ""));
  });

  it.each(tableRows('Touch-Dichte (`[data-density="touch"]`, automatisch bei `pointer: coarse`)'))(
    "Touch-Dichte %s = %s",
    (name, value) => {
      expect(norm(block('[data-density="touch"]').get(name) ?? "fehlt")).toBe(norm(value ?? ""));
      expect(
        norm(block('@media (pointer: coarse) :root:not([data-density="mouse"])').get(name) ?? "fehlt"),
      ).toBe(norm(value ?? ""));
    },
  );

  it("keine Hex-Farben außerhalb der Token-Datei in src/ui (Stichprobe der Komponenten-CSS)", () => {
    const comp = readFileSync(resolve(root, "src/ui/theme/components.css"), "utf8").replace(
      /\/\*[\s\S]*?\*\//g,
      "",
    );
    expect(comp).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });
});
