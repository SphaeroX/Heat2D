// Parameterschema der Kommando-API (Task_18): reine Daten, aus denen Prüfung, JSON-Schema (MCP-Werkzeuge,
// Task_19) und die API-Dokumentation entstehen. Zahlen mit Größe (`quantity`) nehmen SI-Werte oder Texte mit
// Einheit („20 °C“, „5 mm“, „0,04 W/(m·K)“) über das zentrale Einheitenmodul an.

import { type NumberLocale, parseQuantity, type QuantityKind } from "../core/units/units";
import { ApiError } from "./errors";

interface Base {
  description: string;
  optional?: boolean;
}
export type ParamSpec =
  | (Base & { type: "number"; quantity?: QuantityKind; integer?: boolean; min?: number; max?: number })
  | (Base & { type: "string"; enum?: readonly string[] })
  | (Base & { type: "boolean" })
  | (Base & { type: "array"; items: ParamSpec })
  /** beliebiger JSON-Wert; geprüft wird er vom Kommando selbst (z. B. Szene, Rolle, Material) */
  | (Base & { type: "json" });

export type ParamsSpec = Readonly<Record<string, ParamSpec>>;

/** SI-Einheit je Größe (Dokumentation und Zahlen ohne Einheit) */
export const SI_UNIT: Record<QuantityKind, string> = {
  length: "m",
  angle: "rad",
  temperature: "K",
  power: "W/m",
  conductivity: "W/(m·K)",
  density: "kg/m³",
  specificHeat: "J/(kg·K)",
  heatTransferCoefficient: "W/(m²·K)",
  heatFlux: "W/m²",
  velocity: "m/s",
  volumeFlow: "m²/s",
  fraction: "1",
  moisture: "kg/kg",
  time: "s",
};

export interface ValidateContext {
  /** Szenentiefe für Leistungen in W, m */
  depth?: number;
}

const fail = (path: string, msg: string): never => {
  throw new ApiError("invalid_params", `${path || "Parameter"}: ${msg}`, path);
};

/** Zahl mit Einheit: Dezimalkomma ohne Punkt → deutsch, sonst englisch. */
function parseUnitText(text: string, q: QuantityKind, ctx: ValidateContext): number | null {
  const locale: NumberLocale = text.includes(",") && !text.includes(".") ? "de" : "en";
  return parseQuantity(text, q, locale, { unit: SI_UNIT[q], depth: ctx.depth ?? 1 });
}

/** Zahl (SI) oder Text mit Einheit, z. B. in json-Parametern (Behälter, Task_31). */
export function quantityParam(v: unknown, q: QuantityKind, path: string, ctx: ValidateContext = {}): number {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string") {
    const n = parseUnitText(v, q, ctx);
    if (n !== null) return n;
  }
  return fail(path, `Zahl (${SI_UNIT[q]}) oder Größe mit Einheit erwartet`);
}

function check(v: unknown, s: ParamSpec, path: string, ctx: ValidateContext): unknown {
  switch (s.type) {
    case "number": {
      let x: number | null = null;
      if (typeof v === "number") x = v;
      else if (typeof v === "string" && s.quantity) x = parseUnitText(v, s.quantity, ctx);
      if (x === null) {
        return fail(
          path,
          s.quantity ? `Zahl (${SI_UNIT[s.quantity]}) oder Text mit Einheit erwartet` : "Zahl erwartet",
        );
      }
      if (!Number.isFinite(x)) return fail(path, "endliche Zahl erwartet");
      if (s.quantity === "temperature" && !(x > 0)) return fail(path, "Temperatur muss über 0 K liegen");
      if (s.integer && !Number.isInteger(x)) return fail(path, "ganze Zahl erwartet");
      if (s.min !== undefined && x < s.min) return fail(path, `muss ≥ ${s.min} sein`);
      if (s.max !== undefined && x > s.max) return fail(path, `muss ≤ ${s.max} sein`);
      return x;
    }
    case "string":
      if (typeof v !== "string") return fail(path, "Text erwartet");
      if (s.enum && !s.enum.includes(v)) return fail(path, `erlaubt: ${s.enum.join(", ")}`);
      return v;
    case "boolean":
      if (typeof v !== "boolean") return fail(path, "true oder false erwartet");
      return v;
    case "array":
      if (!Array.isArray(v)) return fail(path, "Liste erwartet");
      return v.map((x, i) => check(x, s.items, `${path}[${i}]`, ctx));
    case "json":
      if (v === undefined) return fail(path, "Wert erwartet");
      return structuredClone(v);
  }
}

/** Prüft ein Parameterobjekt und liefert die Werte in SI (wirft ApiError „invalid_params“ mit Pfad). */
export function validateParams(
  params: unknown,
  spec: ParamsSpec,
  ctx: ValidateContext,
): Record<string, unknown> {
  const p = params === undefined || params === null ? {} : params;
  if (typeof p !== "object" || Array.isArray(p)) return fail("", "Objekt mit benannten Parametern erwartet");
  const obj = p as Record<string, unknown>;
  for (const k of Object.keys(obj)) {
    if (!Object.hasOwn(spec, k))
      fail(k, `unbekannter Parameter (erlaubt: ${Object.keys(spec).join(", ") || "keine"})`);
  }
  const out: Record<string, unknown> = {};
  for (const [k, s] of Object.entries(spec)) {
    const v = obj[k];
    if (v === undefined) {
      if (!s.optional) fail(k, "fehlt");
      continue;
    }
    out[k] = check(v, s, k, ctx);
  }
  return out;
}

/** Beschreibung mit Einheit (Dokumentation, JSON-Schema). */
export function describeParam(s: ParamSpec): string {
  if (s.type === "number" && s.quantity)
    return `${s.description} [${SI_UNIT[s.quantity]} oder Text mit Einheit]`;
  return s.description;
}

function jsonSchemaOf(s: ParamSpec): Record<string, unknown> {
  const d = { description: describeParam(s) };
  switch (s.type) {
    case "number": {
      const base: Record<string, unknown> = { type: s.integer ? "integer" : "number" };
      if (s.min !== undefined) base.minimum = s.min;
      if (s.max !== undefined) base.maximum = s.max;
      return s.quantity ? { ...d, anyOf: [base, { type: "string" }] } : { ...d, ...base };
    }
    case "string":
      return s.enum ? { ...d, type: "string", enum: [...s.enum] } : { ...d, type: "string" };
    case "boolean":
      return { ...d, type: "boolean" };
    case "array":
      return { ...d, type: "array", items: jsonSchemaOf(s.items) };
    case "json":
      return { ...d };
  }
}

/** JSON-Schema (Draft 2020-12, Objekt) eines Parametersatzes. */
export function toJsonSchema(spec: ParamsSpec): Record<string, unknown> {
  const properties: Record<string, unknown> = {};
  const required: string[] = [];
  for (const [k, s] of Object.entries(spec)) {
    properties[k] = jsonSchemaOf(s);
    if (!s.optional) required.push(k);
  }
  return { type: "object", properties, required, additionalProperties: false };
}
