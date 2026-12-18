// Task_80: Kantenfang mit Glättung – der übernommene Live-Wire-Abschnitt läuft durch dieselbe Glättung wie die
// Konturerkennung (`smoothPolyline`): gerade Bildkante → genau eine Strecke, Kurven glatt (keine Richtungssprünge
// an inneren Punkten), Lage wie beim bisherigen Weg (Schranken aus Task_77). Orakel: Stufenkante mit bekannter Lage,
// analytische Sollkontur des synthetischen Autos (photo-fixtures.ts).
import { describe, expect, it } from "vitest";
import { EdgeSnapper } from "../../../../src/core/trace/edge-snap";
import type { RgbaImage } from "../../../../src/core/trace/trace";
import { carBoundary, scenePhoto, WHEEL_R, WHEELS } from "./photo-fixtures";

type Pt = [number, number];
const BOUNDARY = carBoundary();
const dist = ([x, y]: Pt) => Math.min(...BOUNDARY.map(([bx, by]) => Math.hypot(bx - x, by - y)));

/** dunkles Rechteck x 100…500, y 60.5…200 auf hellem Grund mit leichtem Rauschen */
function rectImage(): RgbaImage {
  const w = 640;
  const h = 260;
  const data = new Uint8ClampedArray(w * h * 4);
  let s = 7;
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      s = (s * 1103515245 + 12345) & 0x7fffffff;
      const cy = Math.max(0, Math.min(j + 1, 200) - Math.max(j, 60.5));
      const c = i >= 100 && i < 500 ? cy : 0;
      const v = Math.round(230 * (1 - c) + 40 * c + ((s % 9) - 4));
      const p = 4 * (j * w + i);
      data[p] = data[p + 1] = data[p + 2] = v;
      data[p + 3] = 255;
    }
  return { width: w, height: h, data };
}

/** Linienzug dicht nachabtasten (offen, Schritt ≤ 0,5 px) */
function dense(p: readonly Pt[]): Pt[] {
  const out: Pt[] = [];
  for (let k = 0; k + 1 < p.length; k++) {
    const [x0, y0] = p[k] as Pt;
    const [x1, y1] = p[k + 1] as Pt;
    const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 0.5));
    for (let s = 0; s < n; s++) out.push([x0 + ((x1 - x0) * s) / n, y0 + ((y1 - y0) * s) / n]);
  }
  out.push(p[p.length - 1] as Pt);
  return out;
}

/** größte Richtungsänderung (Grad) an inneren Punkten eines Linienzugs */
function maxTurn(p: readonly Pt[]): number[] {
  const out: number[] = [];
  for (let k = 1; k + 1 < p.length; k++) {
    const [x0, y0] = p[k - 1] as Pt;
    const [x1, y1] = p[k] as Pt;
    const [x2, y2] = p[k + 1] as Pt;
    out.push(
      (Math.abs(
        Math.atan2(
          (x1 - x0) * (y2 - y1) - (y1 - y0) * (x2 - x1),
          (x1 - x0) * (x2 - x1) + (y1 - y0) * (y2 - y1),
        ),
      ) *
        180) /
        Math.PI,
    );
  }
  return out;
}

describe("Kantenfang-Abschnitt geglättet (smoothPath)", () => {
  it("entlang einer geraden Bildkante: genau eine Strecke (nur Anfang und Ende)", () => {
    const sn = new EdgeSnapper(rectImage());
    const a = sn.snap([150, 58], 6) as Pt;
    const b = sn.snap([430, 63], 6) as Pt;
    expect(Math.abs(a[1] - 60.5)).toBeLessThanOrEqual(0.5);
    const path = sn.smoothPath(a, b, 1.5);
    expect(path).toEqual([a, b]);
  });

  it("Bug → Dachansatz (Rundung): Lage ≤ 1 px im Mittel, ≤ 2 px max, glatt (höchstens eine Ecke > 20°: Dachansatz)", () => {
    const sn = new EdgeSnapper(scenePhoto("C"));
    const a = sn.snap([124, 144], 6) as Pt;
    const b = sn.snap([176, 116], 6) as Pt;
    const path = sn.smoothPath(a, b, 1.5);
    expect(path[0]).toEqual(a);
    expect(path[path.length - 1]).toEqual(b);
    const d = dense(path).map(dist);
    expect(d.reduce((s, v) => s + v, 0) / d.length).toBeLessThanOrEqual(1);
    expect(Math.max(...d)).toBeLessThanOrEqual(2);
    expect(maxTurn(path).filter((t) => t > 20).length).toBeLessThanOrEqual(1);
  });

  it("Rad hinten → Schweller: Lage ≤ 2 px, höchstens eine Ecke (Rad trifft Karosserie)", () => {
    const sn = new EdgeSnapper(scenePhoto("C"));
    const [cx, cy] = WHEELS[1] as Pt;
    const start: Pt = [cx + WHEEL_R * Math.cos(Math.PI / 4) + 3, cy + WHEEL_R * Math.sin(Math.PI / 4) + 3];
    const a = sn.snap(start, 6) as Pt;
    const b = sn.snap([380, 194], 6) as Pt;
    const path = sn.smoothPath(a, b, 1.5);
    for (const q of dense(path)) expect(dist(q)).toBeLessThanOrEqual(2);
    expect(maxTurn(path).filter((t) => t > 20).length).toBeLessThanOrEqual(1);
  });
});
