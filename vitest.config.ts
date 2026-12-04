import { svelte } from "@sveltejs/vite-plugin-svelte";
import { playwright } from "@vitest/browser-playwright";
import { defineConfig } from "vitest/config";

// WebGPU-Adapter für den Browser-Test (Details: docs/testing.md, Abschnitt "GPU-Tests").
// - Standard unter Windows: echte GPU (Dawn/D3D12) über `--use-angle=d3d11`. Ohne diesen Schalter
//   liefert die Playwright-Headless-Shell nur den Software-Adapter SwiftShader. Die Headless-Shell
//   bringt kein dxcompiler.dll mit; `--disable-dawn-features=use_dxc` lässt Dawn den FXC-Compiler
//   (d3dcompiler_47.dll aus Windows) nutzen, sonst scheitert requestDevice.
// - HEAT2D_WEBGPU=swiftshader erzwingt den Software-Adapter (wie in CI ohne GPU). ANGLE muss dann
//   ebenfalls SwiftShader nutzen, sonst geht das Device beim ersten Canvas-Frame verloren.
// - Andere Plattformen: vorerst Software-Adapter (Hardware-Konfiguration dort noch nicht erprobt).
const SOFTWARE_ARGS = ["--use-webgpu-adapter=swiftshader", "--use-angle=swiftshader"];
const HARDWARE_WIN_ARGS = ["--use-angle=d3d11", "--disable-dawn-features=use_dxc"];
const forceSoftware = process.env.HEAT2D_WEBGPU === "swiftshader";
const adapterArgs = !forceSoftware && process.platform === "win32" ? HARDWARE_WIN_ARGS : SOFTWARE_ARGS;

// Zwei Projekte:
// - unit:    Node, für Kern, Referenzlöser und alles ohne DOM/GPU (tests/unit)
// - browser: echtes Chromium über Playwright mit WebGPU, für GPU- und Komponententests (tests/browser)
export default defineConfig({
  test: {
    passWithNoTests: true,
    projects: [
      {
        test: {
          name: "unit",
          environment: "node",
          include: ["tests/unit/**/*.test.ts"],
          // Referenzlöser-Tests (ref/flow, ref/two-bodies, raster/path) brauchen unter Volllast bzw. auf
          // dem CI-Runner 5–7 s; das Zeitlimit prüft keine Physik, Laufzeitziele stehen in eigenen Tests
          testTimeout: 30_000,
        },
      },
      {
        // Desktop-Rauchtest gegen die gebaute Tauri-App (übersprungen ohne Build)
        test: {
          name: "desktop",
          environment: "node",
          include: ["tests/desktop/**/*.test.ts"],
        },
      },
      {
        plugins: [svelte()],
        // das PWA-Plugin läuft hier nicht: virtuelles Modul durch einen Stub ersetzen (Task_22)
        resolve: { alias: { "virtual:pwa-register": "/tests/browser/helpers/pwa-register-stub.ts" } },
        test: {
          name: "browser",
          include: ["tests/browser/**/*.test.ts"],
          testTimeout: 60_000,
          // Testdateien nacheinander: parallele GPU-Last verfälscht die Zeitmessungen der *.bench-Tests
          // (Task_11: edit-latency 29 statt < 16 ms, stationär 1024² 4,9 statt 0,05 s im Parallelbetrieb)
          fileParallelism: false,
          browser: {
            enabled: true,
            headless: true,
            provider: playwright({
              launchOptions: {
                args: ["--enable-unsafe-webgpu", "--ignore-gpu-blocklist", ...adapterArgs],
              },
            }),
            instances: [{ browser: "chromium" }],
          },
        },
      },
    ],
  },
});
