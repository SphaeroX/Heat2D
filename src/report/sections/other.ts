// Abschnitte „Ergebnisbilder“, „Annahmen und Grenzen“, „Notizen“ und „Anhang“ (Task_29).
import { formatSimTime } from "../../core/format/number";
import type { Block, ListItem, ReportAttachment, ReportSection } from "../model";
import { num, type SectionContext, tempText } from "./common";

export function figuresSection(ctx: SectionContext): ReportSection {
  const { input, t, lang } = ctx;
  const blocks: Block[] = input.figures.length
    ? input.figures.map((f, index) => ({
        kind: "figure" as const,
        index,
        caption: t("figures.caption", {
          t: formatSimTime(f.time, lang),
          scale: f.scale,
          lo: tempText(ctx, f.lo),
          hi: tempText(ctx, f.hi),
        }),
      }))
    : [{ kind: "text", text: t("figures.none") }];
  return { id: "figures", title: t("section.figures"), blocks };
}

export function assumptionsSection(ctx: SectionContext): ReportSection {
  const { input, t, lang } = ctx;
  const d = input.doc;
  const items: ListItem[] = [{ text: t("assume.depth", { depth: `${num(d.depth ?? 1, lang)} m` }) }];
  items.push({ text: t("assume.properties") }, { text: t("assume.contact") });
  if (d.flow) items.push({ text: t("assume.flow") });
  if (d.radiation) items.push({ text: t("assume.radiation") });
  if (d.sun) items.push({ text: t("assume.sun") });
  if (input.stats?.backend === "gpu") items.push({ text: t("assume.gpu") });
  items.push({ text: t("assume.grid") }, { text: t("assume.validation") }, { text: t("assume.noStandard") });
  return { id: "assumptions", title: t("section.assumptions"), blocks: [{ kind: "list", items }] };
}

export function notesSection(ctx: SectionContext): ReportSection | null {
  const text = ctx.options.notes.trim();
  if (!text) return null;
  return { id: "notes", title: ctx.t("section.notes"), blocks: [{ kind: "text", text }] };
}

export function appendixSection(ctx: SectionContext, attachments: ReportAttachment[]): ReportSection {
  const { t } = ctx;
  const label = (a: ReportAttachment) =>
    a.mimeType === "text/csv" ? t("appendix.csv") : t("appendix.scene");
  return {
    id: "appendix",
    title: t("section.appendix"),
    blocks: [{ kind: "list", items: attachments.map((a) => ({ text: `${a.name} – ${label(a)}` })) }],
  };
}
