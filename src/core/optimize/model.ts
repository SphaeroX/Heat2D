// Optimierer (Task_55): quadratisches Ersatzmodell aus gerechneten Punkten (Ridge-Ausgleich, Gauß mit
// Spaltenpivot). Aufarbeitung, Abschnitt 5 („fit“).

/** Art des Modells: 0 linear, 1 diagonal quadratisch, 2 voll quadratisch */
export type ModelKind = 0 | 1 | 2;

/** Basis [1, u_1…u_n] (+ [u_i²]) (+ [u_i·u_j, i < j]) */
export function basis(u: readonly number[], kind: ModelKind): number[] {
  const n = u.length;
  const b = [1, ...u];
  if (kind >= 1) for (let i = 0; i < n; i++) b.push((u[i] as number) ** 2);
  if (kind >= 2)
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) b.push((u[i] as number) * (u[j] as number));
  return b;
}

/** Zahl der Glieder je Art bei n Größen */
export function termCount(n: number, kind: ModelKind): number {
  return 1 + n + (kind >= 1 ? n : 0) + (kind >= 2 ? (n * (n - 1)) / 2 : 0);
}

/**
 * löst (AᵀA + λ·max diag(AᵀA)·I) θ = Aᵀy; null, wenn singulär. A: m × p (Zeilen = Punkte).
 */
export function ridge(A: readonly number[][], y: readonly number[], lambda = 1e-9): number[] | null {
  const p = (A[0] as number[]).length;
  const M = Array.from({ length: p }, () => new Array<number>(p + 1).fill(0));
  A.forEach((a, r) => {
    for (let i = 0; i < p; i++) {
      const ai = a[i] as number;
      if (ai === 0) continue;
      const row = M[i] as number[];
      for (let j = i; j < p; j++) row[j] = (row[j] as number) + ai * (a[j] as number);
      row[p] = (row[p] as number) + ai * (y[r] as number);
    }
  });
  let dmax = 0;
  for (let i = 0; i < p; i++) dmax = Math.max(dmax, (M[i] as number[])[i] as number);
  for (let i = 0; i < p; i++) {
    const row = M[i] as number[];
    row[i] = (row[i] as number) + lambda * dmax;
    for (let j = 0; j < i; j++) row[j] = (M[j] as number[])[i] as number;
  }
  for (let c = 0; c < p; c++) {
    let piv = c;
    for (let r = c + 1; r < p; r++)
      if (Math.abs((M[r] as number[])[c] as number) > Math.abs((M[piv] as number[])[c] as number)) piv = r;
    if (Math.abs((M[piv] as number[])[c] as number) < 1e-300) return null;
    [M[c], M[piv]] = [M[piv] as number[], M[c] as number[]];
    const mc = M[c] as number[];
    for (let r = c + 1; r < p; r++) {
      const mr = M[r] as number[];
      const f = (mr[c] as number) / (mc[c] as number);
      if (f === 0) continue;
      for (let j = c; j <= p; j++) mr[j] = (mr[j] as number) - f * (mc[j] as number);
    }
  }
  const th = new Array<number>(p).fill(0);
  for (let i = p - 1; i >= 0; i--) {
    const mi = M[i] as number[];
    let s = mi[p] as number;
    for (let j = i + 1; j < p; j++) s -= (mi[j] as number) * (th[j] as number);
    th[i] = s / (mi[i] as number);
  }
  return th.every(Number.isFinite) ? th : null;
}

export const dot = (a: readonly number[], b: readonly number[]): number => {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += (a[i] as number) * (b[i] as number);
  return s;
};
