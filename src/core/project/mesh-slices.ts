// Schnitte eines 3D-Modells als Varianten (Task_53): je Schnitt eine Variante aus der Ausgangsvariante (Gebiet,
// Ränder, Sensoren, übrige Körper bleiben) plus die Schnittkörper, Herkunft `mesh-slice`; „Schnitt neu legen“
// ersetzt nur die Schnittkörper (gleiche IDs, ein Undo-Schritt); Rücknahme der ganzen Serie. Rein, ohne DOM.
// Format: docs/project-format.md, „Schnitte eines 3D-Modells“.

import { formatNumber } from "../format/number";
import type { Axis } from "../mesh/read";
import type { SlicePlane } from "../mesh/series";
import { applyCommand, type Command } from "../scene/commands";
import type { GroupOptions, ImportPlan } from "../scene/import/outlines";
import { importCommand } from "../scene/import/outlines";
import type { SceneDocument, Shape } from "../scene/types";
import type { NumberLocale } from "../units/units";
import { setModel } from "./models";
import { addCase, findCase, orderProject, ProjectError, pruneModels, setCaseScene } from "./project";
import { MESH_SLICE_KIND, type MeshSliceOrigin } from "./slice-origin";
import type { Project, ProjectCase, ProjectModel } from "./types";

export { isMeshSliceOrigin, MESH_SLICE_KIND, type MeshSliceOrigin } from "./slice-origin";

/** Name einer Schnitt-Variante: „Y = 120 mm“ (Lage in der Modelleinheit, höchstens 3 Nachkommastellen). */
export function sliceCaseName(axis: Axis, position: number, unitLabel: string, locale: NumberLocale): string {
  const sep = locale === "de" ? "," : ".";
  let s = formatNumber(position, locale, 3);
  if (s.includes(sep)) s = s.replace(/0+$/, "").replace(new RegExp(`\\${sep}$`), "");
  if (s === "−0") s = "0";
  return `${axis.toUpperCase()} = ${s} ${unitLabel}`;
}

export interface SliceCaseItem {
  /** Name der Variante */
  name: string;
  plane: SlicePlane;
  /** Plan der Übernahme-Pipeline (alle mit derselben Abbildung je Achse, `plan.matrix`) */
  plan: ImportPlan;
}

export interface AddSliceCasesInput {
  /** Ausgangsvariante (Standard: aktive) */
  from?: string;
  /** Modellname und Prüfsumme (`meshChecksum`) */
  model: { name: string; checksum: string };
  /** Meter je Modelleinheit */
  unit: number;
  items: readonly SliceCaseItem[];
  /** Ausgangsvariante ohne Körper und ohne Herkunft übernimmt den ersten Schnitt (keine leere Variante übrig) */
  reuseEmpty?: boolean;
  /** Modell in die Projektdatei einbetten */
  embed?: ProjectModel;
}

/** Szene der Ausgangsvariante plus Schnittkörper; liefert die Szene und die IDs der neuen Körper. */
function withSlice(doc: SceneDocument, plan: ImportPlan): { scene: SceneDocument; ids: string[] } {
  const { command, ids } = importCommand(doc, plan);
  return { scene: applyCommand(doc, command).doc, ids };
}

function originOf(input: AddSliceCasesInput, item: SliceCaseItem, shapes: string[]): MeshSliceOrigin {
  return {
    kind: MESH_SLICE_KIND,
    model: { name: input.model.name, checksum: input.model.checksum },
    axis: item.plane.axis,
    position: item.plane.position,
    unit: input.unit,
    matrix: [...item.plan.matrix] as MeshSliceOrigin["matrix"],
    shapes,
  };
}

/**
 * Legt je Schnitt eine Variante an (am Ende der Leiste, `basedOn` = Ausgangsvariante); die aktive Variante bleibt.
 * Mit `reuseEmpty` übernimmt eine leere Ausgangsvariante den ersten Schnitt.
 * @returns neues Projekt und die IDs der Schnitt-Varianten in Reihenfolge der Eingabe
 */
export function addSliceCases(p: Project, input: AddSliceCasesInput): { project: Project; ids: string[] } {
  if (input.items.length === 0) throw new ProjectError("Keine Schnitte");
  const from = findCase(p, input.from ?? p.active);
  let project = p;
  const ids: string[] = [];
  input.items.forEach((item, k) => {
    const { scene, ids: shapes } = withSlice(from.scene, item.plan);
    const origin = originOf(input, item, shapes);
    if (k === 0 && input.reuseEmpty && from.scene.shapes.length === 0 && from.origin === undefined) {
      project = setCaseScene(project, from.id, scene);
      project = {
        ...project,
        cases: project.cases.map((c) => (c.id === from.id ? reorder({ ...c, name: item.name, origin }) : c)),
      };
      ids.push(from.id);
      return;
    }
    const r = addCase(project, { from: from.id, scene, name: item.name, origin });
    project = r.project;
    ids.push(r.id);
  });
  if (input.embed) project = setModel(project, input.embed);
  return { project, ids };
}

/** feste Feldreihenfolge einer Variante (wie project.ts) */
function reorder(c: ProjectCase): ProjectCase {
  const o: ProjectCase = { id: c.id, name: c.name, note: c.note } as ProjectCase;
  if (c.basedOn !== undefined) o.basedOn = c.basedOn;
  if (c.origin !== undefined) o.origin = c.origin;
  o.scene = c.scene;
  if (c.result !== undefined) o.result = c.result;
  return o;
}

/**
 * Rücknahme einer Serie: Varianten aus `ids`, die `before` nicht kannte, verschwinden; übernommene Varianten und
 * die eingebetteten Modelle kehren zum Stand `before` zurück; alle übrigen behalten ihren aktuellen Stand.
 */
export function revertSliceCases(current: Project, before: Project, ids: readonly string[]): Project {
  const touched = new Set(ids);
  const now = new Map(current.cases.map((c) => [c.id, c]));
  const cases = before.cases.map((c) => (touched.has(c.id) ? c : (now.get(c.id) ?? c)));
  const extra = current.cases.filter((c) => !touched.has(c.id) && !before.cases.some((b) => b.id === c.id));
  const all = [...cases, ...extra];
  const active = all.some((c) => c.id === before.active) ? before.active : (all[0] as ProjectCase).id;
  const { models: _m, ...rest } = current;
  return pruneModels(
    orderProject({
      ...rest,
      cases: all,
      active,
      ...(before.models !== undefined ? { models: before.models } : {}),
    }),
  );
}

/** Material, Rolle und Anfangstemperatur des ersten noch vorhandenen Schnittkörpers (für einen neuen Schnitt). */
export function sliceGroupOptions(doc: SceneDocument, origin: MeshSliceOrigin): GroupOptions {
  const s = origin.shapes.map((id) => doc.shapes.find((x) => x.id === id)).find((x) => x !== undefined);
  if (!s) return {};
  return {
    material: s.material,
    role: structuredClone(s.role),
    ...(s.initialTemperature !== undefined ? { initialTemperature: s.initialTemperature } : {}),
  };
}

/**
 * „Schnitt neu legen“: alte Schnittkörper durch die des neuen Plans ersetzen – ein Batch (ein Undo-Schritt).
 * Neue Körper übernehmen der Reihe nach IDs und Namen der alten; sie stehen an der Stelle des ersten alten
 * Schnittkörpers in der Zeichenreihenfolge (sonst oben). Übrige Körper und Einstellungen bleiben.
 */
export function resliceCommand(
  doc: SceneDocument,
  origin: MeshSliceOrigin,
  plan: ImportPlan,
  position: number,
): { command: Command; origin: MeshSliceOrigin } {
  const old = origin.shapes
    .map((id) => doc.shapes.find((s) => s.id === id))
    .filter((s): s is Shape => s !== undefined);
  const first = old.length > 0 ? doc.shapes.indexOf(old[0] as Shape) : doc.shapes.length;
  const commands: Command[] = old
    .slice()
    .reverse()
    .map((s): Command => ({ type: "deleteShape", id: s.id }));
  let cur = doc.shapes.filter((s) => !old.includes(s));
  const before = doc.shapes.slice(0, first).filter((s) => !old.includes(s)).length;
  const ids: string[] = [];
  plan.shapes.forEach((p, k) => {
    const prev = old[k];
    let id = prev?.id;
    if (!id) {
      const used = new Set([...cur.map((s) => s.id), ...ids]);
      let n = cur.length + 1;
      while (used.has(`path-${n}`)) n++;
      id = `path-${n}`;
    }
    const shape: Shape = {
      id,
      name: prev?.name ?? p.name,
      geometry: p.geometry,
      transform: p.transform,
      material: p.material,
      role: p.role,
      ...(p.initialTemperature !== undefined ? { initialTemperature: p.initialTemperature } : {}),
    };
    ids.push(id);
    commands.push({ type: "addShape", shape, index: before + k });
    cur = [...cur.slice(0, before + k), shape, ...cur.slice(before + k)];
  });
  return {
    command: { type: "batch", commands },
    origin: { ...origin, position, matrix: [...plan.matrix] as MeshSliceOrigin["matrix"], shapes: ids },
  };
}
