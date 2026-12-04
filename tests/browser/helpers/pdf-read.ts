// Testhilfe (Task_29): PDF mit pdfjs-dist lesen – Seitenzahl, Text je Seite, eingebettete Dateien.
import * as pdfjs from "pdfjs-dist";

pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).href;

export interface PdfRead {
  pages: number;
  text: string[];
  attachments: Record<string, Uint8Array>;
  info: Record<string, unknown>;
}

export async function readPdf(bytes: Uint8Array): Promise<PdfRead> {
  const task = pdfjs.getDocument({ data: bytes.slice() });
  const doc = await task.promise;
  const text: string[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const c = await page.getTextContent();
    text.push(c.items.map((it) => ("str" in it ? it.str + (it.hasEOL ? "\n" : "") : "")).join(""));
  }
  // pdfjs 6: Map Name → Metadaten; Inhalt ggf. erst über getAttachmentContent
  const att = (await doc.getAttachments()) ?? new Map();
  const attachments: Record<string, Uint8Array> = {};
  for (const [id, a] of att) {
    const content = a.content ?? (await doc.getAttachmentContent(id));
    if (content) attachments[a.filename] = content;
  }
  const meta = await doc.getMetadata();
  await task.destroy();
  return { pages: text.length, text, attachments, info: (meta.info ?? {}) as Record<string, unknown> };
}

/** Leerraum vereinheitlichen (U+00A0/U+202F kommen ggf. als Leerzeichen zurück). */
export const norm = (s: string) => s.replace(/[\s  ]+/g, " ").trim();
