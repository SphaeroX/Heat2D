// Task_78 (Float32-Eingänge: Erwartung per Math.fround): Vor- und Nachverarbeitung der Prompt-Segmentierer (SlimSAM, EdgeTAM) ohne Modell. Orakel: die
// dokumentierten Bildprozessoren der Modelle (preprocessor_config.json der Herausgeber: Längsseite 1024 bzw.
// 1024 × 1024 gestaucht, Reskalierung 1/255, ImageNet-Mittel/-Streuung, Maske 256 × 256 im Eingaberaum).
import { describe, expect, it } from "vitest";
import { EDGETAM, SLIMSAM, samMask, samPreprocess, samPrompt } from "../../../../src/core/trace/sam";
import type { RgbaImage } from "../../../../src/core/trace/trace";

function solid(w: number, h: number, rgb: [number, number, number]): RgbaImage {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let p = 0; p < w * h; p++) data.set([...rgb, 255], 4 * p);
  return { width: w, height: h, data };
}

const MEAN = [0.485, 0.456, 0.406];
const STD = [0.229, 0.224, 0.225];
const S = 1024 * 1024;

describe("Vorverarbeitung", () => {
  it("SlimSAM: Längsseite 1024, Rest mit 0 aufgefüllt (unten/rechts), ImageNet-Normierung", () => {
    const pre = samPreprocess(solid(200, 100, [255, 128, 0]), SLIMSAM);
    expect(pre.pixels.length).toBe(3 * S);
    expect(pre.newW).toBe(1024);
    expect(pre.newH).toBe(512);
    for (let c = 0; c < 3; c++) {
      const v = ([255, 128, 0][c] as number) / 255;
      expect(pre.pixels[c * S + 100 * 1024 + 500]).toBeCloseTo(
        (v - (MEAN[c] as number)) / (STD[c] as number),
        4,
      );
      expect(pre.pixels[c * S + 700 * 1024 + 500]).toBe(0);
    }
  });
  it("EdgeTAM: auf 1024 × 1024 gestaucht, keine Auffüllung", () => {
    const pre = samPreprocess(solid(200, 100, [0, 0, 255]), EDGETAM);
    expect(pre.newW).toBe(1024);
    expect(pre.newH).toBe(1024);
    expect(pre.pixels[2 * S + 1000 * 1024 + 10]).toBeCloseTo((1 - 0.406) / 0.225, 4);
  });
  it("bilinear: senkrechte Kante bleibt an der skalierten Stelle (± 1 px)", () => {
    const img = solid(256, 128, [0, 0, 0]);
    const d = img.data as Uint8ClampedArray;
    for (let j = 0; j < 128; j++)
      for (let i = 128; i < 256; i++) d.set([255, 255, 255, 255], 4 * (j * 256 + i));
    const pre = samPreprocess(img, SLIMSAM);
    const row = 100 * 1024;
    const mid = (0.5 - (MEAN[0] as number)) / (STD[0] as number);
    let x = 0;
    while ((pre.pixels[row + x] as number) < mid) x++;
    expect(Math.abs(x - 512)).toBeLessThanOrEqual(1);
  });
});

describe("Prompt", () => {
  it("SlimSAM: Klick und Rahmen in Eingabekoordinaten, Rahmen als Eckpunkte mit Labels 2/3", () => {
    const p = samPrompt(SLIMSAM, 200, 100, { points: [{ x: 100, y: 50, label: 1 }], box: [20, 10, 180, 90] });
    expect(Array.from(p.points)).toEqual([512, 256, 102.4, 51.2, 921.6, 460.8].map(Math.fround));
    expect(Array.from(p.labels, Number)).toEqual([1, 2, 3]);
    expect(p.boxes).toBeNull();
  });
  it("EdgeTAM: Rahmen als eigener Eingang, gestauchte Koordinaten", () => {
    const p = samPrompt(EDGETAM, 200, 100, { points: [{ x: 100, y: 50, label: 1 }], box: [20, 10, 180, 90] });
    expect(Array.from(p.points)).toEqual([512, 512]);
    expect(Array.from(p.labels, Number)).toEqual([1]);
    expect(Array.from(p.boxes ?? [])).toEqual([102.4, 102.4, 921.6, 921.6].map(Math.fround));
  });
  it("nur Rahmen bei EdgeTAM: ein Füllpunkt mit Label −1", () => {
    const p = samPrompt(EDGETAM, 200, 100, { points: [], box: [20, 10, 180, 90] });
    expect(Array.from(p.labels, Number)).toEqual([-1]);
  });
  it("weder Klick noch Rahmen: Fehler", () => {
    expect(() => samPrompt(SLIMSAM, 200, 100, { points: [] })).toThrow();
  });
});

describe("Maske", () => {
  /** drei Logit-Masken 256 × 256, Rechteck in Maske 1 (beste Bewertung) */
  function logits(rect: [number, number, number, number]): Float32Array {
    const m = new Float32Array(3 * 256 * 256).fill(-8);
    for (let j = rect[1]; j < rect[3]; j++)
      for (let i = rect[0]; i < rect[2]; i++) m[256 * 256 + j * 256 + i] = 8;
    return m;
  }
  it("SlimSAM: beste Maske, aufgefüllter Bereich abgeschnitten, auf Bildgröße (Rechteck ± 1 px)", () => {
    // Bild 200 × 100 → Eingabe 1024 × 512 → Maskenraum 256 × 128; Rechteck x 64…192, y 32…96 = Bild x 50…150, y 25…75
    const m = samMask(SLIMSAM, 200, 100, logits([64, 32, 192, 96]), new Float32Array([0.2, 0.9, 0.5]));
    expect(m.width).toBe(200);
    expect(m.height).toBe(100);
    expect(m.score).toBeCloseTo(0.9, 5);
    const at = (x: number, y: number) => m.data[y * 200 + x] as number;
    expect(at(100, 50)).toBeGreaterThan(0.99);
    expect(at(48, 50)).toBeLessThan(0.5);
    expect(at(52, 50)).toBeGreaterThan(0.5);
    expect(at(148, 50)).toBeGreaterThan(0.5);
    expect(at(152, 50)).toBeLessThan(0.5);
    expect(at(100, 23)).toBeLessThan(0.5);
    expect(at(100, 77)).toBeLessThan(0.5);
  });
  it("EdgeTAM: ganzer Maskenraum entspricht dem gestauchten Bild", () => {
    // Rechteck x 64…192, y 64…192 im 256er-Raum = Bild x 50…150, y 25…75
    const m = samMask(EDGETAM, 200, 100, logits([64, 64, 192, 192]), new Float32Array([0, 1, 0]));
    const at = (x: number, y: number) => m.data[y * 200 + x] as number;
    expect(at(52, 27)).toBeGreaterThan(0.5);
    expect(at(48, 50)).toBeLessThan(0.5);
    expect(at(100, 77)).toBeLessThan(0.5);
  });
});
