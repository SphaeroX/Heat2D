// Analytische Abdeckung eines Rechtecks bzw. einer Strecke durch eine Halbebene (Aufarbeitung Task_06,
// Abschnitt 2). Identische Formeln in raster.wgsl.

/**
 * Anteil eines achsparallelen Rechtecks (Mittelpunkt im Ursprung), der in der Halbebene n·p ≤ s liegt.
 * `a = |n_x|·h_x`, `b = |n_y|·h_y` (n Einheitsnormale, h_x × h_y Rechteck). Exakt.
 */
export function halfPlaneCoverage(s: number, a: number, b: number): number {
  const A = Math.max(a, b);
  const B = Math.min(a, b);
  const h = 0.5 * (A + B);
  if (s >= h) return 1;
  if (s <= -h) return 0;
  const e = 0.5 * (A - B);
  if (B <= 1e-12 * A || Math.abs(s) <= e) return 0.5 + s / A;
  const t = h - Math.abs(s);
  const r = (t * t) / (2 * A * B);
  return s > 0 ? 1 - r : r;
}

/**
 * Anteil einer Strecke (Mittelpunkt im Ursprung), der in der Halbebene n·p ≤ s liegt.
 * `a = |n·e|·ℓ` (e Richtung, ℓ Länge). Liegt die Strecke parallel zur Kante (a = 0): ganz oder gar nicht.
 */
export function segmentCoverage(s: number, a: number): number {
  if (a <= 0) return s >= 0 ? 1 : 0;
  return Math.min(1, Math.max(0, 0.5 + s / a));
}
