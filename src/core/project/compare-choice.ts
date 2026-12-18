// Auswahl des Variantenvergleichs (Task_85): welche Varianten, welche Größen als Feldbilder, welche Sensoren und
// welche Kennwert-Gruppen Vergleichsbericht und Vergleichsansicht zeigen. Gespeichert im Projekt
// (`compare.choice`, docs/project-format.md); jedes fehlende Feld = Standard (bisheriges Verhalten: Temperatur,
// alle Sensoren, alle Gruppen, alle Varianten). Rein, ohne DOM.

import { isScaledField, SCALED_FIELDS, type ScaledField } from "../scene/color-scales";
import type { RowGroup } from "./compare";

/** Kennwert-Gruppen der Vergleichstabelle in fester Reihenfolge */
export const ROW_GROUPS: readonly RowGroup[] = ["field", "body", "sensor", "balance", "metric"];

export const isRowGroup = (g: unknown): g is RowGroup =>
  typeof g === "string" && (ROW_GROUPS as readonly string[]).includes(g);

export interface CompareChoice {
  /** Varianten des Berichts in Reihenfolge (fehlt oder weniger als zwei bekannte: alle) */
  cases?: string[];
  /** Größen der Feldbilder und Differenzbilder (fehlt: Temperatur; leer: keine Bilder) */
  fields?: ScaledField[];
  /** Sensor-IDs für Tabelle und Kurven (fehlt: alle) */
  sensors?: string[];
  /** Kennwert-Gruppen der Tabellen (fehlt: alle) */
  groups?: RowGroup[];
}

/** vervollständigte Auswahl; `sensors: null` = alle */
export interface ResolvedChoice {
  fields: ScaledField[];
  sensors: string[] | null;
  groups: RowGroup[];
}

export const DEFAULT_IMAGE_FIELDS: readonly ScaledField[] = ["temperature"];

export function resolveChoice(c: CompareChoice | null | undefined): ResolvedChoice {
  return {
    fields: c?.fields ? [...c.fields] : [...DEFAULT_IMAGE_FIELDS],
    sensors: c?.sensors ? [...c.sensors] : null,
    groups: c?.groups ? [...c.groups] : [...ROW_GROUPS],
  };
}

const unique = <X>(xs: readonly X[]) => [...new Set(xs)];

/** Normalform: Größen und Gruppen in fester Reihenfolge, ohne Doppelte; leere Auswahl → undefined */
export function normalizeCompareChoice(c: CompareChoice | null | undefined): CompareChoice | undefined {
  if (!c) return undefined;
  const out: CompareChoice = {};
  if (c.cases) out.cases = unique(c.cases);
  if (c.fields) out.fields = SCALED_FIELDS.filter((f) => c.fields?.includes(f));
  if (c.sensors) out.sensors = unique(c.sensors);
  if (c.groups) out.groups = ROW_GROUPS.filter((g) => c.groups?.includes(g));
  return Object.keys(out).length > 0 ? out : undefined;
}

/** Fehler der Prüfung mit Pfad (Projektdatei, API) */
export class CompareChoiceError extends Error {
  constructor(
    readonly path: string,
    readonly reason: string,
  ) {
    super(`${path}: ${reason}`);
    this.name = "CompareChoiceError";
  }
}

const KEYS = ["cases", "fields", "sensors", "groups"] as const;

function texts(v: unknown, path: string, check?: (s: string) => string | null): string[] {
  if (!Array.isArray(v)) throw new CompareChoiceError(path, "muss eine Liste sein");
  return v.map((x, i) => {
    if (typeof x !== "string" || x === "")
      throw new CompareChoiceError(`${path}[${i}]`, "muss ein nicht leerer Text sein");
    const bad = check?.(x);
    if (bad) throw new CompareChoiceError(`${path}[${i}]`, bad);
    return x;
  });
}

/** Strenge Prüfung (Projektdatei, API); Ergebnis in Normalform (leere Felder bleiben als leere Liste). */
export function decodeCompareChoice(v: unknown, path = "choice"): CompareChoice {
  if (typeof v !== "object" || v === null || Array.isArray(v))
    throw new CompareChoiceError(path, "muss ein Objekt sein");
  const o = v as Record<string, unknown>;
  for (const k of Object.keys(o))
    if (!(KEYS as readonly string[]).includes(k))
      throw new CompareChoiceError(`${path}.${k}`, "unbekanntes Feld");
  const c: CompareChoice = {};
  if (o.cases !== undefined) c.cases = texts(o.cases, `${path}.cases`);
  if (o.fields !== undefined)
    c.fields = texts(o.fields, `${path}.fields`, (s) =>
      isScaledField(s) ? null : `muss einer von ${SCALED_FIELDS.join(", ")} sein`,
    ) as ScaledField[];
  if (o.sensors !== undefined) c.sensors = texts(o.sensors, `${path}.sensors`);
  if (o.groups !== undefined)
    c.groups = texts(o.groups, `${path}.groups`, (s) =>
      isRowGroup(s) ? null : `muss einer von ${ROW_GROUPS.join(", ")} sein`,
    ) as RowGroup[];
  return normalizeCompareChoice(c) ?? {};
}

/** gespeicherte Varianten, soweit bekannt (Reihenfolge der Auswahl); weniger als zwei → null (= alle) */
export function chosenCaseIds(
  c: CompareChoice | null | undefined,
  known: readonly string[],
): string[] | null {
  const ids = (c?.cases ?? []).filter((id) => known.includes(id));
  return ids.length >= 2 ? ids : null;
}

/** Filter der Vergleichstabelle aus der Auswahl (nur gesetzte Felder) */
export function choiceTableFilter(c: CompareChoice | null | undefined): {
  groups?: RowGroup[];
  sensors?: string[];
} {
  return {
    ...(c?.groups ? { groups: [...c.groups] } : {}),
    ...(c?.sensors ? { sensors: [...c.sensors] } : {}),
  };
}
