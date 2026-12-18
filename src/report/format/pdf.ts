// PDF-Formatierer des Berichts (Task_29): Berichtsmodell → pdfmake-Dokumentdefinition (rein, ohne pdfmake;
// Unit-Test auf Struktur). Erzeugt wird mit renderPdf (pdf-render.ts, dynamischer Import). Tabellen mit
// wiederholtem Kopf, Fußzeile mit Seitenzahl, Szene und CSV als eingebettete Dateien, QR des Teilen-Links nur
// bis 1 200 Zeichen. Ampel als Form (Kreis, Dreieck, Quadrat) + Text, nie nur Farbe.
import type { AccuracyLevel } from "../../sim/balance";
import type { Block, Cell, ReportModel } from "../model";
import { reportText } from "../texts";
import { REPORT_THEME } from "../theme";
import { base64, isWebUrl, utf8 } from "./encode";

/** längster Teilen-Link, der noch als QR-Code in den Kopf kommt (gedruckt lesbar) */
export const QR_MAX_LINK = 1200;

const C = REPORT_THEME.color;
const S = REPORT_THEME.size;
const MM = 72 / 25.4;
const LEVEL_COLOR: Record<AccuracyLevel, string> = {
  ok: C.ok,
  warn: C.warn,
  error: C.error,
  none: C.textMuted,
};

// biome-ignore lint/suspicious/noExplicitAny: Dokumentdefinition von pdfmake ist frei geformt
type Node = any;

/** Ampelform als Vektor (6 pt) */
export function levelShape(level: AccuracyLevel): Node {
  const color = LEVEL_COLOR[level];
  const shape =
    level === "ok"
      ? { type: "ellipse", x: 3, y: 4, r1: 3, r2: 3, color }
      : level === "warn"
        ? {
            type: "polyline",
            closePath: true,
            points: [
              { x: 3, y: 1 },
              { x: 6, y: 7 },
              { x: 0, y: 7 },
            ],
            color,
          }
        : level === "error"
          ? { type: "rect", x: 0, y: 1, w: 6, h: 6, color }
          : { type: "ellipse", x: 3, y: 4, r1: 3, r2: 3, lineColor: color, lineWidth: 0.75 };
  return { canvas: [shape], width: 9 };
}

/** Stern „bester Wert“ als Vektor (7 pt; Roboto hat kein ★) – Vergleichsbericht (Task_54) */
export function bestShape(): Node {
  const points = Array.from({ length: 10 }, (_, k) => {
    const r = k % 2 === 0 ? 3.5 : 1.5;
    const a = -Math.PI / 2 + (k * Math.PI) / 5;
    return { x: Number((3.5 + r * Math.cos(a)).toFixed(2)), y: Number((4.5 + r * Math.sin(a)).toFixed(2)) };
  });
  return { canvas: [{ type: "polyline", closePath: true, points, color: C.text }], width: 9 };
}

/**
 * Tabellenzelle; Markierungen des Vergleichsberichts nur, wenn gesetzt (Einzelbericht unverändert):
 * Stufe als Form + Text, bester Wert fett mit Stern + Text darunter.
 */
function tableCell(m: ReportModel, c: Cell, num: boolean): Node {
  const alignment = num ? "right" : "left";
  if (!c.level && !c.mark) return { text: c.text, alignment };
  if (c.level && !c.mark) return { columns: [levelShape(c.level), { text: c.text }], columnGap: 2 };
  return {
    stack: [
      { text: c.text, bold: true, alignment },
      {
        columns: [
          { text: "", width: "*" },
          bestShape(),
          { text: reportText(m.language, "cmp.best"), bold: true, width: "auto" },
        ],
        columnGap: 2,
      },
    ],
  };
}

const tableLayout = {
  hLineWidth: (i: number) => (i === 0 ? 0 : 0.5),
  vLineWidth: () => 0,
  hLineColor: () => C.border,
  paddingLeft: () => 4,
  paddingRight: () => 4,
  paddingTop: () => 2.5,
  paddingBottom: () => 2.5,
  fillColor: (row: number) => (row === 0 ? C.headerFill : null),
};

function blockNode(m: ReportModel, b: Block, contentWidth: number): Node {
  const t = (k: Parameters<typeof reportText>[1]) => reportText(m.language, k);
  switch (b.kind) {
    case "kv":
      return {
        table: {
          widths: ["38%", "*"],
          body: b.rows.map((r) => [
            { text: r.label, color: C.textSecondary },
            isWebUrl(r.url) ? { text: r.value.text, link: r.url, color: C.accent } : { text: r.value.text },
          ]),
        },
        layout: { ...tableLayout, fillColor: () => null },
        fontSize: S.table,
        margin: [0, 2, 0, 8],
      };
    case "table":
      return {
        table: {
          headerRows: 1,
          dontBreakRows: true,
          widths: b.columns.map(() => "auto"),
          body: [
            b.columns.map((c, i) => ({ text: c, bold: true, alignment: b.numeric[i] ? "right" : "left" })),
            ...b.rows.map((r) => r.map((c, i) => tableCell(m, c, b.numeric[i] === true))),
          ],
        },
        layout: tableLayout,
        fontSize: S.table,
        margin: [0, 2, 0, 8],
      };
    case "text":
      return {
        text: b.text,
        color: b.tone === "warn" ? C.warn : b.tone === "error" ? C.error : C.text,
        margin: [0, 0, 0, 6],
      };
    case "list":
      return {
        ul: b.items.map((i) => (isWebUrl(i.url) ? { text: i.text, link: i.url, color: C.accent } : i.text)),
        margin: [0, 0, 0, 6],
      };
    case "figure": {
      const f = m.figures[b.index];
      if (!f) return { text: "" };
      const w = Math.min(contentWidth, f.width);
      return {
        stack: [
          { image: `data:image/png;base64,${base64(f.png)}`, width: w },
          { text: b.caption, fontSize: S.small + 0.5, color: C.textSecondary, margin: [0, 3, 0, 0] },
        ],
        unbreakable: true,
        margin: [0, 4, 0, 10],
      };
    }
    case "figures": {
      // Task_85: Bilder nebeneinander, je Zeile höchstens drei, Zeilen einzeln unteilbar
      const cols = 3;
      const gap = 6;
      const w = (contentWidth - (cols - 1) * gap) / cols;
      const caption = (text: string) => ({
        text,
        fontSize: S.small + 0.5,
        color: C.textSecondary,
        margin: [0, 2, 0, 0],
      });
      const rows: Node[] = [];
      for (let i = 0; i < b.items.length; i += cols) {
        const part = b.items.slice(i, i + cols);
        rows.push({
          columns: [
            ...part.map((it) => {
              const f = it.index === null ? undefined : m.figures[it.index];
              return f
                ? {
                    width: w,
                    stack: [
                      { image: `data:image/png;base64,${base64(f.png)}`, width: Math.min(w, f.width) },
                      caption(it.caption),
                    ],
                  }
                : { width: w, stack: [{ text: it.caption, color: C.warn, fontSize: S.small + 0.5 }] };
            }),
            ...Array.from({ length: cols - part.length }, () => ({ width: w, text: "" })),
          ],
          columnGap: gap,
          unbreakable: true,
          margin: [0, 0, 0, 6],
        });
      }
      return { stack: [...rows, caption(b.caption)], margin: [0, 4, 0, 10] };
    }
    case "svg":
      return {
        stack: [
          { svg: b.svg, width: Math.min(contentWidth, b.width) },
          { text: b.caption, fontSize: S.small + 0.5, color: C.textSecondary, margin: [0, 3, 0, 0] },
        ],
        unbreakable: true,
        margin: [0, 4, 0, 10],
      };
    case "verdict":
      return {
        stack: [
          {
            columns: [levelShape(b.level), { text: b.label, bold: true, color: LEVEL_COLOR[b.level] }],
            columnGap: 2,
            margin: [0, 0, 0, 4],
          },
          {
            table: {
              headerRows: 1,
              dontBreakRows: true,
              widths: ["auto", "auto", "*", "auto"],
              body: [
                [
                  { text: t("accuracy.criterion"), bold: true },
                  { text: t("accuracy.value"), bold: true, alignment: "right" },
                  { text: t("accuracy.threshold"), bold: true },
                  { text: t("accuracy.rating"), bold: true },
                ],
                ...b.rows.map((r) => [
                  r.label,
                  { text: r.value.text, alignment: "right" },
                  r.threshold,
                  { columns: [levelShape(r.level), { text: r.levelLabel }], columnGap: 2 },
                ]),
              ],
            },
            layout: tableLayout,
            fontSize: S.table,
          },
        ],
        margin: [0, 2, 0, 8],
      };
  }
}

export function reportPdfDefinition(m: ReportModel): Node {
  const t = (k: Parameters<typeof reportText>[1], v?: Record<string, string | number>) =>
    reportText(m.language, k, v);
  const pageWidth = m.paper === "A4" ? 595.28 : 612;
  const margin = REPORT_THEME.marginMm * MM;
  const contentWidth = pageWidth - 2 * margin;
  const head: Node[] = [];
  const titleStack: Node[] = [
    { text: m.title, fontSize: S.title, bold: true, margin: [0, 0, 0, 3] },
    { text: [m.author, m.date].filter(Boolean).join(" · "), color: C.textSecondary },
  ];
  const qr =
    m.shareUrl && m.shareUrl.length <= QR_MAX_LINK ? { qr: m.shareUrl, fit: 72, margin: [8, 0, 0, 0] } : null;
  head.push({
    columns: [
      ...(m.logo
        ? [{ image: `data:image/png;base64,${base64(m.logo.png)}`, fit: [110, 40], width: 120 }]
        : []),
      { stack: titleStack, width: "*" },
      ...(qr ? [{ ...qr, width: 84 }] : []),
    ],
    margin: [0, 0, 0, 6],
  });
  if (m.shareUrl && !qr) head.push({ text: t("head.shareLong"), fontSize: S.small, color: C.textMuted });
  head.push({
    canvas: [
      { type: "line", x1: 0, y1: 0, x2: contentWidth, y2: 0, lineWidth: 0.75, lineColor: C.borderStrong },
    ],
    margin: [0, 2, 0, 8],
  });
  if (m.warnings.length)
    head.push({
      table: {
        widths: ["*"],
        body: [
          [{ stack: [{ text: t("head.warnings"), bold: true }, { ul: m.warnings }], margin: [4, 3, 4, 3] }],
        ],
      },
      layout: {
        hLineColor: () => C.warn,
        vLineColor: () => C.warn,
        hLineWidth: () => 0.75,
        vLineWidth: () => 0.75,
        fillColor: () => C.warnSubtle,
      },
      margin: [0, 0, 0, 8],
    });
  const content: Node[] = [...head];
  for (const s of m.sections) {
    content.push({ text: s.title, style: "h1", headlineLevel: 1 });
    for (const b of s.blocks) content.push(blockNode(m, b, contentWidth));
    if (s.id === "appendix")
      content.push({ text: t("appendix.where", { where: t("appendix.wherePdf") }), color: C.textSecondary });
  }
  const files: Record<
    string,
    { src: Uint8Array; name: string; mimeType: string; creationDate: Date; modifiedDate: Date }
  > = {};
  const date = new Date(m.created);
  for (const a of m.attachments)
    files[a.name] = {
      src: utf8(a.text),
      name: a.name,
      mimeType: a.mimeType,
      creationDate: date,
      modifiedDate: date,
    };
  return {
    pageSize: m.paper === "A4" ? "A4" : "LETTER",
    pageMargins: [margin, margin, margin, margin],
    info: {
      title: m.title,
      author: m.author || undefined,
      subject: m.sceneName,
      creator: `Heat2D ${m.appVersion}`,
      producer: `Heat2D ${m.appVersion}`,
      creationDate: date,
      modDate: date,
    },
    language: m.language,
    defaultStyle: { font: "Roboto", fontSize: S.body, color: C.text, lineHeight: 1.2 },
    styles: { h1: { fontSize: S.h1, bold: true, margin: [0, 10, 0, 4] } },
    pageBreakBefore: (
      node: { headlineLevel?: number; startPosition: { top: number } },
      rest: { length: number },
    ) => node.headlineLevel === 1 && rest.length === 0,
    footer: (page: number, pages: number) => ({
      columns: [
        { text: m.footer, alignment: "left" },
        { text: t("head.page", { n: page, m: pages }), alignment: "right", width: "auto" },
      ],
      fontSize: S.small,
      color: C.textMuted,
      margin: [margin, 12, margin, 0],
    }),
    content,
    files,
  };
}
