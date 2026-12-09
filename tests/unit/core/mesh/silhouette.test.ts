// Task_47 Nachtrag: Silhouette eines Dreiecksnetzes als Pixelmaske (statt eines Canvas-Pfads mit
// Zehntausenden Teilpfaden, der in Chrome zweistellige Sekunden brauchte). Orakel geschlossen:
// Würfel → Quadrat exakt, Kugel → Kreisfläche, Torus von oben → Kreisring mit leerer Mitte.
import { describe, expect, it } from "vitest";
import { weldTriangles } from "../../../../src/core/mesh/read";
import { silhouetteMask } from "../../../../src/core/mesh/silhouette";
import { cube, icosphere, torus } from "./fixtures";

const count = (m: Uint8Array) => m.reduce((n, x) => n + x, 0);

describe("silhouetteMask", () => {
  it("Würfel ergibt in jeder Ansicht genau das projizierte Quadrat", () => {
    const m = weldTriangles(cube());
    for (const [h, v] of [
      [0, 1],
      [0, 2],
      [1, 2],
    ] as const) {
      const mask = silhouetteMask(m, h, v, { s: 20, ox: 50, oy: 50 }, 100, 100);
      expect(mask.length).toBe(100 * 100);
      expect(count(mask)).toBe(40 * 40);
      // v zeigt nach oben: Zeile 30 (y = +1) gefüllt, Zeile 29 leer
      expect(mask[30 * 100 + 50]).toBe(1);
      expect(mask[29 * 100 + 50]).toBe(0);
    }
  });

  it("Kugel ergibt die Kreisfläche π r² s²", () => {
    const m = weldTriangles(icosphere(1, 4));
    const mask = silhouetteMask(m, 0, 2, { s: 40, ox: 60, oy: 60 }, 120, 120);
    expect(count(mask) / (Math.PI * 40 * 40)).toBeCloseTo(1, 1.5);
  });

  it("Torus von oben ergibt den Kreisring, die Mitte bleibt leer", () => {
    const m = weldTriangles(torus(30, 10, 96, 48));
    const mask = silhouetteMask(m, 0, 1, { s: 1, ox: 50, oy: 50 }, 100, 100);
    expect(count(mask) / (Math.PI * (40 * 40 - 20 * 20))).toBeCloseTo(1, 1.5);
    expect(mask[50 * 100 + 50]).toBe(0);
    expect(mask[50 * 100 + 50 + 30]).toBe(1);
  });

  it("schneidet am Rand ab, statt außerhalb zu schreiben", () => {
    const m = weldTriangles(cube());
    const mask = silhouetteMask(m, 0, 1, { s: 20, ox: 0, oy: 0 }, 100, 100);
    expect(mask.length).toBe(100 * 100);
    expect(count(mask)).toBe(20 * 20);
  });

  it("bleibt bei rund 80 000 Dreiecken im Bildbudget", () => {
    const m = weldTriangles(icosphere(1, 6));
    const t = performance.now();
    silhouetteMask(m, 0, 2, { s: 150, ox: 400, oy: 200 }, 800, 400);
    expect(performance.now() - t).toBeLessThan(250);
  });
});
