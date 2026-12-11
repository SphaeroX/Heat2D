// Szenen laden und speichern: File System Access API, wo verfügbar (Chrome/Edge, Tauri-WebView), sonst
// Download bzw. Dateiauswahl über <input type="file">. Formate: docs/scene-format.md, docs/project-format.md
// (Projekt mit Varianten, Task_50).

import { PROJECT_FILE_EXTENSION, parseProjectOrScene, serializeProject } from "../core/project/serialize";
import type { Project } from "../core/project/types";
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
const PROJECT_TYPES: PickerTypes = [
  { description: "Heat2D-Projekt oder -Szene", accept: { "application/json": [".json"] } },
];

/** Dateiname ohne Sonderzeichen */
function safeBase(name: string, fallback: string): string {
  return (
    name
      .replace(/ß/g, "ss")
      .normalize("NFKD")
      .replace(/\p{M}/gu, "")
      .replace(/[^A-Za-z0-9._-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 80) || fallback
  );
}

/** Dateiname aus dem Szenennamen (ohne Sonderzeichen), Endung `.heat2d.json`. */
export function sceneFileName(doc: SceneDocument): string {
  return `${safeBase(doc.name, "szene")}${SCENE_FILE_EXTENSION}`;
}

/** Dateiname aus dem Projektnamen, Endung `.heat2d-project.json` (Task_50). */
export function projectFileName(p: Project): string {
  return `${safeBase(p.name, "projekt")}${PROJECT_FILE_EXTENSION}`;
}

const isAbort = (e: unknown) => e instanceof DOMException && e.name === "AbortError";

/** Speichert die Szene; Ergebnis `cancelled`, wenn der Nutzer den Dialog abbricht. */
export async function saveSceneFile(
  doc: SceneDocument,
  host: FileHost = globalThis as unknown as FileHost,
): Promise<"saved" | "downloaded" | "cancelled"> {
  return saveText(serializeScene(doc), sceneFileName(doc), TYPES, host);
}

/** Speichert ein Projekt mit Varianten als Projektdatei (Task_50). */
export async function saveProjectFile(
  p: Project,
  host: FileHost = globalThis as unknown as FileHost,
): Promise<"saved" | "downloaded" | "cancelled"> {
  return saveText(serializeProject(p), projectFileName(p), PROJECT_TYPES, host);
}

async function saveText(
  text: string,
  name: string,
  types: PickerTypes,
  host: FileHost,
): Promise<"saved" | "downloaded" | "cancelled"> {
  if (host.showSaveFilePicker) {
    try {
      const handle = await host.showSaveFilePicker({ suggestedName: name, types });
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
  const text = await pickText(TYPES, host);
  return text === null ? null : parseScene(text);
}

/**
 * Lässt den Nutzer eine Projekt- oder Szenendatei wählen (Task_50); eine Szene wird zu einem Projekt mit einer
 * Variante. `null` bei Abbruch.
 * @throws SceneValidationError bzw. ProjectFormatError bei ungültiger Datei
 */
export async function openProjectFile(
  host: FileHost = globalThis as unknown as FileHost,
): Promise<Project | null> {
  const text = await pickText(PROJECT_TYPES, host);
  return text === null ? null : parseProjectOrScene(text);
}

async function pickText(types: PickerTypes, host: FileHost): Promise<string | null> {
  let text: string | null;
  if (host.showOpenFilePicker) {
    try {
      const [handle] = await host.showOpenFilePicker({ types, multiple: false });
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
  return text;
}
