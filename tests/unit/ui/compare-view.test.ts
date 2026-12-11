// Task_52: Modell der Vergleichsansicht – gemeinsame Farbskala der Feldbilder, Pixel aus Feldern (Zeilen von
// oben), Differenzfeld divergierend um 0, Sensorkurven je Sensor über die Varianten mit Strichmustern.
import { describe, expect, it } from "vitest";
import { encodeField } from "../../../src/core/project/results";
import { buildLut, DIFF_COLORMAP } from "../../../src/render/colormap";
import {
  commonRange,
  diffPixels,
  fieldPixels,
  nextDirection,
  sensorCurves,
} from "../../../src/ui/compare-view";

const temp = (nx: number, ny: number, v: number[]) => ({ nx, ny, width: 1, height: 1, data: encodeField(v) });

describe("commonRange", () => {
  it("Minimum und Maximum über alle Felder; ohne Felder null", () => {
    expect(commonRange([temp(2, 1, [300, 310]), null, temp(1, 2, [295, 305])])).toEqual({
      minK: 295,
      maxK: 310,
    });
    expect(commonRange([null])).toBeNull();
  });
});

describe("fieldPixels / diffPixels", () => {
  it("Zeile j = 0 (unten) wird die letzte Bildzeile; Farbe aus der LUT des gemeinsamen Bereichs", () => {
    const lut = buildLut(["#000000", "#FFFFFF"]);
    const px = fieldPixels({ nx: 1, ny: 2, data: Float64Array.of(300, 310) }, { minK: 300, maxK: 310 }, lut);
    expect(Array.from(px)).toEqual([255, 255, 255, 255, 0, 0, 0, 255]);
  });

  it("Differenz 0 → mittlere (unbunte) Farbe, ±max an den Enden", () => {
    const lut = buildLut(DIFF_COLORMAP, 255);
    const px = diffPixels({ nx: 3, ny: 1, data: Float64Array.of(-2, 0, 2) }, 2, lut);
    const at = (i: number) => Array.from(px.subarray(4 * i, 4 * i + 3));
    expect(at(1)).toEqual([247, 247, 247]);
    expect(at(0)).toEqual([0x21, 0x66, 0xac]);
    expect(at(2)).toEqual([0xb2, 0x18, 0x2b]);
  });
});

describe("sensorCurves", () => {
  it("je Sensor-ID eine Kurve je Variante mit eigenem Strichmuster, gemeinsame Achsen", () => {
    const r = (v: number[]) => ({
      sensors: [{ id: "T1", name: "T 1", unit: "K" as const, series: { t: [0, 10], v } }],
    });
    const m = sensorCurves(
      [
        { id: "C1", name: "A", result: r([300, 310]) },
        { id: "C2", name: "B", result: r([300, null as unknown as number]) },
        { id: "C3", name: "C" },
      ],
      { width: 100, height: 50 },
    );
    expect(m.map((s) => s.id)).toEqual(["T1"]);
    const s = m[0] as (typeof m)[number];
    expect(s.t).toEqual([0, 10]);
    expect(s.y).toEqual([300, 310]);
    expect(s.lines.map((l) => [l.id, l.dash])).toEqual([
      ["C1", ""],
      ["C2", "6 3"],
    ]);
    expect(s.lines[0]?.d).toBe("M0 50L100 0");
    expect(s.lines[1]?.d).toBe("M0 50");
  });
});

describe("nextDirection", () => {
  it("neutral → min → max → neutral", () => {
    expect(nextDirection("neutral")).toBe("min");
    expect(nextDirection("min")).toBe("max");
    expect(nextDirection("max")).toBe("neutral");
  });
});
