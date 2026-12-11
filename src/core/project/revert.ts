// Zurücksetzen auf die Ursprungsvariante (Task_51): ausgewählte Körper bekommen Lage, Drehung und Geometrie
// (Umfang „all“: zusätzlich Material, Rolle und übrige Eigenschaften) aus dem Ursprung zurück; dort vorhandene,
// hier gelöschte Körper werden an ihrer alten Stelle der Zeichenreihenfolge wiederhergestellt. Ergebnis ist
// genau ein Kommando (eine Undo-Stufe). Sperren (Task_27) werden respektiert, außer mit `force`; die Sperre
// selbst gehört zur Variante und bleibt. Rein, ohne DOM.

import { applyCommand, type Command, type ShapeChanges } from "../scene/commands";
import { lockViolation } from "../scene/lock";
import type { SceneDocument, Shape } from "../scene/types";
import { sameValue } from "./diff";

/** `geometry`: Lage, Drehung, Geometrie; `all`: zusätzlich Name, Material, Rolle, Anfangstemperatur, Behälter, Sonne. */
export type RevertScope = "geometry" | "all";

export interface RevertResult {
  /** ein Kommando für alles (Batch bei mehreren Schritten) oder null, wenn nichts zu tun ist */
  command: Command | null;
  /** zurückgesetzte Körper */
  reverted: string[];
  /** wiederhergestellte (im Ziel gelöschte) Körper */
  restored: string[];
  /** wegen Sperre übersprungen */
  locked: string[];
  /** schon gleich dem Ursprung (im gewählten Umfang) */
  unchanged: string[];
  /** im Ursprung nicht vorhanden (neue Körper) */
  notInOrigin: string[];
  /** ID im Ziel anderweitig belegt (Sensor, Objekt) – nicht wiederherstellbar */
  conflict: string[];
}

/** Materialschlüssel, die eine Form braucht (Wand, Füllung, Leerraum des Behälters). */
function shapeMaterials(s: Shape): string[] {
  const out = [s.material];
  if (s.container?.fill) out.push(s.container.fill.material);
  if (s.container?.emptyMaterial) out.push(s.container.emptyMaterial);
  return out;
}

/** Alle in der Szene vergebenen IDs (gemeinsamer ID-Raum von Formen, Sensoren und Objekten). */
function usedIds(d: SceneDocument): Set<string> {
  const ids = new Set<string>();
  for (const list of [d.shapes, d.sensors, d.annotations, d.particles, d.particleFeeders, d.sunShades])
    for (const x of (list ?? []) as { id: string }[]) ids.add(x.id);
  return ids;
}

const OPTIONAL_PROPS = ["initialTemperature", "container", "heliostat", "photovoltaic"] as const;

/**
 * Kommando, das die Körper `ids` der Szene `target` auf ihren Stand in `base` zurücksetzt bzw. wiederherstellt.
 * Reihenfolge der Schritte: fehlende Materialien, Zurücksetzen (in der Reihenfolge von `ids`), Wiederherstellen
 * (in der Reihenfolge des Ursprungs).
 */
export function revertShapes(
  base: SceneDocument,
  target: SceneDocument,
  ids: readonly string[],
  opts: { scope?: RevertScope; force?: boolean } = {},
): RevertResult {
  const scope = opts.scope ?? "geometry";
  const res: RevertResult = {
    command: null,
    reverted: [],
    restored: [],
    locked: [],
    unchanged: [],
    notInOrigin: [],
    conflict: [],
  };
  const want = new Set(ids);
  const baseById = new Map(base.shapes.map((s) => [s.id, s]));
  const cmds: Command[] = [];
  let doc = target;
  const run = (cmd: Command) => {
    doc = applyCommand(doc, cmd).doc;
    cmds.push(cmd);
  };
  const ensureMaterials = (s: Shape) => {
    for (const m of shapeMaterials(s)) {
      const def = base.materials[m];
      if (!(m in doc.materials) && def) run({ type: "setMaterial", id: m, material: structuredClone(def) });
    }
  };

  for (const id of ids) {
    const cur = target.shapes.find((s) => s.id === id);
    const o = baseById.get(id);
    if (!cur) continue; // im Ziel gelöscht: unten wiederherstellen
    if (!o) {
      res.notInOrigin.push(id);
      continue;
    }
    const changes: ShapeChanges = {};
    if (!sameValue(cur.geometry, o.geometry)) changes.geometry = structuredClone(o.geometry);
    const moveT = !sameValue(cur.transform, o.transform);
    if (scope === "all") {
      if (cur.name !== o.name) changes.name = o.name;
      if (cur.material !== o.material) changes.material = o.material;
      if (!sameValue(cur.role, o.role)) changes.role = structuredClone(o.role);
      for (const k of OPTIONAL_PROPS)
        if (!sameValue(cur[k], o[k]))
          (changes as Record<string, unknown>)[k] = o[k] === undefined ? null : structuredClone(o[k]);
    }
    if (!moveT && Object.keys(changes).length === 0) {
      res.unchanged.push(id);
      continue;
    }
    if (!opts.force && lockViolation(cur, { geometry: o.geometry, transform: o.transform })) {
      res.locked.push(id);
      continue;
    }
    if (scope === "all") ensureMaterials(o);
    if (moveT) run({ type: "transformShape", id, transform: { ...o.transform } });
    if (Object.keys(changes).length > 0) run({ type: "updateShape", id, changes });
    res.reverted.push(id);
  }

  // Wiederherstellen in der Reihenfolge des Ursprungs: hinter dem nächsten vorhandenen Vorgänger
  const taken = usedIds(target);
  base.shapes.forEach((o, bi) => {
    if (!want.has(o.id) || target.shapes.some((s) => s.id === o.id)) return;
    if (taken.has(o.id)) {
      res.conflict.push(o.id);
      return;
    }
    let index = 0;
    for (let k = bi - 1; k >= 0; k--) {
      const at = doc.shapes.findIndex((s) => s.id === (base.shapes[k] as Shape).id);
      if (at >= 0) {
        index = at + 1;
        break;
      }
    }
    ensureMaterials(o);
    run({ type: "addShape", shape: structuredClone(o), index });
    res.restored.push(o.id);
  });

  res.command =
    cmds.length === 0 ? null : cmds.length === 1 ? (cmds[0] as Command) : { type: "batch", commands: cmds };
  return res;
}
