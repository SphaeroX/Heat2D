import { describe, expect, it } from "vitest";
import { buildLut, COLORMAPS, hexToRgb } from "../../../src/render/colormap";

// Orakel: Inferno-Stützstellen aus docs/design.md (Abschnitt Feldfarbskalen).
const INFERNO = [
  "#000004",
  "#1B0C41",
  "#4A0C6B",
  "#781C6D",
  "#A52C60",
  "#CF4446",
  "#ED6925",
  "#FB9B06",
  "#F7D13D",
  "#FCFFA4",
];

describe("Farbskalen", () => {
  it("Inferno-Stützstellen entsprechen docs/design.md", () => {
    expect(COLORMAPS.inferno.map((c) => c.toUpperCase())).toEqual(INFERNO);
  });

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

  it("Inferno-LUT ist in der Helligkeit monoton steigend (wahrnehmungslinear)", () => {
    const lut = buildLut(COLORMAPS.inferno, 256);
    let prev = -1;
    for (let i = 0; i < 256; i++) {
      const y = 0.2126 * (lut[i * 4] ?? 0) + 0.7152 * (lut[i * 4 + 1] ?? 0) + 0.0722 * (lut[i * 4 + 2] ?? 0);
      expect(y).toBeGreaterThanOrEqual(prev - 1e-9);
      prev = y;
    }
  });
});
