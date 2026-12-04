import type { Gravity, SceneDocument } from "./types";

/**
 * Schwerkraft (Task_32, Aufarbeitung docs/research/Task_32-schwerkraft.md): Standardwert, Voreinstellungen,
 * Richtung und Länge des Gebiets in Schwerkraftrichtung (für Ra und Regime).
 */

/** Normfallbeschleunigung (CGPM 1901), m/s² */
export const STANDARD_GRAVITY = 9.80665;

/** Fehlt `scene.gravity`, gilt Erde nach −y. */
export const DEFAULT_GRAVITY: Gravity = { kind: "uniform", magnitude: STANDARD_GRAVITY, angle: 0 };

/** Voreinstellungen (NASA Planetary Fact Sheets; Erde Normwert). */
export const GRAVITY_PRESETS: readonly { id: "earth" | "moon" | "mars" | "zero"; magnitude: number }[] = [
  { id: "earth", magnitude: STANDARD_GRAVITY },
  { id: "moon", magnitude: 1.62 },
  { id: "mars", magnitude: 3.71 },
  { id: "zero", magnitude: 0 },
];

export function sceneGravity(doc: Pick<SceneDocument, "gravity">): Gravity {
  return doc.gravity ?? DEFAULT_GRAVITY;
}

/** Ist das der Standard (Erde-Richtung −y, beliebiger Betrag)? Dann bleibt der alte, bitgleiche Rechenweg. */
export function isDefaultDirection(g: Gravity): boolean {
  return g.kind === "uniform" && g.angle === 0;
}

/** Einheitsrichtung einer gleichförmigen Schwerkraft: (sin θ, −cos θ); θ = 0 exakt (0, −1). */
export function gravityDirection(g: Extract<Gravity, { kind: "uniform" }>): { x: number; y: number } {
  if (g.angle === 0) return { x: 0, y: -1 };
  return { x: Math.sin(g.angle), y: -Math.cos(g.angle) };
}

/** Ausdehnung des Gebiets in Schwerkraftrichtung (Ra): |sin θ|·B + |cos θ|·H; radial min(B, H)/2. */
export function gravityLength(g: Gravity, domain: { width: number; height: number }): number {
  if (g.kind === "radial") return Math.min(domain.width, domain.height) / 2;
  if (g.angle === 0) return domain.height;
  return Math.abs(Math.sin(g.angle)) * domain.width + Math.abs(Math.cos(g.angle)) * domain.height;
}
