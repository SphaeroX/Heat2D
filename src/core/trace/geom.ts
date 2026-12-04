// Geometrie der Konturerkennung (Task_45/46): Polygone als flache Float64Array [x0, y0, x1, y1, …],
// Fläche, Punkt-in-Polygon, Hierarchie Teil → Löcher (gerade/ungerade Schachtelungstiefe).

export interface Part {
  outer: Poly;
  holes: Poly[];
}

export function signedArea(c: Float64Array): number {
  let a = 0;
  const n = c.length;
  for (let k = 0; k < n; k += 2)
    a += (c[k] as number) * (c[(k + 3) % n] as number) - (c[(k + 2) % n] as number) * (c[k + 1] as number);
  return a / 2;
}

export function pointInPolygon(c: Float64Array, x: number, y: number): boolean {
  let inside = false;
  const n = c.length;
  for (let k = 0, m = n - 2; k < n; m = k, k += 2) {
    const yi = c[k + 1] as number;
    const yj = c[m + 1] as number;
    if (yi > y !== yj > y) {
      const xi = c[k] as number;
      const xj = c[m] as number;
      if (x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
  }
  return inside;
}

export interface Poly {
  c: Float64Array;
  area: number;
  box: [number, number, number, number];
}

export function polyOf(c: Float64Array): Poly {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (let k = 0; k < c.length; k += 2) {
    const x = c[k] as number;
    const y = c[k + 1] as number;
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  return { c, area: Math.abs(signedArea(c)), box: [x0, y0, x1, y1] };
}

/** Teile mit ihren Löchern: gerade Schachtelungstiefe = Rand, ungerade = Loch (direkter Elternteil) */
export function hierarchy(polys: Poly[]): Part[] {
  const n = polys.length;
  const depth = new Int32Array(n);
  const parent = new Int32Array(n).fill(-1);
  for (let k = 0; k < n; k++) {
    const p = polys[k] as Poly;
    const x = p.c[0] as number;
    const y = p.c[1] as number;
    for (let m = 0; m < n; m++) {
      if (m === k) continue;
      const q = polys[m] as Poly;
      if (q.area <= p.area) continue;
      if (q.box[0] > p.box[0] || q.box[1] > p.box[1] || q.box[2] < p.box[2] || q.box[3] < p.box[3]) continue;
      if (!pointInPolygon(q.c, x, y)) continue;
      depth[k] = (depth[k] as number) + 1;
      const cur = parent[k] as number;
      if (cur < 0 || q.area < (polys[cur] as Poly).area) parent[k] = m;
    }
  }
  const parts = new Map<number, Part>();
  for (let k = 0; k < n; k++)
    if ((depth[k] as number) % 2 === 0) parts.set(k, { outer: polys[k] as Poly, holes: [] });
  for (let k = 0; k < n; k++)
    if ((depth[k] as number) % 2 === 1) parts.get(parent[k] as number)?.holes.push(polys[k] as Poly);
  // stabile Reihenfolge: oben vor unten, links vor rechts
  return [...parts.values()].sort(
    (a, b) => a.outer.box[1] - b.outer.box[1] || a.outer.box[0] - b.outer.box[0],
  );
}
