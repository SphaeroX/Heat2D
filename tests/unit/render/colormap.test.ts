import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { buildLut, COLORMAP_NAMES, COLORMAPS, hexToRgb } from "../../../src/render/colormap";

// Orakel: Stützstellen aus docs/design.md (Abschnitt Feldfarbskalen), dort von Hand gepflegt.
const root = resolve(import.meta.dirname, "../../..");
const designMd = readFileSync(resolve(root, "docs/design.md"), "utf8");
function designStops(name: string): string[] {
  const line = designMd.split("\n").find((l) => l.startsWith(`- **\`${name}\`**`));
  if (!line) throw new Error(`Farbskala ${name} fehlt in docs/design.md`);
  const part = line.slice(line.lastIndexOf(":") + 1);
  return [...part.matchAll(/#[0-9A-Fa-f]{6}/g)].map((m) => m[0].toUpperCase());
}

/** CIE-Helligkeit L* (sRGB linearisiert, D65) – Maß für „Helligkeit monoton“. */
function lightness(lut: Uint8Array, i: number): number {
  const lin = (c: number) => {
    const v = c / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  const y =
    0.2126 * lin(lut[i * 4] ?? 0) + 0.7152 * lin(lut[i * 4 + 1] ?? 0) + 0.0722 * lin(lut[i * 4 + 2] ?? 0);
  return y > 216 / 24389 ? 116 * Math.cbrt(y) - 16 : (24389 / 27) * y;
}

describe("Farbskalen", () => {
  it("bietet genau inferno, viridis, cividis und Wärmebild (kein Jet/Turbo)", () => {
    expect([...COLORMAP_NAMES]).toEqual(["inferno", "viridis", "cividis", "waermebild"]);
  });

  for (const name of ["inferno", "viridis", "cividis", "waermebild"] as const) {
    it(`${name}: Stützstellen entsprechen docs/design.md`, () => {
      expect(COLORMAPS[name].map((c) => c.toUpperCase())).toEqual(designStops(name));
    });

    it(`${name}: Helligkeit L* monoton steigend (8-bit-Toleranz 0,05)`, () => {
      const lut = buildLut(COLORMAPS[name], 256);
      for (let i = 1; i < 256; i++)
        expect(lightness(lut, i)).toBeGreaterThanOrEqual(lightness(lut, i - 1) - 0.05);
    });
  }

  it("hexToRgb", () => {
    expect(hexToRgb("#FB9B06")).toEqual([251, 155, 6]);
  });

  it("LUT hat 256 RGBA-Einträge, Enden = erste/letzte Stützstelle, Alpha 255", () => {
    const lut = buildLut(COLORMAPS.inferno, 256);
    expect(lut.length).toBe(256 * 4);
    expect([...lut.slice(0, 4)]).toEqual([0, 0, 4, 255]);
    expect([...lut.slice(255 * 4, 256 * 4)]).toEqual([252, 255, 164, 255]);
  });

  it("LUT trifft jede Stützstelle (gleichmäßig verteilt) und interpoliert linear dazwischen", () => {
    const stops = ["#000000", "#FF0000", "#FFFFFF"];
    const lut = buildLut(stops, 5); // t = 0, 0.25, 0.5, 0.75, 1
    expect([...lut.slice(8, 12)]).toEqual([255, 0, 0, 255]);
    expect([...lut.slice(4, 8)]).toEqual([128, 0, 0, 255]); // 127,5 gerundet
    expect([...lut.slice(12, 16)]).toEqual([255, 128, 128, 255]);
  });
});
