// Sichtfaktoren per Strahlen (Task_16) gegen Hottels Crossed-String-Regel (Orakel tests/helpers/view-factor.ts),
// Reziprozität und Zeilensummen nach der Nachbehandlung, Verdeckung, Radiosität: Erhaltung (auch bei
// unvollständiger Iteration), schwarze Platten, graues Netzwerk mit rückstrahlenden Seiten (Incropera 13.30).
import { describe, expect, it } from "vitest";
import {
  castRays,
  type PatchGeom,
  radiosityFlux,
  SIGMA,
  solveRadiosity,
  viewFactors,
} from "../../../../src/sim/radiation/view-factors";
import { crossedStrings, SIGMA_REF } from "../../../helpers/view-factor";

type Seg = { a: [number, number]; b: [number, number]; n: [number, number]; side?: PatchGeom["side"] };

/** Strecke in m gleich lange Stücke zerlegen (Normale fest). */
function split(s: Seg, m: number): PatchGeom[] {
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
function back(g: PatchGeom[]): PatchGeom[] {
  return g.map((p) => ({ ...p, x0: p.x1, y0: p.y1, x1: p.x0, y1: p.y0, nx: -p.nx, ny: -p.ny }));
}

/** Gebietsränder [0, W] × [0, H] als Stücke mit Normale ins Gebiet. */
function sides(W: number, H: number, m: number): PatchGeom[] {
  return [
    ...split({ a: [0, 0], b: [W, 0], n: [0, 1], side: "south" }, m),
    ...split({ a: [W, 0], b: [W, H], n: [-1, 0], side: "east" }, m),
    ...split({ a: [W, H], b: [0, H], n: [0, -1], side: "north" }, m),
    ...split({ a: [0, H], b: [0, 0], n: [1, 0], side: "west" }, m),
  ];
}

/** flächengewichteter Sichtfaktor von Gruppe A nach Gruppe B aus der dünnen Matrix. */
function groupF(vf: ReturnType<typeof viewFactors>, len: Float64Array, A: number[], B: Set<number>): number {
  let num = 0;
  let la = 0;
  for (const i of A) {
    la += len[i] as number;
    for (let k = vf.rowPtr[i] as number; k < (vf.rowPtr[i + 1] as number); k++)
      if (B.has(vf.col[k] as number)) num += (len[i] as number) * (vf.val[k] as number);
  }
  return num / la;
}

function setup(groups: PatchGeom[][], W = 1, H = 1, K = 512) {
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

describe("Sichtfaktoren per Strahlen", () => {
  it("senkrechte gleich breite Streifen: F = 1 − √2/2 (< 1 %)", () => {
    const A = split({ a: [0.2, 0.2], b: [0.6, 0.2], n: [0, 1] }, 24);
    const B = split({ a: [0.2, 0.6], b: [0.2, 0.2], n: [1, 0] }, 24);
    const { idx, vf, len } = setup([A, B, sides(1, 1, 16), back(A), back(B)]);
    const F = groupF(vf, len, idx[0] as number[], new Set(idx[1]));
    const ref = crossedStrings([0.6, 0.2], [0.2, 0.2], [0.2, 0.6], [0.2, 0.2]);
    expect(ref).toBeCloseTo(1 - Math.SQRT2 / 2, 12);
    expect(Math.abs(F / ref - 1)).toBeLessThan(0.01);
  });

  for (const h of [0.25, 0.5, 0.8]) {
    it(`parallele Platten w = 0,5, h = ${h}: F = √(1+(h/w)²) − h/w (< 1 %)`, () => {
      const w = 0.5;
      const y0 = 0.5 - h / 2;
      const A = split({ a: [0.25, y0], b: [0.75, y0], n: [0, 1] }, 24);
      const B = split({ a: [0.75, y0 + h], b: [0.25, y0 + h], n: [0, -1] }, 24);
      const { idx, vf, len } = setup([A, B, sides(1, 1, 16), back(A), back(B)]);
      const F = groupF(vf, len, idx[0] as number[], new Set(idx[1]));
      const ref = Math.sqrt(1 + (h / w) ** 2) - h / w;
      expect(crossedStrings([0.25, y0], [0.75, y0], [0.25, y0 + h], [0.75, y0 + h])).toBeCloseTo(ref, 12);
      expect(Math.abs(F / ref - 1)).toBeLessThan(0.01);
    });
  }

  it("Verdeckung: eine Blende halbiert den Austausch symmetrisch, Rückseiten werden nicht gesehen", () => {
    // Platten wie oben (h = 0,5), mittig eine waagrechte Blende (beidseitig strahlend)
    const A = split({ a: [0.25, 0.25], b: [0.75, 0.25], n: [0, 1] }, 24);
    const B = split({ a: [0.75, 0.75], b: [0.25, 0.75], n: [0, -1] }, 24);
    const C1 = split({ a: [0.4, 0.5], b: [0.6, 0.5], n: [0, -1] }, 8);
    const C2 = split({ a: [0.6, 0.5], b: [0.4, 0.5], n: [0, 1] }, 8);
    const { idx, vf, len } = setup([A, B, C1, C2, sides(1, 1, 16), back(A), back(B)]);
    const Fab = groupF(vf, len, idx[0] as number[], new Set(idx[1]));
    expect(Fab).toBeLessThan(Math.SQRT2 - 1 - 0.05);
    // Unterseite der Blende sieht nur nach unten: kein Austausch mit B
    expect(groupF(vf, len, idx[2] as number[], new Set(idx[1]))).toBe(0);
    // Orakel: unverdeckt sichtbar sind von A zur Blendenunterseite Crossed-String-Werte
    const Fac = groupF(vf, len, idx[0] as number[], new Set(idx[2]));
    const ref = crossedStrings([0.25, 0.25], [0.75, 0.25], [0.4, 0.5], [0.6, 0.5]);
    expect(Math.abs(Fac / ref - 1)).toBeLessThan(0.02);
  });

  it("Nachbehandlung: Reziprozität exakt, Zeilensummen = 1 (10⁻¹²)", () => {
    const A = split({ a: [0.2, 0.2], b: [0.6, 0.2], n: [0, 1] }, 10);
    const B = split({ a: [0.2, 0.6], b: [0.2, 0.2], n: [1, 0] }, 7);
    const { vf, len, patches } = setup([A, B, sides(1, 1, 5), back(A), back(B)], 1, 1, 64);
    const n = patches.length;
    const F = new Map<string, number>();
    for (let i = 0; i < n; i++) {
      let s = 0;
      for (let k = vf.rowPtr[i] as number; k < (vf.rowPtr[i + 1] as number); k++) {
        s += vf.val[k] as number;
        F.set(`${i},${vf.col[k]}`, vf.val[k] as number);
      }
      expect(Math.abs(s - 1)).toBeLessThan(1e-12);
    }
    for (const [key, f] of F) {
      const [i, j] = key.split(",").map(Number) as [number, number];
      const back = F.get(`${j},${i}`) ?? 0;
      expect(Math.abs((len[i] as number) * f - (len[j] as number) * back)).toBeLessThan(1e-14);
    }
  });
});

describe("Radiosität", () => {
  it("σ = CODATA 2018", () => {
    expect(SIGMA).toBe(SIGMA_REF);
  });

  it("geschlossene Umschließung: Σ ℓq = 0, auch nach nur 3 Jacobi-Schritten", () => {
    const A = split({ a: [0.2, 0.2], b: [0.6, 0.2], n: [0, 1] }, 10);
    const B = split({ a: [0.2, 0.6], b: [0.2, 0.2], n: [1, 0] }, 7);
    const { vf, len, patches } = setup([A, B, sides(1, 1, 5), back(A), back(B)], 1, 1, 128);
    const n = patches.length;
    const eps = Float64Array.from({ length: n }, (_, i) => [0.9, 0.3, 0, 0.6][i % 4] as number);
    const T = Float64Array.from({ length: n }, (_, i) => 280 + ((i * 37) % 90));
    for (const iters of [3, 10_000]) {
      const J = solveRadiosity(vf, eps, T, { maxIterations: iters, tol: 0 });
      const { q } = radiosityFlux(vf, J);
      let s = 0;
      let scale = 0;
      for (let i = 0; i < n; i++) {
        s += (len[i] as number) * (q[i] as number);
        scale += (len[i] as number) * Math.abs(q[i] as number);
      }
      expect(Math.abs(s)).toBeLessThan(1e-12 * scale);
    }
  });

  it("zwei schwarze Platten, Umgebung 0 K: Netto Platte 1 = ℓσ(T₁⁴ − F₁₂T₂⁴) (< 1 %)", () => {
    const A = split({ a: [0.25, 0.25], b: [0.75, 0.25], n: [0, 1] }, 24);
    const B = split({ a: [0.75, 0.75], b: [0.25, 0.75], n: [0, -1] }, 24);
    const { idx, vf, len, patches } = setup([A, B, sides(1, 1, 16), back(A), back(B)]);
    const n = patches.length;
    const eps = new Float64Array(n).fill(1);
    const T = new Float64Array(n); // Ränder: schwarz, 0 K
    for (const i of idx[0] as number[]) T[i] = 400;
    for (const i of idx[1] as number[]) T[i] = 300;
    const J = solveRadiosity(vf, eps, T, { tol: 1e-14 });
    const { q } = radiosityFlux(vf, J);
    let Q1 = 0;
    for (const i of idx[0] as number[]) Q1 += (len[i] as number) * (q[i] as number);
    const F12 = Math.SQRT2 - 1;
    const ref = 0.5 * SIGMA_REF * (400 ** 4 - F12 * 300 ** 4);
    expect(Math.abs(Q1 / ref - 1)).toBeLessThan(0.01);
  });

  it("grau mit rückstrahlenden Seiten: Austausch nach Incropera Gl. 13.30 (< 1 %)", () => {
    // Platten über die ganze Breite (ε₁ = 0,8, ε₂ = 0,5), Seitenwände links/rechts reflektierend (ε = 0).
    // Je Fläche genau ein Stück: das Netzwerkmodell setzt einheitliche Ausstrahlung je Fläche voraus; die
    // beiden Seitenwände sind symmetrisch und wirken daher wie eine rückstrahlende Fläche R.
    const W = 1;
    const H = 0.5;
    const A = split({ a: [0, 0], b: [W, 0], n: [0, 1], side: "south" }, 1);
    const B = split({ a: [W, H], b: [0, H], n: [0, -1], side: "north" }, 1);
    const R1 = split({ a: [W, 0], b: [W, H], n: [-1, 0], side: "east" }, 1);
    const R2 = split({ a: [0, H], b: [0, 0], n: [1, 0], side: "west" }, 1);
    const { idx, vf, patches } = setup([A, B, R1, R2], W, H, 1 << 15);
    const n = patches.length;
    const eps = new Float64Array(n);
    const T = new Float64Array(n);
    for (const i of idx[0] as number[]) [eps[i], T[i]] = [0.8, 500];
    for (const i of idx[1] as number[]) [eps[i], T[i]] = [0.5, 300];
    const J = solveRadiosity(vf, eps, T, { tol: 1e-14, maxIterations: 100_000 });
    const { q } = radiosityFlux(vf, J);
    let Q1 = 0;
    for (const i of idx[0] as number[]) Q1 += (patches[i]?.length as number) * (q[i] as number);
    // Orakel: Crossed-String-Sichtfaktoren, Netzwerk mit rückstrahlender Fläche R (beide Seiten zusammen)
    const l1 = W;
    const l2 = W;
    const F12 = Math.sqrt(1 + (H / W) ** 2) - H / W;
    const F1R = 1 - F12;
    const F2R = 1 - F12;
    const e1 = 0.8;
    const e2 = 0.5;
    const ref =
      (SIGMA_REF * (500 ** 4 - 300 ** 4)) /
      ((1 - e1) / (e1 * l1) + 1 / (l1 * F12 + 1 / (1 / (l1 * F1R) + 1 / (l2 * F2R))) + (1 - e2) / (e2 * l2));
    expect(Math.abs(Q1 / ref - 1)).toBeLessThan(0.01);
  });
});

describe("traceRay", () => {
  it("trifft keine Strecke hinter dem Startpunkt, auch nicht abgewandte innerhalb des Aufschlags", async () => {
    const { buildBuckets, traceRay } = await import("../../../../src/sim/radiation/view-factors");
    const dom = { width: 3, height: 3 };
    const north: PatchGeom = { x0: 3, y0: 3, x1: 0, y1: 3, nx: 0, ny: -1, length: 3, side: "north" };
    const floor: PatchGeom = { x0: 0, y0: 0, x1: 3, y1: 0, nx: 0, ny: 1, length: 3, side: "south" };
    const ps = [north, floor];
    // Start 4 µm unter dem Nordrand, Richtung nach unten: Nordrand liegt hinter dem Start
    expect(traceRay(ps, buildBuckets(ps, dom), dom, -1, 1.5, 3 - 4e-6, 0, -1)).toBe(1);
  });
});
