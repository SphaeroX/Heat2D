// Task_62: Galerie-Beispiel „Stoßlüften im Winter“ (Aufarbeitung Task_59, Abschnitt 9). Orakel: der Aufbau aus der
// Aufarbeitung (Maße, Gitterkanten), Magnus für die Anfangsfeuchten (src/sim/humidity.ts ist dort geprüft).
import { describe, expect, it } from "vitest";
import { shapeBounds as shapeBox } from "../../../src/core/scene/geometry";
import { parseScene } from "../../../src/core/scene/serialize";
import { GALLERY } from "../../../src/gallery/examples";
import { relativeHumidity, specificHumidity } from "../../../src/sim/humidity";
import { humiditySettings } from "../../../src/sim/raster/humidity";

const g = GALLERY.find((x) => x.id === "stosslueften");

describe("Stoßlüften im Winter", () => {
  it("in der Galerie (Konvektion, WebGPU) mit Texten", () => {
    expect(g?.category).toBe("convection");
    expect(g?.gpu).toBe(true);
  });

  it("Aufbau nach Aufarbeitung 9: Raum 4 × 2,5 m, Fenster 1,1…2,3 m, Kanten auf beiden Gittern", () => {
    const doc = parseScene(g?.file ?? "");
    expect(doc.domain).toEqual({ width: 6.4, height: 3.2 });
    expect(doc.grid).toEqual({ nx: 384, ny: 192 });
    const air = doc.shapes[0];
    expect(air?.marked).toBe(true);
    expect(air?.initialTemperature).toBeCloseTo(294.15, 9);
    expect(air?.initialHumidity).toBe(0.5);
    expect(doc.initialTemperature).toBeCloseTo(275.15, 9);
    const by = (id: string) => {
      const s = doc.shapes.find((x) => x.id === id);
      if (!s) throw new Error(id);
      return shapeBox(s);
    };
    const room = by("raumluft");
    expect([room.x0, room.x1, room.y0, room.y1].map((v) => +v.toFixed(9))).toEqual([2.4, 6.4, 0.2, 2.7]);
    expect(+by("bruestung").y1.toFixed(9)).toBe(1.1);
    expect(+by("sturz").y0.toFixed(9)).toBe(2.3);
    for (const [nx, ny] of [
      [384, 192],
      [512, 256],
    ] as const) {
      const hx = 6.4 / nx;
      const hy = 3.2 / ny;
      for (const s of doc.shapes) {
        const b = shapeBox(s);
        for (const v of [b.x0, b.x1]) expect(Math.abs(v / hx - Math.round(v / hx)), s.id).toBeLessThan(1e-6);
        for (const v of [b.y0, b.y1]) expect(Math.abs(v / hy - Math.round(v / hy)), s.id).toBeLessThan(1e-6);
      }
    }
    expect(doc.flow?.boundary.west.type).toBe("outlet");
    expect(doc.flow?.boundary.north.type).toBe("outlet");
    expect(doc.flow?.boundary.south.type).toBe("wall");
    expect(doc.flow?.boundary.east.type).toBe("wall");
  });

  it("Feuchte: außen 2 °C / 80 %, Raum 21 °C / 50 %; Außenluft erwärmt auf 21 °C ≈ 23 %", () => {
    const doc = parseScene(g?.file ?? "");
    const s = humiditySettings(doc);
    expect(s?.qb).toBeCloseTo(specificHumidity(275.15, 0.8, 101325), 15);
    // Lehrpunkt aus der Aufarbeitung (9): kalte Luft ist trocken
    expect(relativeHumidity(294.15, s?.qb ?? 0, 101325)).toBeCloseTo(0.227, 2);
  });
});
