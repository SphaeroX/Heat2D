import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { COMMANDS } from "../../../src/api/catalog";
import { apiMarkdown } from "../../../src/api/markdown";

// docs/api.md ist aus dem Kommandoschema generiert und muss aktuell sein (Task_18).

const file = resolve(import.meta.dirname, "../../../docs/api.md");

describe("docs/api.md", () => {
  it("beschreibt jedes Kommando mit Parametern und Beispiel und ist aktuell (sonst HEAT2D_WRITE_DOCS=1 setzen)", () => {
    const md = apiMarkdown(COMMANDS);
    if (process.env.HEAT2D_WRITE_DOCS === "1") writeFileSync(file, md, "utf8");
    expect(existsSync(file)).toBe(true);
    const text = readFileSync(file, "utf8").replace(/\r\n/g, "\n");
    expect(text).toBe(md);
    for (const c of COMMANDS) {
      expect(text).toContain(`### \`${c.name}\``);
      for (const p of Object.keys(c.params)) expect(text).toContain(`\`${p}\``);
    }
    expect(text).toMatch(/heat\.every/);
  });
});
