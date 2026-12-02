// Testorakel Sichtfaktoren (Task_16), unabhängig von src/: Hottels Crossed-String-Regel für unverdeckte
// 2D-Flächen (in z unendlich lang). Quelle und Herleitung: docs/research/Task_16-flaechenstrahlung.md, 2.2.

export type P = readonly [number, number];

const dist = (a: P, b: P) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/**
 * F₁₂ für Strecke 1 (a1 → b1) und Strecke 2 (a2 → b2), die einander unverdeckt sehen. Die Endpunkte sind so
 * zu ordnen, dass a1–a2 und b1–b2 die „ungekreuzten“ Fäden sind (gleiche Seite).
 */
export function crossedStrings(a1: P, b1: P, a2: P, b2: P): number {
  const crossed = dist(a1, b2) + dist(b1, a2);
  const uncrossed = dist(a1, a2) + dist(b1, b2);
  return (crossed - uncrossed) / (2 * dist(a1, b1));
}

/** Stefan-Boltzmann-Konstante (CODATA 2018), W/(m²·K⁴). */
export const SIGMA_REF = 5.670374419e-8;
