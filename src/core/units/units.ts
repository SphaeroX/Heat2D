// Zentrales Einheitenmodul (Kern, ohne DOM): intern gilt SI (m, rad, K, W/m je Meter Tiefe, W/(m·K), kg/m³,
// J/(kg·K), W/(m²·K), W/m²). Umrechnung in Anzeigeeinheiten, Parser und Formatierer mit Sprachformat
// (DE Dezimalkomma und U+202F als Tausendertrenner, EN Punkt und Komma). Übersicht: docs/architecture.md.

export type NumberLocale = "de" | "en";

export type QuantityKind =
  | "length"
  | "angle"
  | "temperature"
  | "power"
  | "conductivity"
  | "density"
  | "specificHeat"
  | "heatTransferCoefficient"
  | "heatFlux"
  | "velocity"
  /** Volumenstrom je Meter Tiefe (Task_59), m²/s */
  | "volumeFlow"
  /** Anteil 0…1 (Markierung, Task_60) */
  | "fraction"
  /** Wasserbeladung (Task_61), kg Wasser je kg trockene Luft */
  | "moisture"
  /** Dauer (Task_18, Kommando-API) */
  | "time";

/** Umrechnungskontext. `depth` (m) ist die Tiefe der 2D-Szene: Leistung in W = W/m · Tiefe. */
export interface UnitContext {
  depth?: number;
}

interface UnitDef {
  toSI: (v: number, ctx: UnitContext) => number;
  fromSI: (si: number, ctx: UnitContext) => number;
}

const KELVIN_OFFSET = 273.15;
/** Fahrenheit (Task_42): T_F = T_K · 9/5 − 459,67 (NIST SP 811, B.9) */
const RANKINE_OFFSET = 459.67;

/** Anzeigeeinheiten der Temperatur (Task_42: °F nur Anzeige, intern bleibt K). */
export type TempUnit = "°C" | "K" | "°F";
export const TEMP_UNITS: readonly TempUnit[] = ["°C", "K", "°F"];
export function isTempUnit(v: unknown): v is TempUnit {
  return v === "°C" || v === "K" || v === "°F";
}
const scale = (f: number): UnitDef => ({ toSI: (v) => v * f, fromSI: (si) => si / f });
const div = (d: number): UnitDef => ({ toSI: (v) => v / d, fromSI: (si) => si * d });
const depthOf = (ctx: UnitContext) => ctx.depth ?? 1;

/** Einheiten je Größe; der erste Eintrag ist die Standard-Anzeigeeinheit. */
export const UNITS: Record<QuantityKind, Record<string, UnitDef>> = {
  length: { mm: div(1000), cm: div(100), m: scale(1) },
  angle: { "°": { toSI: (v) => (v * Math.PI) / 180, fromSI: (si) => (si * 180) / Math.PI }, rad: scale(1) },
  temperature: {
    "°C": { toSI: (v) => v + KELVIN_OFFSET, fromSI: (si) => si - KELVIN_OFFSET },
    K: scale(1),
    "°F": { toSI: (v) => ((v + RANKINE_OFFSET) * 5) / 9, fromSI: (si) => (si * 9) / 5 - RANKINE_OFFSET },
  },
  power: {
    "W/m": scale(1),
    W: { toSI: (v, ctx) => v / depthOf(ctx), fromSI: (si, ctx) => si * depthOf(ctx) },
  },
  conductivity: { "W/(m·K)": scale(1), "mW/(m·K)": div(1000) },
  density: { "kg/m³": scale(1), "g/cm³": scale(1000) },
  specificHeat: { "J/(kg·K)": scale(1), "kJ/(kg·K)": scale(1000) },
  heatTransferCoefficient: { "W/(m²·K)": scale(1) },
  heatFlux: { "W/m²": scale(1) },
  velocity: { "m/s": scale(1), "cm/s": div(100), "km/h": div(3.6) },
  // m³/h über die Tiefe der Szene: V̇ = q·Tiefe·3600
  volumeFlow: {
    "m²/s": scale(1),
    "m³/h": { toSI: (v, ctx) => v / (3600 * depthOf(ctx)), fromSI: (si, ctx) => si * 3600 * depthOf(ctx) },
  },
  fraction: { "%": div(100), "1": scale(1) },
  moisture: { "g/kg": div(1000), "kg/kg": scale(1) },
  time: { s: scale(1), min: scale(60), h: scale(3600), d: scale(86400) },
};

export const DEFAULT_UNIT: Record<QuantityKind, string> = Object.fromEntries(
  Object.entries(UNITS).map(([k, u]) => [k, Object.keys(u)[0]]),
) as Record<QuantityKind, string>;

/** Vereinheitlicht die Schreibweise einer Einheit (Leerzeichen, Malpunkt, Hochzahlen, Klammern). */
function canonicalUnit(u: string): string {
  return u
    .replace(/[\s  ]/g, "")
    .replace(/[*·⋅.]/g, "")
    .replace(/[()]/g, "")
    .replace(/³/g, "3")
    .replace(/²/g, "2")
    .replace(/℃/g, "°C")
    .replace(/℉/g, "°F")
    .replace(/^deg$/, "°")
    .replace(/^degC$/, "°C")
    .replace(/^degF$/, "°F");
}

const ALIASES: Record<QuantityKind, Map<string, string>> = Object.fromEntries(
  (Object.keys(UNITS) as QuantityKind[]).map((k) => [
    k,
    new Map(Object.keys(UNITS[k]).map((u) => [canonicalUnit(u), u])),
  ]),
) as Record<QuantityKind, Map<string, string>>;

/** SI → Zahl in der Einheit `unit`. */
export function toUnit(
  si: number,
  kind: QuantityKind,
  unit = DEFAULT_UNIT[kind],
  ctx: UnitContext = {},
): number {
  const def = UNITS[kind][unit];
  if (!def) throw new Error(`Unbekannte Einheit „${unit}“ für ${kind}`);
  return def.fromSI(si, ctx);
}

/** Zahl in der Einheit `unit` → SI. */
export function fromUnit(
  v: number,
  kind: QuantityKind,
  unit = DEFAULT_UNIT[kind],
  ctx: UnitContext = {},
): number {
  const def = UNITS[kind][unit];
  if (!def) throw new Error(`Unbekannte Einheit „${unit}“ für ${kind}`);
  return def.toSI(v, ctx);
}

/**
 * Zahl im Sprachformat lesen. DE: Dezimalkomma, Punkt nur als Tausendertrenner in Dreiergruppen;
 * EN: Dezimalpunkt, Komma nur als Tausendertrenner. Leerzeichen (auch U+202F) als Trenner, echtes Minus
 * und Exponent (`1,5e-3`) erlaubt. Ungültig → null.
 */
export function parseNumber(text: string, locale: NumberLocale): number | null {
  let s = text.replace(/[\s  ]/g, "").replace(/−/g, "-");
  const m = /^([-+]?)([\d.,]+)(?:[eE]([-+]?\d+))?$/.exec(s);
  if (!m) return null;
  let mant = m[2] as string;
  const [dec, group] = locale === "de" ? [",", "."] : [".", ","];
  if (mant.split(dec).length > 2) return null;
  const [intPart = "", frac] = mant.split(dec) as [string, string | undefined];
  if (frac?.includes(group)) return null;
  if (intPart.includes(group)) {
    if (!new RegExp(`^\\d{1,3}(\\${group}\\d{3})+$`).test(intPart)) return null;
  }
  mant = intPart.split(group).join("") + (frac !== undefined ? `.${frac}` : "");
  if (!/^(\d+\.?\d*|\.\d+)$/.test(mant)) return null;
  s = `${m[1]}${mant}${m[3] !== undefined ? `e${m[3]}` : ""}`;
  const v = Number(s);
  return Number.isFinite(v) ? v : null;
}

/**
 * Liest „0,04 W/(m·K)“, „20 °C“, „5 mm“ oder eine Zahl ohne Einheit (dann gilt `opts.unit` bzw. die
 * Standard-Anzeigeeinheit) und liefert den SI-Wert. null bei ungültiger Zahl, fremder Einheit oder
 * Temperatur ≤ 0 K.
 */
export function parseQuantity(
  text: string,
  kind: QuantityKind,
  locale: NumberLocale,
  opts: { unit?: string; depth?: number } = {},
): number | null {
  const t = text.trim();
  const m = /^([-+−]?[\d\s  .,]*\d(?:[eE][-+]?\d+)?)\s*(.*)$/.exec(t);
  if (!m) return null;
  const numText = m[1] as string;
  const unitText = (m[2] as string).trim();
  let unit = opts.unit ?? DEFAULT_UNIT[kind];
  if (unitText) {
    const found = ALIASES[kind].get(canonicalUnit(unitText));
    if (!found) return null;
    unit = found;
  }
  const v = parseNumber(numText, locale);
  if (v === null) return null;
  const si = fromUnit(v, kind, unit, { depth: opts.depth ?? 1 });
  if (!Number.isFinite(si)) return null;
  if (kind === "temperature" && !(si > 0)) return null;
  return si;
}

const NNBSP = " ";
const NBSP = " ";
const MINUS = "−";
const INTL_LOCALE: Record<NumberLocale, string> = { de: "de-DE", en: "en-GB" };
const cache = new Map<string, Intl.NumberFormat>();

function formatter(locale: NumberLocale, digits: number | "auto"): Intl.NumberFormat {
  const key = `${locale}:${digits}`;
  let f = cache.get(key);
  if (!f) {
    f = new Intl.NumberFormat(
      INTL_LOCALE[locale],
      digits === "auto"
        ? { maximumSignificantDigits: 15, useGrouping: true }
        : { minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: true },
    );
    cache.set(key, f);
  }
  return f;
}

/**
 * Zahl im Sprachformat: feste Nachkommastellen (`digits`) oder „auto“ (bis 15 signifikante Stellen,
 * verlustfrei lesbar). DE: Dezimalkomma, U+202F als Tausendertrenner; EN: Punkt, Komma; echtes Minus.
 */
export function formatNumberLocale(value: number, locale: NumberLocale, digits: number | "auto" = 1): string {
  if (!Number.isFinite(value)) return "–";
  return formatter(locale, digits)
    .formatToParts(value)
    .map((p) => {
      if (p.type === "group") return locale === "de" ? NNBSP : ",";
      if (p.type === "minusSign") return MINUS;
      return p.value;
    })
    .join("");
}

/** SI-Wert → Text in der Anzeigeeinheit, optional mit Einheit (getrennt durch U+00A0). */
export function formatQuantityValue(
  si: number,
  kind: QuantityKind,
  locale: NumberLocale,
  opts: { unit?: string; digits?: number | "auto"; depth?: number; withUnit?: boolean } = {},
): string {
  const unit = opts.unit ?? DEFAULT_UNIT[kind];
  const v = toUnit(si, kind, unit, { depth: opts.depth ?? 1 });
  const text = formatNumberLocale(v, locale, opts.digits ?? "auto");
  return opts.withUnit ? `${text}${NBSP}${unit}` : text;
}
