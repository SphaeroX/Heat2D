import { describe, expect, it } from "vitest";
import {
  fitView,
  panBy,
  screenToWorld,
  type View,
  worldToScreen,
  zoomAt,
  zoomPercent,
} from "../../../../src/ui/editor/viewport";

// Bildschirm (px, y nach unten, Ursprung oben links im Feld-Viewport) ↔ Welt (m, y nach oben,
// Ursprung unten links im Gebiet). Orakel: Rundreise und bekannte Punkte (Ecken des Gebiets).

const domain = { width: 0.5, height: 0.25 };

describe("Koordinatenumrechnung", () => {
  it("Einpassen: Gebiet zentriert, Seitenverhältnis erhalten, Ecken an den erwarteten Pixeln", () => {
    const v = fitView(domain, { width: 1000, height: 600 }, 20);
    // Breite begrenzt: (1000 − 40) px für 0,5 m
    expect(v.scale).toBeCloseTo(960 / 0.5, 9);
    const [x0, y0] = worldToScreen(v, [0, 0]);
    const [x1, y1] = worldToScreen(v, [0.5, 0.25]);
    expect(x0).toBeCloseTo(20, 9);
    expect(x1).toBeCloseTo(980, 9);
    expect(y0 - y1).toBeCloseTo(480, 9); // y nach oben
    expect((y0 + y1) / 2).toBeCloseTo(300, 9); // senkrecht zentriert
  });

  it("Rundreise Bildschirm → Welt → Bildschirm ist exakt (bis Rundung) bei verschiedenen Zoomstufen", () => {
    const base = fitView(domain, { width: 1180, height: 820 }, 24);
    const points: [number, number][] = [
      [0, 0],
      [1, 1],
      [333.25, 17.5],
      [1179, 819],
      [-50, 900],
    ];
    for (const factor of [0.1, 0.5, 1, 1.25, 3, 16, 64]) {
      const v = zoomAt(base, factor, [400, 300]);
      for (const p of points) {
        const back = worldToScreen(v, screenToWorld(v, p));
        expect(Math.abs(back[0] - p[0])).toBeLessThan(1e-9);
        expect(Math.abs(back[1] - p[1])).toBeLessThan(1e-9);
      }
      // und Welt → Bildschirm → Welt
      const w: [number, number] = [0.123456, 0.2];
      const ww = screenToWorld(v, worldToScreen(v, w));
      expect(Math.abs(ww[0] - w[0])).toBeLessThan(1e-12);
      expect(Math.abs(ww[1] - w[1])).toBeLessThan(1e-12);
    }
  });

  it("Tablet hoch: oben ausgerichtet", () => {
    const v = fitView(domain, { width: 800, height: 1000 }, 20, "top");
    expect(worldToScreen(v, [0, 0.25])[1]).toBeCloseTo(20, 9);
  });

  it("Zoomen hält den Weltpunkt unter dem Zeiger fest; Prozent relativ zu Einpassen", () => {
    const fit = fitView(domain, { width: 800, height: 600 }, 0);
    const anchor: [number, number] = [123, 456];
    const before = screenToWorld(fit, anchor);
    const z = zoomAt(fit, 2.5, anchor);
    const after = worldToScreen(z, before);
    expect(after[0]).toBeCloseTo(anchor[0], 9);
    expect(after[1]).toBeCloseTo(anchor[1], 9);
    expect(zoomPercent(z, fit)).toBeCloseTo(250, 9);
  });

  it("Zoom ist begrenzt (5 % … 6400 %)", () => {
    const fit = fitView(domain, { width: 800, height: 600 }, 0);
    expect(zoomPercent(zoomAt(fit, 1e-6, [0, 0], fit), fit)).toBeCloseTo(5, 9);
    expect(zoomPercent(zoomAt(fit, 1e6, [0, 0], fit), fit)).toBeCloseTo(6400, 9);
  });

  it("Schwenken verschiebt um Pixel", () => {
    const v: View = { scale: 100, ox: 10, oy: 200 };
    const p = panBy(v, 5, -7);
    expect(worldToScreen(p, [1, 1])).toEqual([115, 93]);
  });
});
