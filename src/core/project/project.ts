// Projekt mit Varianten (Task_50): reine Operationen ohne DOM. Jede Funktion liefert ein neues Projekt und lässt
// die Eingabe unverändert. Varianten sind vollständige Szenenkopien mit stabilen IDs (Grundlage für Änderungsliste
// und Vergleich in Task_51/52). Format: docs/project-format.md.

import type { SceneDocument } from "../scene/types";
import { SceneValidationError } from "../scene/validate";
import { normalizeCompareChoice } from "./compare-choice";
import { type CaseResult, decodeRunSettings, type RunSettings } from "./results";
import { decodeMeshSliceOrigin, isMeshSliceOrigin, MESH_SLICE_KIND } from "./slice-origin";
import type { CaseOrigin, CompareSettings, Project, ProjectCase } from "./types";

export type { CaseOrigin, CompareSettings, Project, ProjectCase, ProjectModel } from "./types";

/** Abgelehnte Operation (unbekannte Variante, letzte Variante löschen, leerer Name …). */
export class ProjectError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ProjectError";
  }
}

const CASE_ID_RE = /^C(\d+)$/;

/** Name der n-ten Variante (0 → A, 25 → Z, 26 → AA …). */
function letters(n: number): string {
  let s = "";
  let k = n + 1;
  while (k > 0) {
    const r = (k - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    k = Math.floor((k - 1) / 26);
  }
  return s;
}

/** Kleinster freie Name aus A, B, … Z, AA … */
export function nextCaseName(p: Project): string {
  const used = new Set(p.cases.map((c) => c.name));
  for (let i = 0; ; i++) {
    const n = letters(i);
    if (!used.has(n)) return n;
  }
}

/** Nächste freie ID `C<n>` (größte vorhandene Nummer + 1). */
export function nextCaseId(p: Project): string {
  let max = 0;
  for (const c of p.cases) {
    const m = CASE_ID_RE.exec(c.id);
    if (m) max = Math.max(max, Number(m[1]));
  }
  let n = max + 1;
  while (p.cases.some((c) => c.id === `C${n}`)) n++;
  return `C${n}`;
}

/** Projekt mit einer Variante „A“ aus einer Szene (Name des Projekts = Szenenname). */
export function projectFromScene(scene: SceneDocument, opts: { caseName?: string } = {}): Project {
  return {
    name: scene.name,
    cases: [{ id: "C1", name: opts.caseName ?? "A", note: "", scene }],
    active: "C1",
  };
}

export function findCase(p: Project, id: string): ProjectCase {
  const c = p.cases.find((x) => x.id === id);
  if (!c) throw new ProjectError(`Variante ${id} gibt es nicht`);
  return c;
}

export function activeCase(p: Project): ProjectCase {
  return findCase(p, p.active);
}

/**
 * Leere Szene mit den Einstellungen der Vorlage (Gebiet, Gitter, Ränder, Materialien, Physik), aber ohne
 * Körper, Sensoren, Feldobjekte, Partikel und Verschatter.
 */
export function emptyScene(from: SceneDocument): SceneDocument {
  const {
    shapes: _s,
    sensors: _n,
    annotations: _a,
    particles: _p,
    particleFeeders: _f,
    sunShades: _v,
    ...rest
  } = structuredClone(from);
  return { ...rest, shapes: [] };
}

function checkName(name: string): string {
  if (typeof name !== "string" || name.trim() === "")
    throw new ProjectError("Name der Variante darf nicht leer sein");
  return name;
}

/** Prüft ein JSON-Wert rekursiv (endliche Zahlen, Text, boolesch, null, Listen, Objekte). */
function checkJson(v: unknown, path: string): void {
  if (v === null || typeof v === "string" || typeof v === "boolean") return;
  if (typeof v === "number") {
    if (!Number.isFinite(v)) throw new SceneValidationError(path, "muss eine endliche Zahl sein");
    return;
  }
  if (Array.isArray(v)) {
    v.forEach((x, i) => {
      checkJson(x, `${path}[${i}]`);
    });
    return;
  }
  if (typeof v === "object" && Object.getPrototypeOf(v) === Object.prototype) {
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) checkJson(x, `${path}.${k}`);
    return;
  }
  throw new SceneValidationError(path, "nur JSON-Werte erlaubt");
}

/**
 * Prüft die Herkunft einer Variante (JSON-Objekt mit nicht leerem `kind`) und liefert eine tiefe Kopie.
 * @throws SceneValidationError mit Pfad
 */
export function decodeOrigin(v: unknown, path = "origin"): CaseOrigin {
  if (typeof v !== "object" || v === null || Array.isArray(v))
    throw new SceneValidationError(path, "muss ein Objekt sein");
  const kind = (v as Record<string, unknown>).kind;
  if (typeof kind !== "string" || kind === "")
    throw new SceneValidationError(`${path}.kind`, "muss ein nicht leerer Text sein");
  // feste Felder je Art (Task_53: Schnitt eines 3D-Modells)
  if (kind === MESH_SLICE_KIND) return decodeMeshSliceOrigin(v as Record<string, unknown>, path);
  checkJson(v, path);
  return structuredClone(v) as CaseOrigin;
}

export interface AddCaseOptions {
  /** Vorlage (Kopie dieser Variante, `basedOn` = from); ohne: aktive Variante */
  from?: string;
  /** leere Szene mit den Einstellungen der Vorlage, ohne `basedOn` */
  empty?: boolean;
  /** Name (Standard: nächster freier Buchstabe) */
  name?: string;
  note?: string;
  /** Herkunft (Task_53) */
  origin?: CaseOrigin;
  /** Szene vorgeben (z. B. erzeugter Schnitt); sonst Kopie bzw. leer aus der Vorlage */
  scene?: SceneDocument;
}

/** Legt eine Variante am Ende der Liste an (die aktive Variante bleibt aktiv). */
export function addCase(p: Project, opts: AddCaseOptions = {}): { project: Project; id: string } {
  const src = findCase(p, opts.from ?? p.active);
  const id = nextCaseId(p);
  const name = checkName(opts.name ?? nextCaseName(p));
  let origin: CaseOrigin | undefined;
  if (opts.origin !== undefined) {
    try {
      origin = decodeOrigin(opts.origin);
    } catch (e) {
      throw new ProjectError((e as Error).message);
    }
  }
  // Task_84: feste Farbskalen der Vorlage gehen mit – Kopie und leere Szene haben sie schon, eine vorgegebene
  // Szene (Schnitt, Optimierung) ohne eigene Skalen erbt sie
  const scene = opts.scene
    ? withInheritedScales(structuredClone(opts.scene), src.scene)
    : opts.empty
      ? emptyScene(src.scene)
      : structuredClone(src.scene);
  const c: ProjectCase = { id, name, note: opts.note ?? "", scene };
  if (!opts.empty) c.basedOn = src.id;
  if (origin) c.origin = origin;
  return { project: { ...p, cases: [...p.cases, orderCase(c)] }, id };
}

/** vorgegebene Szene ohne eigene feste Skalen: die der Vorlage übernehmen (Task_84) */
function withInheritedScales(scene: SceneDocument, from: SceneDocument): SceneDocument {
  if (scene.colorScales !== undefined || from.colorScales === undefined) return scene;
  return { ...scene, colorScales: structuredClone(from.colorScales) };
}

/** feste Feldreihenfolge (deterministische Ausgabe) */
function orderCase(c: ProjectCase): ProjectCase {
  const o: ProjectCase = { id: c.id, name: c.name, note: c.note } as ProjectCase;
  if (c.basedOn !== undefined) o.basedOn = c.basedOn;
  if (c.origin !== undefined) o.origin = c.origin;
  o.scene = c.scene;
  if (c.result !== undefined) o.result = c.result;
  return o;
}

function mapCase(p: Project, id: string, f: (c: ProjectCase) => ProjectCase): Project {
  findCase(p, id);
  return { ...p, cases: p.cases.map((c) => (c.id === id ? orderCase(f(c)) : c)) };
}

export function renameCase(p: Project, id: string, name: string): Project {
  checkName(name);
  return mapCase(p, id, (c) => ({ ...c, name }));
}

export function setCaseNote(p: Project, id: string, note: string): Project {
  if (typeof note !== "string") throw new ProjectError("Notiz muss ein Text sein");
  return mapCase(p, id, (c) => ({ ...c, note }));
}

/** Szene einer Variante ersetzen (die Sitzung hält so die aktive Variante aktuell). */
export function setCaseScene(p: Project, id: string, scene: SceneDocument): Project {
  if (findCase(p, id).scene === scene) return p;
  return mapCase(p, id, (c) => ({ ...c, scene }));
}

export function selectCase(p: Project, id: string): Project {
  findCase(p, id);
  return p.active === id ? p : { ...p, active: id };
}

/** Variante an die Position `index` verschieben (begrenzt auf die Liste). */
export function moveCase(p: Project, id: string, index: number): Project {
  const c = findCase(p, id);
  const from = p.cases.indexOf(c);
  const to = Math.max(0, Math.min(p.cases.length - 1, Math.trunc(index)));
  if (from === to) return p;
  const cases = p.cases.filter((x) => x !== c);
  cases.splice(to, 0, c);
  return { ...p, cases };
}

/**
 * Löscht eine Variante (die letzte bleibt). Nachfolger (`basedOn` = gelöschte) hängen auf deren Vorgänger um
 * bzw. verlieren `basedOn`, wenn die gelöschte eine Wurzel war. War sie aktiv, wird der rechte Nachbar aktiv
 * (sonst der linke).
 */
export function deleteCase(p: Project, id: string): Project {
  const c = findCase(p, id);
  if (p.cases.length <= 1) throw new ProjectError("Die letzte Variante kann nicht gelöscht werden");
  const i = p.cases.indexOf(c);
  const cases = p.cases
    .filter((x) => x !== c)
    .map((x) => {
      if (x.basedOn !== id) return x;
      const { basedOn: _b, ...rest } = x;
      return orderCase(c.basedOn !== undefined ? { ...rest, basedOn: c.basedOn } : rest);
    });
  const active =
    p.active === id ? ((cases[Math.min(i, cases.length - 1)] ?? cases[0])?.id ?? p.active) : p.active;
  return pruneModels({ ...p, cases, active });
}

/** Eingebettete Modelle (Task_53), auf die keine Schnitt-Herkunft mehr verweist, entfernen. */
export function pruneModels(p: Project): Project {
  if (!p.models) return p;
  const used = new Set(
    p.cases.flatMap((c) => (isMeshSliceOrigin(c.origin) ? [c.origin.model.checksum] : [])),
  );
  const models = p.models.filter((m) => used.has(m.checksum));
  if (models.length === p.models.length) return p;
  const { models: _m, ...rest } = p;
  return orderProject(models.length > 0 ? { ...rest, models } : rest);
}

/** Herkunft einer Variante setzen bzw. mit `undefined` entfernen (Task_53, geprüft). */
export function setCaseOrigin(p: Project, id: string, origin: CaseOrigin | undefined): Project {
  let o: CaseOrigin | undefined;
  if (origin !== undefined) {
    try {
      o = decodeOrigin(origin);
    } catch (e) {
      throw new ProjectError((e as Error).message);
    }
  }
  return mapCase(p, id, (c) => {
    const { origin: _o, ...rest } = c;
    return o === undefined ? rest : { ...rest, origin: o };
  });
}

/** Ergebnis einer Variante setzen bzw. mit `undefined` entfernen (Task_52). */
export function setCaseResult(p: Project, id: string, result: CaseResult | undefined): Project {
  return mapCase(p, id, (c) => {
    const { result: _r, ...rest } = c;
    return result === undefined ? rest : { ...rest, result };
  });
}

/** Feste Reihenfolge der Kopffelder (Lauf-Einstellungen und Vergleich vor den Varianten). */
export function orderProject(p: Project): Project {
  const o: Project = { name: p.name, active: p.active } as Project;
  if (p.run !== undefined) o.run = p.run;
  if (p.compare !== undefined) o.compare = p.compare;
  o.cases = p.cases;
  if (p.models !== undefined) o.models = p.models;
  return o;
}

/** Lauf-Einstellungen des Projekts (Task_52); geprüft, sonst ProjectError. */
export function setRunSettings(p: Project, run: RunSettings): Project {
  let r: RunSettings;
  try {
    r = decodeRunSettings(run);
  } catch (e) {
    throw new ProjectError((e as Error).message);
  }
  return orderProject({ ...p, run: r });
}

/** Einstellungen der Vergleichsansicht (Task_52); leeres Objekt entfernt sie. */
export function setCompareSettings(p: Project, compare: CompareSettings): Project {
  const c: CompareSettings = {};
  if (compare.reference !== undefined) c.reference = compare.reference;
  if (compare.directions !== undefined && Object.keys(compare.directions).length > 0)
    c.directions = { ...compare.directions };
  const choice = normalizeCompareChoice(compare.choice);
  if (choice) c.choice = choice;
  const { compare: _c, ...rest } = p;
  return orderProject(Object.keys(c).length === 0 ? rest : { ...rest, compare: c });
}
