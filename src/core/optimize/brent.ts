// Optimierer (Task_55): eine stetige Stellgröße – Vorabtastung mit 5 Punkten + Brent (`localmin`: Goldener
// Schnitt mit Parabelschritten) auf dem ganzzahligen Raster, Mindestabstand ein Rasterschritt. Pseudocode und
// Messungen: docs/research/Task_55-optimierer.md, Abschnitt 4.
import { better, type Sub } from "./evaluator";
import type { Evaluation } from "./types";

const C = 0.381966011250105;

/** Läuft bis zur Abnahme auf dem Raster; Budget und Abbruch beenden über `Stop`. */
export async function brent(sub: Sub, start: number): Promise<void> {
  const N = sub.N[0] as number;
  const E = (k: number, phase: "scan" | "brent" | "accept") => sub.E([k], phase);
  const ks = new Set<number>();
  for (let j = 0; j <= 4; j++) ks.add(Math.round((j * N) / 4));
  ks.add(Math.min(N, Math.max(0, Math.round(start))));
  const K = [...ks].sort((a, b) => a - b);
  const pts: Evaluation[] = [];
  for (const k of K) pts.push(await E(k, "scan"));
  let bi = 0;
  for (let i = 1; i < pts.length; i++) if (better(pts[i] as Evaluation, pts[bi] as Evaluation)) bi = i;
  let X = pts[bi] as Evaluation;
  const left = bi > 0 ? (pts[bi - 1] as Evaluation) : null;
  const right = bi < pts.length - 1 ? (pts[bi + 1] as Evaluation) : null;
  let a = left ? (sub.local(left)[0] as number) : (sub.local(X)[0] as number);
  let b = right ? (sub.local(right)[0] as number) : (sub.local(X)[0] as number);
  let W: Evaluation;
  let V: Evaluation;
  if (left && right) {
    W = better(right, left) ? right : left;
    V = W === left ? right : left;
  } else {
    W = left ?? right ?? X;
    V = W;
  }
  const kOf = (p: Evaluation) => sub.local(p)[0] as number;
  let d = 0;
  let e = 0;
  const tol1 = 1;
  const tol2 = 2;
  for (let it = 0; it < 200; it++) {
    const x = kOf(X);
    const w = kOf(W);
    const v = kOf(V);
    const xm = (a + b) / 2;
    if (Math.abs(x - xm) <= tol2 - (b - a) / 2) break;
    let golden = true;
    if (Math.abs(e) > tol1 && X.feasible && W.feasible && V.feasible && x !== w && x !== v && w !== v) {
      const fX = X.f as number;
      const r = (x - w) * (fX - (V.f as number));
      let q = (x - v) * (fX - (W.f as number));
      let p = (x - v) * q - (x - w) * r;
      q = 2 * (q - r);
      if (q > 0) p = -p;
      q = Math.abs(q);
      const eAlt = e;
      e = d;
      if (!(Math.abs(p) >= Math.abs((q * eAlt) / 2) || p <= q * (a - x) || p >= q * (b - x))) {
        d = p / q;
        const u = x + d;
        if (u - a < tol2 || b - u < tol2) d = xm >= x ? tol1 : -tol1;
        golden = false;
      }
    }
    if (golden) {
      e = x >= xm ? a - x : b - x;
      d = C * e;
    }
    const u = Math.min(N, Math.max(0, Math.round(Math.abs(d) >= tol1 ? x + d : x + (d >= 0 ? tol1 : -tol1))));
    if (u === x) break;
    const U = await E(u, "brent");
    if (!better(X, U)) {
      if (u >= x) a = x;
      else b = x;
      V = W;
      W = X;
      X = U;
    } else {
      if (u < x) a = u;
      else b = u;
      if (!better(W, U) || w === x) {
        V = W;
        W = U;
      } else if (!better(V, U) || v === x || v === w) V = U;
    }
  }
  // Abnahme: Nachbarn des besten Punkts für die Diagnose (Abschnitt 8.3)
  const xb = kOf(X);
  for (const y of [xb - 1, xb + 1]) if (y >= 0 && y <= N && !sub.has([y])) await E(y, "accept");
}
