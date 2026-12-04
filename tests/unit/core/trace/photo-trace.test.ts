// Task_46: Erkennung an synthetischen „Fotos“ (Szenen A–D aus photo-fixtures.ts) gegen die analytische Sollform.
// Kennzahlen IoU (Abdeckung), Hausdorff-Abstand zur Sollkontur, Knotenzahl. Schranken: Aufarbeitung
// docs/research/Task_46-konturauswahl-fotos.md, Abschnitt 12.
import { describe, expect, it } from "vitest";
import { planImport } from "../../../../src/core/scene/import/outlines";
import { validatePath } from "../../../../src/core/scene/path";
import { oklab, sobel } from "../../../../src/core/trace/color";
import { objectTrace } from "../../../../src/core/trace/object";
import { type TraceResult, traceImage } from "../../../../src/core/trace/trace";
import { scene } from "../../sim/raster/helpers";
import {
  carBoundary,
  carMask,
  densify,
  flatten,
  GROUND,
  H,
  hausdorff,
  iou,
  rasterize,
  scenePhoto,
  W,
} from "./photo-fixtures";

const MASK = carMask();
const BOUNDARY = carBoundary();
const u = (x: number, y: number) => [x / W, y / H] as const;
/** Sollhülle x 128…512, y 70…222 um 6 % der Ausdehnung erweitert */
const FRAME = [(128 - 23) / W, (70 - 9) / H, (512 + 23) / W, (GROUND + 9) / H] as const;

function score(r: TraceResult) {
  const polys = r.source.outlines.flatMap((ol) => ol.contours.map((c) => flatten(c.cubics, 24)));
  const outer = r.source.outlines.flatMap((ol) => densify(flatten(ol.contours[0]?.cubics ?? [], 24), 0.5));
  return { iou: iou(rasterize(polys), MASK), hd: hausdorff(outer, BOUNDARY), nodes: r.stats.nodes };
}

describe("Oklab und Gradient", () => {
  it("Weiß, Schwarz, Grau und Referenzwerte für Rot/Grün/Blau (Ottosson 2020)", () => {
    const near = (a: readonly number[], b: readonly number[], tol: number) =>
      a.forEach((v, k) => {
        expect(Math.abs(v - (b[k] as number))).toBeLessThan(tol);
      });
    near(oklab(255, 255, 255), [1, 0, 0], 1e-4);
    near(oklab(0, 0, 0), [0, 0, 0], 1e-4);
    const g = oklab(128, 128, 128);
    near([g[1], g[2]], [0, 0], 1e-4);
    near(oklab(255, 0, 0), [0.627955, 0.224863, 0.125846], 2e-4);
    near(oklab(0, 255, 0), [0.86644, -0.233888, 0.179498], 2e-4);
    near(oklab(0, 0, 255), [0.452014, -0.032457, -0.311528], 2e-4);
  });
  it("Sobel: lineare Rampe → konstanter Betrag 1 im Inneren, Kante an der Stufe", () => {
    const w = 20;
    const h = 10;
    const ramp = new Float32Array(w * h).map((_, p) => p % w);
    const g = sobel([ramp], w, h);
    expect(g[5 * w + 10]).toBeCloseTo(1, 6);
  });
});

describe("Farbmodell an einer bekannten Kante", () => {
  /** Rot auf Grün (gleich hell genug, dass Helligkeit allein schwach trennt), Rechteck mit Teilpixel-Kanten */
  function redOnGreen(x0: number, y0: number, x1: number, y1: number) {
    const w = 200;
    const h = 100;
    const data = new Uint8ClampedArray(w * h * 4);
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const cx = Math.max(0, Math.min(i + 1, x1) - Math.max(i, x0));
        const cy = Math.max(0, Math.min(j + 1, y1) - Math.max(j, y0));
        const c = cx * cy;
        const p = 4 * (j * w + i);
        data[p] = Math.round(200 * c + 60 * (1 - c));
        data[p + 1] = Math.round(40 * c + 150 * (1 - c));
        data[p + 2] = Math.round(50 * c + 70 * (1 - c));
        data[p + 3] = 255;
      }
    return { width: w, height: h, data };
  }
  it("Kontur auf der Kante (≤ 0,3 px), für zwei verschiedene Rahmen", () => {
    const img = redOnGreen(60.3, 30.2, 140.6, 70.4);
    for (const frame of [
      [40 / 200, 15 / 100, 160 / 200, 85 / 100],
      [52 / 200, 22 / 100, 151 / 200, 79 / 100],
    ] as const) {
      const r = objectTrace(img, { frame, detail: 0.25 });
      expect(r.stats.parts).toBe(1);
      const pts = flatten(r.source.outlines[0]?.contours[0]?.cubics ?? [], 24);
      const xs = pts.map(([x]) => x);
      const ys = pts.map(([, y]) => y);
      expect(Math.abs(Math.min(...xs) - 60.3)).toBeLessThanOrEqual(0.3);
      expect(Math.abs(Math.max(...xs) - 140.6)).toBeLessThanOrEqual(0.3);
      expect(Math.abs(Math.min(...ys) - 30.2)).toBeLessThanOrEqual(0.3);
      expect(Math.abs(Math.max(...ys) - 70.4)).toBeLessThanOrEqual(0.3);
    }
  });
});

describe("Szene A (Freisteller)", () => {
  it("Schwelle + „Nur größtes“: IoU ≥ 0,99, Hausdorff ≤ 1,5 px, ≤ 60 Knoten", () => {
    const s = score(traceImage(scenePhoto("A"), { threshold: "otsu", keep: "largest" }));
    expect(s.iou).toBeGreaterThanOrEqual(0.99);
    expect(s.hd).toBeLessThanOrEqual(1.5);
    expect(s.nodes).toBeLessThanOrEqual(60);
  });
  it("Objekt, nur Standardrahmen: IoU ≥ 0,985, Hausdorff ≤ 2 px, ≤ 60 Knoten", () => {
    const s = score(objectTrace(scenePhoto("A"), {}));
    expect(s.iou).toBeGreaterThanOrEqual(0.985);
    expect(s.hd).toBeLessThanOrEqual(2);
    expect(s.nodes).toBeLessThanOrEqual(60);
  });
});

describe("Szene B (Freisteller mit Schatten)", () => {
  it("Objekt, Rahmen + 1 Hintergrund-Saat im Schatten: IoU ≥ 0,97, Hausdorff ≤ 3 px, ≤ 60 Knoten", () => {
    const s = score(objectTrace(scenePhoto("B"), { frame: FRAME, background: [u(320, 218)] }));
    expect(s.iou).toBeGreaterThanOrEqual(0.97);
    expect(s.hd).toBeLessThanOrEqual(3);
    expect(s.nodes).toBeLessThanOrEqual(60);
  });
});

describe("Szene C (farbiges Foto)", () => {
  const C = scenePhoto("C");
  it("Schwelle versagt (Beleg des Befunds): größtes Teil IoU < 0,8", () => {
    expect(score(traceImage(C, { threshold: "otsu", keep: "largest" })).iou).toBeLessThan(0.8);
  });
  it("Objekt, Rahmen + ≤ 4 Saaten: IoU ≥ 0,95, Hausdorff ≤ 5 px, ≤ 80 Knoten", () => {
    const r = objectTrace(C, {
      frame: FRAME,
      object: [u(200, 212), u(270, 100)],
      background: [u(320, 218), u(560, 226)],
    });
    const s = score(r);
    expect(s.iou).toBeGreaterThanOrEqual(0.95);
    expect(s.hd).toBeLessThanOrEqual(5);
    expect(s.nodes).toBeLessThanOrEqual(80);
  });
  it("Saat erzwingt Zugehörigkeit: Hintergrund-Saat im Auto schneidet dort ein Loch", () => {
    const r = objectTrace(C, { frame: FRAME, background: [u(320, 160)], fillHoles: false });
    const polys = r.source.outlines.flatMap((ol) => ol.contours.map((c) => flatten(c.cubics, 24)));
    expect(rasterize(polys)[160 * W + 320]).toBe(0);
  });
});

describe("Szene D (schweres Foto)", () => {
  it("Objekt mit Rahmen + Saaten läuft, ist deterministisch und gültig", () => {
    const D = scenePhoto("D");
    const o = { frame: FRAME, object: [u(320, 150), u(200, 212)], background: [u(320, 218), u(100, 60)] };
    const a = objectTrace(D, o);
    const b = objectTrace(D, o);
    expect(JSON.stringify(a.source)).toBe(JSON.stringify(b.source));
    const d = scene({ domain: { width: 1, height: 0.5 }, grid: { nx: 100, ny: 50 }, shapes: [] });
    const plan = planImport(d, a.source, { simplify: 0 });
    expect(plan.shapes.length).toBeGreaterThan(0);
    for (const s of plan.shapes) expect(validatePath(s.geometry as never)).toBeNull();
  });
});

describe("Laufzeit (Node, großzügig)", () => {
  it("Objektmodus 1024 × 416 < 1,5 s", () => {
    const big = scenePhoto("C");
    // auf 1024 × 416 hochskaliert (nächster Nachbar) – Arbeitsgröße 1024
    const w = 1024;
    const h = 416;
    const data = new Uint8ClampedArray(w * h * 4);
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const q = 4 * (Math.floor((j * H) / h) * W + Math.floor((i * W) / w));
        for (let c = 0; c < 4; c++) data[4 * (j * w + i) + c] = big.data[q + c] as number;
      }
    const t0 = performance.now();
    objectTrace({ width: w, height: h, data }, {});
    const ms = performance.now() - t0;
    console.log(`Objektmodus 1024 × 416: ${ms.toFixed(0)} ms`);
    expect(ms).toBeLessThan(1500);
  });
});
