// Task_46, Stufe A: Rahmen (Ausschnitt), Auswahl per Klickpunkt in Bildanteilen, Löcher füllen, „Nur größtes“,
// Knotenobergrenze, Boden waagerecht. Orakel: analytische Bilder (Kreise, Ring mit Insel, gedrehte Sollform des
// Autos), Flächen πr², unabhängig ausgeschnittenes Bild, vorgegebener Drehwinkel.
import { describe, expect, it } from "vitest";
import { type Cubic, cubicArea } from "../../../../src/core/scene/path";
import { hitTest, interiorPoint } from "../../../../src/core/trace/select";
import {
  prepareTrace,
  type RgbaImage,
  traceImage,
  traceParts,
  traceResult,
} from "../../../../src/core/trace/trace";
import { carBoundary, densify, flatten, GROUND, H, hausdorff, inCar, W, WHEELS } from "./photo-fixtures";

function image(w: number, h: number, inside: (x: number, y: number) => boolean, S = 8): RgbaImage {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      let n = 0;
      for (let a = 0; a < S; a++)
        for (let b = 0; b < S; b++) if (inside(i + (a + 0.5) / S, j + (b + 0.5) / S)) n++;
      const g = Math.round(255 * (1 - n / (S * S)));
      const p = 4 * (j * w + i);
      data[p] = data[p + 1] = data[p + 2] = g;
      data[p + 3] = 255;
    }
  return { width: w, height: h, data };
}
const area = (cs: readonly Cubic[]) => Math.abs(cs.reduce((s, c) => s + cubicArea(c), 0));
const d2 = (x: number, y: number, cx: number, cy: number) => (x - cx) ** 2 + (y - cy) ** 2;

// Ring R = 60, r = 35 um (100, 100) mit Insel r = 15 in der Mitte; Scheibe r = 20 um (170, 170)
const RING = image(
  220,
  220,
  (x, y) =>
    (d2(x, y, 100.3, 99.8) < 60 * 60 && d2(x, y, 100.3, 99.8) > 35 * 35) ||
    d2(x, y, 100.3, 99.8) < 15 * 15 ||
    d2(x, y, 185, 190) < 20 * 20,
);
const uv = (x: number, y: number) => [x / 220, y / 220] as const;

describe("Rahmen (Ausschnitt)", () => {
  it("Erkennung im Rahmen = Erkennung auf dem ausgeschnittenen Bild, verschoben (1e-9)", () => {
    const [x0, y0, x1, y1] = [30, 20, 190, 180];
    const w = x1 - x0;
    const h = y1 - y0;
    const data = new Uint8ClampedArray(w * h * 4);
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++)
        for (let c = 0; c < 4; c++)
          data[4 * (j * w + i) + c] = RING.data[4 * ((j + y0) * 220 + i + x0) + c] as number;
    const crop = traceImage({ width: w, height: h, data }, { threshold: "otsu" });
    const framed = traceImage(RING, { threshold: "otsu", frame: [x0 / 220, y0 / 220, x1 / 220, y1 / 220] });
    expect(framed.source.outlines.length).toBe(crop.source.outlines.length);
    for (const [k, ol] of framed.source.outlines.entries())
      for (const [m, c] of ol.contours.entries())
        for (const [n, q] of c.cubics.entries()) {
          const r = crop.source.outlines[k]?.contours[m]?.cubics[n] as Cubic;
          for (const [e, v] of q.entries())
            expect(Math.abs(v - (r[e] as number) - (e % 2 ? y0 : x0))).toBeLessThan(1e-9);
        }
    // Viewport bleibt das ganze Bild (Lage im Feld)
    expect(framed.source.viewport).toEqual({ x: 0, y: 0, width: 220, height: 220 });
  });
});

describe("Auswahl per Klick", () => {
  const tp = traceParts(prepareTrace(RING, { blur: 0 }), { threshold: 0.5, minArea: 0 });
  it("drei Teile erkannt: Ring mit Loch, Insel, Scheibe", () => {
    expect(tp.parts.length).toBe(3);
    expect(tp.parts.reduce((s, p) => s + p.holes.length, 0)).toBe(1);
  });
  it("Treffer-Test: Ring → Teil, Loch → Loch, Insel → Insel, neben allem → nächstes Teil in Fangweite", () => {
    const ring = hitTest(tp, uv(152, 100), 6);
    const hole = hitTest(tp, uv(125, 100), 6);
    const island = hitTest(tp, uv(100, 100), 6);
    expect(ring?.hole).toBe(-1);
    expect(hole?.part).toBe(ring?.part);
    expect(hole?.hole).toBe(0);
    expect(island?.part).not.toBe(ring?.part);
    expect(island?.hole).toBe(-1);
    expect(hitTest(tp, uv(163, 100), 6)?.part).toBe(ring?.part); // 3 px außerhalb des Rings
    expect(hitTest(tp, uv(5, 5), 6)).toBeNull();
  });
  it("Auswahlpunkt im Ring → nur der Ring; Loch per Klick gefüllt → Fläche πR²", () => {
    const r = traceResult(tp, { detail: 1, select: [uv(152, 100)] });
    expect(r.stats).toMatchObject({ parts: 1, holes: 1 });
    expect(r.selected).toBe(1);
    expect(r.detected).toBe(3);
    const f = traceResult(tp, { detail: 1, select: [uv(152, 100)], holes: [uv(125, 100)] });
    expect(f.stats).toMatchObject({ parts: 1, holes: 0 });
    const c = f.source.outlines[0]?.contours[0]?.cubics as Cubic[];
    expect(Math.abs(area(c) / (Math.PI * 60 * 60) - 1)).toBeLessThan(0.01);
  });
  it("Löcher füllen als Standard; ein Lochpunkt öffnet es wieder; gefülltes Loch verschluckt die Insel", () => {
    const all = traceResult(tp, { detail: 1, fillHoles: true });
    expect(all.stats).toMatchObject({ parts: 2, holes: 0 }); // Insel liegt im gefüllten Loch → entfällt
    const open = traceResult(tp, { detail: 1, fillHoles: true, holes: [uv(125, 100)] });
    expect(open.stats).toMatchObject({ parts: 3, holes: 1 });
  });
  it("Insel wählen; „Nur größtes“; Punkt ohne Treffer wird gemeldet", () => {
    const isl = traceResult(tp, { detail: 1, select: [uv(100, 100)] });
    const c = isl.source.outlines[0]?.contours[0]?.cubics as Cubic[];
    expect(Math.abs(area(c) / (Math.PI * 15 * 15) - 1)).toBeLessThan(0.01);
    expect(traceResult(tp, { detail: 1, keep: "largest" }).stats.parts).toBe(1);
    const none = traceResult(tp, { detail: 1, select: [uv(5, 5)] });
    expect(none.stats.parts).toBe(0);
    expect(none.unmatched).toBe(1);
  });
  it("Auswahlpunkt übersteht Schwellen- und Detailänderung", () => {
    for (const threshold of [0.35, 0.65])
      for (const detail of [0.5, 3]) {
        const t2 = traceParts(prepareTrace(RING, { blur: 1 }), { threshold, minArea: 0 });
        const r = traceResult(t2, { detail, select: [uv(152, 100)] });
        expect(r.stats).toMatchObject({ parts: 1, holes: 1 });
      }
  });
  it("Mindestfläche: kleine Kontur fällt weg, außer ein Haltepunkt liegt darin", () => {
    const prep = prepareTrace(RING, { blur: 0 });
    const minArea = (Math.PI * 25 * 25) / (220 * 220); // Insel (r 15) unter, Scheibe (r 20) ebenfalls darunter
    expect(traceParts(prep, { threshold: 0.5, minArea }).parts.length).toBe(1);
    const kept = traceParts(prep, { threshold: 0.5, minArea }, [uv(100, 100)]);
    expect(kept.parts.length).toBe(2);
    expect(kept.parts.some((p) => Math.abs(p.outer.area / (Math.PI * 15 * 15) - 1) < 0.01)).toBe(true);
  });
  it("innerer Punkt eines Teils liegt im Rand und in keinem Loch", () => {
    for (const p of tp.parts) {
      const q = interiorPoint(tp, p);
      expect(hitTest(tp, q, 0)?.part).toBe(tp.parts.indexOf(p));
      expect(hitTest(tp, q, 0)?.hole).toBe(-1);
    }
  });
});

/** Sollform des Autos um θ (Grad, Bildkoordinaten y nach unten) um (320, 190) gedreht, schwarz auf weiß */
function tiltedCar(deg: number): RgbaImage {
  const a = (deg * Math.PI) / 180;
  const c = Math.cos(a);
  const s = Math.sin(a);
  return image(
    W,
    H,
    (x, y) => {
      const dx = x - 320;
      const dy = y - 190;
      return inCar(320 + c * dx + s * dy, 190 - s * dx + c * dy);
    },
    4,
  );
}

describe("Aufbereitung für Körper", () => {
  it("höchstens N Knoten: eingehalten, größere N → nicht größere Toleranz", () => {
    const img = tiltedCar(0);
    const free = traceImage(img, { threshold: "otsu" });
    const r20 = traceImage(img, { threshold: "otsu", maxNodes: 12 });
    const r40 = traceImage(img, { threshold: "otsu", maxNodes: 16 });
    expect(free.stats.nodes).toBeGreaterThan(16);
    expect(r20.stats.nodes).toBeLessThanOrEqual(12);
    expect(r40.stats.nodes).toBeLessThanOrEqual(16);
    expect(r40.detail).toBeLessThanOrEqual(r20.detail);
    expect(traceImage(img, { threshold: "otsu", maxNodes: 500 }).detail).toBe(1);
  });
  it("Boden waagerecht: Winkel ± 0,3°, danach Radunterkanten auf gleicher Höhe (± 0,5 px)", () => {
    for (const deg of [3, -7]) {
      const r = traceImage(tiltedCar(deg), { threshold: "otsu", levelGround: true });
      expect(Math.abs(r.angle - deg)).toBeLessThan(0.3);
      const pts = flatten(r.source.outlines[0]?.contours[0]?.cubics as Cubic[], 32);
      const low = (x0: number, x1: number) =>
        Math.max(...pts.filter(([x]) => x > x0 && x < x1).map(([, y]) => y));
      const [lw, rw] = WHEELS.map(([cx]) => cx);
      expect(
        Math.abs(
          low((lw as number) - 20, (lw as number) + 20) - low((rw as number) - 20, (rw as number) + 20),
        ),
      ).toBeLessThan(0.5);
    }
  });
  it("Boden waagerecht: außerhalb 15° keine Drehung; ohne Schalter Winkel 0", () => {
    expect(traceImage(tiltedCar(20), { threshold: "otsu", levelGround: true }).angle).toBe(0);
    expect(traceImage(tiltedCar(3), { threshold: "otsu" }).angle).toBe(0);
  });
  it("ungedrehte Sollform: Hausdorff zur Sollkontur ≤ 1,5 px (Bezug für die Foto-Szenen)", () => {
    const r = traceImage(tiltedCar(0), { threshold: "otsu" });
    expect(r.stats.parts).toBe(1);
    const pts = densify(flatten(r.source.outlines[0]?.contours[0]?.cubics as Cubic[]), 0.5);
    expect(hausdorff(pts, carBoundary())).toBeLessThan(1.5);
    expect(GROUND).toBe(222);
  });
});
