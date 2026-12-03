// Strahlungs-Validierung (Task_16/21): Sichtfaktor paralleler Platten per Strahlen gegen Hottels
// Crossed-String-Regel. Gemeinsam für Testsuite und Validierungsgalerie. CPU (f64), < 1 s.

import { castRays, type PatchGeom, viewFactors } from "../sim/radiation/view-factors";
import { HOTTEL_PARALLEL } from "./references";

type Seg = { a: [number, number]; b: [number, number]; n: [number, number]; side?: PatchGeom["side"] };

/** Strecke in m gleich lange Stücke zerlegen (Normale fest). */
export function splitSegment(s: Seg, m: number): PatchGeom[] {
  const out: PatchGeom[] = [];
  for (let k = 0; k < m; k++) {
    const t0 = k / m;
    const t1 = (k + 1) / m;
    const x0 = s.a[0] + (s.b[0] - s.a[0]) * t0;
    const y0 = s.a[1] + (s.b[1] - s.a[1]) * t0;
    const x1 = s.a[0] + (s.b[0] - s.a[0]) * t1;
    const y1 = s.a[1] + (s.b[1] - s.a[1]) * t1;
    out.push({
      x0,
      y0,
      x1,
      y1,
      nx: s.n[0],
      ny: s.n[1],
      length: Math.hypot(x1 - x0, y1 - y0),
      side: s.side ?? null,
    });
  }
  return out;
}

/** deckungsgleiche Rückseiten (Normale −n): frei stehende Platten sind dünne, zweiseitige Körper */
export function backSides(g: PatchGeom[]): PatchGeom[] {
  return g.map((p) => ({ ...p, x0: p.x1, y0: p.y1, x1: p.x0, y1: p.y0, nx: -p.nx, ny: -p.ny }));
}

/** Gebietsränder [0, W] × [0, H] als Stücke mit Normale ins Gebiet. */
export function domainSides(W: number, H: number, m: number): PatchGeom[] {
  return [
    ...splitSegment({ a: [0, 0], b: [W, 0], n: [0, 1], side: "south" }, m),
    ...splitSegment({ a: [W, 0], b: [W, H], n: [-1, 0], side: "east" }, m),
    ...splitSegment({ a: [W, H], b: [0, H], n: [0, -1], side: "north" }, m),
    ...splitSegment({ a: [0, H], b: [0, 0], n: [1, 0], side: "west" }, m),
  ];
}

/** flächengewichteter Sichtfaktor von Gruppe A nach Gruppe B aus der dünnen Matrix. */
export function groupViewFactor(
  vf: ReturnType<typeof viewFactors>,
  len: Float64Array,
  A: number[],
  B: Set<number>,
): number {
  let num = 0;
  let la = 0;
  for (const i of A) {
    la += len[i] as number;
    for (let k = vf.rowPtr[i] as number; k < (vf.rowPtr[i + 1] as number); k++)
      if (B.has(vf.col[k] as number)) num += (len[i] as number) * (vf.val[k] as number);
  }
  return num / la;
}

/** Sichtfaktoren einer Gruppe von Strecken im Einheitsgebiet (K Strahlenrichtungen). */
export function viewFactorSetup(groups: PatchGeom[][], W = 1, H = 1, K = 512) {
  const patches = groups.flat();
  const idx: number[][] = [];
  let o = 0;
  for (const g of groups) {
    idx.push(g.map((_, k) => o + k));
    o += g.length;
  }
  const hits = castRays(patches, { width: W, height: H }, K);
  const vf = viewFactors(patches, hits, K, { width: W, height: H });
  const len = Float64Array.from(patches, (p) => p.length);
  return { patches, idx, vf, len };
}

/** Parallele Platten w × Abstand h mittig im Einheitsgebiet: F₁₂ per Strahlen. */
export function parallelPlatesF(w = HOTTEL_PARALLEL.w, h = HOTTEL_PARALLEL.h): number {
  const x0 = 0.5 - w / 2;
  const y0 = 0.5 - h / 2;
  const A = splitSegment({ a: [x0, y0], b: [x0 + w, y0], n: [0, 1] }, 24);
  const B = splitSegment({ a: [x0 + w, y0 + h], b: [x0, y0 + h], n: [0, -1] }, 24);
  const { idx, vf, len } = viewFactorSetup([A, B, domainSides(1, 1, 16), backSides(A), backSides(B)]);
  return groupViewFactor(vf, len, idx[0] as number[], new Set(idx[1]));
}
