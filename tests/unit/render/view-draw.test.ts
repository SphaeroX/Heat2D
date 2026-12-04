// Task_33: Primitive der Zusatzansichten (gemeinsam für SVG-Anzeige und Bildexport).
import { describe, expect, it } from "vitest";
import { overlayPrimitives, type ViewOverlayModel } from "../../../src/render/view-draw";

const base: ViewOverlayModel = {
  domain: { width: 0.2, height: 0.1 },
  fluxLines: null,
  velocity: null,
  viewFactors: null,
  sunRays: null,
  grid: null,
  rulers: false,
};
// 1000 px/m, y nach unten, Ursprung unten links bei (10, 110)
const toPx = ([x, y]: [number, number]): [number, number] => [10 + 1000 * x, 110 - 1000 * y];

describe("Primitive der Zusatzansichten", () => {
  it("Raster: Linien je Rasterweite innen, keine bei < 8 px Abstand", () => {
    const p = overlayPrimitives({ ...base, grid: 0.05 }, toPx, 1000);
    expect(p.lines.filter((l) => l.kind === "grid")).toHaveLength(3 + 1);
    expect(overlayPrimitives({ ...base, grid: 0.005 }, toPx, 1000).lines).toHaveLength(0);
  });

  it("Lineale: Marken an x- und y-Kante, Einheit am Nullpunkt", () => {
    const p = overlayPrimitives({ ...base, rulers: true }, toPx, 1000, ",");
    expect(p.rulerUnit).toBe("cm");
    const xs = p.texts.filter((t) => (t.y < 110 && t.anchor !== "start") || t.text.startsWith("0 "));
    expect(xs[0]?.text).toBe("0 cm");
    // Marken bei 0, 10, 20 cm in x (Schritt ≥ 64 px → 0,1 m bei 1000 px/m)
    expect(p.lines.filter((l) => l.kind === "ruler").map((l) => l.pts[0]?.[0])).toContain(110);
  });

  it("Geschwindigkeitspfeile: Länge ∝ |u|/Bezug, Richtung (y nach oben), Spitze am Ende", () => {
    const p = overlayPrimitives(
      { ...base, velocity: { arrows: [{ x: 0.1, y: 0.05, u: 0, v: 0.5 }], spacing: 0.02, ref: 1 } },
      toPx,
      1000,
    );
    const a = p.lines[0];
    expect(a?.kind).toBe("velocity");
    const tip = a?.head?.[0] as [number, number];
    // halbe volle Länge (0,85·20 px·0,5 = 8,5 px), nach oben
    expect(tip[0]).toBeCloseTo(110, 9);
    expect(tip[1]).toBeCloseTo(60 - 8.5 / 2, 9);
  });

  it("Sichtfaktorlinien: Breite/Deckkraft nach F relativ zum Größten; Sonnenstrahlen gestrichelt, Schatten getrennt", () => {
    const p = overlayPrimitives(
      {
        ...base,
        viewFactors: [
          { i: 0, j: 1, f: 0.4, a: [0, 0], b: [0.1, 0.1] },
          { i: 0, j: 2, f: 0.1, a: [0, 0], b: [0.2, 0] },
        ],
        sunRays: [
          { a: [0, 0.1], b: [0, 0], shadow: false },
          { a: [0.1, 0.1], b: [0.1, 0.06], shadow: true },
        ],
      },
      toPx,
      1000,
    );
    const vf = p.lines.filter((l) => l.kind === "vf");
    expect(vf[0]?.width).toBeCloseTo(2.5, 12);
    expect(vf[1]?.width).toBeCloseTo(1, 12);
    expect(p.lines.filter((l) => l.kind === "sun")).toHaveLength(1);
    expect(p.lines.find((l) => l.kind === "shadow")?.dash).toEqual([6, 4]);
  });
});
