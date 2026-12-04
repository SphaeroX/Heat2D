// Task_46, Stufe C: Nachfahren (Intelligent Scissors, Mortensen & Barrett 1995). Orakel: Bellman-Ford im Test
// (unabhängig von der Dial-Warteschlange), Oktil-Abstand analytisch, Stufenkanten mit bekannter Lage, Sollform des
// Autos in den Szenen C und D (photo-fixtures.ts). Schranken: docs/research/Task_46-konturauswahl-fotos.md, Abschn. 12.
import { describe, expect, it } from "vitest";
import { planImport } from "../../../../src/core/scene/import/outlines";
import { validatePath } from "../../../../src/core/scene/path";
import {
  edgeCost,
  LiveWire,
  pathTrace,
  prepareWire,
  snapAnchor,
  wireRing,
} from "../../../../src/core/trace/livewire";
import { type RgbaImage, type TraceResult, traceImage } from "../../../../src/core/trace/trace";
import { scene } from "../../sim/raster/helpers";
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

/** Kürzeste Wege per Bellman-Ford (Schritt in q kostet 5·c(q) gerade, 7·c(q) diagonal) */
function bellmanFord(cost: Uint8Array, w: number, h: number, s: number): Float64Array {
  const d = new Float64Array(w * h).fill(Infinity);
  d[s] = 0;
  for (let round = 0; round < w * h; round++) {
    let changed = false;
    for (let p = 0; p < w * h; p++) {
      const dp = d[p] as number;
      if (dp === Infinity) continue;
      const x = p % w;
      const y = (p - x) / w;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const X = x + dx;
          const Y = y + dy;
          if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
          const q = Y * w + X;
          const nd = dp + (dx && dy ? 7 : 5) * (cost[q] as number);
          if (nd < (d[q] as number)) {
            d[q] = nd;
            changed = true;
          }
        }
    }
    if (!changed) break;
  }
  return d;
}

describe("Wegekarte (Dial-Warteschlange)", () => {
  it("Zufallskosten 24 × 24: Distanzen = Bellman-Ford; Vorgänger ergeben einen Weg mit dieser Länge", () => {
    const w = 24;
    const h = 24;
    const rnd = mulberry32(3);
    const cost = new Uint8Array(w * h).map(() => 1 + Math.floor(rnd() * 32));
    const s = 5 * w + 7;
    const ref = bellmanFord(cost, w, h, s);
    const lw = new LiveWire(cost, w, h, s);
    expect(lw.expand(Infinity)).toBe(true);
    for (let p = 0; p < w * h; p++) expect(lw.dist[p]).toBe(ref[p]);
    const q = 20 * w + 3;
    const path = lw.pathTo(q);
    expect(path[0]).toBe(s);
    expect(path[path.length - 1]).toBe(q);
    let len = 0;
    for (let k = 1; k < path.length; k++) {
      const a = path[k - 1] as number;
      const b = path[k] as number;
      const diag = a % w !== b % w && Math.floor(a / w) !== Math.floor(b / w);
      len += (diag ? 7 : 5) * (cost[b] as number);
    }
    expect(len).toBe(ref[q]);
  });
  it("konstante Kosten: Distanz = Oktil-Abstand 5·max + 2·min", () => {
    const w = 40;
    const h = 30;
    const lw = new LiveWire(new Uint8Array(w * h).fill(1), w, h, 10 * w + 10);
    lw.expand(Infinity);
    for (const [x, y] of [
      [0, 0],
      [39, 29],
      [25, 12],
      [10, 29],
    ] as const) {
      const dx = Math.abs(x - 10);
      const dy = Math.abs(y - 10);
      expect(lw.dist[y * w + x]).toBe(5 * Math.max(dx, dy) + 2 * Math.min(dx, dy));
    }
  });
  it("Scheiben-Ausbreitung = Ausbreitung in einem Stück (gleiche Vorgänger); settled wächst monoton", () => {
    const w = 50;
    const h = 40;
    const rnd = mulberry32(11);
    const cost = new Uint8Array(w * h).map(() => 1 + Math.floor(rnd() * 32));
    const one = new LiveWire(cost, w, h, 777);
    one.expand(Infinity);
    const sliced = new LiveWire(cost, w, h, 777);
    let steps = 0;
    while (!sliced.expand(37)) steps++;
    expect(steps).toBeGreaterThan(10);
    expect(Array.from(sliced.prev)).toEqual(Array.from(one.prev));
    // pathTo rechnet bei Bedarf weiter
    const lazy = new LiveWire(cost, w, h, 777);
    expect(lazy.settled(0)).toBe(false);
    expect(lazy.pathTo(0)).toEqual(one.pathTo(0));
    expect(lazy.settled(0)).toBe(true);
  });
});

/** Graubild aus einer Innen-Funktion (4 × 4-Überabtastung), schwarz innen */
function gray(w: number, h: number, inside: (x: number, y: number) => boolean): RgbaImage {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      let n = 0;
      for (let a = 0; a < 4; a++)
        for (let b = 0; b < 4; b++) if (inside(i + (a + 0.5) / 4, j + (b + 0.5) / 4)) n++;
      const p = 4 * (j * w + i);
      data[p] = data[p + 1] = data[p + 2] = Math.round(230 - (200 * n) / 16);
      data[p + 3] = 255;
    }
  return { width: w, height: h, data };
}

describe("Schnappen an Kanten", () => {
  it("Kreis r = 60: Weg zwischen zwei Randpunkten bleibt ≤ 1 px neben dem Rand, die Sehne nicht", () => {
    const w = 200;
    const h = 200;
    const img = gray(w, h, (x, y) => (x - 100.3) ** 2 + (y - 99.6) ** 2 < 3600);
    const r = pathTrace(img, {
      path: [
        [
          [(100.3 + 60) / w, 99.6 / h],
          [100.3 / w, (99.6 + 60) / h],
          [(100.3 - 60) / w, 99.6 / h],
          [100.3 / w, (99.6 - 60) / h],
        ],
      ],
      snap: true,
    });
    // der Pixelweg selbst (vor der Kurvenanpassung) bleibt ≤ 1 px neben dem Rand …
    const anchorsUV = [0, 1, 2, 3].map(
      (k) =>
        [
          (100.3 + 60 * Math.cos((k * Math.PI) / 2)) / w,
          (99.6 + 60 * Math.sin((k * Math.PI) / 2)) / h,
        ] as const,
    );
    const ring = wireRing(prepareWire(img), anchorsUV, true);
    let worst = 0;
    for (let k = 0; k < ring.length; k += 2)
      worst = Math.max(
        worst,
        Math.abs(Math.hypot((ring[k] as number) - 100.3, (ring[k + 1] as number) - 99.6) - 60),
      );
    expect(worst).toBeLessThanOrEqual(1);
    // … und die angepasste Kurve höchstens um die Toleranz (1 px) weiter
    const pts = densify(flatten(r.source.outlines[0]?.contours[0]?.cubics ?? [], 32), 0.5);
    const off = pts.map(([x, y]) => Math.abs(Math.hypot(x - 100.3, y - 99.6) - 60));
    expect(Math.max(...off)).toBeLessThanOrEqual(2);
    // ohne Schnappen: Quadrat durch die Anker, Abstand bis r(1 − cos 45°) ≈ 17,6 px
    const poly = pathTrace(img, {
      path: [
        [
          ...[0, 1, 2, 3].map(
            (k) =>
              [
                (100.3 + 60 * Math.cos((k * Math.PI) / 2)) / w,
                (99.6 + 60 * Math.sin((k * Math.PI) / 2)) / h,
              ] as const,
          ),
        ],
      ],
      snap: false,
    });
    const pp = densify(flatten(poly.source.outlines[0]?.contours[0]?.cubics ?? [], 32), 0.5);
    expect(Math.max(...pp.map(([x, y]) => Math.abs(Math.hypot(x - 100.3, y - 99.6) - 60)))).toBeGreaterThan(
      15,
    );
  });
  it("Anker schnappt auf das Gradientenmaximum im Umkreis (Halbebene, Klick 3 px daneben)", () => {
    const w = 80;
    const h = 60;
    const grad = prepareWire(
      gray(w, h, (x) => x < 40.5),
      { blur: 0 },
    ).grad;
    const [x] = snapAnchor(grad, w, h, 43.2, 30.5, 4);
    expect(Math.abs(x - 40.5)).toBeLessThanOrEqual(1);
    // außerhalb des Umkreises: unverändert
    expect(snapAnchor(grad, w, h, 60.5, 30.5, 4)).toEqual([60.5, 30.5]);
  });
  it("Kosten: 8 … 32, stärkster Gradient (≥ 98-%-Quantil) kostet 8, Fläche ohne Gradient 32, Stauchung √g", () => {
    const g = new Float32Array(1000).map((_, k) => k / 999);
    const c = edgeCost(g);
    expect(Math.min(...c)).toBe(8);
    expect(Math.max(...c)).toBe(32);
    expect(c[0]).toBe(32);
    expect(c[999]).toBe(8);
    // G = G₉₈ / 4 → √ = 1/2 → 8 + 12 = 20
    expect(c[245]).toBe(8 + Math.round(24 * (1 - Math.sqrt(245 / 999 / (980 / 999)))));
  });
});

const MASK = carMask();
const BOUNDARY = carBoundary();
function score(r: TraceResult) {
  const polys = r.source.outlines.flatMap((ol) => ol.contours.map((c) => flatten(c.cubics, 24)));
  const outer = r.source.outlines.flatMap((ol) => densify(flatten(ol.contours[0]?.cubics ?? [], 24), 0.5));
  return { iou: iou(rasterize(polys), MASK), hd: hausdorff(outer, BOUNDARY), nodes: r.stats.nodes };
}
/** Anker auf der Sollkontur alle ≈ `step` px Bogenlänge, ± 3 px verrauscht (fester Startwert). Die Reihenfolge liefert
 * eine Schwellen-Erkennung der sauber gerasterten Sollform (nur Eingabe); jeder Anker wird auf den nächsten Punkt der
 * analytischen Sollkontur gezogen, bevor das Rauschen dazukommt. */
function anchors(seed: number, step = 60): (readonly [number, number])[] {
  const clean = traceImage(gray(W, H, inCar), { threshold: 0.5 });
  const ring = densify(flatten(clean.source.outlines[0]?.contours[0]?.cubics ?? [], 24), 0.5);
  const rnd = mulberry32(seed);
  const out: (readonly [number, number])[] = [];
  let acc = step;
  for (let k = 0; k < ring.length; k++) {
    const p = ring[k] as [number, number];
    const q = ring[(k + 1) % ring.length] as [number, number];
    acc += Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (acc < step) continue;
    acc = 0;
    let best = BOUNDARY[0] as [number, number];
    for (const b of BOUNDARY)
      if (Math.hypot(b[0] - p[0], b[1] - p[1]) < Math.hypot(best[0] - p[0], best[1] - p[1])) best = b;
    out.push([(best[0] + (rnd() * 2 - 1) * 3) / W, (best[1] + (rnd() * 2 - 1) * 3) / H]);
  }
  return out;
}

describe("Nachfahren an den Foto-Szenen", () => {
  it("Szene C: Anker alle ≈ 60 px, ± 3 px → IoU ≥ 0,97, Hausdorff ≤ 2,5 px, ≤ 80 Knoten, gültig", () => {
    const a = anchors(5);
    expect(a.length).toBeGreaterThan(12);
    const r = pathTrace(scenePhoto("C"), { path: [a] });
    const m = score(r);
    expect(m.iou).toBeGreaterThanOrEqual(0.97);
    expect(m.hd).toBeLessThanOrEqual(2.5);
    expect(m.nodes).toBeLessThanOrEqual(80);
    expect(r.stats.parts).toBe(1);
    const d = scene({ domain: { width: 1, height: 0.5 }, grid: { nx: 100, ny: 50 }, shapes: [] });
    const plan = planImport(d, r.source, { simplify: 0 });
    expect(plan.shapes.length).toBe(1);
    for (const sh of plan.shapes) expect(validatePath(sh.geometry as never)).toBeNull();
  });
  it("Szene D (Weiß vor Weiß, keine Kante zum Schnappen): Anker alle ≈ 30 px → IoU ≥ 0,97, ≤ 80 Knoten", () => {
    // Begründung der geänderten Schranke: Task-Notizen Task_46 und Aufarbeitung Abschn. 6a
    const r = pathTrace(scenePhoto("D"), { path: [anchors(9, 30)] });
    const m = score(r);
    expect(m.iou).toBeGreaterThanOrEqual(0.97);
    expect(m.nodes).toBeLessThanOrEqual(80);
    expect(r.stats.parts).toBe(1);
  });
  it("Szene C ohne Schnappen (Polygon durch dieselben Anker): Hausdorff größer als mit Schnappen", () => {
    const a = anchors(5);
    const snap = score(pathTrace(scenePhoto("C"), { path: [a] }));
    const poly = score(pathTrace(scenePhoto("C"), { path: [a], snap: false }));
    expect(poly.hd).toBeGreaterThan(snap.hd);
  });
  it("zwei Züge: innerer Zug ist ein Loch (gerade/ungerade)", () => {
    const sq = (x0: number, y0: number, x1: number, y1: number) =>
      [
        [x0 / W, y0 / H],
        [x1 / W, y0 / H],
        [x1 / W, y1 / H],
        [x0 / W, y1 / H],
      ] as const;
    const r = pathTrace(scenePhoto("C"), {
      path: [sq(100, 40, 540, 240), sq(250, 90, 300, 110)],
      snap: false,
    });
    expect(r.stats).toMatchObject({ parts: 1, holes: 1 });
  });
  it("Laufzeit: Wegekarte 1 MP vollständig < 1,5 s (Node, großzügig)", () => {
    const w = 1000;
    const h = 1000;
    const rnd = mulberry32(1);
    const cost = new Uint8Array(w * h).map(() => 1 + Math.floor(rnd() * 32));
    const t0 = performance.now();
    new LiveWire(cost, w, h, 500 * w + 500).expand(Infinity);
    const ms = performance.now() - t0;
    console.log(`Live-Wire 1 MP: ${ms.toFixed(0)} ms`);
    expect(ms).toBeLessThan(1500);
  });
});
