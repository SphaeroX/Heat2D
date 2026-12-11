// Testnetze für Task_53 (im Test erzeugt, keine Fremdmodelle): Kegel als regelmäßige n-Eck-Pyramide und
// „Kegel mit Bohrung“ (eingeschlossener Würfel als zweite geschlossene Fläche → Loch nach evenodd).

import { cube } from "./fixtures";

/** Kegel: Grundfläche regelmäßiges n-Eck (Umkreisradius R) in z = 0, Mitte (cx, cy), Spitze in z = H. */
export function cone(R: number, H: number, n = 256, cx = 0, cy = 0): number[] {
  const p = (i: number): [number, number, number] => {
    const a = (2 * Math.PI * (i % n)) / n;
    return [cx + R * Math.cos(a), cy + R * Math.sin(a), 0];
  };
  const apex: [number, number, number] = [cx, cy, H];
  const mid: [number, number, number] = [cx, cy, 0];
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    out.push(...p(i), ...p(i + 1), ...apex); // Mantel
    out.push(...mid, ...p(i + 1), ...p(i)); // Boden
  }
  return out;
}

/** Fläche des regelmäßigen n-Ecks mit Umkreisradius ρ (Querschnitt der n-Eck-Pyramide). */
export function ngonArea(rho: number, n = 256): number {
  return (n / 2) * rho * rho * Math.sin((2 * Math.PI) / n);
}

/** Kegel (R 10, H 20) mit quadratischer Bohrung (Halbkante 1) um (3, 2), z ∈ [4, 6]. */
export function coneWithHole(): { tri: number[]; hole: [number, number] } {
  return { tri: [...cone(10, 20, 64), ...cube(1, [3, 2, 5])], hole: [3, 2] };
}
