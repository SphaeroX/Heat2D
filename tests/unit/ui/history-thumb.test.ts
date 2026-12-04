import { describe, expect, it } from "vitest";
import type { HistoryPosition } from "../../../src/sim/history/journal";
import { sceneMarks, thumbToRgba, videoPositions } from "../../../src/ui/history-thumb";

// Task_43: Vorschaubild auf der Zeitleiste und Video aus dem Puffer (ohne DOM). Orakel: Farbe = LUT an der
// normierten Temperatur (eigener Bereich des Bilds), Zeile 0 des Gitters (unten) ist die letzte Bildzeile;
// Videopositionen gleichmäßig verteilt mit erster und letzter Position; Szenenwechsel als Marken.

const lut = new Uint8Array(256 * 4);
for (let k = 0; k < 256; k++) lut.set([k, 255 - k, 7, 255], 4 * k);

const pos = (n: number): HistoryPosition[] =>
  Array.from({ length: n }, (_, i) => ({
    entry: 1 + Math.floor(i / 3),
    frame: i % 3,
    time: i,
    stepCount: i,
  }));

describe("Vorschaubild und Video aus dem Verlauf", () => {
  it("thumbToRgba: Bereich des Bilds, Zeilen gespiegelt (y nach oben)", () => {
    const px = thumbToRgba({ w: 2, h: 2, data: Float64Array.of(300, 310, 320, 330) }, lut);
    expect(px.length).toBe(16);
    // obere Bildzeile = Gitterzeile 1 (320, 330)
    expect(Array.from(px.slice(0, 4))).toEqual([170, 85, 7, 255]);
    expect(Array.from(px.slice(4, 8))).toEqual([255, 0, 7, 255]);
    // untere Bildzeile = Gitterzeile 0 (300, 310)
    expect(Array.from(px.slice(8, 12))).toEqual([0, 255, 7, 255]);
    expect(Array.from(px.slice(12, 16))).toEqual([85, 170, 7, 255]);
    // konstantes Feld: Mitte der Skala
    expect(Array.from(thumbToRgba({ w: 1, h: 1, data: Float64Array.of(5) }, lut).slice(0, 3))).toEqual([
      128, 127, 7,
    ]);
  });

  it("videoPositions: alle bis max, sonst gleichmäßig mit Anfang und Ende", () => {
    expect(videoPositions(pos(5), 10).map((p) => p.time)).toEqual([0, 1, 2, 3, 4]);
    const v = videoPositions(pos(101), 11);
    expect(v.map((p) => p.time)).toEqual([0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100]);
    expect(videoPositions([], 10)).toEqual([]);
  });

  it("sceneMarks: Anteil der Position, an der ein neuer Szenenstand beginnt", () => {
    const entries = [
      { id: 1, time: 0, stepCount: 0, scene: 0, frames: [{ time: 1, stepCount: 1 }] },
      { id: 2, time: 2, stepCount: 2, scene: 0 },
      { id: 3, time: 3, stepCount: 3, scene: 1, frames: [{ time: 4, stepCount: 4 }] },
    ];
    // Positionen: 1/0, 1/1, 2/0, 3/0, 3/1 → Wechsel bei Index 3 von 4
    expect(sceneMarks(entries)).toEqual([0.75]);
    expect(sceneMarks(entries.slice(0, 2))).toEqual([]);
  });
});
