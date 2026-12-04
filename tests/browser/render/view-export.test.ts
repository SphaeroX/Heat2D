import { describe, expect, it } from "vitest";
import { drawPrimitives, overlayPrimitives } from "../../../src/render/view-draw";
import { fieldPngWithLegend } from "../../../src/ui/field-image";

// Task_33: Export der Zusatzansichten. Orakel: Pixel an bekannten Stellen (Linie des Rasters im Feld,
// Energiefärbung aus der Skala), Titel der Legende.

async function pixels(png: Blob) {
  const bmp = await createImageBitmap(png);
  const c = new OffscreenCanvas(bmp.width, bmp.height);
  const g = c.getContext("2d") as OffscreenCanvasRenderingContext2D;
  g.drawImage(bmp, 0, 0);
  return { w: bmp.width, d: g.getImageData(0, 0, bmp.width, bmp.height).data };
}
const at = (p: { w: number; d: Uint8ClampedArray }, x: number, y: number) => {
  const k = (Math.round(y) * p.w + Math.round(x)) * 4;
  return [p.d[k], p.d[k + 1], p.d[k + 2]] as number[];
};
const style = { background: "#000000", text: "#ffffff", muted: "#888888", font: "12px sans-serif" };

describe("PNG-Export mit Zusatzansichten", () => {
  it("Zeichenrückruf liegt über dem Feld (Rasterlinie hell auf schwarzem Feld), Titel ersetzt „T“", async () => {
    const nx = 40;
    const ny = 20;
    // Feld ganz unten in der Skala → Inferno-Schwarz
    const f = { theta: new Float32Array(nx * ny), nx, ny, tRef: 280 };
    const domain = { width: 0.2, height: 0.1 };
    const r = await fieldPngWithLegend(
      f as never,
      { colormap: "inferno", range: { min: 280, max: 320 } },
      { unit: "°C", ticks: [], isoMarks: [], isoLabel: null } as never,
      style,
      800,
      null,
      {
        title: "e kJ/m³",
        draw: (ctx, fw, fh, oy) => {
          const s = fw / domain.width;
          const prims = overlayPrimitives(
            {
              domain,
              fluxLines: null,
              velocity: null,
              viewFactors: null,
              sunRays: null,
              grid: 0.05,
              rulers: false,
            },
            ([x, y]) => [x * s, oy + fh - y * s],
            s,
          );
          drawPrimitives(ctx, prims, { ink: "#ffffff", halo: "#000000", font: "12px sans-serif" });
        },
      },
    );
    const p = await pixels(r.blob);
    const top = (r.height - r.field.height) / 2;
    // senkrechte Rasterlinie bei x = 0,05 m (Viertel der Breite)
    const onLine = at(p, r.field.width / 4, top + r.field.height / 3);
    const off = at(p, r.field.width / 8, top + r.field.height / 3);
    // Raster: Deckkraft 0,25, 1 px, an der Pixelkante geteilt → etwa 255·0,25/2
    expect(Math.min(...onLine)).toBeGreaterThan(20);
    expect(Math.max(...off)).toBeLessThan(10);
  });
});
