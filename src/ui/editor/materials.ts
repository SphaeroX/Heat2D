// Materialien im Editor (Task_08): Bibliotheksmaterial zuweisen, eigene Materialien anlegen, bearbeiten und
// löschen – jeweils als ein Kommando (ein Schritt der Historie). Kein DOM.
import { uniqueMaterialKey } from "../../core/materials/library";
import type { Command } from "../../core/scene/commands";
import type { Material, SceneDocument } from "../../core/scene/types";

export { assignLibraryMaterial, assignMaterialKey, type MaterialTarget } from "../../core/materials/assign";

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
