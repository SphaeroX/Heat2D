// Optimierer (Task_55): 2–6 stetige Stellgrößen – Mustersuche (Koordinatenabfrage) auf dem ganzzahligen Raster
// mit quadratischem Ersatzmodell im Suchschritt, Ersatzmodelle auch für die Nebenbedingungen. Pseudocode und
// Parameter: docs/research/Task_55-optimierer.md, Abschnitt 5.
import { better, type Comparable, type Sub } from "./evaluator";
import { basis, dot, type ModelKind, ridge } from "./model";
import type { Evaluation, Phase } from "./types";

/** Radien in Einheiten von Δ: Modellpunkte (alle bis 2, aufgefüllt bis 8), Suchbox ± 4Δ */
const NEAR = 2;
const FAR = 8;
const BOX = 4;
/** größte vollständig durchmusterte Suchbox (Rasterpunkte) */
const EXHAUSTIVE_MAX = 20_000;

interface Model {
  kind: ModelKind;
  tf: number[];
  /** je Nebenbedingung: Koeffizienten oder null (ohne Modell, Beitrag 0) */
  tg: (number[] | null)[];
}

const same = (a: readonly number[], b: readonly number[]) => a.every((v, i) => v === b[i]);

/**
 * Ein Lauf ab `start` bis zur Abnahme auf dem Raster („resolution“) bzw. bis „flat“ (tolF); Budget und Abbruch
 * enden über `Stop`. Liefert den Endpunkt.
 */
export async function patternSearch(
  sub: Sub,
  start: readonly number[],
  opts: { startPhase: Phase; tolF?: number | undefined; constraints: number },
): Promise<{ end: Evaluation; reason: "resolution" | "flat" }> {
  const { n, N } = sub;
  const D0 = N.map((Ni) => Math.max(1, Math.round(Ni / 4)));
  let D = [...D0];
  let baseK = start.map((v, i) => Math.min(N[i] as number, Math.max(0, Math.round(v))));
  let base = await sub.E(baseK, opts.startPhase);
  const p = ((n + 1) * (n + 2)) / 2;

  const uOf = (k: readonly number[]) => k.map((ki, i) => (ki - (baseK[i] as number)) / (D[i] as number));

  const fitModel = (): Model | null => {
    const pts: { e: Evaluation; k: number[]; d: number; o: number }[] = [];
    sub.points().forEach(({ e, k }, o) => {
      if (e.f === null) return;
      let d = 0;
      for (let i = 0; i < n; i++)
        d = Math.max(d, Math.abs((k[i] as number) - (baseK[i] as number)) / (D[i] as number));
      if (d <= FAR) pts.push({ e, k, d, o });
    });
    pts.sort((a, b) => a.d - b.d || a.o - b.o);
    let cut = pts.findIndex((q) => q.d > NEAR);
    if (cut < 0) cut = pts.length;
    const chosen = pts.slice(0, Math.max(cut, Math.min(2 * p, pts.length)));
    const m = chosen.length;
    if (m < n + 2) return null;
    const kind: ModelKind = m >= p + 1 ? 2 : m >= 2 * n + 1 ? 1 : 0;
    const A = chosen.map((q) => basis(uOf(q.k), kind));
    const tf = ridge(
      A,
      chosen.map((q) => q.e.f as number),
    );
    if (!tf) return null;
    const tg: (number[] | null)[] = [];
    for (let j = 0; j < opts.constraints; j++) {
      const need = !base.feasible || chosen.some((q) => (q.e.g[j] as number) > 0);
      tg.push(
        need
          ? ridge(
              A,
              chosen.map((q) => q.e.g[j] as number),
            )
          : null,
      );
    }
    return { kind, tf, tg };
  };

  const predict = (M: Model, k: readonly number[]): Comparable => {
    const b = basis(uOf(k), M.kind);
    let viol = 0;
    for (const t of M.tg) if (t) viol += Math.max(0, dot(t, b));
    return { f: dot(M.tf, b), viol, feasible: viol === 0 };
  };

  const minimize = (M: Model): number[] => {
    const lo = baseK.map((b, i) => Math.max(0, b - BOX * (D[i] as number)));
    const hi = baseK.map((b, i) => Math.min(N[i] as number, b + BOX * (D[i] as number)));
    let best = [...baseK];
    let pb = predict(M, best);
    const k = new Array<number>(n).fill(0);
    let count = 1;
    for (let i = 0; i < n; i++) count *= (hi[i] as number) - (lo[i] as number) + 1;
    const visit = () => {
      const q = predict(M, k);
      if (better(q, pb)) {
        pb = q;
        best = [...k];
      }
    };
    if (count <= EXHAUSTIVE_MAX) {
      const all = (i: number) => {
        if (i === n) return visit();
        for (let v = lo[i] as number; v <= (hi[i] as number); v++) {
          k[i] = v;
          all(i + 1);
        }
      };
      all(0);
      return best;
    }
    const grid = (i: number) => {
      if (i === n) return visit();
      const seen = new Set<number>();
      for (let j = 0; j <= 4; j++) {
        const v = Math.round((lo[i] as number) + (j * ((hi[i] as number) - (lo[i] as number))) / 4);
        if (seen.has(v)) continue;
        seen.add(v);
        k[i] = v;
        grid(i + 1);
      }
    };
    grid(0);
    let s = [...D];
    for (let pass = 0; pass < 200; pass++) {
      let moved = false;
      for (let i = 0; i < n; i++)
        for (const sg of [1, -1]) {
          const y = [...best];
          y[i] = Math.min(
            hi[i] as number,
            Math.max(lo[i] as number, (y[i] as number) + sg * (s[i] as number)),
          );
          if (y[i] === best[i]) continue;
          const q = predict(M, y);
          if (better(q, pb)) {
            pb = q;
            best = y;
            moved = true;
          }
        }
      if (!moved) {
        if (s.every((v) => v === 1)) break;
        s = s.map((v) => Math.max(1, Math.ceil(v / 2)));
      }
    }
    return best;
  };

  for (;;) {
    const M = fitModel();
    if (M) {
      const c = minimize(M);
      if (!same(c, baseK) && !sub.has(c)) {
        const F = await sub.E(c, "search");
        if (better(F, base)) {
          base = F;
          baseK = c;
          D = D.map((d, i) => Math.min(D0[i] as number, 2 * d));
          continue;
        }
      }
    }
    const cand: { y: number[]; o: number; q: Comparable | null }[] = [];
    for (let i = 0; i < n; i++)
      for (const sg of [1, -1]) {
        const y = [...baseK];
        y[i] = Math.min(N[i] as number, Math.max(0, (y[i] as number) + sg * (D[i] as number)));
        if (same(y, baseK) || cand.some((c) => same(c.y, y))) continue;
        cand.push({ y, o: cand.length, q: M ? predict(M, y) : null });
      }
    if (M)
      cand.sort((a, b) =>
        better(a.q as Comparable, b.q as Comparable)
          ? -1
          : better(b.q as Comparable, a.q as Comparable)
            ? 1
            : a.o - b.o,
      );
    let improved = false;
    const polled: Evaluation[] = [];
    for (const c of cand) {
      const F = await sub.E(c.y, "poll");
      polled.push(F);
      if (better(F, base)) {
        base = F;
        baseK = c.y;
        improved = true;
        break;
      }
    }
    if (improved) continue;
    const tolF = opts.tolF ?? 0;
    if (
      tolF > 0 &&
      base.f !== null &&
      polled.length > 0 &&
      polled.every((e) => e.f !== null && (e.f as number) - (base.f as number) < tolF)
    )
      return { end: base, reason: "flat" };
    if (D.every((d) => d === 1)) return { end: base, reason: "resolution" };
    D = D.map((d) => Math.max(1, Math.ceil(d / 2)));
  }
}
