import { describe, expect, it } from "vitest";
import { stripWgslComments, wgslStripPlugin } from "../../../scripts/wgsl-strip.ts";

// Task_68: Der Produktions-Build entfernt Kommentare aus WGSL-Quellen (?raw), um den Start-Chunk zu verkleinern.
// WGSL kennt keine Zeichenketten; Zeilenkommentare und (verschachtelte) Blockkommentare sind die einzigen Stellen,
// die wegfallen dürfen. Der Code selbst bleibt Token für Token gleich.

describe("WGSL-Kommentare entfernen (Task_68)", () => {
  it("entfernt Zeilen- und Blockkommentare, lässt Code unverändert", () => {
    const src = [
      "// Kopf",
      "struct P { a: f32, } // hinten",
      "/* block",
      "   über Zeilen /* verschachtelt */ noch */",
      "fn f(x: f32) -> f32 { return x / 2.0; } ",
      "",
      "   ",
      "@compute @workgroup_size(8, 8) fn main() {}",
    ].join("\n");
    expect(stripWgslComments(src)).toBe(
      [
        "struct P { a: f32, }",
        "fn f(x: f32) -> f32 { return x / 2.0; }",
        "@compute @workgroup_size(8, 8) fn main() {}",
      ].join("\n"),
    );
  });

  it("Division und Operatoren bleiben erhalten", () => {
    expect(stripWgslComments("let a = b / c;\nlet d = e/f; // x")).toBe("let a = b / c;\nlet d = e/f;");
  });

  it("Plugin wirkt nur auf .wgsl?raw", () => {
    const p = wgslStripPlugin();
    const t = p.transform as (code: string, id: string) => { code: string } | null;
    const code = `export default ${JSON.stringify("// k\nfn f() {}")}`;
    expect(t(code, "/x/a.wgsl?raw")?.code).toBe(`export default ${JSON.stringify("fn f() {}")}`);
    expect(t(code, "/x/a.ts")).toBeNull();
    expect(p.apply).toBe("build");
  });
});
