// Task_46: synthetische „Fotos“ eines Autos mit analytisch bekannter Sollform und Kennzahlen (IoU, Hausdorff).
// Unabhängig vom geprüften Code (eigener Rasterer, eigene Randabtastung). Keine Bilddateien im Repo.
//
// Sollform (Bildpixel, y nach unten, 640 × 260): Karosserie = abgerundetes Rechteck x 128…512, y 120…190, r 22;
// Dach = Trapez (180,122)–(225,70)–(390,70)–(450,122); Räder = Kreise r 32 um (200,190) und (440,190).
// Szenen: A Freisteller, B Freisteller mit Schatten, C farbiges Foto, D schweres Foto (helles Auto vor hellen Kästen).

import type { Cubic } from "../../../../src/core/scene/path";
import type { RgbaImage } from "../../../../src/core/trace/trace";

export const W = 640;
export const H = 260;
const BODY = { x0: 128, y0: 120, x1: 512, y1: 190, r: 22 };
const ROOF: [number, number][] = [
  [180, 122],
  [225, 70],
  [390, 70],
  [450, 122],
];
export const WHEELS: [number, number][] = [
  [200, 190],
  [440, 190],
];
export const WHEEL_R = 32;
/** Aufstandslinie (Unterkante der Räder) */
export const GROUND = 190 + WHEEL_R;

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function inBody(x: number, y: number): boolean {
  const { x0, y0, x1, y1, r } = BODY;
  if (x < x0 || x > x1 || y < y0 || y > y1) return false;
  const cx = Math.min(Math.max(x, x0 + r), x1 - r);
  const cy = Math.min(Math.max(y, y0 + r), y1 - r);
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
}
function inPoly(poly: readonly [number, number][], x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i] as [number, number];
    const [xj, yj] = poly[j] as [number, number];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
const inRoof = (x: number, y: number) => inPoly(ROOF, x, y);
const inWheel = (x: number, y: number) =>
  WHEELS.some(([cx, cy]) => (x - cx) ** 2 + (y - cy) ** 2 <= WHEEL_R ** 2);

/** Innen-Funktion der Sollform (Bildpixel, Punkt im kontinuierlichen Bild) */
export function inCar(x: number, y: number): boolean {
  return inBody(x, y) || inRoof(x, y) || inWheel(x, y);
}

/** Analytische Fläche der Sollform: Karosserie + Trapez oberhalb y = 120 + zwei untere Halbkreise */
export function carArea(): number {
  const { x0, y0, x1, y1, r } = BODY;
  const body = (x1 - x0) * (y1 - y0) - (4 - Math.PI) * r * r;
  // Trapez zwischen y = 70 und y = 120 (oberhalb der Karosserie; Breite linear in y → Trapezformel exakt)
  const width = (y: number) => {
    const t = (y - 70) / 52; // 0 oben, 1 unten (y = 122)
    const xl = 225 + (180 - 225) * t;
    const xr = 390 + (450 - 390) * t;
    return xr - xl;
  };
  const roof = ((width(70) + width(120)) / 2) * 50;
  return body + roof + Math.PI * WHEEL_R * WHEEL_R;
}

/** Soll-Maske: Abdeckung je Pixel per 8 × 8-Überabtastung */
export function carMask(): Float32Array {
  const m = new Float32Array(W * H);
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++) {
      if (i < 120 || i > 520 || j < 62 || j > 230) continue;
      let c = 0;
      for (let a = 0; a < 8; a++)
        for (let b = 0; b < 8; b++) if (inCar(i + (a + 0.5) / 8, j + (b + 0.5) / 8)) c++;
      m[j * W + i] = c / 64;
    }
  return m;
}

/** Randpunkte der Sollform (Abstand ≈ 0,25 px), nur wo kein anderes Grundteil innen liegt */
export function carBoundary(): [number, number][] {
  const pts: [number, number][] = [];
  const keep = (x: number, y: number, own: (x: number, y: number) => boolean) => {
    // Punkt liegt auf dem Rand des eigenen Teils; Rand der Vereinigung, wenn kein anderes Teil ihn echt enthält
    const others = [inBody, inRoof, inWheel].filter((f) => f !== own);
    const e = 0.05;
    const n = [
      [e, 0],
      [-e, 0],
      [0, e],
      [0, -e],
    ];
    if (others.some((f) => n.every(([dx, dy]) => f(x + (dx as number), y + (dy as number))))) return;
    if (n.every(([dx, dy]) => inCar(x + (dx as number), y + (dy as number)))) return;
    pts.push([x, y]);
  };
  const { x0, y0, x1, y1, r } = BODY;
  const seg = (ax: number, ay: number, bx: number, by: number, own: (x: number, y: number) => boolean) => {
    const L = Math.hypot(bx - ax, by - ay);
    const n = Math.ceil(L / 0.25);
    for (let k = 0; k < n; k++) keep(ax + ((bx - ax) * k) / n, ay + ((by - ay) * k) / n, own);
  };
  const arc = (
    cx: number,
    cy: number,
    rr: number,
    a0: number,
    a1: number,
    own: (x: number, y: number) => boolean,
  ) => {
    const n = Math.ceil((Math.abs(a1 - a0) * rr) / 0.25);
    for (let k = 0; k < n; k++) {
      const a = a0 + ((a1 - a0) * k) / n;
      keep(cx + rr * Math.cos(a), cy + rr * Math.sin(a), own);
    }
  };
  seg(x0 + r, y0, x1 - r, y0, inBody);
  seg(x1, y0 + r, x1, y1 - r, inBody);
  seg(x1 - r, y1, x0 + r, y1, inBody);
  seg(x0, y1 - r, x0, y0 + r, inBody);
  arc(x1 - r, y0 + r, r, -Math.PI / 2, 0, inBody);
  arc(x1 - r, y1 - r, r, 0, Math.PI / 2, inBody);
  arc(x0 + r, y1 - r, r, Math.PI / 2, Math.PI, inBody);
  arc(x0 + r, y0 + r, r, Math.PI, 1.5 * Math.PI, inBody);
  for (let k = 0; k < ROOF.length; k++) {
    const [ax, ay] = ROOF[k] as [number, number];
    const [bx, by] = ROOF[(k + 1) % ROOF.length] as [number, number];
    seg(ax, ay, bx, by, inRoof);
  }
  for (const [cx, cy] of WHEELS) arc(cx, cy, WHEEL_R, 0, 2 * Math.PI, inWheel);
  return pts;
}

// ------------------------------------------------------------------ Szenen

type Rgb = [number, number, number];
export type Scene = "A" | "B" | "C" | "D";

function lerp(a: Rgb, b: Rgb, t: number): Rgb {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

/** Schattenstärke 0…1 unter dem Auto (weiche Ellipse) */
function shadow(x: number, y: number): number {
  const d = ((x - 320) / 230) ** 2 + ((y - GROUND + 2) / 11) ** 2;
  return Math.exp(-2.2 * d * d);
}

function background(scene: Scene, x: number, y: number, noise: number): Rgb {
  if (scene === "A" || scene === "B") return [255, 255, 255];
  if (scene === "C") {
    if (y > 150) {
      const n = noise * 0.5 + 0.5 * Math.sin(x * 0.9) * Math.sin(y * 1.3);
      const g = 108 + 10 * n;
      return [g + 4, g, g - 5];
    }
    // Fassade (gelb) mit grauen Fenstern, darüber Himmel
    if (x > 20 && x < 300 && y > 25) {
      if ((x % 70 > 20 && x % 70 < 50 && y > 60 && y < 110) || (x > 230 && y > 120)) return [120, 120, 126];
      return [222, 192, 92];
    }
    if (x > 560 && y > 40) return [95, 98, 104]; // Transporter-Seite
    return lerp([150, 186, 232], [212, 226, 244], y / 150);
  }
  // D: Asphalt, helle Kästen („Busse“), Geländer
  if (y > 160) return [92, 92, 97];
  if ((y > 98 && y < 101) || (y > 118 && y < 121)) return [70, 72, 76];
  if (x > 60 && x < 600 && y > 40 && y < 140) {
    if (y > 55 && y < 80 && x % 48 > 6) return [60, 70, 80]; // Busfenster
    return [228, 229, 232];
  }
  return [140, 144, 150];
}

function carColor(scene: Scene, x: number, y: number): Rgb {
  if (inWheel(x, y) && !inBody(x, y)) {
    const hub = WHEELS.some(([cx, cy]) => (x - cx) ** 2 + (y - cy) ** 2 <= 16 * 16);
    return scene === "C" && hub ? [160, 160, 166] : [28, 28, 31];
  }
  if (inWheel(x, y)) return [28, 28, 31];
  const lacquer: Rgb = scene === "D" ? [236, 236, 239] : [190, 28, 38];
  // Scheiben (C, D) im Trapez, eingerückt
  if (scene === "C" || scene === "D") {
    if (inRoof(x, y) && y > 78 && y < 118 && x > 205 && x < 430 && Math.abs(x - 318) > 4)
      return [72, 86, 102];
    if (y > 128 && y < 138) return lerp(lacquer, [255, 255, 255], 0.45); // Glanzband
    if (y > 178) return lerp(lacquer, [0, 0, 0], 0.4); // Schweller
  }
  return lacquer;
}

/** Auto-„Foto“ der Szene als RGBA (4 × 4-Überabtastung der Autokante, Rauschen mit festem Startwert) */
export function scenePhoto(scene: Scene, seed = 7): RgbaImage {
  const rnd = mulberry32(seed);
  const data = new Uint8ClampedArray(W * H * 4);
  const sigma = scene === "A" ? 0 : 6;
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++) {
      const noise = rnd() * 2 - 1;
      let r = 0;
      let g = 0;
      let b = 0;
      for (let a = 0; a < 4; a++)
        for (let c = 0; c < 4; c++) {
          const x = i + (a + 0.5) / 4;
          const y = j + (c + 0.5) / 4;
          let col: Rgb;
          if (inCar(x, y)) col = carColor(scene, x, y);
          else {
            col = background(scene, x, y, noise);
            if (scene !== "A") col = lerp(col, [20, 20, 22], 0.55 * shadow(x, y));
          }
          r += col[0];
          g += col[1];
          b += col[2];
        }
      const p = 4 * (j * W + i);
      const n = sigma * (rnd() + rnd() + rnd() - 1.5) * 1.15;
      data[p] = r / 16 + n;
      data[p + 1] = g / 16 + n;
      data[p + 2] = b / 16 + n;
      data[p + 3] = 255;
    }
  if (scene !== "A") jpegLike(data);
  return { width: W, height: H, data };
}

/** JPEG-Ersatz: je 8 × 8-Block 30 % Blockmittel einmischen, Blockkanten-Versatz ± 2/255 */
function jpegLike(d: Uint8ClampedArray): void {
  for (let by = 0; by < H; by += 8)
    for (let bx = 0; bx < W; bx += 8)
      for (let ch = 0; ch < 3; ch++) {
        let s = 0;
        let n = 0;
        for (let j = by; j < Math.min(H, by + 8); j++)
          for (let i = bx; i < Math.min(W, bx + 8); i++) {
            s += d[4 * (j * W + i) + ch] as number;
            n++;
          }
        const m = s / n;
        const off = ((bx / 8 + by / 8) % 2 ? 2 : -2) * (ch === 1 ? 1 : 0.5);
        for (let j = by; j < Math.min(H, by + 8); j++)
          for (let i = bx; i < Math.min(W, bx + 8); i++) {
            const p = 4 * (j * W + i) + ch;
            d[p] = 0.7 * (d[p] as number) + 0.3 * m + off;
          }
      }
}

// ------------------------------------------------------------------ Kennzahlen

/** Kubiken (Bildpixel) dicht abtasten → Polygon */
export function flatten(cubics: readonly Cubic[], per = 16): [number, number][] {
  const out: [number, number][] = [];
  for (const c of cubics)
    for (let k = 0; k < per; k++) {
      const t = k / per;
      const u = 1 - t;
      out.push([
        u * u * u * c[0] + 3 * u * u * t * c[2] + 3 * u * t * t * c[4] + t * t * t * c[6],
        u * u * u * c[1] + 3 * u * u * t * c[3] + 3 * u * t * t * c[5] + t * t * t * c[7],
      ]);
    }
  return out;
}

/** Abdeckung je Pixel einer Menge geschlossener Polygone (gerade/ungerade), 4 × 4 Abtastung per Scanline */
export function rasterize(polys: readonly [number, number][][]): Float32Array {
  const m = new Float32Array(W * H);
  const S = 4;
  for (let row = 0; row < H * S; row++) {
    const y = (row + 0.5) / S;
    const xs: number[] = [];
    for (const p of polys)
      for (let k = 0; k < p.length; k++) {
        const [x0, y0] = p[k] as [number, number];
        const [x1, y1] = p[(k + 1) % p.length] as [number, number];
        if (y0 > y !== y1 > y) xs.push(x0 + ((y - y0) * (x1 - x0)) / (y1 - y0));
      }
    xs.sort((a, b) => a - b);
    const j = Math.floor(row / S);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const a = xs[k] as number;
      const b = xs[k + 1] as number;
      for (let s = Math.max(0, Math.ceil(a * S - 0.5)); s < Math.min(W * S, Math.ceil(b * S - 0.5)); s++) {
        const i = Math.floor(s / S);
        m[j * W + i] = (m[j * W + i] as number) + 1 / (S * S);
      }
    }
  }
  return m;
}

export function iou(a: Float32Array, b: Float32Array): number {
  let inter = 0;
  let uni = 0;
  for (let p = 0; p < a.length; p++) {
    inter += Math.min(a[p] as number, b[p] as number);
    uni += Math.max(a[p] as number, b[p] as number);
  }
  return inter / uni;
}

/** Beidseitiger Hausdorff-Abstand zweier Punktmengen (Gitter-Buckets) */
export function hausdorff(a: readonly [number, number][], b: readonly [number, number][]): number {
  const one = (p: readonly [number, number][], q: readonly [number, number][]) => {
    const cell = 4;
    const grid = new Map<number, [number, number][]>();
    for (const pt of q) {
      const key = Math.floor(pt[0] / cell) * 100000 + Math.floor(pt[1] / cell);
      const l = grid.get(key);
      if (l) l.push(pt);
      else grid.set(key, [pt]);
    }
    let worst = 0;
    for (const [x, y] of p) {
      let best = Infinity;
      const cx = Math.floor(x / cell);
      const cy = Math.floor(y / cell);
      for (let ring = 0; ring < 200 && best > (ring - 1) * cell; ring++)
        for (let dx = -ring; dx <= ring; dx++)
          for (let dy = -ring; dy <= ring; dy++) {
            if (Math.max(Math.abs(dx), Math.abs(dy)) !== ring) continue;
            for (const [qx, qy] of grid.get((cx + dx) * 100000 + cy + dy) ?? [])
              best = Math.min(best, Math.hypot(qx - x, qy - y));
          }
      worst = Math.max(worst, best);
    }
    return worst;
  };
  return Math.max(one(a, b), one(b, a));
}

/** Polygonkette dicht nachabtasten (Abstand ≤ step), geschlossen */
export function densify(p: readonly [number, number][], step = 0.5): [number, number][] {
  const out: [number, number][] = [];
  for (let k = 0; k < p.length; k++) {
    const [x0, y0] = p[k] as [number, number];
    const [x1, y1] = p[(k + 1) % p.length] as [number, number];
    const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / step));
    for (let s = 0; s < n; s++) out.push([x0 + ((x1 - x0) * s) / n, y0 + ((y1 - y0) * s) / n]);
  }
  return out;
}
