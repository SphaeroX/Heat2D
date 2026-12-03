// Text als Datei herunterladen (Blob + <a download>), z. B. CSV-Export der Sensoren (Task_09).

export interface DownloadHost {
  document?: Document;
  URL?: { createObjectURL(b: Blob): string; revokeObjectURL(u: string): void };
}

export function downloadText(
  name: string,
  text: string,
  mime: string,
  host: DownloadHost = globalThis as unknown as DownloadHost,
): void {
  const d = host.document;
  const urls = host.URL;
  if (!d || !urls) throw new Error("Herunterladen wird in dieser Umgebung nicht unterstützt");
  const url = urls.createObjectURL(new Blob([text], { type: `${mime};charset=utf-8` }));
  const a = d.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => urls.revokeObjectURL(url), 0);
}

/** Blob als Datei herunterladen (PNG, Video, Task_20). */
export function downloadBlob(
  name: string,
  blob: Blob,
  host: DownloadHost = globalThis as unknown as DownloadHost,
): void {
  const d = host.document;
  const urls = host.URL;
  if (!d || !urls) throw new Error("Herunterladen wird in dieser Umgebung nicht unterstützt");
  const url = urls.createObjectURL(blob);
  const a = d.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => urls.revokeObjectURL(url), 1000);
}
