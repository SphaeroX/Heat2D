// Berichtsoptionen (Task_29) und ihre Browser-Einstellung `heat2d.report` (ohne Notizen und Titel: die gehören
// zum einzelnen Bericht). Rein, ohne DOM.
import { type Paper, SECTION_IDS, type SectionId, TEMPLATES, type TemplateId } from "./model";
import type { ReportLanguage } from "./texts";

export type ReportFormat = "pdf" | "html" | "markdown" | "json";
export const REPORT_FORMATS: readonly ReportFormat[] = ["pdf", "html", "markdown", "json"];

export interface ReportOptions {
  language: ReportLanguage;
  paper: Paper;
  template: TemplateId;
  /** gewählte Abschnitte (Reihenfolge egal, wird nach SECTION_IDS geordnet) */
  sections: readonly SectionId[];
  title: string;
  author: string;
  notes: string;
  logo: { png: Uint8Array; width: number; height: number } | null;
}

export function defaultReportOptions(language: ReportLanguage): ReportOptions {
  return {
    language,
    paper: "A4",
    template: "full",
    sections: TEMPLATES.full,
    title: "",
    author: "",
    notes: "",
    logo: null,
  };
}

/** Abschnitte in fester Reihenfolge, ohne Duplikate. */
export function orderSections(ids: readonly SectionId[]): SectionId[] {
  const set = new Set(ids);
  return SECTION_IDS.filter((s) => set.has(s));
}

export const isSectionId = (s: unknown): s is SectionId =>
  typeof s === "string" && (SECTION_IDS as readonly string[]).includes(s);

/** gemerkte Einstellung (Browser): Sprache, Papier, Vorlage, Abschnitte, Format, Autor */
export interface ReportSettings {
  language?: ReportLanguage;
  paper: Paper;
  template: TemplateId;
  sections: SectionId[];
  format: Exclude<ReportFormat, "json">;
  author: string;
}

export const REPORT_SETTINGS_KEY = "heat2d.report";

export function parseReportSettings(raw: string | null): ReportSettings {
  const def: ReportSettings = {
    paper: "A4",
    template: "full",
    sections: [...TEMPLATES.full],
    format: "pdf",
    author: "",
  };
  if (!raw) return def;
  try {
    const o = JSON.parse(raw) as Record<string, unknown>;
    const out = { ...def };
    if (o.language === "de" || o.language === "en") out.language = o.language;
    if (o.paper === "A4" || o.paper === "Letter") out.paper = o.paper;
    if (o.template === "short" || o.template === "full") out.template = o.template;
    if (Array.isArray(o.sections)) out.sections = orderSections(o.sections.filter(isSectionId));
    if (o.format === "pdf" || o.format === "html" || o.format === "markdown") out.format = o.format;
    if (typeof o.author === "string") out.author = o.author.slice(0, 200);
    return out;
  } catch {
    return def;
  }
}

export function serializeReportSettings(s: ReportSettings): string {
  return JSON.stringify(s);
}
