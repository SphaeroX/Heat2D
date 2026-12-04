// Task_45: Konturerkennung aus Pixelbildern. Orakel: Bilder mit exakter Flächenabdeckung je Pixel (Rechteck
// analytisch, Kreis per 16×16-Überabtastung) → bekannte Sollkonturen; Fläche, Hausdorff-Abstand, Topologie,
// Otsu gegen konstruierte Histogramme. Aufarbeitung docs/research/Task_45-konturerkennung.md.
import { describe, expect, it } from "vitest";
import { type ImportOutline, planImport } from "../../../../src/core/scene/import/outlines";
import {
  type Cubic,
  cubicArea,
  cubicPoint,
  isLineSegment,
  validatePath,
} from "../../../../src/core/scene/path";
import { gaussBlur, isoContours, otsu, type RgbaImage, traceImage } from "../../../../src/core/trace/trace";
import { scene } from "../../sim/raster/helpers";

/** Abdeckung je Pixel [0, 1] → Graubild (schwarz = bedeckt) */
function image(w: number, h: number, cover: (i: number, j: number) => number): RgbaImage {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const g = Math.round(255 * (1 - cover(i, j)));
      const p = 4 * (j * w + i);
      data[p] = data[p + 1] = data[p + 2] = g;
      data[p + 3] = 255;
    }
  return { width: w, height: h, data };
}
const S = 16;
/** Anteil des Pixels [i, i+1) × [j, j+1) in der Menge, 16×16-Überabtastung */
function coverage(inside: (x: number, y: number) => boolean) {
  return (i: number, j: number) => {
    let n = 0;
    for (let a = 0; a < S; a++)
      for (let b = 0; b < S; b++) if (inside(i + (a + 0.5) / S, j + (b + 0.5) / S)) n++;
    return n / (S * S);
  };
}
const disc = (cx: number, cy: number, r: number) => (x: number, y: number) =>
  (x - cx) ** 2 + (y - cy) ** 2 < r * r;
/** Rechteck analytisch: Überlappung je Achse */
const rectCover = (x0: number, y0: number, x1: number, y1: number) => (i: number, j: number) =>
  Math.max(0, Math.min(i + 1, x1) - Math.max(i, x0)) * Math.max(0, Math.min(j + 1, y1) - Math.max(j, y0));

const area = (cs: readonly Cubic[]) => Math.abs(cs.reduce((s, c) => s + cubicArea(c), 0));
function samples(cs: readonly Cubic[], n = 64): [number, number][] {
  const out: [number, number][] = [];
  for (const c of cs) for (let k = 0; k < n; k++) out.push(cubicPoint(c, k / n));
  return out;
}
const parts = (o: { source: { outlines: ImportOutline[] } }) => o.source.outlines;
const holes = (o: { source: { outlines: ImportOutline[] } }) =>
  o.source.outlines.reduce((s, ol) => s + ol.contours.length - 1, 0);

describe("Otsu", () => {
  it("zwei Dirac-Gipfel → Schwelle dazwischen; symmetrische Gauß-Gipfel → Mitte", () => {
    const v = new Float32Array(1000);
    v.fill(0.2, 0, 400);
    v.fill(0.8, 400);
    const t = otsu(v);
    expect(t).toBeGreaterThan(0.2);
    expect(t).toBeLessThan(0.8);
    expect(Math.abs(t - 0.5)).toBeLessThan(0.01);
    // zwei gleich große, gleich breite Gauß-Gipfel bei 0,3 und 0,7 (σ = 0,05), symmetrisch zu 0,5
    const g: number[] = [];
    for (let k = 0; k < 512; k++) {
      const x = (k + 0.5) / 512;
      const w = Math.exp(-((x - 0.3) ** 2) / 0.005) + Math.exp(-((x - 0.7) ** 2) / 0.005);
      for (let m = 0; m < Math.round(200 * w); m++) g.push(x);
    }
    expect(Math.abs(otsu(Float32Array.from(g)) - 0.5)).toBeLessThan(1 / 128);
  });
});

describe("Glättung und Iso-Kontur", () => {
  it("Gauß-Glättung verschiebt die Kante einer Halbebene nicht (Symmetrie)", () => {
    const w = 40;
    const h = 8;
    const v = new Float32Array(w * h);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) v[j * w + i] = i < 20 ? 1 : 0;
    const b = gaussBlur(v, w, h, 1.5);
    // Mitte zwischen Pixel 19 und 20 (x = 20) bleibt bei 0,5
    for (let j = 0; j < h; j++)
      expect((b[j * w + 19] as number) + (b[j * w + 20] as number)).toBeCloseTo(1, 6);
  });

  it("Rechteck auf Pixelgrenzen: Iso-Kontur liegt auf den Kanten (bis auf die gefasten Ecken)", () => {
    const w = 30;
    const h = 20;
    const v = new Float32Array(w * h);
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) v[j * w + i] = i >= 5 && i < 25 && j >= 4 && j < 16 ? 1 : 0;
    const cs = isoContours(v, w, h, 0.5);
    expect(cs).toHaveLength(1);
    const c = cs[0] as Float64Array;
    let a = 0;
    for (let k = 0; k < c.length; k += 2) {
      const x0 = c[k] as number;
      const y0 = c[k + 1] as number;
      const x1 = c[(k + 2) % c.length] as number;
      const y1 = c[(k + 3) % c.length] as number;
      a += x0 * y1 - x1 * y0;
    }
    // 20 × 12 minus vier Fasen à 1/8 px²
    expect(Math.abs(a / 2)).toBeCloseTo(240 - 4 / 8, 9);
  });
});

describe("traceImage: Formen mit bekannter Sollkontur", () => {
  it.each([10, 50, 200])(
    "Kreis r = %i px (Mitte nicht auf dem Gitter): Fläche, Hausdorff, ≤ 8 Knoten",
    (r) => {
      const n = Math.ceil(2 * r + 12);
      const cx = n / 2 + 0.37;
      const cy = n / 2 - 0.21;
      const res = traceImage(image(n, n, coverage(disc(cx, cy, r))), { blur: 0, maxSide: 4096 });
      expect(parts(res)).toHaveLength(1);
      expect(holes(res)).toBe(0);
      const cs = parts(res)[0]?.contours[0]?.cubics as Cubic[];
      expect(cs.length).toBeLessThanOrEqual(8);
      const rel = Math.abs(area(cs) / (Math.PI * r * r) - 1);
      expect(rel).toBeLessThan(r >= 50 ? 0.005 : 0.02);
      for (const [x, y] of samples(cs))
        expect(Math.abs(Math.hypot(x - cx, y - cy) - r)).toBeLessThan(1 + 0.1);
    },
  );

  it("achsparalleles Rechteck auf Pixelgrenzen: 4 Eckknoten, Strecken, Fläche bis 10⁻⁶", () => {
    const res = traceImage(image(60, 40, rectCover(10, 8, 50, 30)), { blur: 0 });
    const cs = parts(res)[0]?.contours[0]?.cubics as Cubic[];
    expect(cs).toHaveLength(4);
    for (const c of cs) expect(isLineSegment(c)).toBe(true);
    expect(Math.abs(area(cs) / 880 - 1)).toBeLessThan(1e-6);
    const xs = cs.map((c) => c[0]).sort((a, b) => a - b);
    expect(xs[0]).toBeCloseTo(10, 6);
    expect(xs[3]).toBeCloseTo(50, 6);
  });

  it("gedrehtes Rechteck (17°): 4 Ecken, Hausdorff ≤ Toleranz + 0,1 px", () => {
    const a = (17 * Math.PI) / 180;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const inside = (x: number, y: number) => {
      const u = (x - 40) * c + (y - 30) * s;
      const v = -(x - 40) * s + (y - 30) * c;
      return Math.abs(u) < 25 && Math.abs(v) < 12;
    };
    const res = traceImage(image(80, 60, coverage(inside)), { blur: 0 });
    const cs = parts(res)[0]?.contours[0]?.cubics as Cubic[];
    expect(cs).toHaveLength(4);
    const dist = (x: number, y: number) => {
      const u = Math.abs((x - 40) * c + (y - 30) * s);
      const v = Math.abs(-(x - 40) * s + (y - 30) * c);
      return Math.abs(Math.max(u - 25, v - 12)); // Abstand zum Rand (außen/innen nahe den Kanten)
    };
    for (const [x, y] of samples(cs)) expect(dist(x, y)).toBeLessThan(1.1);
  });

  it("Ring → 1 Teil mit 1 Loch, Fläche π(R² − r²); Scheibe im Loch → 2 Teile; zwei Scheiben → 2 Teile", () => {
    const R = 40;
    const r = 20;
    const ring = (x: number, y: number) => disc(50.3, 50.1, R)(x, y) && !disc(50.3, 50.1, r)(x, y);
    const a = traceImage(image(101, 101, coverage(ring)), { blur: 0 });
    expect(parts(a)).toHaveLength(1);
    expect(holes(a)).toBe(1);
    const o = parts(a)[0] as ImportOutline;
    const net = area(o.contours[0]?.cubics as Cubic[]) - area(o.contours[1]?.cubics as Cubic[]);
    expect(Math.abs(net / (Math.PI * (R * R - r * r)) - 1)).toBeLessThan(0.005);
    const island = (x: number, y: number) => ring(x, y) || disc(50.3, 50.1, 8)(x, y);
    const b = traceImage(image(101, 101, coverage(island)), { blur: 0 });
    expect(parts(b)).toHaveLength(2);
    expect(holes(b)).toBe(1);
    const two = (x: number, y: number) => disc(25, 25, 15)(x, y) || disc(75, 25, 15)(x, y);
    expect(parts(traceImage(image(100, 50, coverage(two)), { blur: 0 }))).toHaveLength(2);
  });

  it("„B“-artige Form: 1 Teil, 2 Löcher; alle Formen bestehen validatePath nach der Übernahme", () => {
    const B = (x: number, y: number) =>
      x > 10 &&
      x < 50 &&
      y > 10 &&
      y < 90 &&
      !(x > 20 && x < 40 && y > 20 && y < 45) &&
      !(x > 20 && x < 40 && y > 55 && y < 80);
    const res = traceImage(image(60, 100, coverage(B)), { blur: 0 });
    expect(parts(res)).toHaveLength(1);
    expect(holes(res)).toBe(2);
    const d = scene({ domain: { width: 1, height: 1 }, grid: { nx: 100, ny: 100 }, shapes: [] });
    const p = planImport(d, res.source, { simplify: 0 });
    expect(p.stats).toMatchObject({ shapes: 1, holes: 2 });
    for (const s of p.shapes) expect(validatePath(s.geometry)).toBeNull();
  });

  it("Invertieren: Fläche = Bildfläche − Fläche, Topologie dual (Scheibe → Rahmen mit Loch)", () => {
    const img = image(60, 60, coverage(disc(30.2, 29.7, 15)));
    const inv = traceImage(img, { blur: 0, invert: true });
    expect(parts(inv)).toHaveLength(1);
    expect(holes(inv)).toBe(1);
    const o = parts(inv)[0] as ImportOutline;
    const net = area(o.contours[0]?.cubics as Cubic[]) - area(o.contours[1]?.cubics as Cubic[]);
    expect(Math.abs(net / (3600 - Math.PI * 225) - 1)).toBeLessThan(0.005);
  });

  it("Salz-und-Pfeffer-Rauschen: mit Mindestfläche bleibt nur die Scheibe, Fläche in der Schranke", () => {
    let seed = 12345;
    const rnd = () => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed / 2147483648;
    };
    const base = coverage(disc(50, 50, 30));
    const noisy = image(100, 100, (i, j) => {
      const z = rnd();
      return z < 0.02 ? 1 : z > 0.98 ? 0 : base(i, j);
    });
    const res = traceImage(noisy, { blur: 0.7 });
    expect(parts(res)).toHaveLength(1);
    expect(holes(res)).toBe(0);
    const a = area(parts(res)[0]?.contours[0]?.cubics as Cubic[]);
    expect(Math.abs(a / (Math.PI * 900) - 1)).toBeLessThan(0.02);
  });

  it("Otsu-Automatik und Determinismus: gleiche Eingabe → identische Knoten", () => {
    const img = image(80, 80, coverage(disc(40.4, 39.6, 25)));
    const a = traceImage(img, { threshold: "otsu" });
    const b = traceImage(img, { threshold: "otsu" });
    expect(a.threshold).toBeGreaterThan(0.2);
    expect(a.threshold).toBeLessThan(0.8);
    expect(JSON.stringify(a.source)).toBe(JSON.stringify(b.source));
  });

  it("Arbeitsgröße: großes Bild wird verkleinert, Koordinaten bleiben in Originalpixeln", () => {
    const res = traceImage(image(400, 200, rectCover(100, 50, 300, 150)), { blur: 0, maxSide: 100 });
    expect(res.width).toBe(100);
    const cs = parts(res)[0]?.contours[0]?.cubics as Cubic[];
    expect(Math.abs(area(cs) / 20000 - 1)).toBeLessThan(1e-6);
    expect(res.source.viewport).toEqual({ x: 0, y: 0, width: 400, height: 200 });
    expect(res.source.yDown).toBe(true);
  });

  it("Alpha-Kanal: transparenter Hintergrund, deckende Scheibe", () => {
    const n = 60;
    const cov = coverage(disc(30, 30, 20));
    const data = new Uint8ClampedArray(n * n * 4);
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const p = 4 * (j * n + i);
        data[p] = 200; // helle Farbe: Helligkeit würde nichts finden
        data[p + 1] = 220;
        data[p + 2] = 255;
        data[p + 3] = Math.round(255 * cov(i, j));
      }
    const res = traceImage({ width: n, height: n, data }, { channel: "alpha", blur: 0 });
    expect(parts(res)).toHaveLength(1);
    expect(Math.abs(area(parts(res)[0]?.contours[0]?.cubics as Cubic[]) / (Math.PI * 400) - 1)).toBeLessThan(
      0.01,
    );
  });
});

describe("Vektorisieren: Sonderfälle", () => {
  it("Tropfen mit genau einer Ecke (Task_46-Befund): Kontur bleibt erhalten, Fläche bis 1 %", () => {
    // Kreis r = 30 um (60, 60) und Drachenviereck bis zur Spitze (120, 60); Tangentenpunkte bei ±60° → glatte Übergänge
    const r = 30;
    const t = [75, 60 - r * Math.sin(Math.PI / 3), 75, 60 + r * Math.sin(Math.PI / 3)] as const;
    const kite = (x: number, y: number) => {
      if (x < 60 || x > 120) return false;
      const half = x <= 75 ? ((x - 60) / 15) * (t[3] - 60) : ((120 - x) / 45) * (t[3] - 60);
      return Math.abs(y - 60) <= half;
    };
    const res = traceImage(
      image(
        140,
        120,
        coverage((x, y) => disc(60, 60, r)(x, y) || kite(x, y)),
      ),
      { blur: 0 },
    );
    expect(parts(res)).toHaveLength(1);
    const soll = (2 / 3) * Math.PI * r * r + r * Math.sqrt(60 * 60 - r * r);
    const cs = parts(res)[0]?.contours[0]?.cubics as Cubic[];
    expect(cs.length).toBeGreaterThan(0);
    expect(Math.abs(area(cs) / soll - 1)).toBeLessThan(0.01);
  });
});

describe("Laufzeit", () => {
  it("2048 × 2048 mit vielen Konturen unter 3 s (großzügige Schranke, Node)", () => {
    const n = 2048;
    const data = new Uint8ClampedArray(n * n * 4).fill(255);
    for (let k = 0; k < 300; k++) {
      // 20 × 15 Ringe ohne Überlappung (Abstand 100 px)
      const cx = 60 + (k % 20) * 100;
      const cy = 60 + Math.floor(k / 20) * 100;
      for (let j = cy - 25; j <= cy + 25; j++)
        for (let i = cx - 25; i <= cx + 25; i++) {
          const d = Math.hypot(i - cx, j - cy);
          if (d < 25 && d > 10) {
            const p = 4 * (j * n + i);
            data[p] = data[p + 1] = data[p + 2] = 0;
          }
        }
    }
    const t0 = performance.now();
    const res = traceImage({ width: n, height: n, data }, { maxSide: 2048, minArea: 1e-5 });
    console.log(`trace 2048²: ${Math.round(performance.now() - t0)} ms`);
    const ms = performance.now() - t0;
    expect(res.source.outlines).toHaveLength(300);
    expect(res.stats.holes).toBe(300);
    expect(ms).toBeLessThan(3000);
    // Vorschau-Arbeitsgröße 1024 (Verkleinern eingeschlossen)
    const t1 = performance.now();
    traceImage({ width: n, height: n, data }, { maxSide: 1024, minArea: 1e-5 });
    console.log(`trace 2048² → 1024²: ${Math.round(performance.now() - t1)} ms`);
  });
});
