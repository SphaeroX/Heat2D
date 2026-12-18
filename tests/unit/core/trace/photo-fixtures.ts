// Task_46: synthetische „Fotos“ eines Autos mit analytisch bekannter Sollform und Kennzahlen (IoU, Hausdorff).
// Unabhängig vom geprüften Code (eigener Rasterer, eigene Randabtastung). Keine Bilddateien im Repo.
//
// Sollform (Bildpixel, y nach unten, 640 × 260): Karosserie = abgerundetes Rechteck x 128…512, y 120…190, r 22;
// Dach = Trapez (180,122)–(225,70)–(390,70)–(450,122); Räder = Kreise r 32 um (200,190) und (440,190).
// Szenen: A Freisteller, B Freisteller mit Schatten, C farbiges Foto, D schweres Foto (helles Auto vor hellen Kästen).

import type { Cubic } from "../../../../src/core/scene/path";
import { isoContours, type RgbaImage } from "../../../../src/core/trace/trace";

export const W = 640;
export const H = 260;
const WIDTH = W;
const HEIGHT = H;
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

/** Bildgröße einer auf `scale` gerenderten Szene (Task_78, Szene G: 0,68) */
export function sizeAt(scale = 1): { w: number; h: number } {
  return { w: Math.round(W * scale), h: Math.round(H * scale) };
}

/** Soll-Maske: Abdeckung je Pixel per 8 × 8-Überabtastung (Sollform mit `scale` skaliert) */
export function carMask(scale = 1): Float32Array {
  const { w, h } = sizeAt(scale);
  const m = new Float32Array(w * h);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      if (i < 120 * scale - 1 || i > 520 * scale || j < 62 * scale - 1 || j > 230 * scale) continue;
      let c = 0;
      for (let a = 0; a < 8; a++)
        for (let b = 0; b < 8; b++) if (inCar((i + (a + 0.5) / 8) / scale, (j + (b + 0.5) / 8) / scale)) c++;
      m[j * w + i] = c / 64;
    }
  return m;
}

/** Randpunkte der Sollform (Abstand ≈ 0,25 px), nur wo kein anderes Grundteil innen liegt; mit `scale` skaliert */
export function carBoundary(scale = 1): [number, number][] {
  if (scale !== 1) return carBoundary().map(([x, y]) => [x * scale, y * scale]);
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
export function rasterize(polys: readonly [number, number][][], W = WIDTH, H = HEIGHT): Float32Array {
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

// ------------------------------------------------------------------ Task_78: schwere Fahrzeugszenen
// Nachbildung der Fehlergeometrie aus den Nutzerfotos (docs/research/Task_78-fahrzeugkontur.md, Abschnitt 6): eine
// starke Kante wenige Pixel innerhalb der schwachen Silhouettenkante.
//   E  Weiß vor weißer, verputzter Wand (14 Stufen), zwei dunkle Hausfenster (eines hinter dem Dach), Scheibenband
//      6 px unter der Dachkante und 5 px hinter den Dachschrägen, heller Boden mit Fugenraster
//   E2 Härtefall E′: wie E, Lack und Wand nur 6 Stufen auseinander
//   F  Reifen vor dunklem Pflaster mit Schatten (Reifen/Schattenboden ≈ 7 Stufen), Felge r 22 mit Speichen (starke
//      Kante 10 px innerhalb der Reifenkante); Lack rot vor heller Wand
//   G  E und F zusammen, auf 436 × 177 gerendert (Faktor 0,68)
//   H  Silber vor grauer Fassade: Hintergrund wechselt entlang des Dachs zwischen Paneel und Glas, senkrechte Fugen;
//      Scheibenband wie E, Felgen, mittleres Pflaster

export type HardScene = "E" | "E2" | "F" | "G" | "H";
export const G_SCALE = 0.68;

/** Maßstab, in dem eine Szene gerendert wird */
export function sceneScale(scene: HardScene): number {
  return scene === "G" ? G_SCALE : 1;
}

const GLASS: Rgb = [40, 46, 54];
const TYRE: Rgb = [28, 28, 31];
const RIM: Rgb = [175, 175, 180];
const ROOF_TOP = 70;
/** Abstand eines Punkts zur Geraden durch a, b */
function lineDist([ax, ay]: [number, number], [bx, by]: [number, number], x: number, y: number): number {
  return Math.abs((bx - ax) * (ay - y) - (ax - x) * (by - ay)) / Math.hypot(bx - ax, by - ay);
}
/** Scheibenband: 6 px unter der Dachkante, 5 px hinter den Dachschrägen, bis zur Gürtellinie; B-Säule bei x 318 */
export function inGlass(x: number, y: number): boolean {
  if (y < ROOF_TOP + 6 || y > 116 || !inRoof(x, y) || Math.abs(x - 318) <= 4) return false;
  return (
    lineDist(ROOF[0] as [number, number], ROOF[1] as [number, number], x, y) >= 5 &&
    lineDist(ROOF[2] as [number, number], ROOF[3] as [number, number], x, y) >= 5
  );
}
/** Felge mit fünf Speichen (Radius 22) um ein Radzentrum */
function rimColor(x: number, y: number): Rgb | null {
  for (const [cx, cy] of WHEELS) {
    const r = Math.hypot(x - cx, y - cy);
    if (r > 22) continue;
    if (r < 7 || r > 19) return RIM;
    const a = Math.atan2(y - cy, x - cx);
    const k = Math.round((a / (2 * Math.PI)) * 5);
    const off = Math.abs(a - (k * 2 * Math.PI) / 5) * r;
    return off < 3 ? RIM : [62, 62, 66];
  }
  return null;
}
const HARD_WALL: Record<"E" | "E2", Rgb> = { E: [224, 224, 227], E2: [232, 232, 235] };

function hardBackground(scene: HardScene, x: number, y: number, tex: number): Rgb {
  const dark = scene === "F" || scene === "G";
  // Boden
  if (dark && y > 170) {
    // dunkles Pflaster ± 6 mit Fugen, Schatten unter dem Auto
    const joint = x % 36 < 1.5 || (y - 170) % 12 < 1.2;
    const g = joint ? 40 : 52 + 6 * tex;
    return lerp([g, g, g + 4], [20, 20, 22], 0.55 * shadow(x, y));
  }
  if (scene === "H" && y > 170) {
    const g = 92 + 6 * tex;
    return [g, g, g + 4];
  }
  if ((scene === "E" || scene === "E2") && y > 196) {
    const joint = x % 40 < 1.5 || (y - 196) % 14 < 1.2;
    const g = joint ? 120 : 150 + 3 * tex;
    return [g, g, g + 2];
  }
  if (scene === "F") {
    const g = 200 + 3 * tex;
    return [g, g, g + 5];
  }
  if (scene === "H") {
    // Fassade: Felder von 60 px, abwechselnd Paneel und Glas, senkrechte Fugen
    if (x % 60 < 2) return [120, 122, 126];
    return Math.floor(x / 60) % 2 === 0 ? [176 + 2 * tex, 178 + 2 * tex, 182 + 2 * tex] : [150, 170, 180];
  }
  // E, E2, G: verputzte Wand ± 3 mit zwei dunklen Fenstern, das erste hinter dem Dach
  if ((x > 290 && x < 350 && y > 30 && y < 95) || (x > 500 && x < 560 && y > 40 && y < 100))
    return [60, 64, 70];
  const wall = scene === "E2" ? HARD_WALL.E2 : HARD_WALL.E;
  return [wall[0] + 3 * tex, wall[1] + 3 * tex, wall[2] + 3 * tex];
}

function hardCarColor(scene: HardScene, x: number, y: number): Rgb {
  if (inWheel(x, y) && !inBody(x, y)) {
    if (scene === "F" || scene === "G" || scene === "H") return rimColor(x, y) ?? TYRE;
    return TYRE;
  }
  if (inWheel(x, y)) return TYRE;
  const lacquer: Rgb = scene === "F" ? [190, 28, 38] : scene === "H" ? [200, 202, 206] : [238, 238, 241];
  if (inGlass(x, y)) return GLASS;
  if (y > 178) return lerp(lacquer, [0, 0, 0], 0.4); // Schweller
  return lacquer;
}

/** Schwere Szene als RGBA (4 × 4-Überabtastung, Rauschen mit festem Startwert, JPEG-Ersatz); `scale` nur für G bzw.
 * Laufzeitmessungen abweichend */
export function hardPhoto(scene: HardScene, seed = 11, scale = sceneScale(scene)): RgbaImage {
  const s = scale;
  const { w, h } = sizeAt(s);
  const rnd = mulberry32(seed);
  const data = new Uint8ClampedArray(w * h * 4);
  const sigma = scene === "F" || scene === "G" ? 4 : 3;
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const tex = rnd() * 2 - 1;
      let r = 0;
      let g = 0;
      let b = 0;
      for (let a = 0; a < 4; a++)
        for (let c = 0; c < 4; c++) {
          const x = (i + (a + 0.5) / 4) / s;
          const y = (j + (c + 0.5) / 4) / s;
          const col = inCar(x, y) ? hardCarColor(scene, x, y) : hardBackground(scene, x, y, tex);
          r += col[0];
          g += col[1];
          b += col[2];
        }
      const p = 4 * (j * w + i);
      const n = sigma * (rnd() + rnd() + rnd() - 1.5) * 1.15;
      data[p] = r / 16 + n;
      data[p + 1] = g / 16 + n;
      data[p + 2] = b / 16 + n;
      data[p + 3] = 255;
    }
  jpegLikeAt(data, w, h, 0);
  return { width: w, height: h, data };
}

/** JPEG-Ersatz für beliebige Bildgrößen: je 8 × 8-Block Anteil `mix` des Blockmittels einmischen (hier 0: `jpegLike` mit 0,3 –
 * das zöge das 6-px-Lackband am Dach um 30 Stufen zur Scheibe), Blockkanten-Versatz ± 2/255 */
function jpegLikeAt(d: Uint8ClampedArray, w: number, h: number, mix: number): void {
  for (let by = 0; by < h; by += 8)
    for (let bx = 0; bx < w; bx += 8)
      for (let ch = 0; ch < 3; ch++) {
        let s = 0;
        let n = 0;
        for (let j = by; j < Math.min(h, by + 8); j++)
          for (let i = bx; i < Math.min(w, bx + 8); i++) {
            s += d[4 * (j * w + i) + ch] as number;
            n++;
          }
        const m = s / n;
        const off = ((bx / 8 + by / 8) % 2 ? 2 : -2) * (ch === 1 ? 1 : 0.5);
        for (let j = by; j < Math.min(h, by + 8); j++)
          for (let i = bx; i < Math.min(w, bx + 8); i++) {
            const p = 4 * (j * w + i) + ch;
            d[p] = (1 - mix) * (d[p] as number) + mix * m + off;
          }
      }
}

// ------------------------------------------------------------------ Task_78: Kennzahlen je Abschnitt

/** Abschnitt Dach (Sollform, unskaliert): oberhalb y = 100 */
export const ROOF_PART = (_x: number, y: number): boolean => y < 100;
/** Abschnitt Radunterseite (Sollform, unskaliert): untere Radhalbkreise ohne die Ecke am Schweller */
export const WHEEL_BOTTOM = (x: number, y: number): boolean =>
  WHEELS.some(([cx, cy]) => y > cy + 2 && Math.hypot(x - cx, y - cy) < WHEEL_R + 8);

/** Punkte, die einen Abschnitt erfüllen (Prädikat in Koordinaten der unskalierten Sollform) */
export function segment(
  points: readonly [number, number][],
  pred: (x: number, y: number) => boolean,
  scale = 1,
): [number, number][] {
  return points.filter(([x, y]) => pred(x / scale, y / scale));
}

/** Nächster-Punkt-Abstände von jedem Punkt aus `from` zur Menge `to` (Gitter-Buckets) */
function nearestDistances(from: readonly [number, number][], to: readonly [number, number][]): number[] {
  const cell = 4;
  const grid = new Map<number, [number, number][]>();
  for (const pt of to) {
    const key = Math.floor(pt[0] / cell) * 100000 + Math.floor(pt[1] / cell);
    const l = grid.get(key);
    if (l) l.push(pt);
    else grid.set(key, [pt]);
  }
  return from.map(([x, y]) => {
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
    return best;
  });
}

/**
 * Randabstände zwischen Ergebnis und Soll (beide als dichte Punktmengen, Ergebnis ≤ 0,5 px abgetastet):
 * mean = ½ (mittl. Abstand Ergebnis → Soll + mittl. Abstand Soll → Ergebnis), p95 = 95-%-Quantil, max = größter
 * Wert der vereinigten Abstände beider Richtungen. Mit `pred` nur die Punkte eines Abschnitts (gemessen wird gegen
 * die ganze Gegenmenge); `scale` = Maßstab der Szene für das Prädikat.
 */
export function boundaryDistances(
  result: readonly [number, number][],
  target: readonly [number, number][],
  pred: ((x: number, y: number) => boolean) | null = null,
  scale = 1,
): { mean: number; p95: number; max: number } {
  const a = pred ? segment(result, pred, scale) : result;
  const b = pred ? segment(target, pred, scale) : target;
  const ab = nearestDistances(a, target);
  const ba = nearestDistances(b, result);
  const avg = (v: number[]) => (v.length ? v.reduce((s, x) => s + x, 0) / v.length : Infinity);
  const all = [...ab, ...ba].sort((x, y) => x - y);
  return {
    mean: 0.5 * (avg(ab) + avg(ba)),
    p95: all.length ? (all[Math.min(all.length - 1, Math.floor(0.95 * all.length))] as number) : Infinity,
    max: all.length ? (all[all.length - 1] as number) : Infinity,
  };
}

/**
 * Pinselstrich um die Sollform: Punkte alle `step` px entlang der (skalierten) Sollkontur, entlang der Außennormale
 * um `offset` + `jitter`·U(−1, 1) px verschoben (fester Startwert). Ring aus der Iso-Kontur der Soll-Maske.
 */
export function ringStroke(
  ring: readonly [number, number][],
  options: { seed: number; step: number; offset: number; jitter: number; scale?: number },
): [number, number][] {
  const { w, h } = sizeAt(options.scale ?? 1);
  const rnd = mulberry32(options.seed);
  const n = ring.length;
  let area = 0;
  for (let k = 0; k < n; k++) {
    const [x0, y0] = ring[k] as [number, number];
    const [x1, y1] = ring[(k + 1) % n] as [number, number];
    area += x0 * y1 - x1 * y0;
  }
  const sgn = area > 0 ? 1 : -1;
  const out: [number, number][] = [];
  let acc = options.step;
  for (let k = 0; k < n; k++) {
    const p = ring[k] as [number, number];
    const q = ring[(k + 1) % n] as [number, number];
    acc += Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (acc < options.step) continue;
    acc = 0;
    const a = ring[(k - 4 + n) % n] as [number, number];
    const b = ring[(k + 4) % n] as [number, number];
    const tl = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    // Außennormale: bei positiver Fläche (y nach unten, Umlauf im Uhrzeigersinn) rechts der Laufrichtung
    const nx = (sgn * (b[1] - a[1])) / tl;
    const ny = (-sgn * (b[0] - a[0])) / tl;
    const d = options.offset + options.jitter * (rnd() * 2 - 1);
    out.push([(p[0] + d * nx) / w, (p[1] + d * ny) / h]);
  }
  out.push(out[0] as [number, number]);
  return out;
}

/** Geordneter Ring der (skalierten) Sollform: Iso-Kontur 0,5 der Soll-Maske (Bildpixel, Teilpixel) */
export function targetRing(scale = 1): [number, number][] {
  const { w, h } = sizeAt(scale);
  const polys = isoContours(carMask(scale), w, h, 0.5);
  let best = polys[0] as Float64Array;
  for (const p of polys) if (p.length > best.length) best = p;
  const out: [number, number][] = [];
  for (let k = 0; k + 1 < best.length; k += 2) out.push([best[k] as number, best[k + 1] as number]);
  return out;
}
