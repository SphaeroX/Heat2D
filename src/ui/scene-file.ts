// Szenen laden und speichern: File System Access API, wo verfügbar (Chrome/Edge, Tauri-WebView), sonst
// Download bzw. Dateiauswahl über <input type="file">. Format: docs/scene-format.md.

import { parseScene, SCENE_FILE_EXTENSION, serializeScene } from "../core/scene/serialize";
import type { SceneDocument } from "../core/scene/types";

interface WritableLike {
  write(data: string): Promise<void>;
  close(): Promise<void>;
}
interface FileHandleLike {
  createWritable(): Promise<WritableLike>;
  getFile(): Promise<{ text(): Promise<string> }>;
}
type PickerTypes = { description: string; accept: Record<string, string[]> }[];

/** Ausschnitt des Fensters, den Laden/Speichern braucht (für Tests injizierbar). */
export interface FileHost {
  showSaveFilePicker?: (opts: { suggestedName: string; types: PickerTypes }) => Promise<FileHandleLike>;
  showOpenFilePicker?: (opts: { types: PickerTypes; multiple: boolean }) => Promise<FileHandleLike[]>;
  document?: Document;
  URL?: { createObjectURL(b: Blob): string; revokeObjectURL(u: string): void };
}

const TYPES: PickerTypes = [{ description: "Heat2D-Szene", accept: { "application/json": [".json"] } }];

/** Dateiname aus dem Szenennamen (ohne Sonderzeichen), Endung `.heat2d.json`. */
export function sceneFileName(doc: SceneDocument): string {
  const base =
    doc.name
      .replace(/ß/g, "ss")
      .normalize("NFKD")
      .replace(/\p{M}/gu, "")
      .replace(/[^A-Za-z0-9._-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 80) || "szene";
  return `${base}${SCENE_FILE_EXTENSION}`;
}

const isAbort = (e: unknown) => e instanceof DOMException && e.name === "AbortError";

/** Speichert die Szene; Ergebnis `cancelled`, wenn der Nutzer den Dialog abbricht. */
export async function saveSceneFile(
  doc: SceneDocument,
  host: FileHost = globalThis as unknown as FileHost,
): Promise<"saved" | "downloaded" | "cancelled"> {
  const text = serializeScene(doc);
  const name = sceneFileName(doc);
  if (host.showSaveFilePicker) {
    try {
      const handle = await host.showSaveFilePicker({ suggestedName: name, types: TYPES });
      const w = await handle.createWritable();
      await w.write(text);
      await w.close();
      return "saved";
    } catch (e) {
      if (isAbort(e)) return "cancelled";
      throw e;
    }
  }
  const d = host.document;
  const urls = host.URL;
  if (!d || !urls) throw new Error("Speichern wird in dieser Umgebung nicht unterstützt");
  const url = urls.createObjectURL(new Blob([text], { type: "application/json" }));
  const a = d.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => urls.revokeObjectURL(url), 0);
  return "downloaded";
}

/**
 * Lässt den Nutzer eine Szenendatei wählen und liest sie (`null` bei Abbruch).
 * @throws SceneFormatError bei ungültiger Datei
 */
export async function openSceneFile(
  host: FileHost = globalThis as unknown as FileHost,
): Promise<SceneDocument | null> {
  let text: string | null;
  if (host.showOpenFilePicker) {
    try {
      const [handle] = await host.showOpenFilePicker({ types: TYPES, multiple: false });
      text = handle ? await (await handle.getFile()).text() : null;
    } catch (e) {
      if (isAbort(e)) return null;
      throw e;
    }
  } else {
    const d = host.document;
    if (!d) throw new Error("Laden wird in dieser Umgebung nicht unterstützt");
    text = await new Promise<string | null>((resolve, reject) => {
      const input = d.createElement("input");
      input.type = "file";
      input.accept = ".json,application/json";
      input.addEventListener("change", () => {
        const f = input.files?.[0];
        if (!f) resolve(null);
        else f.text().then(resolve, reject);
      });
      input.addEventListener("cancel", () => resolve(null));
      input.click();
    });
  }
  return text === null ? null : parseScene(text);
}
