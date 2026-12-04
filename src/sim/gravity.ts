// Schwerkraft der Szene → Parameter des gekoppelten Lösers (Task_32). Rein, ohne DOM/GPU.
// Aufarbeitung: docs/research/Task_32-schwerkraft.md.

import { gravityDirection, isDefaultDirection, sceneGravity } from "../core/scene/gravity";
import type { SceneDocument } from "../core/scene/types";
import type { BuoyancyGravity } from "./ref/convection";

/**
 * Betrag |g| (m/s²) und Richtung für den Löser: `gravity` fehlt bei der Standardrichtung (−y), damit der
 * bisherige, bitgleiche v-Pfad rechnet; sonst Einheitsvektor von g bzw. Zentrum der Zentralkraft (m).
 */
export function buoyancyOf(doc: Pick<SceneDocument, "gravity">): {
  g: number;
  gravity: BuoyancyGravity | undefined;
} {
  const s = sceneGravity(doc);
  if (isDefaultDirection(s)) return { g: s.magnitude, gravity: undefined };
  if (s.kind === "radial") return { g: s.magnitude, gravity: { kind: "radial", x: s.x, y: s.y } };
  return { g: s.magnitude, gravity: { kind: "uniform", ...gravityDirection(s) } };
}
