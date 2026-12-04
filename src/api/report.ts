// Bericht über die Kommando-API (Task_29): Momentaufnahme aus dem Host, Modell, Formate. Ein Weg für Dialog,
// Skripte und MCP (der Dialog ruft report.create).
import { sceneDepth } from "../core/scene/types";
import { APP_VERSION } from "../core/version";
import { buildReport } from "../report/build";
import { reportFileName, sceneChecksum } from "../report/file-name";
import { base64 } from "../report/format/encode";
import { reportHtml } from "../report/format/html";
import { reportMarkdownFiles, reportZip } from "../report/format/markdown";
import type { ReportInput, ReportModel } from "../report/model";
import type { ReportFormat, ReportOptions } from "../report/options";
import { SensorLog } from "../sim/sensors/log";
import { ApiError } from "./errors";
import type { ApiHost } from "./host";

/** Kopie des Verlaufs (eingefroren, die Laufzeit schreibt weiter) */
function snapshotLog(log: SensorLog | null): SensorLog | null {
  if (!log) return null;
  const copy = new SensorLog(Math.max(4096, 2 * log.length + 16));
  copy.setColumns(log.columns);
  const ts = log.times();
  const cols = log.columns.map((id) => log.column(id) as Float64Array);
  for (let i = 0; i < ts.length; i++)
    copy.push(
      ts[i] as number,
      cols.map((c) => c[i] as number),
    );
  return copy;
}

export async function reportInputFromHost(host: ApiHost, now = new Date()): Promise<ReportInput> {
  const extras = (await host.reportExtras?.()) ?? null;
  const doc = structuredClone(host.doc());
  const stats = extras?.stats !== undefined ? extras.stats : host.stats();
  const u = host.csvUnits();
  return {
    doc,
    stats: stats ? structuredClone(stats) : null,
    log: snapshotLog(host.log()),
    mode: host.mode(),
    timeMode: host.timeMode(),
    units: { temperature: u.temperature, power: u.power, depth: sceneDepth(doc) },
    steady: extras?.steady ?? null,
    app: { version: APP_VERSION, adapter: extras?.adapter ?? null },
    shareUrl: extras?.shareUrl ?? null,
    figures: extras?.figures ?? [],
    now,
    checksum: await sceneChecksum(doc),
  };
}

export interface ReportFileResult {
  fileName: string;
  mimeType: string;
  /** Base64 */
  data: string;
  bytes: number;
  /** Markdown: Text von bericht.md (für KI-Clients direkt lesbar) */
  text?: string;
}

/** Modell für JSON: Bilddaten durch Maße ersetzt */
export function reportModelJson(m: ReportModel): unknown {
  return {
    ...m,
    figures: m.figures.map(({ png, ...f }) => ({ ...f, bytes: png.length })),
    logo: m.logo ? { width: m.logo.width, height: m.logo.height } : null,
  };
}

export const MIME: Record<Exclude<ReportFormat, "json">, string> = {
  pdf: "application/pdf",
  html: "text/html",
  markdown: "application/zip",
};

export async function renderReport(
  host: ApiHost,
  model: ReportModel,
  format: Exclude<ReportFormat, "json">,
): Promise<{ fileName: string; mimeType: string; bytes: Uint8Array; text?: string }> {
  const fileName = reportFileName(model.title, format);
  if (format === "html")
    return { fileName, mimeType: MIME.html, bytes: new TextEncoder().encode(reportHtml(model)) };
  if (format === "markdown") {
    const files = reportMarkdownFiles(model);
    return {
      fileName,
      mimeType: MIME.markdown,
      bytes: reportZip(files, model.created),
      text: new TextDecoder().decode(files[0]?.bytes),
    };
  }
  if (!host.reportPdf)
    throw new ApiError(
      "unavailable",
      "PDF ist in dieser Umgebung nicht verfügbar (html oder markdown nutzen)",
    );
  return { fileName, mimeType: MIME.pdf, bytes: await host.reportPdf(model) };
}

export async function createReport(
  host: ApiHost,
  options: ReportOptions,
  format: ReportFormat,
  download: boolean,
): Promise<unknown> {
  const model = buildReport(await reportInputFromHost(host), options);
  if (format === "json") return reportModelJson(model);
  const r = await renderReport(host, model, format);
  if (download) {
    if (!host.download)
      throw new ApiError("unavailable", "Herunterladen ist in dieser Umgebung nicht möglich");
    host.download(r.fileName, r.mimeType, r.bytes);
  }
  const out: ReportFileResult = {
    fileName: r.fileName,
    mimeType: r.mimeType,
    data: base64(r.bytes),
    bytes: r.bytes.length,
  };
  if (r.text !== undefined) out.text = r.text;
  return out;
}
