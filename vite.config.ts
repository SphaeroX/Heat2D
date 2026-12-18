import { svelte } from "@sveltejs/vite-plugin-svelte";
import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";
import { wgslStripPlugin } from "./scripts/wgsl-strip.ts";

// Basis-Pfad: GitHub Pages liefert unter /<repo>/ aus (HEAT2D_BASE=/Heat2D/), sonst „/“ (Tauri, Vorschau).
const base = process.env.HEAT2D_BASE ?? "/";

export default defineConfig({
  base,
  plugins: [
    svelte(),
    // Task_68: WGSL-Kommentare nicht in den Build (Start-Chunk)
    wgslStripPlugin(),
    // PWA (Task_22): Manifest, Service Worker mit Vorab-Cache aller Build-Dateien (inkl. Worker, Szenen,
    // Mediabunny), Update-Hinweis in der App statt stillem Austausch
    VitePWA({
      registerType: "prompt",
      injectRegister: false,
      includeAssets: ["icons/icon.svg", "icons/apple-touch-icon.png"],
      manifest: {
        name: "Heat2D",
        short_name: "Heat2D",
        description:
          "Interactive 2D simulator for heat conduction, convection and thermal radiation on the GPU (WebGPU), validated against benchmarks.",
        lang: "de",
        display: "standalone",
        start_url: ".",
        scope: ".",
        background_color: "#0E1015",
        theme_color: "#1B0C41",
        categories: ["education", "science", "utilities"],
        icons: [
          { src: "icons/icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "icons/icon-512.png", sizes: "512x512", type: "image/png" },
          { src: "icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,svg,png,json,wasm,webmanifest,ttf}"],
        // große Chunks (App, Materialbibliothek, Mediabunny) vollständig vorhalten
        maximumFileSizeToCacheInBytes: 12 * 1024 * 1024,
        // Task_78: onnxruntime-web-WASM (≈ 15 MB) nur für die KI-Erkennung – nicht vorab, sondern beim ersten Gebrauch
        // laden und danach aus dem Laufzeit-Cache; die Modellgewichte legt der Modellspeicher selbst ab (src/ui/sam)
        globIgnores: ["**/ort-wasm-*.wasm"],
        runtimeCaching: [
          {
            urlPattern: /\/ort-wasm-[^/]*\.wasm$/,
            handler: "CacheFirst",
            options: { cacheName: "heat2d-ort-wasm", expiration: { maxEntries: 2 } },
          },
        ],
        navigateFallback: "index.html",
        cleanupOutdatedCaches: true,
        // erste Installation übernimmt die offene Seite sofort (offline ab dem ersten Besuch); Updates warten auf
        // den Hinweis in der App (kein skipWaiting)
        clientsClaim: true,
      },
    }),
  ],
  build: {
    target: "es2023",
  },
});
