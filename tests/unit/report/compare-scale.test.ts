// Task_84: Skala der Feldbilder im Variantenvergleich je Größe – feste Skala (scene.colorScales, Task_83), wenn
// alle gezeigten Varianten dieselbe haben bzw. die der Bezugsvariante, sonst gemeinsamer Auto-Bereich; Lücken
// (NaN) zählen nicht und werden grau gezeichnet; Farbskala je Größe wie die Ansicht.
import { describe, expect, it } from "vitest";
import { encodeField, type ResultGrid } from "../../../src/core/project/results";
import { buildLut, COLORMAPS } from "../../../src/render/colormap";
import { SPEED_COLORMAP, VORTICITY_COLORMAP } from "../../../src/render/view-settings";
import {
  commonRange,
  compareColormap,
  compareScale,
  fieldPixels,
  NO_DATA_RGB,
} from "../../../src/report/compare/view";

const grid = (values: number[]): ResultGrid => ({
  nx: values.length,
  ny: 1,
  width: 1,
  height: 1,
  data: encodeField(Float64Array.from(values)),
});

const A = { id: "A", grid: grid([0.1, 0.4]) };
const B = { id: "B", grid: grid([0.2, 0.6]) };
const FIX = { min: 0, max: 1 };

describe("compareScale", () => {
  it("ohne feste Skalen: gemeinsamer Auto-Bereich (|u| ab 0)", () => {
    expect(compareScale([A, B], "speed", "A")).toEqual({
      min: 0,
      max: expect.closeTo(0.6, 6),
      fixed: false,
      mixed: false,
    });
    const t = compareScale([A, B], "temperature", "A");
    expect(t?.min).toBeCloseTo(0.1, 6);
    expect(t?.max).toBeCloseTo(0.6, 6);
  });

  it("Wirbelstärke automatisch symmetrisch um 0", () => {
    const w = compareScale([{ id: "A", grid: grid([-0.2, 0.5]) }], "vorticity", "A");
    expect(w?.min).toBeCloseTo(-0.5, 6);
    expect(w?.max).toBeCloseTo(0.5, 6);
  });

  it("alle mit derselben festen Skala: fest, ohne Hinweis", () => {
    const s = compareScale(
      [
        { ...A, scales: { speed: FIX } },
        { ...B, scales: { speed: { ...FIX } } },
      ],
      "speed",
      "A",
    );
    expect(s).toEqual({ min: 0, max: 1, fixed: true, mixed: false });
  });

  it("unterschiedlich: feste Skala der Bezugsvariante mit Hinweis", () => {
    const s = compareScale(
      [
        { ...A, scales: { speed: { min: 0, max: 2 } } },
        { ...B, scales: { speed: FIX } },
      ],
      "speed",
      "B",
    );
    expect(s).toEqual({ min: 0, max: 1, fixed: true, mixed: true });
  });

  it("Bezug ohne feste Skala, andere mit: Auto-Bereich mit Hinweis", () => {
    const s = compareScale([A, { ...B, scales: { speed: FIX } }], "speed", "A");
    expect(s?.fixed).toBe(false);
    expect(s?.mixed).toBe(true);
  });

  it("Skala anderer Größen zählt nicht; Varianten ohne Feld zählen nicht", () => {
    const s = compareScale(
      [
        { ...A, scales: { temperature: FIX } },
        { id: "C", grid: null, scales: { speed: { min: 5, max: 6 } } },
      ],
      "speed",
      "A",
    );
    expect(s?.fixed).toBe(false);
    expect(s?.mixed).toBe(false);
    expect(compareScale([{ id: "C", grid: null }], "speed", "C")).toBeNull();
  });
});

describe("Lücken und Farbskalen", () => {
  it("commonRange überspringt NaN", () => {
    expect(commonRange([grid([Number.NaN, 2, 3])])).toEqual({ minK: 2, maxK: 3 });
  });

  it("fieldPixels zeichnet NaN grau", () => {
    const lut = buildLut(COLORMAPS.inferno);
    const px = fieldPixels({ nx: 2, ny: 1, data: [Number.NaN, 1] }, { minK: 0, maxK: 1 }, lut);
    expect(Array.from(px.slice(0, 3))).toEqual([...NO_DATA_RGB]);
  });

  it("Farbskala je Größe wie die Ansicht; Temperatur und Energie mit der gewählten", () => {
    expect(compareColormap("temperature", "waermebild")).toBe("waermebild");
    expect(compareColormap("energy", "waermebild")).toBe("waermebild");
    expect(compareColormap("speed", "waermebild")).toBe(SPEED_COLORMAP);
    expect(compareColormap("vorticity", "waermebild")).toBe(VORTICITY_COLORMAP);
  });
});
