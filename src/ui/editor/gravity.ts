// Editor-Helfer für die Schwerkraft (Task_32): Voreinstellungen, Art- und Betragswechsel, Pfeil der Feldanzeige.
// Rein, ohne DOM.

import { GRAVITY_PRESETS, gravityDirection } from "../../core/scene/gravity";
import type { Gravity } from "../../core/scene/types";

export type GravityPresetId = (typeof GRAVITY_PRESETS)[number]["id"] | "custom";

/** Voreinstellung, deren Betrag genau passt, sonst „custom“. */
export function gravityPresetOf(g: Gravity): GravityPresetId {
  return GRAVITY_PRESETS.find((p) => p.magnitude === g.magnitude)?.id ?? "custom";
}

export function gravityWithMagnitude(g: Gravity, magnitude: number): Gravity {
  return { ...g, magnitude };
}

/** Betrag der Voreinstellung, Richtung bzw. Zentrum bleiben. */
export function gravityWithPreset(g: Gravity, id: Exclude<GravityPresetId, "custom">): Gravity {
  const p = GRAVITY_PRESETS.find((x) => x.id === id);
  return p ? gravityWithMagnitude(g, p.magnitude) : g;
}

/** Art wechseln: radial mit Zentrum in der Gebietsmitte, gleichförmig mit 0° (−y); Betrag bleibt. */
export function gravityWithKind(
  g: Gravity,
  kind: Gravity["kind"],
  domain: { width: number; height: number },
): Gravity {
  if (g.kind === kind) return g;
  return kind === "radial"
    ? { kind: "radial", magnitude: g.magnitude, x: domain.width / 2, y: domain.height / 2 }
    : { kind: "uniform", magnitude: g.magnitude, angle: 0 };
}

/** Pfeil der Feldanzeige: gleichförmig ab Gebietsmitte in Richtung g (Einheitsvektor), radial am Zentrum. */
export type GravityArrow =
  | { kind: "uniform"; x: number; y: number; dx: number; dy: number }
  | { kind: "radial"; x: number; y: number };

export function gravityArrow(g: Gravity, domain: { width: number; height: number }): GravityArrow | null {
  if (!(g.magnitude > 0)) return null;
  if (g.kind === "radial") return { kind: "radial", x: g.x, y: g.y };
  const d = gravityDirection(g);
  return { kind: "uniform", x: domain.width / 2, y: domain.height / 2, dx: d.x, dy: d.y };
}
