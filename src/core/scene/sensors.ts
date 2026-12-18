// Hilfen zu Sensoren im Szenendokument (Task_09). Kern, ohne DOM.

import { usedIds } from "./particles";
import type { HygrometerMeasure, SceneDocument, Sensor, SensorKind } from "./types";

const NO_SENSORS: readonly Sensor[] = Object.freeze([]);

/** Sensoren der Szene (leere Liste, wenn das optionale Feld fehlt). */
export function sceneSensors(doc: Pick<SceneDocument, "sensors">): readonly Sensor[] {
  return doc.sensors ?? NO_SENSORS;
}

/**
 * Kennbuchstabe der Sensor-ID je Typ: T Thermometer, Q Wärmestrom, M Bereichsmittel, U Anemometer, V Volumenstrom,
 * A Markierungsanteil, H Feuchte (Hygrometer).
 */
export const SENSOR_PREFIX: Record<SensorKind, string> = {
  thermometer: "T",
  heatFlux: "Q",
  areaMean: "M",
  anemometer: "U",
  volumeFlow: "V",
  markerMean: "A",
  hygrometer: "H",
};

/**
 * Kleinste freie ID des Typs (T1, T2, …), eindeutig gegen alle IDs der Szene (Formen, Sensoren, Notizen,
 * Partikel, Partikelquellen, Sonnenblenden – gemeinsamer ID-Raum).
 */
export function nextSensorId(doc: SceneDocument, kind: SensorKind): string {
  const used = usedIds(doc);
  let n = 1;
  while (used.has(`${SENSOR_PREFIX[kind]}${n}`)) n++;
  return `${SENSOR_PREFIX[kind]}${n}`;
}

/**
 * Gemessene Größe eines Sensors (Temperatur in K, Leistung je Meter Tiefe in W/m, Geschwindigkeit in m/s,
 * Volumenstrom je Meter Tiefe in m²/s, Anteil 0…1 (Markierung, rel. Feuchte), Wasserbeladung in kg/kg).
 */
export type SensorQuantity = "temperature" | "power" | "velocity" | "volumeFlow" | "fraction" | "moisture";

/** Sensor oder nur sein Typ (beim Hygrometer bestimmt die Messgröße die Größe) */
export type SensorLike = SensorKind | { kind: SensorKind; measure?: HygrometerMeasure | undefined };

export function sensorQuantity(s: SensorLike): SensorQuantity {
  const kind = typeof s === "string" ? s : s.kind;
  if (kind === "hygrometer") {
    const m = typeof s === "string" ? undefined : s.measure;
    return m === "mixingRatio" ? "moisture" : m === "dewPoint" ? "temperature" : "fraction";
  }
  if (kind === "heatFlux") return "power";
  if (kind === "volumeFlow") return "volumeFlow";
  if (kind === "markerMean") return "fraction";
  if (kind === "anemometer") return "velocity";
  return "temperature";
}

/** Materialien ohne Darstellungsfelder (Farbe/Textur, Task_25) und Partikel-Stoßzahl (Task_38) vergleichen. */
function sameMaterials(a: SceneDocument["materials"], b: SceneDocument["materials"]): boolean {
  if (a === b) return true;
  const strip = (m: SceneDocument["materials"]) =>
    JSON.stringify(
      Object.entries(m).map(([k, { color: _c, texture: _t, restitution: _e, ...rest }]) => [k, rest]),
    );
  return strip(a) === strip(b);
}

/** Felder, die nur Anzeige bzw. Messung betreffen und die Rechnung nicht verändern. */
// Partikel (Task_38) wirken nicht auf Temperatur und Strömung zurück (Einweg-Kopplung)
const DISPLAY_ONLY = new Set([
  "name",
  "sensors",
  "depth",
  "annotations",
  "particles",
  "particleFeeders",
  "particleCollisions",
  "colorScales",
]);

const PARTICLE_KEYS = new Set(["particles", "particleFeeders", "particleCollisions"]);

/**
 * true, wenn sich zwei Dokumente nur in Name, Tiefe oder Sensoren unterscheiden – der Löser muss dann
 * weder neu gerastert noch zurückgesetzt werden (die Energiebilanz läuft weiter).
 */
export function physicsUnchanged(a: SceneDocument, b: SceneDocument): boolean {
  if (a === b) return true;
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  // Task_39: mit Rückwirkung gehören Partikel zur Rechnung
  const coupled = a.particleCoupling === true || b.particleCoupling === true;
  for (const k of keys) {
    if (DISPLAY_ONLY.has(k) && !(coupled && PARTICLE_KEYS.has(k))) continue;
    if (k === "materials") {
      if (!sameMaterials(a.materials, b.materials)) return false;
      continue;
    }
    const va = (a as unknown as Record<string, unknown>)[k];
    const vb = (b as unknown as Record<string, unknown>)[k];
    if (va !== vb && JSON.stringify(va) !== JSON.stringify(vb)) return false;
  }
  return true;
}
