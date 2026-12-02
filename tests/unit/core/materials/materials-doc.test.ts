import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { LIBRARY } from "../../../../src/core/materials/library";
import { materialsMarkdown } from "../../../../src/core/materials/markdown";

// docs/materials.md ist aus der Bibliothek generiert und muss aktuell sein.

const file = resolve(import.meta.dirname, "../../../../docs/materials.md");

describe("docs/materials.md", () => {
  it("listet jedes Material mit Quellen und ist aktuell (sonst HEAT2D_WRITE_DOCS=1 setzen)", () => {
    const md = materialsMarkdown(LIBRARY);
    if (process.env.HEAT2D_WRITE_DOCS === "1") writeFileSync(file, md, "utf8");
    expect(existsSync(file)).toBe(true);
    const text = readFileSync(file, "utf8").replace(/\r\n/g, "\n");
    expect(text).toBe(md);
    for (const m of LIBRARY.materials) expect(text).toContain(`\`${m.id}\``);
    for (const s of Object.values(LIBRARY.sources)) expect(text).toContain(s.url);
  });
});
