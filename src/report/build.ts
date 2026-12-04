// buildReport (Task_29): Momentaufnahme + Optionen → Berichtsmodell. Rein und synchron; gleiche Eingabe ergibt
// dasselbe Modell (einziger Zeitstempel: input.now).

import { sceneSensors } from "../core/scene/sensors";
import { SCENE_FILE_EXTENSION, serializeScene } from "../core/scene/serialize";
import { sensorCsv } from "../sim/sensors/csv";
import { safeBase } from "./file-name";
import type { ReportAttachment, ReportInput, ReportModel, ReportSection, SectionId } from "./model";
import { orderSections, type ReportOptions } from "./options";
import { accuracySection, derive, mandatoryWarnings } from "./sections/accuracy";
import { sectionContext } from "./sections/common";
import { materialsSection } from "./sections/materials";
import { appendixSection, assumptionsSection, figuresSection, notesSection } from "./sections/other";
import { bodiesSection, headSection, reportDate, sceneSection } from "./sections/scene";
import { sensorsSection } from "./sections/sensors";
import { reportText } from "./texts";

export function reportAttachments(input: ReportInput): ReportAttachment[] {
  const base = safeBase(input.doc.name, "szene");
  const out: ReportAttachment[] = [
    { name: `${base}${SCENE_FILE_EXTENSION}`, mimeType: "application/json", text: serializeScene(input.doc) },
  ];
  const sensors = sceneSensors(input.doc);
  if (input.log && input.log.length > 0 && sensors.length > 0)
    out.push({
      name: `${base}-sensoren.csv`,
      mimeType: "text/csv",
      text: sensorCsv(input.log, sensors, input.units),
    });
  return out;
}

export function buildReport(input: ReportInput, options: ReportOptions): ReportModel {
  const ctx = sectionContext(input, options);
  const der = derive(ctx);
  const attachments = reportAttachments(input);
  const make: Record<SectionId, () => ReportSection | null> = {
    head: () => headSection(ctx),
    scene: () => sceneSection(ctx),
    bodies: () => bodiesSection(ctx),
    materials: () => materialsSection(ctx),
    figures: () => figuresSection(ctx),
    sensors: () => sensorsSection(ctx),
    accuracy: () => accuracySection(ctx, der),
    assumptions: () => assumptionsSection(ctx),
    notes: () => notesSection(ctx),
    appendix: () => appendixSection(ctx, attachments),
  };
  const sections = orderSections(options.sections).flatMap((id) => {
    const s = make[id]();
    return s ? [s] : [];
  });
  const title = options.title.trim() || reportText(options.language, "head.defaultTitle");
  return {
    format: "heat2d-report",
    version: 1,
    language: options.language,
    paper: options.paper,
    title,
    author: options.author.trim(),
    date: reportDate(input.now, options.language),
    created: input.now.toISOString(),
    appVersion: input.app.version,
    sceneName: input.doc.name,
    warnings: mandatoryWarnings(ctx, der),
    sections,
    figures: input.figures,
    attachments,
    shareUrl: input.shareUrl,
    checksum: input.checksum,
    footer: `Heat2D ${input.app.version} · ${title}`,
    logo: options.logo,
  };
}
