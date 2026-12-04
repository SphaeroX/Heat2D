// Auswahl per Klick (Task_46): Treffer-Test auf Teile und Löcher in Bildanteilen, innerer Punkt eines Teils
// (für „Umkehren“ und die Teileliste). Auflösung der Auswahl selbst: `resolveSelection` in trace.ts.

import { type Part, type Poly, pointInPolygon } from "./geom";
import { type TraceParts, toWork, type UV } from "./trace";

export interface Hit {
  part: number;
  /** Index des Lochs im Teil, −1 = das Teil selbst */
  hole: number;
}

function segDist(x: number, y: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const l = dx * dx + dy * dy;
  const t = l > 0 ? Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / l)) : 0;
  return Math.hypot(x - ax - t * dx, y - ay - t * dy);
}

function polyDist(c: Float64Array, x: number, y: number): number {
  let d = Infinity;
  for (let k = 0, m = c.length - 2; k < c.length; m = k, k += 2)
    d = Math.min(d, segDist(x, y, c[m] as number, c[m + 1] as number, c[k] as number, c[k + 1] as number));
  return d;
}

/** Tiefste Kontur unter dem Punkt (Teil oder Loch); sonst nächste Kontur innerhalb `snap` Bildpixeln */
export function hitTest(tp: TraceParts, p: UV, snap: number): Hit | null {
  const [x, y] = toWork(tp.prep, p);
  let best: { hit: Hit; area: number } | null = null;
  const test = (q: Poly, hit: Hit) => {
    const b = q.box;
    if (x < b[0] || x > b[2] || y < b[1] || y > b[3] || !pointInPolygon(q.c, x, y)) return;
    if (!best || q.area < best.area) best = { hit, area: q.area };
  };
  tp.parts.forEach((part, k) => {
    test(part.outer, { part: k, hole: -1 });
    for (const [m, h] of part.holes.entries()) test(h, { part: k, hole: m });
  });
  if (best) return (best as { hit: Hit }).hit;
  const reach = snap / Math.min(tp.prep.sx, tp.prep.sy);
  let near: { hit: Hit; d: number } | null = null;
  tp.parts.forEach((part, k) => {
    const d = polyDist(part.outer.c, x, y);
    if (d <= reach && (!near || d < near.d)) near = { hit: { part: k, hole: -1 }, d };
  });
  return near ? (near as { hit: Hit }).hit : null;
}

/** Punkt im Inneren eines Teils (nicht in seinen Löchern), Bildanteile: Mitte des breitesten Innenstücks */
export function interiorPoint(tp: TraceParts, part: Part): UV {
  const { prep } = tp;
  const [, y0, , y1] = part.outer.box;
  const polys = [part.outer, ...part.holes];
  let best = { len: -1, x: 0, y: 0 };
  for (let s = 1; s < 16; s++) {
    const y = y0 + ((y1 - y0) * s) / 16 + 1e-7;
    const xs: number[] = [];
    for (const q of polys) {
      const c = q.c;
      for (let k = 0, m = c.length - 2; k < c.length; m = k, k += 2) {
        const ya = c[m + 1] as number;
        const yb = c[k + 1] as number;
        if (ya > y !== yb > y) {
          const xa = c[m] as number;
          const xb = c[k] as number;
          xs.push(xa + ((y - ya) * (xb - xa)) / (yb - ya));
        }
      }
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const len = (xs[k + 1] as number) - (xs[k] as number);
      if (len > best.len) best = { len, x: ((xs[k] as number) + (xs[k + 1] as number)) / 2, y };
    }
  }
  return [(prep.ox + best.x * prep.sx) / prep.imageWidth, (prep.oy + best.y * prep.sy) / prep.imageHeight];
}
