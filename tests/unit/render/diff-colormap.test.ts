// Task_52: divergierende Skala des Differenzfelds – Stützstellen aus docs/design.md, Mitte (0 K) unbunt,
// Helligkeit zu beiden Enden fallend, Abbildung symmetrisch um 0.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { buildLut, DIFF_COLORMAP, diffIndex } from "../../../src/render/colormap";

const designMd = readFileSync(resolve(import.meta.dirname, "../../../docs/design.md"), "utf8");

describe("Differenz-Farbskala", () => {
  it("Stützstellen entsprechen docs/design.md, Mitte unbunt", () => {
    const line = designMd.split("\n").find((l) => l.startsWith("- **`differenz`**"));
    if (!line) throw new Error("differenz fehlt in docs/design.md");
    const stops = [...line.slice(line.lastIndexOf(":") + 1).matchAll(/#[0-9A-Fa-f]{6}/g)].map((m) =>
      m[0].toUpperCase(),
    );
    expect(DIFF_COLORMAP.map((c) => c.toUpperCase())).toEqual(stops);
    expect(stops.length % 2).toBe(1);
    const mid = buildLut(DIFF_COLORMAP, 255);
    const k = 127 * 4;
    expect(mid[k]).toBe(mid[k + 1]);
    expect(mid[k + 1]).toBe(mid[k + 2]);
  });

  it("diffIndex: 0 K in der Mitte, ±Spanne an den Enden, symmetrisch, begrenzt", () => {
    expect(diffIndex(0, 5)).toBe(127);
    expect(diffIndex(5, 5)).toBe(254);
    expect(diffIndex(-5, 5)).toBe(0);
    expect(diffIndex(2, 5) - 127).toBe(127 - diffIndex(-2, 5));
    expect(diffIndex(99, 5)).toBe(254);
    expect(diffIndex(1, 0)).toBe(127);
  });
});
