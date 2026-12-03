// Service Worker der PWA (Task_22) registrieren – nur im Produktions-Build (im Entwicklungsserver und in den
// Tests gibt es keinen Service Worker). `onNeedRefresh` meldet eine neue Version; `update()` lädt sie.

export interface PwaHandle {
  /** neue Version aktivieren und die Seite neu laden */
  update(): Promise<void>;
}

export async function registerPwa(onNeedRefresh: (h: PwaHandle) => void): Promise<void> {
  if (!import.meta.env.PROD || typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
  // Tauri liefert lokal aus und braucht keinen Service Worker
  if ("__TAURI_INTERNALS__" in globalThis) return;
  const { registerSW } = await import("virtual:pwa-register");
  const updateSW = registerSW({
    immediate: true,
    onNeedRefresh: () => onNeedRefresh({ update: () => updateSW(true) }),
  });
}
