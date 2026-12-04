// Material zuweisen als Kommando (Editor Task_08, Kommando-API Task_18). Kein DOM.
import type { Command } from "../scene/commands";
import type { Material, SceneDocument, TextureId } from "../scene/types";
import { type LibraryLocale, type LibraryMaterial, toSceneMaterial } from "./library";

export type MaterialTarget = { kind: "shape"; id: string } | { kind: "background" };

const same = (a: Material, b: Material) =>
  a.k === b.k && a.rho === b.rho && a.cp === b.cp && a.phase === b.phase;

/** Vorhandenes Szenenmaterial `key` einem Teil bzw. dem Hintergrund zuweisen. */
export function assignMaterialKey(target: MaterialTarget, key: string): Command {
  return target.kind === "shape"
    ? { type: "updateShape", id: target.id, changes: { material: key } }
    : { type: "updateScene", changes: { background: { material: key } } };
}

/**
 * Bibliotheksmaterial einem Teil bzw. dem Hintergrund zuweisen. Fehlt es in der Szene, wird es unter seiner
 * Bibliotheks-ID angelegt; liegt unter der ID ein abweichendes Material, unter einem freien Schlüssel `id-2`…
 */
export function assignLibraryMaterial(
  doc: SceneDocument,
  target: MaterialTarget,
  m: LibraryMaterial,
  locale: LibraryLocale,
): Command {
  const mat = toSceneMaterial(m, locale);
  let key = m.id;
  for (let i = 2; Object.hasOwn(doc.materials, key); i++) {
    if (same(doc.materials[key] as Material, mat)) return assignMaterialKey(target, key);
    key = `${m.id}-${i}`;
  }
  return {
    type: "batch",
    commands: [{ type: "setMaterial", id: key, material: mat }, assignMaterialKey(target, key)],
  };
}

/**
 * Darstellung eines Szenenmaterials ändern (Task_25): ein gewöhnliches `setMaterial` mit dem bisherigen
 * Material plus/minus `color`/`texture` (ein Undo-Schritt). `null` entfernt beide Felder (zurück zur
 * Bibliothek bzw. automatischen Farbe). Farben werden in Großbuchstaben gespeichert.
 */
export function setAppearanceCommand(
  doc: SceneDocument,
  key: string,
  appearance: { color?: string; texture?: TextureId } | null,
): Command {
  const old = doc.materials[key];
  if (!old) throw new Error(`Material „${key}“ gibt es nicht`);
  const { color: _c, texture: _t, ...rest } = old;
  const m: Material = appearance === null ? rest : { ...old };
  if (appearance?.color !== undefined) m.color = appearance.color.toUpperCase();
  if (appearance?.texture !== undefined) m.texture = appearance.texture;
  return { type: "setMaterial", id: key, material: m };
}
