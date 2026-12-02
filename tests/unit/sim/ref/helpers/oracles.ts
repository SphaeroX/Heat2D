// Unabhängige analytische Hilfen für die Orakel-Tests des Referenzlösers
// (docs/research/Task_04-referenzloeser-waermeleitung.md, Abschnitt 7). Kein Import aus src/.

/** Fehlerfunktion erf(x), relativ ~1e-15: Taylorreihe für |x| < 3, sonst 1 − erfc per Kettenbruch. */
export function erf(x: number): number {
  if (x < 0) return -erf(-x);
  if (x >= 3) return 1 - erfc(x);
  // erf(x) = 2/√π Σ (−1)^n x^(2n+1) / (n! (2n+1))
  let term = x;
  let sum = x;
  const x2 = x * x;
  for (let n = 1; n < 200; n++) {
    term *= -x2 / n;
    const add = term / (2 * n + 1);
    sum += add;
    if (Math.abs(add) < 1e-17 * Math.abs(sum)) break;
  }
  return (2 / Math.sqrt(Math.PI)) * sum;
}

/** Komplementäre Fehlerfunktion; für x ≥ 3 per Kettenbruch (rückwärts ausgewertet), sonst 1 − erf. */
export function erfc(x: number): number {
  if (x < 3) return 1 - erf(x);
  // erfc(x) = exp(−x²)/√π · 1/(x + (1/2)/(x + 1/(x + (3/2)/(x + 2/(x + …)))))
  let f = x;
  for (let n = 120; n >= 1; n--) f = x + n / 2 / f;
  return Math.exp(-x * x) / Math.sqrt(Math.PI) / f;
}

/** Beobachtete Konvergenzordnung aus zwei Fehlern bei Gitterverhältnis 2. */
export function order(errCoarse: number, errFine: number): number {
  return Math.log2(errCoarse / errFine);
}

/** Deterministischer Pseudozufall (mulberry32), damit Tests reproduzierbar sind. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
