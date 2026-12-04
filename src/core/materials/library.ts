// Materialbibliothek (Kern, ohne DOM): kuratierte Stoffwerte mit Quelle je Wert, versioniert in
// `materials.json`. Die Bibliothek füllt nur `scene.materials` (Szenendateien bleiben selbstständig);
// Quellen gehören in die Bibliothek, nicht ins Szenenformat. Liste mit Quellen: docs/materials.md.

import {
  DEFAULT_EMISSIVITY,
  DEFAULT_SOLAR_ABSORPTANCE,
  isTextureId,
  type Material,
  type TextureId,
} from "../scene/types";
import libraryJson from "./materials.json";

export const LIBRARY_FORMAT = "heat2d-material-library";
export const LIBRARY_VERSION = 1;

export const CATEGORIES = [
  "metal",
  "electronics",
  "glass-ceramic",
  "building",
  "insulation",
  "wood",
  "natural",
  "plastic",
  "fluid",
] as const;
export type MaterialCategory = (typeof CATEGORIES)[number];

export type LibraryLocale = "de" | "en";

/** Fundstelle eines Werts: Quellen-ID, Stelle in der Quelle, Originalangabe (Wert und Einheit). */
export interface ValueRef {
  source: string;
  locator: string;
  original: string;
}

export interface MaterialSource {
  title: string;
  publisher: string;
  url: string;
  /** Abrufdatum (ISO) */
  accessed: string;
}

export interface LibraryMaterial {
  id: string;
  name: Record<LibraryLocale, string>;
  category: MaterialCategory;
  phase: "solid" | "fluid";
  /** W/(m·K) */
  k: number;
  /** kg/m³ */
  rho: number;
  /** J/(kg·K) */
  cp: number;
  /** dynamische Viskosität, Pa·s (nur Fluide, optional; Task_13) */
  mu?: number;
  /** Wärmeausdehnungskoeffizient, 1/K (nur Fluide, optional; Task_14) */
  beta?: number;
  /** Gesamt-Emissionsgrad (für die Strahlung ab Task_16), null = unbekannt */
  emissivity: number | null;
  /** solarer Absorptions- bzw. Transmissionsgrad (Task_17, optional, nur Festkörper) */
  solarAbsorptance?: number;
  solarTransmittance?: number;
  /** Kennfarbe für Liste und Feld (materialnah, Datenwert, keine UI-Farbe; Task_25) */
  color: string;
  /** Muster auf dem Feld (optional, sonst Kategorie-Standard; Task_25) */
  texture?: TextureId;
  /** Gültigkeitsbereich (Temperatur, Zustand, Feuchte) */
  validity: string;
  note: string;
  refs: {
    k: ValueRef;
    rho: ValueRef;
    cp: ValueRef;
    emissivity?: ValueRef;
    mu?: ValueRef;
    beta?: ValueRef;
    solarAbsorptance?: ValueRef;
    solarTransmittance?: ValueRef;
  };
}

export interface MaterialLibrary {
  version: number;
  categories: readonly MaterialCategory[];
  sources: Record<string, MaterialSource>;
  materials: LibraryMaterial[];
}

export class LibraryError extends Error {
  constructor(
    readonly path: string,
    readonly reason: string,
  ) {
    super(`Materialbibliothek ${path}: ${reason}`);
    this.name = "LibraryError";
  }
}

type Obj = Record<string, unknown>;
const fail = (path: string, reason: string): never => {
  throw new LibraryError(path, reason);
};
function obj(v: unknown, path: string): Obj {
  if (typeof v !== "object" || v === null || Array.isArray(v)) fail(path, "muss ein Objekt sein");
  return v as Obj;
}
function str(o: Obj, key: string, path: string, nonEmpty = true): string {
  const v = o[key];
  if (typeof v !== "string") return fail(`${path}.${key}`, "fehlt oder ist keine Zeichenkette");
  if (nonEmpty && v.length === 0) fail(`${path}.${key}`, "darf nicht leer sein");
  return v as string;
}
function pos(o: Obj, key: string, path: string): number {
  const v = o[key];
  if (typeof v !== "number" || !Number.isFinite(v) || !(v > 0))
    fail(`${path}.${key}`, "muss eine Zahl > 0 sein");
  return v as number;
}

/**
 * Prüft die Bibliotheksdatei streng (jeder Wert > 0, Quelle je Wert vorhanden, IDs eindeutig).
 * @throws LibraryError mit Pfad
 */
export function decodeLibrary(raw: unknown): MaterialLibrary {
  const o = obj(raw, "");
  if (o.format !== LIBRARY_FORMAT) fail("format", `muss "${LIBRARY_FORMAT}" sein`);
  if (o.version !== LIBRARY_VERSION) fail("version", `Version ${String(o.version)} wird nicht unterstützt`);
  const so = obj(o.sources, "sources");
  const sources: Record<string, MaterialSource> = {};
  for (const [id, s] of Object.entries(so)) {
    const p = `sources.${id}`;
    const x = obj(s, p);
    const url = str(x, "url", p);
    if (!/^https?:\/\/\S+$/.test(url)) fail(`${p}.url`, "muss eine http(s)-Adresse sein");
    sources[id] = {
      title: str(x, "title", p),
      publisher: str(x, "publisher", p, false),
      url,
      accessed: str(x, "accessed", p),
    };
  }
  if (!Array.isArray(o.materials)) return fail("materials", "muss eine Liste sein");
  const ids = new Set<string>();
  const materials = (o.materials as unknown[]).map((m, i): LibraryMaterial => {
    const p = `materials[${i}]`;
    const x = obj(m, p);
    const id = str(x, "id", p);
    if (ids.has(id)) fail(`${p}.id`, `ID „${id}“ ist doppelt`);
    ids.add(id);
    const name = obj(x.name, `${p}.name`);
    const category = str(x, "category", p) as MaterialCategory;
    if (!CATEGORIES.includes(category)) fail(`${p}.category`, `unbekannte Kategorie „${category}“`);
    const phase = str(x, "phase", p) as LibraryMaterial["phase"];
    if (phase !== "solid" && phase !== "fluid") fail(`${p}.phase`, 'muss "solid" oder "fluid" sein');
    const color = str(x, "color", p);
    if (!/^#[0-9A-F]{6}$/.test(color)) fail(`${p}.color`, "muss #RRGGBB sein");
    if (x.texture !== undefined && !isTextureId(x.texture)) fail(`${p}.texture`, "unbekannte Textur");
    let emissivity: number | null = null;
    if (x.emissivity !== null) {
      emissivity = pos(x, "emissivity", p);
      if (emissivity > 1) fail(`${p}.emissivity`, "muss ≤ 1 sein");
    }
    const ro = obj(x.refs, `${p}.refs`);
    const ref = (key: string): ValueRef => {
      const rp = `${p}.refs.${key}`;
      const r = obj(ro[key], rp);
      const source = str(r, "source", rp);
      if (!Object.hasOwn(sources, source)) fail(`${rp}.source`, `Quelle „${source}“ ist nicht definiert`);
      return { source, locator: str(r, "locator", rp), original: str(r, "original", rp, false) };
    };
    const refs: LibraryMaterial["refs"] = { k: ref("k"), rho: ref("rho"), cp: ref("cp") };
    if (emissivity !== null) refs.emissivity = ref("emissivity");
    let mu: number | undefined;
    if (x.mu !== undefined) {
      mu = pos(x, "mu", p);
      if (phase !== "fluid") fail(`${p}.mu`, "Viskosität nur für Fluide");
      refs.mu = ref("mu");
    }
    let beta: number | undefined;
    if (x.beta !== undefined) {
      beta = pos(x, "beta", p);
      if (phase !== "fluid") fail(`${p}.beta`, "Ausdehnungskoeffizient nur für Fluide");
      refs.beta = ref("beta");
    }
    const solar: { solarAbsorptance?: number; solarTransmittance?: number } = {};
    for (const key of ["solarAbsorptance", "solarTransmittance"] as const) {
      if (x[key] === undefined) continue;
      const v = x[key];
      if (typeof v !== "number" || !(v >= 0 && v <= 1)) fail(`${p}.${key}`, "muss zwischen 0 und 1 liegen");
      if (phase !== "solid") fail(`${p}.${key}`, "solare Werte nur für Festkörper");
      solar[key] = v as number;
      refs[key] = ref(key);
    }
    if ((solar.solarAbsorptance ?? 0) + (solar.solarTransmittance ?? 0) > 1 + 1e-12)
      fail(p, "α_s + τ_s muss ≤ 1 sein");
    const entry: LibraryMaterial = {
      id,
      name: { de: str(name, "de", `${p}.name`), en: str(name, "en", `${p}.name`) },
      category,
      phase,
      k: pos(x, "k", p),
      rho: pos(x, "rho", p),
      cp: pos(x, "cp", p),
      emissivity,
      color,
      validity: str(x, "validity", p),
      note: typeof x.note === "string" ? x.note : "",
      refs,
    };
    if (mu !== undefined) entry.mu = mu;
    if (beta !== undefined) entry.beta = beta;
    if (x.texture !== undefined) entry.texture = x.texture as TextureId;
    Object.assign(entry, solar);
    return entry;
  });
  return { version: LIBRARY_VERSION, categories: CATEGORIES, sources, materials };
}

/** Die mitgelieferte Bibliothek (beim Laden geprüft). */
export const LIBRARY: MaterialLibrary = decodeLibrary(libraryJson);

const BY_ID = new Map(LIBRARY.materials.map((m) => [m.id, m]));

export function libraryMaterial(id: string): LibraryMaterial | undefined {
  return BY_ID.get(id);
}

/** Bibliothekseintrag → Szenenmaterial (Name in der gewählten Sprache). */
export function toSceneMaterial(m: LibraryMaterial, locale: LibraryLocale): Material {
  const s: Material = { name: m.name[locale], k: m.k, rho: m.rho, cp: m.cp, phase: m.phase };
  if (m.mu !== undefined) s.mu = m.mu;
  if (m.beta !== undefined) s.beta = m.beta;
  return s;
}

/**
 * Bibliothekseintrag zu einem Szenenmaterial: gleicher Schlüssel wie die Bibliotheks-ID und unveränderte
 * Stoffwerte. Geänderte Werte gelten als eigenes Material. Fehlt μ im Szenenmaterial (Szenen vor Task_13),
 * gilt das nicht als Änderung.
 */
export function matchLibrary(key: string, m: Material, lib = LIBRARY): LibraryMaterial | undefined {
  const e = lib === LIBRARY ? BY_ID.get(key) : lib.materials.find((x) => x.id === key);
  if (!e) return undefined;
  return e.k === m.k &&
    e.rho === m.rho &&
    e.cp === m.cp &&
    e.phase === m.phase &&
    (m.mu === undefined || m.mu === e.mu) &&
    (m.beta === undefined || m.beta === e.beta) &&
    (m.emissivity === undefined || m.emissivity === e.emissivity)
    ? e
    : undefined;
}

/**
 * Emissionsgrad eines Szenenmaterials (Task_16): eigener Wert, sonst der belegte Wert eines unveränderten
 * Bibliotheksmaterials (wie μ und β), sonst `DEFAULT_EMISSIVITY`. Fluide strahlen nicht (0).
 */
export function materialEmissivity(key: string, m: Material): number {
  if (m.phase === "fluid") return 0;
  return m.emissivity ?? matchLibrary(key, m)?.emissivity ?? DEFAULT_EMISSIVITY;
}

/**
 * Solare Stoffwerte eines Szenenmaterials (Task_17): eigener Wert, sonst unverändertes Bibliotheksmaterial,
 * sonst α_s = 0,6 und τ_s = 0. Fluide sind durchsichtig (α_s = 0, τ_s = 1).
 */
export function materialSolar(key: string, m: Material): { absorptance: number; transmittance: number } {
  if (m.phase === "fluid") return { absorptance: 0, transmittance: 1 };
  const lib = matchLibrary(key, m);
  return {
    absorptance: m.solarAbsorptance ?? lib?.solarAbsorptance ?? DEFAULT_SOLAR_ABSORPTANCE,
    transmittance: m.solarTransmittance ?? lib?.solarTransmittance ?? 0,
  };
}

/** Prandtl-Zahl Pr = μ c_p / k (undefined ohne μ). */
export function prandtl(m: { k: number; cp: number; mu?: number }): number | undefined {
  return m.mu === undefined ? undefined : (m.mu * m.cp) / m.k;
}

/** Für die Suche: Kleinbuchstaben, Umlaute ausgeschrieben, Akzente entfernt. */
export function foldText(s: string): string {
  return s
    .toLowerCase()
    .replace(/ä/g, "ae")
    .replace(/ö/g, "oe")
    .replace(/ü/g, "ue")
    .replace(/ß/g, "ss")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");
}

/** Freier Szenen-Schlüssel für ein eigenes Material („eigen-…“). */
export function uniqueMaterialKey(existing: Record<string, unknown>, name: string): string {
  const slug =
    foldText(name)
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "material";
  const base = `eigen-${slug}`;
  if (!Object.hasOwn(existing, base)) return base;
  for (let i = 2; ; i++) if (!Object.hasOwn(existing, `${base}-${i}`)) return `${base}-${i}`;
}

/** Suche über Namen (DE und EN) und ID, optional auf eine Kategorie beschränkt; sortiert nach Name. */
export function searchMaterials(
  lib: MaterialLibrary,
  opts: { query: string; category?: MaterialCategory | undefined; locale: LibraryLocale },
): LibraryMaterial[] {
  const terms = foldText(opts.query).split(/\s+/).filter(Boolean);
  return lib.materials
    .filter((m) => !opts.category || m.category === opts.category)
    .filter((m) => {
      const hay = foldText(`${m.name.de} ${m.name.en} ${m.id}`);
      return terms.every((t) => hay.includes(t));
    })
    .sort((a, b) => a.name[opts.locale].localeCompare(b.name[opts.locale], opts.locale));
}
