// Bericht speichern (Task_29): File System Access API, wo verfügbar (Chrome/Edge, Tauri-WebView2), sonst
// Download. Muster scene-file.ts; der Dialog braucht eine Nutzeraktion (nur aus dem Berichtsdialog).
import { downloadBlob } from "./download";

const EXT: Record<string, string> = {
  "application/pdf": ".pdf",
  "text/html": ".html",
  "application/zip": ".zip",
  "application/json": ".json",
};

export interface ReportSaveHost {
  showSaveFilePicker?: (opts: {
    suggestedName: string;
    types: { description: string; accept: Record<string, string[]> }[];
  }) => Promise<{
    createWritable(): Promise<{ write(d: Uint8Array): Promise<void>; close(): Promise<void> }>;
  }>;
  document?: Document;
  URL?: { createObjectURL(b: Blob): string; revokeObjectURL(u: string): void };
}

export async function saveReportFile(
  name: string,
  mimeType: string,
  bytes: Uint8Array,
  host: ReportSaveHost = globalThis as unknown as ReportSaveHost,
): Promise<"saved" | "downloaded" | "cancelled"> {
  if (host.showSaveFilePicker) {
    try {
      const h = await host.showSaveFilePicker({
        suggestedName: name,
        types: [{ description: "Heat2D", accept: { [mimeType]: [EXT[mimeType] ?? ""] } }],
      });
      const w = await h.createWritable();
      await w.write(bytes);
      await w.close();
      return "saved";
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return "cancelled";
      throw e;
    }
  }
  downloadBlob(
    name,
    new Blob([bytes as BlobPart], { type: mimeType }),
    host as Parameters<typeof downloadBlob>[2],
  );
  return "downloaded";
}
