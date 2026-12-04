// Task_45, Physik: Eine aus einem Pixelbild erkannte Scheibe wird über die Übernahme-Pipeline (Task_44) an die
// Stelle des Bild-Feldobjekts gelegt (imageMatrix, anisotrop) und flächentreu gerastert. Orakel: Kreisfläche πr²
// in Weltmaß (Fehler aus Erkennung ≤ 0,5 % bei r = 50 px, Rasterung flächentreu nach Task_23).
import { describe, expect, it } from "vitest";
import { applyCommand } from "../../../src/core/scene/commands";
import { imageMatrix, importCommand, planImport } from "../../../src/core/scene/import/outlines";
import { objectTrace } from "../../../src/core/trace/object";
import { type TraceResult, traceImage } from "../../../src/core/trace/trace";
import { F, fieldValues } from "../../../src/sim/raster/fields";
import { rasterizeScene } from "../../../src/sim/raster/raster-cpu";
import { carArea, GROUND, H, scenePhoto, W } from "../core/trace/photo-fixtures";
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

/** Ergebnis als Körper über das ganze Gebiet (1 Bildpixel = 1 mm) → gerasterte Fläche in m² */
function bodyArea(res: TraceResult): number {
  const d = scene({ domain: { width: W / 1000, height: H / 1000 }, grid: { nx: 320, ny: 130 }, shapes: [] });
  const m = imageMatrix(res.source.viewport as never, {
    x: W / 2000,
    y: H / 2000,
    width: W / 1000,
    height: H / 1000,
  });
  const plan = planImport(d, res.source, { placement: { mode: "matrix", m }, simplify: 0 });
  const doc = applyCommand(d, importCommand(d, plan).command).doc;
  const solid = fieldValues(rasterizeScene(doc), F.SOLID);
  const V = (W / 1000 / 320) * (H / 1000 / 130);
  let A = 0;
  for (const v of solid) A += v * V;
  return A;
}

describe("Task_46: Silhouette aus einem farbigen Foto (Szene C) als Körper", () => {
  it("Objektmodus mit Rahmen und 4 Saaten: Fläche = Sollfläche innerhalb (1 − 0,95)/0,95 + 0,5 %", () => {
    // Schranke aus der IoU-Schranke ≥ 0,95: |A − S| ≤ |A △ S| = (1 − IoU)·|A ∪ S| → |A/S − 1| ≤ 0,05 / 0,95;
    // dazu 0,5 % für die flächentreue Rasterung (Task_23)
    const u = (x: number, y: number) => [x / W, y / H] as const;
    const res = objectTrace(scenePhoto("C"), {
      frame: [(128 - 23) / W, (70 - 9) / H, (512 + 23) / W, (GROUND + 9) / H],
      object: [u(200, 212), u(270, 100)],
      background: [u(320, 218), u(560, 226)],
    });
    expect(res.stats.parts).toBe(1);
    const exact = carArea() * 1e-6;
    expect(Math.abs(bodyArea(res) / exact - 1)).toBeLessThan(0.05 / 0.95 + 0.005);
  });
});
