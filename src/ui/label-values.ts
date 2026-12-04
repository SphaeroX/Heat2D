// Laufende Werte für Beschriftungen (Task_34): Mitteltemperatur je Körper aus dem Feld (Zellmittelpunkte in der
// Form), Leistung je Körper (Heizleistung, mit Thermostat × Stellgröße) und die aufgelösten Texte.

import { resolveTemplate, sceneAnnotations } from "../core/scene/annotations";
import type { SceneDocument } from "../core/scene/types";
import { containsPoint } from "./editor/shape-ops";
import type { FieldSnapshot } from "./runtime";

/** Mitteltemperatur (K) je Form: Mittel über die Zellen, deren Mittelpunkt in der Form liegt. */
export function shapeMeanTemperatures(
  doc: SceneDocument,
  f: FieldSnapshot,
  ids: readonly string[],
): Map<string, number> {
  const out = new Map<string, number>();
  const dx = doc.domain.width / f.nx;
  const dy = doc.domain.height / f.ny;
  const cell = (i: number, j: number) => f.tRef + (f.theta[j * f.nx + i] as number);
  for (const id of ids) {
    const s = doc.shapes.find((x) => x.id === id);
    if (!s) continue;
    let sum = 0;
    let n = 0;
    for (let j = 0; j < f.ny; j++)
      for (let i = 0; i < f.nx; i++)
        if (containsPoint(s, [(i + 0.5) * dx, (j + 0.5) * dy])) {
          sum += cell(i, j);
          n++;
        }
    if (n > 0) out.set(id, sum / n);
    else {
      // kleiner als eine Zelle: Zelle am Formmittelpunkt
      const i = Math.min(f.nx - 1, Math.max(0, Math.floor(s.transform.x / dx)));
      const j = Math.min(f.ny - 1, Math.max(0, Math.floor(s.transform.y / dy)));
      out.set(id, cell(i, j));
    }
  }
  return out;
}

/** Leistung (W/m) eines Körpers: Heizleistung, mit Thermostat × Stellgröße; sonst undefined. */
export function labelPower(
  doc: SceneDocument,
  shape: string,
  thermostats: readonly { shape: string; output: number }[],
): number | undefined {
  const s = doc.shapes.find((x) => x.id === shape);
  if (s?.role.kind !== "heater") return undefined;
  const th = thermostats.find((x) => x.shape === shape);
  return th ? s.role.power * th.output : s.role.power;
}

/** Formen, deren Mitteltemperatur eine Beschriftung zeigt ({T}). */
export function labelsNeedTemperature(doc: SceneDocument): string[] {
  const ids = new Set<string>();
  for (const a of sceneAnnotations(doc))
    if (a.kind === "label" && a.template.includes("{T}")) ids.add(a.shape);
  return [...ids].filter((id) => doc.shapes.some((s) => s.id === id));
}

/** Aufgelöster Text je Beschriftung (ohne Beschriftungen, deren Form fehlt). */
export function labelTexts(
  doc: SceneDocument,
  temps: ReadonlyMap<string, number>,
  thermostats: readonly { shape: string; output: number }[],
  fmt: { temperature: (k: number) => string; power: (w: number) => string },
): Map<string, string> {
  const out = new Map<string, string>();
  for (const a of sceneAnnotations(doc)) {
    if (a.kind !== "label") continue;
    const s = doc.shapes.find((x) => x.id === a.shape);
    if (!s) continue;
    const values: { name: string; T?: number; P?: number } = { name: s.name };
    const T = temps.get(s.id);
    if (T !== undefined) values.T = T;
    const P = labelPower(doc, s.id, thermostats);
    if (P !== undefined) values.P = P;
    out.set(a.id, resolveTemplate(a.template, values, fmt));
  }
  return out;
}
