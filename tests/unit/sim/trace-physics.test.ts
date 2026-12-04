// Task_45, Physik: Eine aus einem Pixelbild erkannte Scheibe wird über die Übernahme-Pipeline (Task_44) an die
// Stelle des Bild-Feldobjekts gelegt (imageMatrix, anisotrop) und flächentreu gerastert. Orakel: Kreisfläche πr²
// in Weltmaß (Fehler aus Erkennung ≤ 0,5 % bei r = 50 px, Rasterung flächentreu nach Task_23).
import { describe, expect, it } from "vitest";
import { applyCommand } from "../../../src/core/scene/commands";
import { imageMatrix, importCommand, planImport } from "../../../src/core/scene/import/outlines";
import { traceImage } from "../../../src/core/trace/trace";
import { F, fieldValues } from "../../../src/sim/raster/fields";
import { rasterizeScene } from "../../../src/sim/raster/raster-cpu";
import { scene } from "./raster/helpers";

describe("Erkannte Scheibe im Feld", () => {
  it("Fläche der Rasterung = π·(r·w/W)·(r·h/H) innerhalb 0,5 % (Bild anisotrop gestreckt)", () => {
    // Bild 120 × 120 px, schwarze Scheibe r = 50 px (exakte Abdeckung per Überabtastung)
    const n = 120;
    const r = 50;
    const data = new Uint8ClampedArray(n * n * 4);
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        let c = 0;
        for (let a = 0; a < 16; a++)
          for (let b = 0; b < 16; b++)
            if ((i + (a + 0.5) / 16 - 60.2) ** 2 + (j + (b + 0.5) / 16 - 59.9) ** 2 < r * r) c++;
        const g = Math.round(255 * (1 - c / 256));
        const p = 4 * (j * n + i);
        data[p] = data[p + 1] = data[p + 2] = g;
        data[p + 3] = 255;
      }
    const res = traceImage({ width: n, height: n, data }, { blur: 0 });
    // Bild-Feldobjekt 0,24 m × 0,12 m in der Mitte eines 0,4 m × 0,2 m großen Gebiets → Ellipse 0,1 × 0,05 m
    const d = scene({ domain: { width: 0.4, height: 0.2 }, grid: { nx: 200, ny: 100 }, shapes: [] });
    const m = imageMatrix(res.source.viewport as never, { x: 0.2, y: 0.1, width: 0.24, height: 0.12 });
    const plan = planImport(d, res.source, { placement: { mode: "matrix", m }, simplify: 0 });
    const doc = applyCommand(d, importCommand(d, plan).command).doc;
    const solid = fieldValues(rasterizeScene(doc), F.SOLID);
    const V = (0.4 / 200) * (0.2 / 100);
    let A = 0;
    for (const v of solid) A += v * V;
    const exact = Math.PI * ((r * 0.24) / n) * ((r * 0.12) / n);
    expect(Math.abs(A / exact - 1)).toBeLessThan(0.005);
  });
});
