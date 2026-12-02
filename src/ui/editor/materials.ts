// Materialien im Editor (Task_08): Bibliotheksmaterial zuweisen, eigene Materialien anlegen, bearbeiten und
// löschen – jeweils als ein Kommando (ein Schritt der Historie). Kein DOM.
import {
  type LibraryLocale,
  type LibraryMaterial,
  toSceneMaterial,
  uniqueMaterialKey,
} from "../../core/materials/library";
import type { Command } from "../../core/scene/commands";
import type { Material, SceneDocument } from "../../core/scene/types";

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

/** Eigenes Material anlegen (`key` = null → freier Schlüssel „eigen-…“) oder vorhandenes ersetzen. */
export function customMaterialCommand(doc: SceneDocument, key: string | null, material: Material): Command {
  return { type: "setMaterial", id: key ?? uniqueMaterialKey(doc.materials, material.name), material };
}

export function deleteMaterialCommand(key: string): Command {
  return { type: "setMaterial", id: key, material: null };
}

/** Anzahl der Verwendungen (Formen + Hintergrund). */
export function materialUsers(doc: SceneDocument, key: string): number {
  return doc.shapes.filter((s) => s.material === key).length + (doc.background.material === key ? 1 : 0);
}
