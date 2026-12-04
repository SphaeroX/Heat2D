// Behälter im Editor (Task_31): „Als Behälter“ mit Standardwand und Wasserfüllung, Grenzen der Wanddicke
// wie die Formatprüfung (core/scene/validate.ts), Änderungen als ein Kommando. Kein DOM.
import { type LibraryLocale, libraryMaterial, toSceneMaterial } from "../../core/materials/library";
import type { Command } from "../../core/scene/commands";
import { hasCavity, wallSides } from "../../core/scene/container";
import { localBox } from "../../core/scene/geometry";
import type { Container, SceneDocument, Shape } from "../../core/scene/types";

/** Standardwand: 10 % der kleinsten lokalen Abmessung, höchstens 5 mm, auf 0,1 mm gerundet. */
export function defaultWallThickness(shape: Shape): number {
  const b = localBox(shape.geometry);
  const t = Math.min(0.005, 0.1 * Math.min(b.x1 - b.x0, b.y1 - b.y0));
  return Math.max(1e-4, Math.round(t * 1e4) / 1e4);
}

/**
 * Obergrenze einer gleichmäßigen Wanddicke (ausschließlich): Rechteck halbe Breite bzw. Höhe (offen: ganze
 * Höhe), Ellipse b²/a (Krümmungsradius am Scheitel), sonst die halbe kleinste Abmessung (Hohlraum prüft
 * `containerChange` zusätzlich).
 */
export function maxWallThickness(shape: Shape, open: boolean): number {
  const g = shape.geometry;
  if (g.kind === "rect") return Math.min(g.width / 2, open ? g.height : g.height / 2);
  if (g.kind === "ellipse") {
    const a = Math.max(g.width, g.height) / 2;
    const b = Math.min(g.width, g.height) / 2;
    return (b * b) / a;
  }
  const box = localBox(g);
  return Math.min(box.x1 - box.x0, box.y1 - box.y0) / 2;
}

function fits(shape: Shape, c: Container): boolean {
  const s = wallSides(c);
  if (!(s.left > 0 && s.right > 0 && s.bottom > 0 && s.top > 0)) return false;
  const g = shape.geometry;
  if (g.kind === "rect") return s.left + s.right < g.width && s.bottom + (c.open ? 0 : s.top) < g.height;
  if (typeof c.wallThickness !== "number" || c.open) return false;
  if (c.wallThickness >= maxWallThickness(shape, false)) return false;
  return g.kind === "ellipse" || hasCavity({ ...shape, container: c });
}

/** Behälterteile ändern (`fill: undefined` entfernt die Füllung); null, wenn das Ergebnis ungültig wäre. */
export function containerChange(shape: Shape, patch: Partial<Container>): Command | null {
  const base = shape.container ?? { wallThickness: defaultWallThickness(shape) };
  const c: Container = { ...base, ...patch };
  for (const k of Object.keys(c) as (keyof Container)[]) if (c[k] === undefined) delete c[k];
  if (!c.open) delete c.open;
  if (c.open) delete c.emptyMaterial;
  if (!fits(shape, c)) return null;
  return { type: "updateShape", id: shape.id, changes: { container: c } };
}

/** „Als Behälter“: Standardwand, Füllung Wasser (fehlt es in der Szene, aus der Bibliothek, ein Schritt). */
export function makeContainerCommand(doc: SceneDocument, shape: Shape, locale: LibraryLocale): Command {
  const cmds: Command[] = [];
  const lib = libraryMaterial("water");
  if (!doc.materials.water && lib)
    cmds.push({ type: "setMaterial", id: "water", material: toSceneMaterial(lib, locale) });
  const c: Container = { wallThickness: defaultWallThickness(shape), fill: { material: "water" } };
  if (!fits(shape, c)) c.wallThickness = Math.round(maxWallThickness(shape, false) * 0.5 * 1e5) / 1e5;
  cmds.push({ type: "updateShape", id: shape.id, changes: { container: c } });
  return cmds.length === 1 ? (cmds[0] as Command) : { type: "batch", commands: cmds };
}
