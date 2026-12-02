// Orakel und Auswertung der ISO-10211-Referenzfälle 1 und 2 (Sollwerte, analytische Lösung Fall 1,
// Punktauswertung). Quellen und Festlegungen: docs/research/Task_11-mehrgitter-stationaer.md, Abschnitt 6.
// Ohne Import aus src/ (Orakel unabhängig von der Implementierung).

/** Normtoleranz Temperatur, K, und Wärmestrom, W/m. */
export const ISO_TOL_T = 0.1;
export const ISO_TOL_Q = 0.1;

/** Fall 1: Sollwerte °C, Zeilen y = 7 … 1 m, Spalten x = 1 … 4 m (Mecway/QuickField, ISO 10211:2017). */
export const CASE1_REF: readonly (readonly number[])[] = [
  [9.7, 13.4, 14.7, 15.1],
  [5.3, 8.6, 10.3, 10.8],
  [3.2, 5.6, 7.0, 7.5],
  [2.0, 3.6, 4.7, 5.0],
  [1.3, 2.3, 3.0, 3.2],
  [0.7, 1.4, 1.8, 1.9],
  [0.3, 0.6, 0.8, 0.9],
];

/**
 * Analytische Lösung Fall 1 (°C): volle Stütze 8 m × 8 m, oben 20 °C, sonst 0 °C,
 * T = (80/π) Σ_{n ungerade} sin(nπx/8) sinh(nπy/8) / (n sinh(nπ)).
 */
export function case1Analytic(x: number, y: number): number {
  let s = 0;
  for (let n = 1; n < 400; n += 2) {
    // sinh(a)/sinh(b) für große Argumente stabil als exp(a − b)·(1 − e^{−2a})/(1 − e^{−2b})
    const a = (n * Math.PI * y) / 8;
    const b = n * Math.PI;
    const ratio = Math.exp(a - b) * ((1 - Math.exp(-2 * a)) / (1 - Math.exp(-2 * b)));
    s += (Math.sin((n * Math.PI * x) / 8) * ratio) / n;
  }
  return (80 / Math.PI) * s;
}

export interface Case2Point {
  name: string;
  x: number;
  y: number;
  ref: number;
  /** Lage: Oberfläche oben/unten (Robin) oder Ecke/Grenze im Inneren */
  kind: "top" | "bottom" | "vertex";
}

/** Fall 2: Punkte A–I (m) und Sollwerte °C. */
export const CASE2_POINTS: readonly Case2Point[] = [
  { name: "A", x: 0, y: 0.0475, ref: 7.1, kind: "top" },
  { name: "B", x: 0.5, y: 0.0475, ref: 0.8, kind: "top" },
  { name: "C", x: 0, y: 0.0415, ref: 7.9, kind: "vertex" },
  { name: "D", x: 0.015, y: 0.0415, ref: 6.3, kind: "vertex" },
  { name: "E", x: 0.5, y: 0.0415, ref: 0.8, kind: "vertex" },
  { name: "F", x: 0, y: 0.0365, ref: 16.4, kind: "vertex" },
  { name: "G", x: 0.015, y: 0.0365, ref: 16.3, kind: "vertex" },
  { name: "H", x: 0, y: 0, ref: 16.8, kind: "bottom" },
  { name: "I", x: 0.5, y: 0, ref: 18.3, kind: "bottom" },
];
/** Fall 2: Wärmestrom durch das halbe Modell, W/m. */
export const CASE2_Q = 9.5;
/** Fall 2: Ränder (h in W/(m²·K), Umgebung in °C). */
export const CASE2_TOP = { h: 1 / 0.06, tInf: 0 };
export const CASE2_BOTTOM = { h: 1 / 0.11, tInf: 20 };

export interface CellField {
  nx: number;
  ny: number;
  dx: number;
  dy: number;
  /** Temperatur je Zelle (beliebige Einheit, z. B. °C), Index j·nx + i */
  T: ArrayLike<number>;
  /** Leitfähigkeit je Zelle, W/(m·K) */
  k: ArrayLike<number>;
}

/**
 * Wert an einer Zellecke (x, y): k-gewichtetes Mittel der bis zu vier anliegenden Zellen
 * (Flussstetigkeit, exakt für ebene Schichtgrenzen); Zellen jenseits eines senkrechten Randes werden
 * gespiegelt (adiabater Rand), jenseits eines waagerechten Randes weggelassen.
 */
export function vertexValue(f: CellField, x: number, y: number): number {
  const I = Math.round(x / f.dx);
  const J = Math.round(y / f.dy);
  let s = 0;
  let w = 0;
  for (const [di, dj] of [
    [-1, -1],
    [0, -1],
    [-1, 0],
    [0, 0],
  ] as const) {
    const i = Math.min(f.nx - 1, Math.max(0, I + di));
    const j = J + dj;
    if (j < 0 || j >= f.ny) continue;
    const p = j * f.nx + i;
    const k = f.k[p] as number;
    s += k * (f.T[p] as number);
    w += k;
  }
  return s / w;
}

/** Oberflächentemperatur an einem Robin-Rand oben/unten bei x (Randtripel, Task_04 2.3). */
export function surfaceValue(f: CellField, x: number, top: boolean, h: number, tInf: number): number {
  const i = Math.min(f.nx - 1, Math.round(x / f.dx));
  const j = top ? f.ny - 1 : 0;
  const p = j * f.nx + i;
  const rHalf = f.dy / (2 * (f.k[p] as number));
  return tInf + ((f.T[p] as number) - tInf) * (1 / h / (rHalf + 1 / h));
}

/** Wärmestrom durch die Unterseite (Robin), W/m: Σ ℓ (T∞ − T_P) / (Δ/(2k) + 1/h). */
export function bottomHeatFlow(f: CellField, h: number, tInf: number): number {
  let q = 0;
  for (let i = 0; i < f.nx; i++) {
    const k = f.k[i] as number;
    q += (f.dx * (tInf - (f.T[i] as number))) / (f.dy / (2 * k) + 1 / h);
  }
  return q;
}

/** Fall-2-Punkte auswerten (°C). */
export function evaluateCase2(f: CellField): Record<string, number> {
  const out: Record<string, number> = {};
  for (const pt of CASE2_POINTS) {
    out[pt.name] =
      pt.kind === "vertex"
        ? vertexValue(f, pt.x, pt.y)
        : pt.kind === "top"
          ? surfaceValue(f, pt.x, true, CASE2_TOP.h, CASE2_TOP.tInf)
          : surfaceValue(f, pt.x, false, CASE2_BOTTOM.h, CASE2_BOTTOM.tInf);
  }
  return out;
}

/** Fall-1-Punkte (°C) als Zeilen y = 7 … 1, Spalten x = 1 … 4. */
export function evaluateCase1(f: CellField): number[][] {
  const rows: number[][] = [];
  for (let y = 7; y >= 1; y--) {
    const row: number[] = [];
    for (let x = 1; x <= 4; x++) row.push(vertexValue(f, x, y));
    rows.push(row);
  }
  return rows;
}
