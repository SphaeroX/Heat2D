import { defineConfig } from "@playwright/test";

// E2E-Tests der fertigen App (tests/e2e). WebGPU-Flags wie im Vitest-Browserprojekt (docs/testing.md):
// Windows = echte GPU über D3D11/FXC, HEAT2D_WEBGPU=swiftshader bzw. andere Plattformen = Software-Adapter.
const SOFTWARE_ARGS = ["--use-webgpu-adapter=swiftshader", "--use-angle=swiftshader"];
const HARDWARE_WIN_ARGS = ["--use-angle=d3d11", "--disable-dawn-features=use_dxc"];
const forceSoftware = process.env.HEAT2D_WEBGPU === "swiftshader";
const adapterArgs = !forceSoftware && process.platform === "win32" ? HARDWARE_WIN_ARGS : SOFTWARE_ARGS;
const PORT = Number(process.env.HEAT2D_E2E_PORT ?? 5173);
/** Produktions-Build für die PWA-Tests (Service Worker gibt es nur im Build) */
const PREVIEW_PORT = Number(process.env.HEAT2D_E2E_PREVIEW_PORT ?? 4173);

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 120_000,
  fullyParallel: false,
  workers: 1,
  reporter: "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
    headless: true,
    launchOptions: { args: ["--enable-unsafe-webgpu", "--ignore-gpu-blocklist", ...adapterArgs] },
  },
  projects: [
    { name: "app", testIgnore: "pwa/**" },
    { name: "pwa", testMatch: "pwa/**/*.spec.ts", use: { baseURL: `http://localhost:${PREVIEW_PORT}` } },
  ],
  webServer: [
    {
      command: `npx vite --port ${PORT} --strictPort`,
      url: `http://localhost:${PORT}`,
      reuseExistingServer: true,
      timeout: 60_000,
    },
    {
      command: `npm run build && npx vite preview --port ${PREVIEW_PORT} --strictPort`,
      url: `http://localhost:${PREVIEW_PORT}`,
      reuseExistingServer: false,
      timeout: 180_000,
    },
  ],
});
