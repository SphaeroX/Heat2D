// Flächenstrahlung (Task_16), geometrieunabhängiger Kern in f64: deterministische Strahlen (Rang-1-Gitter,
// kosinusverteilt in 2D), Eimergitter mit DDA, Sichtfaktoren aus Trefferzahlen mit Reziprozität und
// Zeilensummen 1 (symmetrische Sinkhorn-Skalierung), Radiosität (Jacobi). Dieselben Strahlen rechnet
// `radiation.wgsl` auf der GPU. Aufarbeitung: docs/research/Task_16-flaechenstrahlung.md, 3–4. Kein DOM.

import type { Side } from "../../core/scene/types";

/** Stefan-Boltzmann-Konstante (CODATA 2018, exakt aus den SI-Definitionen), W/(m²·K⁴). */
export const SIGMA = 5.670374419e-8;

/** Strecke mit Einheitsnormale in den durchsichtigen Raum; `side` = Gebietsseite bei Randstücken. */
export interface PatchGeom {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  nx: number;
  ny: number;
  length: number;
  side: Side | null;
}

export interface Domain {
  width: number;
  height: number;
}

/** 2³²·(√5 − 1)/2, abgerundet: Rang-1-Gitter in Ganzzahlarithmetik (CPU und GPU bitgleich). */
export const LATTICE_MUL = 2654435769;
/** Startversatz entlang der Normale, relativ zur Gebietsdiagonale */
export const RAY_OFFSET = 1e-6;
/** Aufschlag auf t für abgewandte Treffer, relativ zur Gebietsdiagonale (> f32-Rundung von t) */
export const BACK_PENALTY = 1e-5;

/** Strahl k von K: Lage s ∈ (0, 1) entlang des Stücks und u = sin φ ∈ [−1, 1) gegen die Normale. */
export function rayParams(k: number, K: number): [number, number] {
  const s = (k + 0.5) / K;
  const frac = ((Math.imul(k, LATTICE_MUL) + 0x80000000) >>> 0) / 4294967296;
  return [s, 2 * frac - 1];
}

/** Ursprung und Richtung von Strahl k des Stücks p. */
export function ray(p: PatchGeom, k: number, K: number, diag: number): [number, number, number, number] {
  const [s, u] = rayParams(k, K);
  const tx = (p.x1 - p.x0) / p.length;
  const ty = (p.y1 - p.y0) / p.length;
  const c = Math.sqrt(Math.max(0, 1 - u * u));
  const off = RAY_OFFSET * diag;
  return [
    p.x0 + s * (p.x1 - p.x0) + p.nx * off,
    p.y0 + s * (p.y1 - p.y0) + p.ny * off,
    c * p.nx + u * tx,
    c * p.ny + u * ty,
  ];
}

/** Gleichmäßiges Eimergitter über dem Gebiet: Stücke je Eimer (CSR). */
export interface Buckets {
  g: number;
  start: Uint32Array;
  items: Uint32Array;
}

export function bucketCount(n: number): number {
  return Math.min(128, Math.max(8, Math.ceil(Math.sqrt(n))));
}

export function buildBuckets(patches: readonly PatchGeom[], dom: Domain): Buckets {
  const g = bucketCount(patches.length);
  const bx = dom.width / g;
  const by = dom.height / g;
  const cell = (v: number, h: number) => Math.min(g - 1, Math.max(0, Math.floor(v / h)));
  const lists: number[][] = Array.from({ length: g * g }, () => []);
  patches.forEach((p, idx) => {
    const e = 1e-9 * Math.max(dom.width, dom.height);
    const i0 = cell(Math.min(p.x0, p.x1) - e, bx);
    const i1 = cell(Math.max(p.x0, p.x1) + e, bx);
    const j0 = cell(Math.min(p.y0, p.y1) - e, by);
    const j1 = cell(Math.max(p.y0, p.y1) + e, by);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) (lists[j * g + i] as number[]).push(idx);
  });
  const start = new Uint32Array(g * g + 1);
  for (let b = 0; b < g * g; b++) start[b + 1] = (start[b] as number) + (lists[b] as number[]).length;
  const items = new Uint32Array(start[g * g] as number);
  for (let b = 0; b < g * g; b++) items.set(lists[b] as number[], start[b] as number);
  return { g, start, items };
}

/** Nächster Treffer des Strahls (Index, sonst −1); `self` wird übersprungen. */
export function traceRay(
  patches: readonly PatchGeom[],
  bk: Buckets,
  dom: Domain,
  self: number,
  ox: number,
  oy: number,
  dx: number,
  dy: number,
): number {
  const g = bk.g;
  const bx = dom.width / g;
  const by = dom.height / g;
  const backPenalty = BACK_PENALTY * Math.hypot(dom.width, dom.height);
  let i = Math.min(g - 1, Math.max(0, Math.floor(ox / bx)));
  let j = Math.min(g - 1, Math.max(0, Math.floor(oy / by)));
  const stepI = dx > 0 ? 1 : -1;
  const stepJ = dy > 0 ? 1 : -1;
  const tDx = dx !== 0 ? Math.abs(bx / dx) : Number.POSITIVE_INFINITY;
  const tDy = dy !== 0 ? Math.abs(by / dy) : Number.POSITIVE_INFINITY;
  let tMx = dx !== 0 ? ((dx > 0 ? (i + 1) * bx : i * bx) - ox) / dx : Number.POSITIVE_INFINITY;
  let tMy = dy !== 0 ? ((dy > 0 ? (j + 1) * by : j * by) - oy) / dy : Number.POSITIVE_INFINITY;
  let best = -1;
  let bestT = Number.POSITIVE_INFINITY;
  for (;;) {
    const b = j * g + i;
    for (let k = bk.start[b] as number; k < (bk.start[b + 1] as number); k++) {
      const q = bk.items[k] as number;
      if (q === self) continue;
      const p = patches[q] as PatchGeom;
      const ex = p.x1 - p.x0;
      const ey = p.y1 - p.y0;
      const den = dx * ey - dy * ex;
      if (den === 0) continue;
      const wx = p.x0 - ox;
      const wy = p.y0 - oy;
      const s = (wx * dy - wy * dx) / den;
      // abgewandte Seiten zählen nur, wenn keine zugewandte am selben Ort liegt (deckungsgleiche Vorder- und
      // Rückseiten dünner Körper)
      const t0 = (wx * ey - wy * ex) / den;
      const t = t0 + (dx * p.nx + dy * p.ny < 0 ? 0 : backPenalty);
      if (t0 > 0 && s >= 0 && s <= 1 && t < bestT) {
        bestT = t;
        best = q;
      }
    }
    if (best >= 0 && bestT <= Math.min(tMx, tMy)) return best;
    if (tMx < tMy) {
      i += stepI;
      if (i < 0 || i >= g) return best;
      tMx += tDx;
    } else {
      j += stepJ;
      if (j < 0 || j >= g) return best;
      tMy += tDy;
    }
  }
}

/**
 * Strahl ohne Treffer (Lücke in Teilzellen): Randstück der Austrittsseite, das dem Austrittspunkt am
 * nächsten liegt; ohne Randstück dieser Seite das nächste Stück überhaupt.
 */
export function resolveLeak(
  patches: readonly PatchGeom[],
  dom: Domain,
  ox: number,
  oy: number,
  dx: number,
  dy: number,
): number {
  const tx = dx > 0 ? (dom.width - ox) / dx : dx < 0 ? -ox / dx : Number.POSITIVE_INFINITY;
  const ty = dy > 0 ? (dom.height - oy) / dy : dy < 0 ? -oy / dy : Number.POSITIVE_INFINITY;
  const t = Math.max(0, Math.min(tx, ty));
  const px = ox + t * dx;
  const py = oy + t * dy;
  const side: Side = tx <= ty ? (dx > 0 ? "east" : "west") : dy > 0 ? "north" : "south";
  const distTo = (p: PatchGeom) => {
    const ex = p.x1 - p.x0;
    const ey = p.y1 - p.y0;
    const s = Math.min(1, Math.max(0, ((px - p.x0) * ex + (py - p.y0) * ey) / (ex * ex + ey * ey)));
    return Math.hypot(p.x0 + s * ex - px, p.y0 + s * ey - py);
  };
  let best = -1;
  let bestD = Number.POSITIVE_INFINITY;
  for (const pass of [true, false]) {
    patches.forEach((p, q) => {
      if (pass && p.side !== side) return;
      const d = distTo(p);
      if (d < bestD) {
        bestD = d;
        best = q;
      }
    });
    if (best >= 0) break;
  }
  return best;
}

/** Treffer aller N·K Strahlen (Zeile i, Strahl k → hits[i·K + k]); Lücken aufgelöst. */
export function castRays(patches: readonly PatchGeom[], dom: Domain, K: number): Int32Array {
  const bk = buildBuckets(patches, dom);
  const diag = Math.hypot(dom.width, dom.height);
  const hits = new Int32Array(patches.length * K);
  patches.forEach((p, i) => {
    for (let k = 0; k < K; k++) {
      const [ox, oy, dx, dy] = ray(p, k, K, diag);
      hits[i * K + k] = traceRay(patches, bk, dom, i, ox, oy, dx, dy);
    }
  });
  return resolveLeaks(patches, dom, K, hits);
}

/** Ersetzt −1 (kein Treffer, z. B. von der GPU) durch das Stück nach `resolveLeak`. */
export function resolveLeaks(
  patches: readonly PatchGeom[],
  dom: Domain,
  K: number,
  hits: Int32Array,
): Int32Array {
  const diag = Math.hypot(dom.width, dom.height);
  for (let r = 0; r < hits.length; r++) {
    if ((hits[r] as number) >= 0) continue;
    const i = Math.floor(r / K);
    const [ox, oy, dx, dy] = ray(patches[i] as PatchGeom, r - i * K, K, diag);
    hits[r] = resolveLeak(patches, dom, ox, oy, dx, dy);
  }
  return hits;
}

/**
 * Dünn besetzte Sichtfaktormatrix (CSR; je Zeile steht der Diagonaleintrag zuerst): F_ij = val,
 * ℓ_i F_ij = ℓ_j F_ji exakt, Zeilensummen 1 auf Rundung.
 */
export interface ViewFactorMatrix {
  n: number;
  rowPtr: Uint32Array;
  col: Uint32Array;
  val: Float64Array;
  /** Austauschlänge ℓ_i F_ij (symmetrisch), m */
  exchange: Float64Array;
  /** Sinkhorn-Schritte, Zeilenfehler davor und größter Betrag des Ausgleichs auf der Diagonale |F_ii| */
  sinkhorn: { iterations: number; maxRowError: number; maxSelf: number };
}

/**
 * Sichtfaktoren aus Trefferzahlen (Aufarbeitung 3.3): symmetrische Austauschlängen, wenige Schritte
 * symmetrischer Sinkhorn-Skalierung (bis `tol`), danach der Rest exakt auf die Diagonale – Reziprozität
 * und Zeilensumme 1 gelten dann exakt, der Diagonalrest liegt auf Höhe des Abtastfehlers.
 */
export function viewFactors(
  patches: readonly PatchGeom[],
  hits: Int32Array,
  K: number,
  _dom?: Domain,
  opts: { tol?: number; maxIterations?: number } = {},
): ViewFactorMatrix {
  const n = patches.length;
  const len = Float64Array.from(patches, (p) => p.length);
  // symmetrische Austauschlängen je Paar a < b: ½(ℓ_a c_ab + ℓ_b c_ba)/K
  const pair = new Map<number, number>();
  const row = new Int32Array(K);
  for (let i = 0; i < n; i++) {
    row.set(hits.subarray(i * K, (i + 1) * K));
    row.sort();
    const li = (0.5 * (len[i] as number)) / K;
    let k = 0;
    while (k < K) {
      const j = row[k] as number;
      let e = k + 1;
      while (e < K && row[e] === j) e++;
      if (j >= 0 && j !== i) {
        const key = i < j ? i * n + j : j * n + i;
        pair.set(key, (pair.get(key) ?? 0) + li * (e - k));
      }
      k = e;
    }
  }
  const deg = new Uint32Array(n).fill(1); // Diagonale
  for (const key of pair.keys()) {
    const a = Math.floor(key / n);
    deg[a] = (deg[a] as number) + 1;
    deg[key - a * n] = (deg[key - a * n] as number) + 1;
  }
  const rowPtr = new Uint32Array(n + 1);
  for (let i = 0; i < n; i++) rowPtr[i + 1] = (rowPtr[i] as number) + (deg[i] as number);
  const nnz = rowPtr[n] as number;
  const col = new Uint32Array(nnz);
  const G = new Float64Array(nnz);
  const fill = Uint32Array.from(rowPtr.subarray(0, n));
  for (let i = 0; i < n; i++) {
    col[fill[i] as number] = i;
    fill[i] = (fill[i] as number) + 1;
  }
  for (const [key, g] of pair) {
    const a = Math.floor(key / n);
    const b = key - a * n;
    col[fill[a] as number] = b;
    G[fill[a] as number] = g;
    fill[a] = (fill[a] as number) + 1;
    col[fill[b] as number] = a;
    G[fill[b] as number] = g;
    fill[b] = (fill[b] as number) + 1;
  }
  // symmetrische Sinkhorn-Skalierung d_i (G d)_i → ℓ_i (wenige Schritte)
  const tol = opts.tol ?? 1e-4;
  const maxIt = opts.maxIterations ?? 50;
  const d = new Float64Array(n).fill(1);
  const rs = new Float64Array(n);
  let it = 0;
  let err = Number.POSITIVE_INFINITY;
  for (; ; it++) {
    err = 0;
    for (let i = 0; i < n; i++) {
      let s = 0;
      for (let k = rowPtr[i] as number; k < (rowPtr[i + 1] as number); k++)
        s += (G[k] as number) * (d[col[k] as number] as number);
      rs[i] = s;
      if (s > 0) err = Math.max(err, Math.abs(((d[i] as number) * s) / (len[i] as number) - 1));
    }
    if (err < tol || it >= maxIt) break;
    for (let i = 0; i < n; i++) {
      const s = rs[i] as number;
      if (s > 0) d[i] = Math.sqrt(((d[i] as number) * (len[i] as number)) / s);
    }
  }
  const exchange = new Float64Array(nnz);
  const val = new Float64Array(nnz);
  let maxSelf = 0;
  for (let i = 0; i < n; i++) {
    const k0 = rowPtr[i] as number;
    let off = 0;
    for (let k = k0 + 1; k < (rowPtr[i + 1] as number); k++) {
      const j = col[k] as number;
      const a = Math.min(i, j);
      const b = Math.max(i, j);
      const e = (d[a] as number) * (d[b] as number) * (G[k] as number);
      exchange[k] = e;
      val[k] = e / (len[i] as number);
      off += e;
    }
    exchange[k0] = (len[i] as number) - off;
    val[k0] = (exchange[k0] as number) / (len[i] as number);
    maxSelf = Math.max(maxSelf, Math.abs(val[k0] as number));
  }
  return { n, rowPtr, col, val, exchange, sinkhorn: { iterations: it, maxRowError: err, maxSelf } };
}

/** H = F J (Einstrahlung je Fläche, W/m²). */
export function irradiation(
  vf: ViewFactorMatrix,
  J: ArrayLike<number>,
  out = new Float64Array(vf.n),
): Float64Array {
  for (let i = 0; i < vf.n; i++) {
    let h = 0;
    for (let k = vf.rowPtr[i] as number; k < (vf.rowPtr[i + 1] as number); k++)
      h += (vf.val[k] as number) * (J[vf.col[k] as number] as number);
    out[i] = h;
  }
  return out;
}

/**
 * Radiosität J = εσT⁴ + (1 − ε) F J per Jacobi (Start: `J0` oder σT⁴) bis max|ΔJ| ≤ tol·max σT⁴ bzw.
 * `maxIterations`. Randstücke „Umgebung“: ε = 1, T = T_sur; „reflektierend“: ε = 0.
 */
export function solveRadiosity(
  vf: ViewFactorMatrix,
  eps: ArrayLike<number>,
  T: ArrayLike<number>,
  opts: { tol?: number; maxIterations?: number; J0?: ArrayLike<number> } = {},
): Float64Array {
  const n = vf.n;
  const Eb = Float64Array.from({ length: n }, (_, i) => SIGMA * (T[i] as number) ** 4);
  let J = opts.J0 ? Float64Array.from(opts.J0) : Float64Array.from(Eb);
  let next = new Float64Array(n);
  const H = new Float64Array(n);
  const tol = opts.tol ?? 1e-10;
  const maxIt = opts.maxIterations ?? 5000;
  let scale = 0;
  for (const e of Eb) scale = Math.max(scale, e);
  for (let it = 0; it < maxIt; it++) {
    irradiation(vf, J, H);
    let change = 0;
    for (let i = 0; i < n; i++) {
      const e = eps[i] as number;
      const v = e * (Eb[i] as number) + (1 - e) * (H[i] as number);
      change = Math.max(change, Math.abs(v - (J[i] as number)));
      next[i] = v;
    }
    [J, next] = [next, J];
    if (change <= tol * scale) break;
  }
  return J;
}

/** Einstrahlung H und Nettoabgabe q = J − H (W/m², konservativ für jedes J). */
export function radiosityFlux(
  vf: ViewFactorMatrix,
  J: ArrayLike<number>,
): { H: Float64Array; q: Float64Array } {
  const H = irradiation(vf, J);
  const q = Float64Array.from({ length: vf.n }, (_, i) => (J[i] as number) - (H[i] as number));
  return { H, q };
}
