// HTML-Formatierer des Berichts (Task_29): eine eigenständige Datei (keine externen Ressourcen; Bilder als
// data:-URL, Graph als Inline-SVG), Druck-Stylesheet für A4/Letter. Die Vorschau im Dialog ist dieselbe Ausgabe
// in einem iframe (sandbox). Alle Nutzertexte maskiert; die Szene liegt als JSON-Block und als Download bei.
import type { AccuracyLevel } from "../../sim/balance";
import type { Block, Cell, ReportModel } from "../model";
import { reportText } from "../texts";
import { REPORT_THEME } from "../theme";
import { base64, htmlEscape as esc, isWebUrl, utf8 } from "./encode";

/** Form je Ampelstufe (nie nur Farbe): Kreis, Dreieck, Quadrat */
export const LEVEL_SHAPE: Record<AccuracyLevel, string> = { ok: "●", warn: "▲", error: "■", none: "○" };

const C = REPORT_THEME.color;
const S = REPORT_THEME.size;

function css(paper: "A4" | "Letter"): string {
  return `
@page { size: ${paper === "A4" ? "A4" : "letter"}; margin: ${REPORT_THEME.marginMm}mm; }
* { box-sizing: border-box; }
body { margin: 0 auto; max-width: 180mm; padding: 12mm 0; font-family: Roboto, "Segoe UI", Helvetica, Arial, sans-serif; font-size: ${S.body}pt; line-height: 1.4; color: ${C.text}; background: #FFFFFF; }
header { border-bottom: 1px solid ${C.borderStrong}; margin-bottom: 10pt; padding-bottom: 6pt; display: flex; gap: 12pt; align-items: flex-start; }
header img { max-height: 40pt; max-width: 120pt; }
h1 { font-size: ${S.title}pt; font-weight: 500; margin: 0 0 4pt; }
h2 { font-size: ${S.h1}pt; font-weight: 500; margin: 16pt 0 6pt; break-after: avoid; }
p.meta { color: ${C.textSecondary}; margin: 0; }
.warnings { border: 1px solid ${C.warn}; background: ${C.warnSubtle}; padding: 6pt 8pt; margin: 8pt 0; break-inside: avoid; }
.warnings strong { display: block; margin-bottom: 2pt; }
.warnings ul { margin: 0; padding-left: 14pt; }
table { border-collapse: collapse; width: 100%; font-size: ${S.table}pt; margin: 4pt 0 8pt; font-variant-numeric: tabular-nums; }
thead { display: table-header-group; }
tr { break-inside: avoid; }
th, td { border-bottom: 1px solid ${C.border}; padding: 3pt 5pt; text-align: left; vertical-align: top; }
th { background: ${C.headerFill}; font-weight: 500; }
td.num, th.num { text-align: right; }
table.kv th { width: 38%; background: none; font-weight: 400; color: ${C.textSecondary}; }
figure { margin: 6pt 0 10pt; break-inside: avoid; }
figure img, figure svg { max-width: 100%; height: auto; display: block; }
figcaption { color: ${C.textSecondary}; font-size: ${S.small + 0.5}pt; margin-top: 3pt; }
.tone-warn { color: ${C.warn}; } .tone-error { color: ${C.error}; }
.verdict { display: inline-block; padding: 2pt 8pt; border: 1px solid; font-weight: 500; margin: 2pt 0 4pt; }
.lvl-ok { color: ${C.ok}; background: ${C.okSubtle}; } .lvl-warn { color: ${C.warn}; background: ${C.warnSubtle}; }
.lvl-error { color: ${C.error}; background: ${C.errorSubtle}; } .lvl-none { color: ${C.textMuted}; }
a { color: ${C.accent}; overflow-wrap: anywhere; }
footer { margin-top: 18pt; border-top: 1px solid ${C.border}; padding-top: 4pt; color: ${C.textMuted}; font-size: ${S.small}pt; }
.notes { white-space: pre-wrap; }
@media print { body { padding: 0; max-width: none; } a { color: ${C.text}; } }
`;
}

const link = (text: string, url?: string) =>
  isWebUrl(url) ? `<a href="${esc(url)}" rel="noopener noreferrer">${esc(text)}</a>` : esc(text);

/**
 * Tabellenzelle; Markierungen des Vergleichsberichts (Task_54) nur, wenn gesetzt – Einzelbericht unverändert:
 * bester Wert fett mit ★ + Text, Stufe als Form + Text (nie Farbe allein).
 */
function tableCell(m: ReportModel, c: Cell, num: boolean): string {
  const classes = [num ? "num" : "", c.mark === "best" ? "is-best" : ""].filter(Boolean).join(" ");
  const attr = classes ? ` class="${classes}"` : "";
  let body = esc(c.text);
  if (c.level) body = `<span class="lvl lvl-${c.level}">${LEVEL_SHAPE[c.level]} ${body}</span>`;
  if (c.mark === "best")
    body += ` <strong class="best">★ ${esc(reportText(m.language, "cmp.best"))}</strong>`;
  return `<td${attr}>${body}</td>`;
}

/** Zusatzstil nur für den Vergleichsbericht (der Einzelbericht bleibt bytegleich) */
const COMPARE_CSS = `
td.is-best { font-weight: 500; }
strong.best { font-weight: 500; color: ${C.text}; white-space: nowrap; }
span.lvl { display: inline-block; padding: 0 4pt; white-space: nowrap; }
`;

function block(m: ReportModel, b: Block): string {
  switch (b.kind) {
    case "kv":
      return `<table class="kv"><tbody>${b.rows
        .map(
          (r) =>
            `<tr data-key="${esc(r.key)}"><th>${esc(r.label)}</th><td>${link(r.value.text, r.url)}</td></tr>`,
        )
        .join("")}</tbody></table>`;
    case "table": {
      const cls = (i: number) => (b.numeric[i] ? ' class="num"' : "");
      return `<table data-table="${esc(b.id)}"><thead><tr>${b.columns
        .map((c, i) => `<th${cls(i)}>${esc(c)}</th>`)
        .join("")}</tr></thead><tbody>${b.rows
        .map((r) => `<tr>${r.map((c, i) => tableCell(m, c, b.numeric[i] === true)).join("")}</tr>`)
        .join("")}</tbody></table>`;
    }
    case "text":
      return `<p${b.tone ? ` class="tone-${b.tone}"` : ""}>${esc(b.text)}</p>`;
    case "list":
      return `<ul>${b.items.map((i) => `<li>${link(i.text, i.url)}</li>`).join("")}</ul>`;
    case "figure": {
      const f = m.figures[b.index];
      if (!f) return "";
      return `<figure><img alt="${esc(b.caption)}" width="${f.width}" height="${f.height}" src="data:image/png;base64,${base64(f.png)}"><figcaption>${esc(b.caption)}</figcaption></figure>`;
    }
    case "figures": {
      // Task_85: Bilder nebeneinander, umbrechend (Stil inline, damit das Stylesheet des Einzelberichts gleich bleibt)
      const cols = Math.max(1, Math.min(3, b.items.length));
      const cell = `margin: 0; flex: 0 0 calc(${(100 / cols).toFixed(2)}% - 6pt); break-inside: avoid;`;
      const items = b.items
        .map((it) => {
          const f = it.index === null ? undefined : m.figures[it.index];
          return f
            ? `<figure style="${cell}"><img alt="${esc(it.caption)}" width="${f.width}" height="${f.height}" src="data:image/png;base64,${base64(f.png)}"><figcaption>${esc(it.caption)}</figcaption></figure>`
            : `<figure style="${cell}"><p class="tone-warn">${esc(it.caption)}</p></figure>`;
        })
        .join("");
      return `<div data-figures="${esc(b.id)}"><div style="display: flex; flex-wrap: wrap; gap: 6pt;">${items}</div><p class="meta">${esc(b.caption)}</p></div>`;
    }
    case "svg":
      return `<figure data-svg="${esc(b.id)}">${b.svg}<figcaption>${esc(b.caption)}</figcaption></figure>`;
    case "verdict":
      return `<div class="verdict lvl-${b.level}" data-level="${b.level}">${LEVEL_SHAPE[b.level]} ${esc(b.label)}</div><table data-table="verdict"><thead><tr><th>${esc(
        reportText(m.language, "accuracy.criterion"),
      )}</th><th class="num">${esc(reportText(m.language, "accuracy.value"))}</th><th>${esc(
        reportText(m.language, "accuracy.threshold"),
      )}</th><th>${esc(reportText(m.language, "accuracy.rating"))}</th></tr></thead><tbody>${b.rows
        .map(
          (r) =>
            `<tr><td>${esc(r.label)}</td><td class="num">${esc(r.value.text)}</td><td>${esc(r.threshold)}</td><td class="lvl-${r.level}">${LEVEL_SHAPE[r.level]} ${esc(r.levelLabel)}</td></tr>`,
        )
        .join("")}</tbody></table>`;
  }
}

/** JSON sicher in <script type="application/json"> (kein „</script>“, kein „<!--“) */
const scriptJson = (s: string) =>
  s.replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026");

export function reportHtml(m: ReportModel): string {
  const t = (k: Parameters<typeof reportText>[1], v?: Record<string, string | number>) =>
    reportText(m.language, k, v);
  const meta = [m.author, m.date].filter(Boolean).map(esc).join(" · ");
  const logo = m.logo ? `<img alt="" src="data:image/png;base64,${base64(m.logo.png)}">` : "";
  const sections = m.sections
    .map((s) => {
      let body = s.blocks.map((b) => block(m, b)).join("\n");
      if (s.id === "notes") body = body.replace(/^<p>/, '<p class="notes">');
      if (s.id === "appendix") {
        body += `<p>${esc(t("appendix.where", { where: t("appendix.whereHtml") }))}</p><ul>${m.attachments
          .map(
            (a) =>
              `<li><a download="${esc(a.name)}" href="data:${a.mimeType};charset=utf-8;base64,${base64(utf8(a.text))}">${esc(t("appendix.download"))}: ${esc(a.name)}</a></li>`,
          )
          .join("")}</ul>`;
      }
      return `<section id="${s.id}"><h2>${esc(s.title)}</h2>\n${body}</section>`;
    })
    .join("\n");
  const scene = m.attachments.find((a) => a.mimeType === "application/json");
  const warnings = m.warnings.length
    ? `<div class="warnings" role="note"><strong>${esc(t("head.warnings"))}</strong><ul>${m.warnings
        .map((w) => `<li>${esc(w)}</li>`)
        .join("")}</ul></div>`
    : "";
  return `<!DOCTYPE html>
<html lang="${m.language}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="generator" content="Heat2D ${esc(m.appVersion)}">
<meta name="created" content="${esc(m.created)}">
<title>${esc(m.title)}</title>
<style>${css(m.paper)}${m.kind === "compare" ? COMPARE_CSS : ""}</style>
</head>
<body>
<header>${logo}<div><h1>${esc(m.title)}</h1><p class="meta">${meta}</p></div></header>
${warnings}
${sections}
<footer>${esc(m.footer)}</footer>
${scene ? `<script type="application/json" id="heat2d-scene">${scriptJson(scene.text)}</script>` : ""}
</body>
</html>
`;
}
