// Kantenfang beim Nachzeichnen über einem Bild (Task_77): Punkte rasten an die nächste starke Bildkante, der
// Abschnitt zwischen zwei Klicks folgt dem Live-Wire-Weg (Task_46, Intelligent Scissors) entlang der Kante.
// Koordinaten: Bildpixel (x nach rechts, y nach unten, Pixel i deckt [i, i + 1)); Welt über Mitte und Größe der
// Bild-Anmerkung (achsparallel gestreckt wie im Feld, keine Drehung). Kosten einmal je Bild vorbereitet, die
// Wegekarte je Anker zwischengespeichert und nur so weit ausgebreitet, wie der Zeiger es verlangt.

import type { Cubic } from "../scene/path";
import { quantile } from "./color";
import { LiveWire, localEdgeCost, prepareWire, refine, type WirePrep } from "./livewire";
import { smoothPolyline } from "./smooth";
import type { RgbaImage } from "./trace";

/** Lage einer Bild-Anmerkung in der Welt: Mitte (x, y), Breite × Höhe (m, y nach oben) */
export interface ImageBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Bildpixel → Welt (gleiche Abbildung wie `imageMatrix` beim Import aus dem Dialog) */
export function imageToWorld(
  box: ImageBox,
  imgW: number,
  imgH: number,
  [px, py]: readonly [number, number],
): [number, number] {
  return [box.x - box.width / 2 + (px * box.width) / imgW, box.y + box.height / 2 - (py * box.height) / imgH];
}

/** Welt → Bildpixel */
export function worldToImage(
  box: ImageBox,
  imgW: number,
  imgH: number,
  [X, Y]: readonly [number, number],
): [number, number] {
  return [
    ((X - box.x + box.width / 2) * imgW) / box.width,
    ((box.y + box.height / 2 - Y) * imgH) / box.height,
  ];
}

/** Ramer–Douglas–Peucker: Polylinie mit größter Abweichung ≤ tol vereinfachen (Endpunkte bleiben) */
export function simplifyPolyline(pts: readonly [number, number][], tol: number): [number, number][] {
  const n = pts.length;
  if (n <= 2) return pts.slice();
  const keep = new Uint8Array(n);
  keep[0] = 1;
  keep[n - 1] = 1;
  const stack: [number, number][] = [[0, n - 1]];
  while (stack.length > 0) {
    const [i, j] = stack.pop() as [number, number];
    const [ax, ay] = pts[i] as [number, number];
    const [bx, by] = pts[j] as [number, number];
    const dx = bx - ax;
    const dy = by - ay;
    const l2 = dx * dx + dy * dy;
    let worst = -1;
    let at = -1;
    for (let k = i + 1; k < j; k++) {
      const [x, y] = pts[k] as [number, number];
      let d: number;
      if (l2 === 0) d = Math.hypot(x - ax, y - ay);
      else {
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l2));
        d = Math.hypot(x - ax - t * dx, y - ay - t * dy);
      }
      if (d > worst) {
        worst = d;
        at = k;
      }
    }
    if (worst > tol && at > 0) {
      keep[at] = 1;
      stack.push([i, at], [at, j]);
    }
  }
  return pts.filter((_, k) => keep[k] === 1);
}

/** Offen mit (1, 2, 1) / 4 glätten, Endpunkte bleiben */
function smoothOpen(pts: [number, number][]): [number, number][] {
  const n = pts.length;
  return pts.map((p, k) => {
    if (k === 0 || k === n - 1) return p;
    const a = pts[k - 1] as [number, number];
    const b = pts[k + 1] as [number, number];
    return [(a[0] + 2 * p[0] + b[0]) / 4, (a[1] + 2 * p[1] + b[1]) / 4];
  });
}

/** Scheitel der Parabel durch (−1, a), (0, b), (1, c), auf ± ½ begrenzt */
function vertex(a: number, b: number, c: number): number {
  const den = a - 2 * b + c;
  return den < 0 ? Math.max(-0.5, Math.min(0.5, (0.5 * (a - c)) / den)) : 0;
}

/** Schwelle „keine Kante“ relativ zum 98-%-Quantil des Gradienten */
const EDGE_FLOOR = 0.25;
/** Kandidaten der Rast: Gradient ≥ dieser Anteil am Maximum im Umkreis; davon der nächste */
const CANDIDATE = 0.5;
/** Höchstens so viele Schritte vom nächsten Kandidaten zum Gradientenmaximum (Arbeitspixel) */
const CLIMB = 2;

/** Kantenfang für ein Bild: Kosten einmal vorbereitet, Wegekarte je Anker zwischengespeichert */
export class EdgeSnapper {
  readonly prep: WirePrep;
  private readonly floor: number;
  private wire: LiveWire | null = null;
  /** Knotenkosten des Wegs: lokal normiert (Task_78), damit schwache Silhouetten vor ähnlichem Grund tragen */
  private readonly cost: Uint8Array;

  constructor(img: RgbaImage, maxSide = 1024) {
    this.prep = prepareWire(img, { maxSide });
    this.cost = localEdgeCost(this.prep.grad, this.prep.w, this.prep.h);
    this.floor = EDGE_FLOOR * quantile(this.prep.grad, 0.98);
  }

  get width(): number {
    return this.prep.imageWidth;
  }

  get height(): number {
    return this.prep.imageHeight;
  }

  private toWork([x, y]: readonly [number, number]): [number, number] {
    return [(x - this.prep.ox) / this.prep.sx, (y - this.prep.oy) / this.prep.sy];
  }

  private toImage([x, y]: readonly [number, number]): [number, number] {
    return [x * this.prep.sx + this.prep.ox, y * this.prep.sy + this.prep.oy];
  }

  private index([x, y]: readonly [number, number]): number {
    const { w, h } = this.prep;
    const i = Math.min(w - 1, Math.max(0, Math.floor(x)));
    const j = Math.min(h - 1, Math.max(0, Math.floor(y)));
    return j * w + i;
  }

  /**
   * Punkt (Bildpixel) an die nächste starke Kante im Umkreis r (Bildpixel): unter den Pixeln mit mindestens dem
   * halben Gradientenmaximum des Umkreises der nächste, von dort zum Gradientenmaximum geklettert, Teilpixel per
   * Parabel. null, wenn im Umkreis keine Kante liegt (Gradient unter ¼ des 98-%-Quantils).
   */
  snap(p: readonly [number, number], r: number): [number, number] | null {
    const { w, h, grad } = this.prep;
    const [x, y] = this.toWork(p);
    const rw = Math.max(1, r / Math.min(this.prep.sx, this.prep.sy));
    const j0 = Math.max(0, Math.floor(y - rw));
    const j1 = Math.min(h - 1, Math.floor(y + rw));
    const i0 = Math.max(0, Math.floor(x - rw));
    const i1 = Math.min(w - 1, Math.floor(x + rw));
    let gmax = 0;
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        if (Math.hypot(i + 0.5 - x, j + 0.5 - y) > rw) continue;
        gmax = Math.max(gmax, grad[j * w + i] as number);
      }
    if (gmax <= this.floor || gmax === 0) return null;
    let best = -1;
    let bestD = Infinity;
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const d = Math.hypot(i + 0.5 - x, j + 0.5 - y);
        if (d > rw || (grad[j * w + i] as number) < CANDIDATE * gmax) continue;
        if (d < bestD) {
          bestD = d;
          best = j * w + i;
        }
      }
    // zum Maximum klettern (im Umkreis, höchstens CLIMB Schritte: sonst wandert der Punkt auf dem Grat entlang
    // der Kante zu einer fremden, stärkeren Kante)
    for (let step = 0; step < CLIMB; step++) {
      const bi = best % w;
      const bj = (best - bi) / w;
      let next = best;
      for (let dj = -1; dj <= 1; dj++)
        for (let di = -1; di <= 1; di++) {
          const I = bi + di;
          const J = bj + dj;
          if (I < i0 || I > i1 || J < j0 || J > j1) continue;
          if (Math.hypot(I + 0.5 - x, J + 0.5 - y) > rw) continue;
          const q = J * w + I;
          if ((grad[q] as number) > (grad[next] as number) * (1 + 1e-6)) next = q;
        }
      if (next === best) break;
      best = next;
    }
    const bi = best % w;
    const bj = (best - bi) / w;
    const g = (i: number, j: number) =>
      grad[Math.min(h - 1, Math.max(0, j)) * w + Math.min(w - 1, Math.max(0, i))] as number;
    const gc = g(bi, bj);
    const ox = vertex(g(bi - 1, bj), gc, g(bi + 1, bj));
    const oy = vertex(g(bi, bj - 1), gc, g(bi, bj + 1));
    return this.toImage([bi + 0.5 + ox, bj + 0.5 + oy]);
  }

  /**
   * Weg entlang der Bildkante von a nach b (Bildpixel): billigster Weg (Live-Wire), quer auf das
   * Gradientenmaximum geschoben, geglättet und mit Toleranz `tol` (Bildpixel) vereinfacht. Erster und letzter Punkt
   * sind exakt a und b. Die Wegekarte von a bleibt für weitere Ziele erhalten.
   */
  path(a: readonly [number, number], b: readonly [number, number], tol: number): [number, number][] {
    return this.wirePath(a, b, (img) => simplifyPolyline(img, tol));
  }

  /**
   * Wie `path`, aber geglättet (Task_80, `smoothPolyline` mit Toleranz `tol` in Bildpixeln): gerade Stücke werden
   * genau eine Strecke, gekrümmte Stücke G1-stetige Kurven bzw. Bögen, ausgegeben als Linienzug mit Sehnenfehler
   * ≤ ¼ px (das Polygon-Werkzeug bleibt ein Polygon). Erster und letzter Punkt sind exakt a und b.
   */
  smoothPath(a: readonly [number, number], b: readonly [number, number], tol: number): [number, number][] {
    return this.wirePath(a, b, (img) => flattenCubics(smoothPolyline(img, { tolerance: tol }), img));
  }

  private wirePath(
    a: readonly [number, number],
    b: readonly [number, number],
    finish: (img: [number, number][]) => [number, number][],
  ): [number, number][] {
    const { w, h, grad } = this.prep;
    const cost = this.cost;
    const wa = this.toWork(a);
    const wb = this.toWork(b);
    const ia = this.index(wa);
    const ib = this.index(wb);
    const ends: [number, number][] = [
      [a[0], a[1]],
      [b[0], b[1]],
    ];
    if (ia === ib) return ends;
    if (this.wire?.source !== ia) this.wire = new LiveWire(cost, w, h, ia);
    const pix = this.wire.pathTo(ib);
    let pts = pix.map((q): [number, number] => [(q % w) + 0.5, Math.floor(q / w) + 0.5]);
    pts[0] = wa;
    pts[pts.length - 1] = wb;
    pts = refine(pts, grad, w, h, false);
    pts = smoothOpen(smoothOpen(pts));
    const img = pts.map((q) => this.toImage(q));
    const out = finish(img);
    out[0] = ends[0] as [number, number];
    out[out.length - 1] = ends[1] as [number, number];
    return out;
  }
}

/** Sehnenfehler beim Abflachen geglätteter Kurven (Bildpixel) */
const FLAT_ERR = 0.25;

/**
 * Kubiken → Linienzug: Strecken als ein Stück, Kurven gleichmäßig unterteilt mit n = ⌈√(6·M / (8·ε))⌉ (M = größte
 * zweite Differenz der Kontrollpunkte, Fehlerschranke der gleichmäßigen Unterteilung). Ohne Kubik: Endpunkte des Wegs.
 */
function flattenCubics(cs: readonly Cubic[], img: readonly [number, number][]): [number, number][] {
  if (cs.length === 0) return [img[0] as [number, number], img[img.length - 1] as [number, number]];
  const c0 = cs[0] as Cubic;
  const out: [number, number][] = [[c0[0], c0[1]]];
  for (const c of cs) {
    const line = c[2] === c[0] && c[3] === c[1] && c[4] === c[6] && c[5] === c[7];
    const m = Math.max(
      Math.hypot(c[0] - 2 * c[2] + c[4], c[1] - 2 * c[3] + c[5]),
      Math.hypot(c[2] - 2 * c[4] + c[6], c[3] - 2 * c[5] + c[7]),
    );
    const n = line ? 1 : Math.max(1, Math.ceil(Math.sqrt((6 * m) / (8 * FLAT_ERR))));
    for (let k = 1; k <= n; k++) {
      const t = k / n;
      const u = 1 - t;
      out.push([
        u * u * u * c[0] + 3 * u * u * t * c[2] + 3 * u * t * t * c[4] + t * t * t * c[6],
        u * u * u * c[1] + 3 * u * u * t * c[3] + 3 * u * t * t * c[5] + t * t * t * c[7],
      ]);
    }
  }
  return out;
}
