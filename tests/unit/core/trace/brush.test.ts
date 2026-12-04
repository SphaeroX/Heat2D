// Task_46, Stufe D: Pinsel. Der Nutzer malt einen Streifen über die Kontur; außerhalb des Streifens ist die Lage
// sicher (Verbindung zum Bildrand = Hintergrund, umschlossen = Objekt, verschachtelt abwechselnd), nur im Streifen
// entscheidet ein lokales Farbmodell; wo die Farben nicht trennen, folgt die Kontur der Mitte des Strichs.
// Orakel: Rechteck mit Teilpixel-Kanten, Kreise auf einfarbigem Grund (Lage = Strichmitte), Sollform der Szenen C, D.
import { describe, expect, it } from "vitest";
import { brushTrace } from "../../../../src/core/trace/brush";
import { type RgbaImage, type TraceResult, traceImage, type UV } from "../../../../src/core/trace/trace";
import {
  carBoundary,
  carMask,
  densify,
  flatten,
  H,
  hausdorff,
  inCar,
  iou,
  mulberry32,
  rasterize,
  scenePhoto,
  W,
} from "./photo-fixtures";

function redOnGreen(x0: number, y0: number, x1: number, y1: number): RgbaImage {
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
function flat(w: number, h: number): RgbaImage {
  return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4).fill(128) };
}
const pts = (r: TraceResult, k = 0) => flatten(r.source.outlines[0]?.contours[k]?.cubics ?? [], 24);
const circle = (cx: number, cy: number, R: number, w: number, h: number, n = 48, a1 = 2 * Math.PI): UV[] =>
  Array.from({ length: n + 1 }, (_, k) => [
    (cx + R * Math.cos((a1 * k) / n)) / w,
    (cy + R * Math.sin((a1 * k) / n)) / h,
  ]);

describe("Pinsel: Lage der Kontur", () => {
  it("Rot auf Grün: Strich 2,5 px neben der Kante, Radius 6 → Kontur auf der Kante (≤ 0,3 px)", () => {
    const img = redOnGreen(60.3, 30.2, 140.6, 70.4);
    const [x0, y0, x1, y1] = [62.8, 27.7, 138.1, 72.9];
    const loop: UV[] = [
      [x0 / 200, y0 / 100],
      [x1 / 200, y0 / 100],
      [x1 / 200, y1 / 100],
      [x0 / 200, y1 / 100],
      [x0 / 200, y0 / 100],
    ];
    const r = brushTrace(img, { strokes: [loop], radius: 6, detail: 0.25 });
    expect(r.stats.parts).toBe(1);
    const p = pts(r);
    const xs = p.map(([x]) => x);
    const ys = p.map(([, y]) => y);
    expect(Math.abs(Math.min(...xs) - 60.3)).toBeLessThanOrEqual(0.3);
    expect(Math.abs(Math.max(...xs) - 140.6)).toBeLessThanOrEqual(0.3);
    expect(Math.abs(Math.min(...ys) - 30.2)).toBeLessThanOrEqual(0.3);
    expect(Math.abs(Math.max(...ys) - 70.4)).toBeLessThanOrEqual(0.3);
  });
  it("einfarbiger Grund: Kontur folgt der Strichmitte (Kreis R 40 → Abstand 40 ± 1 px)", () => {
    const r = brushTrace(flat(200, 120), { strokes: [circle(100, 60, 40, 200, 120)], radius: 6 });
    expect(r.stats.parts).toBe(1);
    for (const [x, y] of pts(r)) expect(Math.abs(Math.hypot(x - 100, y - 60) - 40)).toBeLessThanOrEqual(1);
  });
});

describe("Pinsel: Innen und Außen", () => {
  it("zwei verschachtelte Striche: der innere ist ein Loch", () => {
    const r = brushTrace(flat(200, 120), {
      strokes: [circle(100, 60, 50, 200, 120), circle(100, 60, 20, 200, 120)],
      radius: 5,
    });
    expect(r.stats).toMatchObject({ parts: 1, holes: 1 });
  });
  it("offener Strich (Halbkreis) ergibt nichts; Lücke ≤ 4 Radien wird geschlossen", () => {
    const half = brushTrace(flat(200, 120), {
      strokes: [circle(100, 60, 40, 200, 120, 24, Math.PI)],
      radius: 5,
    });
    expect(half.stats.parts).toBe(0);
    // 330°-Bogen: Lücke 2·40·sin 15° ≈ 20,7 px ≤ 4 · 6
    const gap = brushTrace(flat(200, 120), {
      strokes: [circle(100, 60, 40, 200, 120, 44, (330 / 180) * Math.PI)],
      radius: 6,
    });
    expect(gap.stats.parts).toBe(1);
  });
});

/** Strich entlang der Sollkontur alle ≈ 12 px, ± 2 px verrauscht (Reihenfolge aus einer Schwellen-Erkennung der
 * sauberen Sollform, jeder Punkt auf die analytische Sollkontur gezogen) */
function stroke(seed: number, step = 12): UV[] {
  const data = new Uint8ClampedArray(W * H * 4);
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++) {
      const p = 4 * (j * W + i);
      data[p] = data[p + 1] = data[p + 2] = inCar(i + 0.5, j + 0.5) ? 30 : 230;
      data[p + 3] = 255;
    }
  const clean = traceImage({ width: W, height: H, data }, { threshold: 0.5 });
  const ring = densify(flatten(clean.source.outlines[0]?.contours[0]?.cubics ?? [], 24), 0.5);
  const B = carBoundary();
  const rnd = mulberry32(seed);
  const out: UV[] = [];
  let acc = step;
  for (let k = 0; k < ring.length; k++) {
    const p = ring[k] as [number, number];
    const q = ring[(k + 1) % ring.length] as [number, number];
    acc += Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (acc < step) continue;
    acc = 0;
    let best = B[0] as [number, number];
    for (const b of B)
      if (Math.hypot(b[0] - p[0], b[1] - p[1]) < Math.hypot(best[0] - p[0], best[1] - p[1])) best = b;
    out.push([(best[0] + (rnd() * 2 - 1) * 2) / W, (best[1] + (rnd() * 2 - 1) * 2) / H]);
  }
  out.push(out[0] as UV);
  return out;
}
const MASK = carMask();
const BOUNDARY = carBoundary();
function score(r: TraceResult) {
  const polys = r.source.outlines.flatMap((ol) => ol.contours.map((c) => flatten(c.cubics, 24)));
  const outer = r.source.outlines.flatMap((ol) => densify(flatten(ol.contours[0]?.cubics ?? [], 24), 0.5));
  return { iou: iou(rasterize(polys), MASK), hd: hausdorff(outer, BOUNDARY) };
}

describe("Pinsel an den Foto-Szenen", () => {
  // 4 px = Rauschen des Strichs (2 px) + Anpassungstoleranz (1 px) + 1 px für Teile, die schmaler als ein Pixel sind
  // (A-Säule in C) bzw. Sehnenfehler (D); der Objektmodus erreicht in C 5 px
  it("Szene C: Strich ± 2 px, Radius 8 → IoU ≥ 0,97, Hausdorff ≤ 4 px, 1 Teil", () => {
    const r = brushTrace(scenePhoto("C"), { strokes: [stroke(3)], radius: 8 });
    const m = score(r);
    expect(r.stats.parts).toBe(1);
    expect(m.iou).toBeGreaterThanOrEqual(0.97);
    expect(m.hd).toBeLessThanOrEqual(4);
  });
  it("Szene D (Weiß vor Weiß): Kontur bleibt an der Strichmitte → IoU ≥ 0,97, Hausdorff ≤ 4 px", () => {
    const r = brushTrace(scenePhoto("D"), { strokes: [stroke(4)], radius: 8 });
    const m = score(r);
    expect(r.stats.parts).toBe(1);
    expect(m.iou).toBeGreaterThanOrEqual(0.97);
    expect(m.hd).toBeLessThanOrEqual(4);
  });
  it("Laufzeit: 1024 × 416 mit Strich < 1 s (Node, großzügig)", () => {
    const img = flat(1024, 416);
    const t0 = performance.now();
    brushTrace(img, { strokes: [circle(512, 208, 150, 1024, 416, 96)], radius: 10 });
    const ms = performance.now() - t0;
    console.log(`Pinsel 1024 × 416: ${ms.toFixed(0)} ms`);
    expect(ms).toBeLessThan(1000);
  });
});
