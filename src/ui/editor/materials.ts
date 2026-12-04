// Materialien im Editor (Task_08): Bibliotheksmaterial zuweisen, eigene Materialien anlegen, bearbeiten und
// löschen – jeweils als ein Kommando (ein Schritt der Historie). Kein DOM.
import { autoMaterialColor, materialAppearance } from "../../core/materials/appearance";
import { uniqueMaterialKey } from "../../core/materials/library";
import type { Command } from "../../core/scene/commands";
import type { Material, SceneDocument } from "../../core/scene/types";

export {
  assignLibraryMaterial,
  assignMaterialKey,
  type MaterialTarget,
  setAppearanceCommand,
} from "../../core/materials/assign";

/**
 * Eigenes Material anlegen (`key` = null → freier Schlüssel „eigen-…“) oder vorhandenes ersetzen. Neue
 * Materialien ohne Farbe bekommen eine automatische, unterscheidbare Palettenfarbe (Task_25); beim Ersetzen
 * bleiben Farbe und Textur des vorhandenen Materials erhalten, wenn das neue keine angibt.
 */
export function customMaterialCommand(doc: SceneDocument, key: string | null, material: Material): Command {
  const old = key !== null ? doc.materials[key] : undefined;
  const m: Material = { ...material };
  if (m.color === undefined && old?.color !== undefined) m.color = old.color;
  if (m.texture === undefined && old?.texture !== undefined) m.texture = old.texture;
  if (key === null && m.color === undefined)
    m.color = autoMaterialColor(
      Object.entries(doc.materials).map(([k, x]) => materialAppearance(k, x, doc.materials).color),
    );
  return { type: "setMaterial", id: key ?? uniqueMaterialKey(doc.materials, material.name), material: m };
}

export function deleteMaterialCommand(key: string): Command {
  return { type: "setMaterial", id: key, material: null };
}

/** Anzahl der Verwendungen (Formen + Hintergrund). */
export function materialUsers(doc: SceneDocument, key: string): number {
  return (
    doc.shapes.filter(
      (s) => s.material === key || s.container?.fill?.material === key || s.container?.emptyMaterial === key,
    ).length + (doc.background.material === key ? 1 : 0)
  );
}
