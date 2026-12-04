// Muster der Materialdarstellung (Task_25, rein, ohne DOM): Kachelprimitive je Textur in Kacheleinheiten
// (1 = eine Periode), Periode in Zweierstufen und die Gestaltungswerte der Darstellung. Die Muster sind selbst
// gestaltet (an Schraffur-Konventionen technischer Zeichnungen angelehnt, keine Normgrafik).
// Design: docs/design.md, Abschnitt „Materialdarstellung“; Herleitung docs/research/Task_25-….md.

import type { TextureId } from "../core/scene/types";

/**
 * Gestaltungswerte (abgenommen per Delegation, docs/design.md): Doppelstrich wie Isothermen, aber höchstens
 * halb so deckend, damit Muster nicht mit Isothermen verwechselt werden; Saum in Materialfarbe.
 */
export const MATERIAL_STYLE = {
  /** weißer Kern: Deckkraft und Breite (CSS-px) */
  coreAlpha: 0.38,
  coreWidth: 1,
  /** schwarzer Halo: Deckkraft und Breite (CSS-px) */
  haloAlpha: 0.32,
  haloWidth: 2.5,
  /** Saumbreite in CSS-px (höchstens ¼ der kleineren Körperausdehnung) */
  seamWidth: 4,
  /** Tinte des Musters in der Ansicht „Material“ (schwarz bzw. weiß je nach Flächenhelligkeit) */
  fullInkAlpha: 0.5,
  fullInkWidth: 1.25,
  /** Bildschirmperiode in CSS-px: [min, 2·min) */
  minPeriodPx: 12,
} as const;

export type PatternPrimitive =
  | { kind: "line"; pts: readonly (readonly [number, number])[] }
  | { kind: "dot"; x: number; y: number; r: number };

/** Kachelgröße in Perioden (Breite, Höhe) */
export function tileAspect(t: TextureId): readonly [number, number] {
  // Linienmuster mit 2- bis 3-fachem Linienabstand: ≥ 75 % des Körperinneren bleiben frei (Abnahme Task_25)
  if (t === "brick") return [4, 4];
  if (t === "hatch") return [3, 3];
  if (t === "fiber") return [2, 3];
  if (t === "glass" || t === "stipple") return [2, 2];
  if (t === "grain") return [1, 2];
  return [1, 1];
}

/** Sinuswelle über `w` Perioden in x (eine Schwingung), Mitte bei y0 */
const wave = (amp: number, y0 = 1, w = 1, n = 24): PatternPrimitive => ({
  kind: "line",
  pts: Array.from(
    { length: n + 1 },
    (_, i) => [(w * i) / n, y0 + amp * Math.sin((2 * Math.PI * i) / n)] as const,
  ),
});

/** Linien und Punkte einer Kachel (Koordinaten in Perioden, Ursprung links oben der Kachel). */
export function patternPrimitives(t: TextureId): readonly PatternPrimitive[] {
  switch (t) {
    case "none":
    case "plain":
      return [];
    case "brushed":
      // ein kurzer Strich je Periode (Schleifspur), ohne Kachelrand-Stöße
      return [
        {
          kind: "line",
          pts: [
            [0.25, 0.5],
            [0.7, 0.5],
          ],
        },
      ];
    case "hatch":
      return [
        {
          kind: "line",
          pts: [
            [0, 3],
            [3, 0],
          ],
        },
      ];
    case "grain":
      return [wave(0.2)];
    case "fiber":
      return [wave(0.5, 1.5, 2)];
    case "brick":
      // Läuferverband: Lagerfugen im Abstand 2, Stoßfugen im Abstand 4, je Lage um 2 versetzt
      return [
        {
          kind: "line",
          pts: [
            [0, 0],
            [4, 0],
          ],
        },
        {
          kind: "line",
          pts: [
            [0, 2],
            [4, 2],
          ],
        },
        {
          kind: "line",
          pts: [
            [0, 0],
            [0, 2],
          ],
        },
        {
          kind: "line",
          pts: [
            [2, 2],
            [2, 4],
          ],
        },
      ];
    case "glass":
      return [0, 0.22, 0.44].map(
        (d): PatternPrimitive => ({
          kind: "line",
          pts: [
            [0.6 + d, 1.1 + d],
            [0.9 + d, 0.8 + d],
          ],
        }),
      );
    case "stipple":
      return [
        { kind: "dot", x: 0.3, y: 0.4, r: 0.09 },
        { kind: "dot", x: 1.35, y: 0.25, r: 0.06 },
        { kind: "dot", x: 0.8, y: 1.05, r: 0.06 },
        { kind: "dot", x: 1.6, y: 1.2, r: 0.09 },
        { kind: "dot", x: 0.25, y: 1.65, r: 0.06 },
        { kind: "dot", x: 1.15, y: 1.75, r: 0.08 },
      ];
    case "dots":
      return [{ kind: "dot", x: 0.5, y: 0.5, r: 0.09 }];
  }
}

/**
 * Musterperiode in Weltmetern: P = P₀·2^k mit P₀ = max(Breite, Höhe)/64 und ganzzahligem k, sodass die
 * Periode auf dem Bildschirm in [12, 24) CSS-px liegt. Innerhalb einer Stufe skaliert das Muster exakt mit
 * dem Zoom; beim Stufenwechsel bleiben die Linien der gröberen Stufe am Ort.
 */
export function patternPeriod(domain: { width: number; height: number }, scale: number): number {
  const p0 = Math.max(domain.width, domain.height) / 64;
  const min = MATERIAL_STYLE.minPeriodPx;
  let k = Math.ceil(Math.log2(min / (p0 * scale)));
  // Rundung an der Stufengrenze
  if (p0 * 2 ** (k - 1) * scale >= min) k -= 1;
  if (p0 * 2 ** k * scale < min) k += 1;
  return p0 * 2 ** k;
}
