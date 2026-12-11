// Editoreinstellungen (Task_49): Browser-Einstellung wie die Ansicht, nicht Teil der Szene. Kein DOM.

export interface EditorSettings {
  /** Objektfang an anderen Körpern und am Gebietsrand */
  objectSnap: boolean;
  /** Überlagerung der Ursprungsvariante (Task_51) */
  origin: boolean;
  /** Überlagerung: nur geänderte oder alle Formen (Task_51) */
  originMode: "changed" | "all";
}

export const EDITOR_SETTINGS_STORAGE_KEY = "heat2d.editor";

export const DEFAULT_EDITOR_SETTINGS: EditorSettings = {
  objectSnap: true,
  origin: false,
  originMode: "changed",
};

export function parseEditorSettings(text: string | null | undefined): EditorSettings {
  const d = { ...DEFAULT_EDITOR_SETTINGS };
  let o: Partial<Record<keyof EditorSettings, unknown>> | null = null;
  try {
    o = JSON.parse(text ?? "null");
  } catch {
    return d;
  }
  if (!o || typeof o !== "object") return d;
  if (typeof o.objectSnap === "boolean") d.objectSnap = o.objectSnap;
  if (typeof o.origin === "boolean") d.origin = o.origin;
  if (o.originMode === "changed" || o.originMode === "all") d.originMode = o.originMode;
  return d;
}

export function serializeEditorSettings(s: EditorSettings): string {
  return JSON.stringify(s);
}
