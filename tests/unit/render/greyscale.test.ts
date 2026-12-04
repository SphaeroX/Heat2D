// Task_42: Graustufen-Farbskala für Druck und Schwarz-Weiß. Orakel: CIE 1976 L* (sRGB D65); Stützstellen
// gleichabständig in L* von 0 bis 100 (wahrnehmungslinear), unbunt (R = G = B), Stützstellen wie docs/design.md.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { buildLut, COLORMAPS, FIELD_COLORMAP_NAMES, isColormapName } from "../../../src/render/colormap";
import { parseViewSettings } from "../../../src/ui/view-settings";

const root = resolve(import.meta.dirname, "../../..");
const designMd = readFileSync(resolve(root, "docs/design.md"), "utf8");

function lstar(r: number, g: number, b: number): number {
  const lin = (c: number) => {
    const v = c / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  const y = 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  return y > 216 / 24389 ? 116 * Math.cbrt(y) - 16 : (24389 / 27) * y;
}

describe("Graustufen-Farbskala", () => {
  const stops = COLORMAPS.graustufen;

  it("ist wählbar und wird aus der Einstellung gelesen", () => {
    expect(FIELD_COLORMAP_NAMES).toContain("graustufen");
    expect(isColormapName("graustufen")).toBe(true);
    expect(parseViewSettings(JSON.stringify({ colormap: "graustufen" })).colormap).toBe("graustufen");
  });

  it("Stützstellen unbunt und gleichabständig in L* (± 0,5)", () => {
    expect(stops.length).toBe(10);
    stops.forEach((hex, i) => {
      const v = Number.parseInt(hex.slice(1), 16);
      const [r, g, b] = [(v >> 16) & 255, (v >> 8) & 255, v & 255];
      expect(r).toBe(g);
      expect(g).toBe(b);
      expect(lstar(r, g, b)).toBeCloseTo((100 * i) / 9, 0);
    });
  });

  it("LUT streng monoton in L*", () => {
    const lut = buildLut(stops, 256);
    let prev = -1;
    for (let i = 0; i < 256; i++) {
      const l = lstar(lut[i * 4] ?? 0, lut[i * 4 + 1] ?? 0, lut[i * 4 + 2] ?? 0);
      expect(l).toBeGreaterThanOrEqual(prev);
      prev = l;
    }
    expect(prev).toBeCloseTo(100, 6);
  });

  it("Stützstellen entsprechen docs/design.md", () => {
    const line = designMd.split("\n").find((l) => l.startsWith("- **`graustufen`**"));
    if (!line) throw new Error("graustufen fehlt in docs/design.md");
    const part = line.slice(line.lastIndexOf(":") + 1);
    expect([...part.matchAll(/#[0-9A-Fa-f]{6}/g)].map((m) => m[0].toUpperCase())).toEqual(
      stops.map((s) => s.toUpperCase()),
    );
  });
});
