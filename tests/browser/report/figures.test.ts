import { describe, expect, it } from "vitest";
import { buildLut, COLORMAPS } from "../../../src/render/colormap";
import { legendModel } from "../../../src/render/scale";
import { fieldPngWithLegend, LEGEND_WIDTH } from "../../../src/ui/field-image";
import { REPORT_LEGEND_STYLE, reportFigure } from "../../../src/ui/report-figures";

// Task_29: Ergebnisbild im Bericht = PNG-Export mit hellem Druckstil (pixelgleich), Feldfarbe = Farbskala.

async function pixels(png: Uint8Array | Blob) {
  const bmp = await createImageBitmap(
    png instanceof Blob ? png : new Blob([png as BlobPart], { type: "image/png" }),
  );
  const c = new OffscreenCanvas(bmp.width, bmp.height);
  const g = c.getContext("2d") as OffscreenCanvasRenderingContext2D;
  g.drawImage(bmp, 0, 0);
  return { w: bmp.width, h: bmp.height, d: g.getImageData(0, 0, bmp.width, bmp.height).data };
}

describe("Berichtsbild", () => {
  it("pixelgleich zum PNG-Export mit hellem Stil; weißer Hintergrund; Feldfarbe aus der Skala", async () => {
    const nx = 64;
    const ny = 32;
    const theta = Float32Array.from({ length: nx * ny }, (_, p) => ((p % nx) / (nx - 1)) * 40);
    const range = { min: 293.15, max: 333.15 };
    const f = { nx, ny, tRef: 293.15, theta };
    const fig = await reportFigure(
      f,
      { colormap: "inferno", range, isoStepK: 5 },
      { time: 30, unit: "°C", locale: "de", scaleName: "Inferno", materials: null },
    );
    expect(fig.width).toBe(1024 + LEGEND_WIDTH);
    expect([fig.lo, fig.hi, fig.time]).toEqual([293.15, 333.15, 30]);
    const ref = await fieldPngWithLegend(
      f,
      { colormap: "inferno", range },
      legendModel({ range, unit: "°C", locale: "de", isoStep: 5 }),
      REPORT_LEGEND_STYLE,
      1024,
    );
    const a = await pixels(fig.png);
    const b = await pixels(ref.blob);
    expect(a.w).toBe(b.w);
    expect(Array.from(a.d)).toEqual(Array.from(b.d));
    // Ecke der Legende: weiß
    const corner = (a.w - 2) * 4;
    expect([a.d[corner], a.d[corner + 1], a.d[corner + 2]]).toEqual([255, 255, 255]);
    // Feldmitte links (θ ≈ 0) = Anfang der Skala
    const lut = buildLut(COLORMAPS.inferno);
    const y = Math.floor(a.h / 2);
    const p = (y * a.w + 2) * 4;
    for (let k = 0; k < 3; k++)
      expect(Math.abs((a.d[p + k] as number) - (lut[k] as number))).toBeLessThanOrEqual(3);
  }, 60_000);
});
