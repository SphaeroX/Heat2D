// buildCompareReport (Task_54): Projekt + Auswahl → Berichtsmodell „Vergleich“. Rein und synchron; gleiche
// Eingabe ergibt dasselbe Modell (einziger Zeitstempel: input.now). Die Bilder liegen fertig in der Eingabe
// (`compareFigures`), die Ausgabe übernehmen die Format-Schreiber des Einzelberichts.
import { compareTable } from "../../core/project/compare";
import { choiceTableFilter, resolveChoice } from "../../core/project/compare-choice";
import { resultStatus, runSettingsOf } from "../../core/project/results";
import { PROJECT_FILE_EXTENSION, serializeProject } from "../../core/project/serialize";
import type { ProjectCase } from "../../core/project/types";
import { safeBase } from "../file-name";
import type { ReportAttachment, ReportModel, ReportSection } from "../model";
import { reportDate } from "../sections/scene";
import {
  type CompareReportInput,
  type CompareReportOptions,
  type CompareSectionId,
  orderCompareSections,
} from "./model";
import { optimizationSection } from "./optimization";
import { compareCsvText, textsOf } from "./rows";
import {
  appendixSection,
  assumptionsSection,
  type CompareContext,
  caseSection,
  compareWarnings,
  differencesSection,
  headSection,
  imagesSection,
  notesSection,
  overviewSection,
  sensorsSection,
} from "./sections";

export function compareContext(input: CompareReportInput, options: CompareReportOptions): CompareContext {
  const lang = options.language;
  const p = input.project;
  const settings = runSettingsOf(p);
  const cases = input.ids
    .map((id) => p.cases.find((c) => c.id === id))
    .filter((c): c is ProjectCase => c !== undefined);
  const status = Object.fromEntries(cases.map((c) => [c.id, resultStatus(c, settings)]));
  const directions = { ...input.directions };
  if (input.target) directions[input.target.key] = input.target.direction;
  const entries = cases.map((c) => ({
    id: c.id,
    name: c.name,
    status: status[c.id] ?? "missing",
    ...(c.result ? { result: c.result } : {}),
  }));
  // Task_85: Tabellen nach der Auswahl gefiltert, die Rangfolge nach der Zielgröße aus allen Zeilen
  const rankTable = compareTable(entries, { reference: input.reference, directions });
  const filter = choiceTableFilter(input.choice);
  const table =
    filter.groups || filter.sensors
      ? compareTable(entries, { reference: input.reference, directions, ...filter })
      : rankTable;
  return {
    input,
    options,
    lang,
    t: textsOf(lang),
    table,
    rankTable,
    choice: resolveChoice(input.choice),
    cases,
    status,
    name: (id) => p.cases.find((c) => c.id === id)?.name ?? id ?? "",
  };
}

export function compareAttachments(ctx: CompareContext): ReportAttachment[] {
  const p = ctx.input.project;
  const base = safeBase(p.name, ctx.lang === "de" ? "projekt" : "project");
  return [
    { name: `${base}${PROJECT_FILE_EXTENSION}`, mimeType: "application/json", text: serializeProject(p) },
    {
      name: `${base}-${ctx.lang === "de" ? "vergleich" : "comparison"}.csv`,
      mimeType: "text/csv",
      text: compareCsvText(ctx.table, ctx.lang, ctx.input.units.temperature, ctx.name),
    },
  ];
}

export function buildCompareReport(input: CompareReportInput, options: CompareReportOptions): ReportModel {
  const ctx = compareContext(input, options);
  const attachments = compareAttachments(ctx);
  const make: Record<CompareSectionId, () => ReportSection[]> = {
    head: () => [headSection(ctx)],
    overview: () => [overviewSection(ctx)],
    images: () => {
      const s = imagesSection(ctx);
      return s ? [s] : [];
    },
    cases: () => ctx.cases.map((c) => caseSection(ctx, c)),
    differences: () => [differencesSection(ctx)],
    sensors: () => [sensorsSection(ctx)],
    optimization: () => {
      const s = optimizationSection(ctx);
      return s ? [s] : [];
    },
    assumptions: () => [assumptionsSection(ctx)],
    notes: () => {
      const s = notesSection(ctx);
      return s ? [s] : [];
    },
    appendix: () => [appendixSection(ctx, attachments)],
  };
  const sections = orderCompareSections(options.sections).flatMap((id) => make[id]());
  const title = options.title.trim() || ctx.t("cmp.defaultTitle");
  return {
    format: "heat2d-report",
    version: 1,
    kind: "compare",
    language: options.language,
    paper: options.paper,
    title,
    author: options.author.trim(),
    date: reportDate(input.now, options.language),
    created: input.now.toISOString(),
    appVersion: input.app.version,
    sceneName: input.project.name,
    warnings: compareWarnings(ctx),
    sections,
    figures: input.figures,
    attachments,
    shareUrl: null,
    checksum: input.checksum,
    footer: `Heat2D ${input.app.version} · ${title}`,
    logo: options.logo,
  };
}
