// Ersatz für das virtuelle Modul `virtual:pwa-register` (vite-plugin-pwa) in den Browser-Tests: dort läuft das
// PWA-Plugin nicht, und `registerPwa` ruft es außerhalb des Produktions-Builds ohnehin nicht auf.
export function registerSW(): (reload?: boolean) => Promise<void> {
  return async () => {};
}
