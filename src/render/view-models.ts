// Rechenteil der Ansichten aus Task_33 (rein, ohne DOM/GPU): Wärmeenergiedichte, Feldlinien eines
// Vektorfelds (Wärmestromlinien), Geschwindigkeitspfeile an Stützstellen, Linealmarken und Sichtfaktorlinien.
// Gezeichnet wird in `FieldView.svelte` (SVG) und im Bildexport (Canvas 2D) aus denselben Modellen.

import { buildBuckets, type PatchGeom, RAY_OFFSET, traceRay } from "../sim/radiation/view-factors";
import { velocityAt } from "../sim/sensors/program";
import { niceUp } from "./scale";

export type Pt = [number, number];

/**
 * Wärmeenergiedichte e = ρc_p·(T − T_ref) in J/m³ je Zelle. `theta` = T − T_Löser (wie der Bildexport),
 * `shift` = T_ref − T_Löser (Bezug = Anfangstemperatur der Szene, wie die Energiebilanz).
 */
export function energyDensity(
  theta: ArrayLike<number>,
  rhoCp: ArrayLike<number>,
  shift: number,
): Float32Array {
  const out = new Float32Array(theta.length);
  for (let p = 0; p < theta.length; p++) out[p] = (rhoCp[p] as number) * ((theta[p] as number) - shift);
  return out;
}

/** Farbbereich der Energiedichte: schließt 0 ein ([−a, b], [0, b] oder [−a, 0]); Grenzen aus der 1-2-5-Reihe. */
export function energyRange(e: ArrayLike<number>): { min: number; max: number } {
  let lo = 0;
  let hi = 0;
  for (let p = 0; p < e.length; p++) {
    const x = e[p] as number;
    if (x < lo) lo = x;
    if (x > hi) hi = x;
  }
  if (lo === 0 && hi === 0) return { min: -1, max: 1 };
  return { min: lo < 0 ? -niceUp(-lo) : 0, max: hi > 0 ? niceUp(hi) : 0 };
}

export interface FieldLineOptions {
  seedsX: number;
  seedsY: number;
  /** Punkte je Linie (Mitte = Saatpunkt), Standard 64 */
  points?: number;
  /** Schrittweite in Zellen, Standard 0,6 (wie die Stromlinien, Task_15) */
  step?: number;
  /** Punkt zulässig (z. B. Fluid); Standard: im Gebiet */
  inside?: (x: number, y: number) => boolean;
}

/**
 * Feldlinien eines Vektorfelds f (Zellkoordinaten) ab einem regelmäßigen Saatraster, rückwärts und vorwärts
 * entlang der normierten Richtung (Mittelpunktregel, wie `streamlines` in flow-overlay.wgsl). Abbruch bei
 * Stillstand (|f| ≤ 10⁻³⁰), außerhalb des Gebiets oder unzulässigem Punkt. Ergebnis je Saat eine Linie in
 * Laufrichtung (Saatpunkte außerhalb fehlen).
 */
export function traceFieldLines(
  f: (x: number, y: number) => [number, number],
  nx: number,
  ny: number,
  o: FieldLineOptions,
): Pt[][] {
  const K = o.points ?? 64;
  const h = o.step ?? 0.6;
  const ok = (x: number, y: number) =>
    x >= 0 && y >= 0 && x <= nx && y <= ny && (o.inside ? o.inside(x, y) : true);
  const out: Pt[][] = [];
  const dir = (x: number, y: number): Pt | null => {
    const [a, b] = f(x, y);
    const l = Math.hypot(a, b);
    return l > 1e-30 && Number.isFinite(l) ? [a / l, b / l] : null;
  };
  for (let sj = 0; sj < o.seedsY; sj++)
    for (let si = 0; si < o.seedsX; si++) {
      const seed: Pt = [((si + 0.5) / o.seedsX) * nx, ((sj + 0.5) / o.seedsY) * ny];
      if (!ok(seed[0], seed[1])) continue;
      const half = (sgn: 1 | -1, n: number): Pt[] => {
        const pts: Pt[] = [];
        let p = seed;
        for (let k = 0; k < n; k++) {
          const a = dir(p[0], p[1]);
          if (!a) break;
          const m = dir(p[0] + 0.5 * sgn * h * a[0], p[1] + 0.5 * sgn * h * a[1]);
          if (!m) break;
          const q: Pt = [p[0] + sgn * h * m[0], p[1] + sgn * h * m[1]];
          if (!ok(q[0], q[1])) break;
          pts.push(q);
          p = q;
        }
        return pts;
      };
      const mid = Math.floor(K / 2);
      const back = half(-1, mid);
      const fwd = half(1, K - mid - 1);
      out.push([...back.reverse(), seed, ...fwd]);
    }
  return out;
}

export interface VelocityArrow {
  /** Ort in Zellkoordinaten */
  x: number;
  y: number;
  /** Geschwindigkeit, m/s */
  u: number;
  v: number;
}

/** Geschwindigkeitspfeile an ((a + ½)·s, (b + ½)·s) mit der MAC-Interpolation der Anemometer. */
export function velocityArrows(
  nx: number,
  ny: number,
  u: ArrayLike<number>,
  v: ArrayLike<number>,
  spacing: number,
): VelocityArrow[] {
  const out: VelocityArrow[] = [];
  const s = Math.max(1, spacing);
  for (let b = 0; (b + 0.5) * s < ny; b++)
    for (let a = 0; (a + 0.5) * s < nx; a++) {
      const x = (a + 0.5) * s;
      const y = (b + 0.5) * s;
      const [uu, vv] = velocityAt(nx, ny, u, v, x, y);
      out.push({ x, y, u: uu, v: vv });
    }
  return out;
}

export interface RulerTick {
  /** Lage in m */
  value: number;
  label: string;
}

/**
 * Linealmarken über [min, max] (m) bei `px` Pixeln Länge: Schritt aus der 1-2-5-Reihe mit mindestens `minPx`
 * Pixeln, Einheit nach Schritt (mm unter 1 cm, cm unter 1 m, sonst m), Beschriftung in dieser Einheit.
 */
export function rulerTicks(
  min: number,
  max: number,
  px: number,
  minPx: number,
  decimal = ".",
): { step: number; unit: "mm" | "cm" | "m"; ticks: RulerTick[] } {
  const span = Math.max(1e-12, max - min);
  const step = niceUp((minPx * span) / Math.max(1, px));
  const unit = step < 0.01 ? "mm" : step < 1 ? "cm" : "m";
  const f = unit === "mm" ? 1000 : unit === "cm" ? 100 : 1;
  const ticks: RulerTick[] = [];
  const eps = step * 1e-9;
  for (let k = Math.ceil((min - eps) / step); k * step <= max + eps; k++) {
    const value = Number((k * step).toPrecision(12));
    const label = String(Number((value * f).toPrecision(10))).replace(".", decimal);
    ticks.push({ value, label });
  }
  return { step, unit, ticks };
}

export interface ViewFactorLine {
  i: number;
  j: number;
  f: number;
  /** Mittelpunkte der Stücke, m */
  a: Pt;
  b: Pt;
}

/**
 * Sichtfaktorlinien zwischen den Mittelpunkten der Strahlungsstücke für F_ij ≥ `minF` (je Paar der größere
 * der beiden Werte), stärkste zuerst, höchstens `maxLines`.
 */
export function viewFactorLines(
  patches: readonly { x0: number; y0: number; x1: number; y1: number }[],
  vf: { n: number; rowPtr: ArrayLike<number>; col: ArrayLike<number>; val: ArrayLike<number> },
  o: { minF: number; maxLines: number },
): ViewFactorLine[] {
  const best = new Map<string, ViewFactorLine>();
  const mid = (k: number): Pt => {
    const p = patches[k] as { x0: number; y0: number; x1: number; y1: number };
    return [(p.x0 + p.x1) / 2, (p.y0 + p.y1) / 2];
  };
  for (let i = 0; i < vf.n; i++)
    for (let e = vf.rowPtr[i] as number; e < (vf.rowPtr[i + 1] as number); e++) {
      const j = vf.col[e] as number;
      const f = vf.val[e] as number;
      if (i === j || !(f >= o.minF) || f <= 0) continue;
      const a = Math.min(i, j);
      const b = Math.max(i, j);
      const key = `${a}:${b}`;
      const prev = best.get(key);
      if (!prev || f > prev.f) best.set(key, { i: a, j: b, f, a: mid(a), b: mid(b) });
    }
  return [...best.values()].sort((x, y) => y.f - x.f || x.i - y.i || x.j - y.j).slice(0, o.maxLines);
}

export interface SunRay {
  /** Eintritt ins Gebiet und Ende (erster Treffer), m */
  a: Pt;
  b: Pt;
  /** endet auf einem Körper (Schatten dahinter) statt am Gebietsrand */
  shadow: boolean;
}

/**
 * Sichtbare Sonnenstrahlen (Task_33): `count` parallele Strahlen aus Richtung (cos β, sin β), gleichmäßig quer
 * zum Bündel über das Gebiet verteilt, je bis zum ersten Treffer auf einem Strahlungsstück (Körperkontur oder
 * Gebietsrand). Strahlen, die auf einem Körper enden, markieren den Schatten; ihre Grenze ist die Schattenkante.
 * Glas wird wie ein undurchsichtiger Körper gezeichnet (nur Anzeige).
 */
export function sunRays(
  patches: readonly PatchGeom[],
  dom: { width: number; height: number },
  beta: number,
  count: number,
): SunRay[] {
  const W = dom.width;
  const H = dom.height;
  const dX = -Math.cos(beta);
  const dY = -Math.sin(beta);
  const pX = -dY;
  const pY = dX;
  const corners: Pt[] = [
    [0, 0],
    [W, 0],
    [0, H],
    [W, H],
  ];
  const proj = corners.map(([x, y]) => x * pX + y * pY);
  const lo = Math.min(...proj);
  const hi = Math.max(...proj);
  const cx = W / 2;
  const cy = H / 2;
  const c0 = cx * pX + cy * pY;
  const diag = Math.hypot(W, H);
  const bk = buildBuckets(patches, dom);
  const off = RAY_OFFSET * diag;
  const out: SunRay[] = [];
  for (let k = 0; k < count; k++) {
    const s = lo + ((k + 0.5) / count) * (hi - lo) - c0;
    // Gerade o + t·d durch den Querversatz s; Eintritt ins Rechteck (Slab-Verfahren)
    const ox = cx + s * pX - diag * dX;
    const oy = cy + s * pY - diag * dY;
    let t0 = Number.NEGATIVE_INFINITY;
    let t1 = Number.POSITIVE_INFINITY;
    for (const [o, d, m] of [
      [ox, dX, W],
      [oy, dY, H],
    ] as const) {
      if (d === 0) {
        if (o < 0 || o > m) t0 = Number.POSITIVE_INFINITY;
        continue;
      }
      const a = (0 - o) / d;
      const b = (m - o) / d;
      t0 = Math.max(t0, Math.min(a, b));
      t1 = Math.min(t1, Math.max(a, b));
    }
    if (!(t1 > t0)) continue;
    const ax = ox + t0 * dX;
    const ay = oy + t0 * dY;
    const sx = ax + off * dX;
    const sy = ay + off * dY;
    const hit = traceRay(patches, bk, dom, -1, sx, sy, dX, dY);
    let bx = ox + t1 * dX;
    let by = oy + t1 * dY;
    let shadow = false;
    if (hit >= 0) {
      const p = patches[hit] as PatchGeom;
      const ex = p.x1 - p.x0;
      const ey = p.y1 - p.y0;
      const den = dX * ey - dY * ex;
      if (den !== 0) {
        const t = ((p.x0 - sx) * ey - (p.y0 - sy) * ex) / den;
        bx = sx + t * dX;
        by = sy + t * dY;
      }
      shadow = p.side === null;
    }
    out.push({ a: [ax, ay], b: [bx, by], shadow });
  }
  return out;
}
