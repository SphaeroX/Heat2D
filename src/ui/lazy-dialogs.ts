// Dialoge als eigene Chunks (Task_68): nicht im Start-Chunk, geladen beim ersten Öffnen und im Leerlauf nach dem
// ersten Feldbild vorgeladen (dann öffnen sie ohne Verzögerung). Offline: Workbox hält alle Chunks im Vorab-Cache.
// Die Materialbibliothek bleibt im Start-Chunk: sie öffnet aus dem Inspector synchron (bestehender Test erwartet
// den Dialog im selben Takt wie den Klick).

export const DIALOG_LOADERS = {
  GalleryDialog: () => import("./components/GalleryDialog.svelte"),
  OutlineImportDialog: () => import("./components/OutlineImportDialog.svelte"),
  MeshSliceDialog: () => import("./components/MeshSliceDialog.svelte"),
  TraceDialog: () => import("./components/TraceDialog.svelte"),
  OptimizeDialog: () => import("./components/OptimizeDialog.svelte"),
  CompareDialog: () => import("./components/CompareDialog.svelte"),
  TransformAllDialog: () => import("./components/TransformAllDialog.svelte"),
  ShareDialog: () => import("./components/ShareDialog.svelte"),
  ReportDialog: () => import("./components/ReportDialog.svelte"),
  McpDialog: () => import("./components/McpDialog.svelte"),
  ScriptConsole: () => import("./components/ScriptConsole.svelte"),
} as const;

export type DialogName = keyof typeof DIALOG_LOADERS;
export type LoadedDialogs = {
  [K in DialogName]: Awaited<ReturnType<(typeof DIALOG_LOADERS)[K]>>["default"];
};

const pending = new Map<DialogName, Promise<unknown>>();

/** Lädt einen Dialog (einmal je Sitzung); Fehler (z. B. offline ohne Cache) werden beim nächsten Aufruf neu versucht. */
export function loadDialog<K extends DialogName>(name: K): Promise<LoadedDialogs[K]> {
  let p = pending.get(name) as Promise<LoadedDialogs[K]> | undefined;
  if (!p) {
    p = DIALOG_LOADERS[name]().then((m) => m.default as LoadedDialogs[K]);
    p.catch(() => pending.delete(name));
    pending.set(name, p);
  }
  return p;
}

export const DIALOG_NAMES = Object.keys(DIALOG_LOADERS) as DialogName[];

type GalleryModule = typeof import("../gallery/examples");
let gallery: GalleryModule | null = null;
let galleryLoad: Promise<GalleryModule> | null = null;

/** Galeriebeispiele (eigener Chunk, Task_68) laden; null-Promise-Fehler werden beim nächsten Aufruf neu versucht. */
export function loadGallery(): Promise<GalleryModule> {
  galleryLoad ??= import("../gallery/examples").then((m) => (gallery = m));
  galleryLoad.catch(() => (galleryLoad = null));
  return galleryLoad;
}

/** Führt `f` mit den Galeriebeispielen aus: sofort, wenn schon geladen, sonst nach dem Laden. */
export function withGallery(f: (m: GalleryModule) => void): void {
  if (gallery) f(gallery);
  else
    loadGallery().then(f, () => {
      // offline ohne Cache: nichts zu öffnen
    });
}
