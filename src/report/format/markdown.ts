// Markdown-Formatierer des Berichts (Task_29): bericht.md (bzw. report.md) mit Bildern als Dateien,
// Szene und Sensor-CSV im Archiv; ZIP mit fflate. Nutzertexte für Markdown maskiert (Tabellen spaltenrein).
import { zipSync } from "fflate";
import type { Block, Cell, ReportModel } from "../model";
import { reportText } from "../texts";
import { utf8 } from "./encode";
import { LEVEL_SHAPE } from "./html";

export interface ReportFile {
  path: string;
  bytes: Uint8Array;
}

/** Markdown-Sonderzeichen maskieren; Zeilenumbrüche in Zellen → Leerzeichen */
export const mdEscape = (s: string): string => s.replace(/[\\`*_[\]<>|#]/g, (c) => `\\${c}`);
const mdCell = (s: string) => mdEscape(s.replace(/\r?\n/g, " "));
const mdLink = (text: string, url?: string) =>
  url && /^https?:\/\//i.test(url)
    ? `[${mdEscape(text)}](<${url.replace(/[<>\s]/g, encodeURIComponent)}>)`
    : mdEscape(text);

function table(columns: string[], numeric: boolean[], rows: string[][], escaped = false): string {
  const head = `| ${columns.map(mdCell).join(" | ")} |`;
  const sep = `|${numeric.map((n) => (n ? " ---: " : " --- ")).join("|")}|`;
  const cell = escaped ? (c: string) => c : mdCell;
  return [head, sep, ...rows.map((r) => `| ${r.map(cell).join(" | ")} |`)].join("\n");
}

/** Zelle mit Markierungen des Vergleichsberichts (Task_54): Stufe als Form + Text, bester Wert fett mit ★ */
function markedCell(m: ReportModel, c: Cell): string {
  let s = mdCell(c.text);
  if (c.level) s = `${LEVEL_SHAPE[c.level]} ${s}`;
  if (c.mark === "best") s += ` **★ ${mdEscape(reportText(m.language, "cmp.best"))}**`;
  return s;
}

export function reportMarkdownFiles(m: ReportModel): ReportFile[] {
  const t = (k: Parameters<typeof reportText>[1], v?: Record<string, string | number>) =>
    reportText(m.language, k, v);
  const img = m.language === "de" ? "bilder" : "images";
  const files: ReportFile[] = [];
  const out: string[] = [`# ${mdEscape(m.title)}`, ""];
  const meta = [m.author, m.date].filter(Boolean).map(mdEscape).join(" · ");
  if (meta) out.push(meta, "");
  if (m.logo) {
    files.push({ path: `${img}/logo.png`, bytes: m.logo.png });
    out.push(`![](${img}/logo.png)`, "");
  }
  if (m.warnings.length) {
    out.push(`> **${mdEscape(t("head.warnings"))}**`, ">");
    for (const w of m.warnings) out.push(`> - ${mdEscape(w)}`);
    out.push("");
  }
  const block = (b: Block): string => {
    switch (b.kind) {
      case "kv":
        return table(
          ["", ""],
          [false, false],
          b.rows.map((r) => [r.label, r.value.text]),
        );
      case "table":
        return table(
          b.columns,
          b.numeric,
          b.rows.map((r) => r.map((c) => markedCell(m, c))),
          true,
        );
      case "text":
        return b.text
          .split(/\r?\n/)
          .map((l) => mdEscape(l))
          .join("  \n");
      case "list":
        return b.items.map((i) => `- ${mdLink(i.text, i.url)}`).join("\n");
      case "figure": {
        const f = m.figures[b.index];
        if (!f) return "";
        const path = `${img}/feld-${b.index + 1}.png`;
        if (!files.some((x) => x.path === path)) files.push({ path, bytes: f.png });
        return `![${mdEscape(b.caption)}](${path})\n\n*${mdEscape(b.caption)}*`;
      }
      case "figures": {
        // Task_85: Bilder in einer Zeile (Renderer brechen um), Bild je Index nur einmal im ZIP
        const parts = b.items.map((it) => {
          const f = it.index === null ? undefined : m.figures[it.index];
          if (!f || it.index === null) return `*${mdEscape(it.caption)}*`;
          const path = `${img}/feld-${it.index + 1}.png`;
          if (!files.some((x) => x.path === path)) files.push({ path, bytes: f.png });
          return `![${mdEscape(it.caption)}](${path})`;
        });
        const names = b.items.map((it) => mdEscape(it.caption)).join(" · ");
        return `${parts.join(" ")}\n\n*${mdEscape(b.caption)}* (${names})`;
      }
      case "svg": {
        const path = `${img}/${b.id}.svg`;
        files.push({ path, bytes: utf8(b.svg) });
        return `![${mdEscape(b.caption)}](${path})\n\n*${mdEscape(b.caption)}*`;
      }
      case "verdict":
        return [
          `**${LEVEL_SHAPE[b.level]} ${mdEscape(b.label)}**`,
          "",
          table(
            [t("accuracy.criterion"), t("accuracy.value"), t("accuracy.threshold"), t("accuracy.rating")],
            [false, true, false, false],
            b.rows.map((r) => [
              r.label,
              r.value.text,
              r.threshold,
              `${LEVEL_SHAPE[r.level]} ${r.levelLabel}`,
            ]),
          ),
        ].join("\n");
    }
  };
  for (const s of m.sections) {
    out.push(`## ${mdEscape(s.title)}`, "");
    for (const b of s.blocks) out.push(block(b), "");
    if (s.id === "appendix") {
      out.push(mdEscape(t("appendix.where", { where: t("appendix.whereZip") })), "");
      for (const a of m.attachments) out.push(`- [${mdEscape(a.name)}](${encodeURI(a.name)})`);
      out.push("");
    }
  }
  out.push("---", "", mdEscape(m.footer), "");
  for (const a of m.attachments) files.push({ path: a.name, bytes: utf8(a.text) });
  const main = m.language === "de" ? "bericht.md" : "report.md";
  return [{ path: main, bytes: utf8(out.join("\n")) }, ...files];
}

/** ZIP aller Dateien (feste Zeitstempel → gleiche Eingabe, gleiche Bytes) */
export function reportZip(files: readonly ReportFile[], created: string): Uint8Array {
  const mtime = new Date(created);
  const entries: Record<string, [Uint8Array, { mtime: Date }]> = {};
  for (const f of files) entries[f.path] = [f.bytes, { mtime }];
  return zipSync(entries, { level: 6 });
}
