import { expect, test } from "@playwright/test";
import { encodeShareFragment } from "../../src/core/scene/share";
import type { SceneDocument } from "../../src/core/scene/types";
import { MAT } from "../unit/sim/raster/helpers";

// E2E (Task_67): Der PNG-Export zeigt die Partikel an derselben Stelle wie das Feld (gleiche Zeichenfunktion wie das
// Partikel-Canvas). Eine Kugel (⌀ 6 mm) fällt in einem 0,1 m × 0,1 m-Gebiet; nach dem Anhalten wird ihr Kreis im
// Feld (SVG, Bildschirm-px) auf das exportierte Bild (Feld 1024 × 1024 px ab (0, 0)) umgerechnet. Orakel: dort ist
// das Bild weiß (Kern --overlay-ink), 12 mm daneben nicht.

test.use({ locale: "de-DE" });

const scene = {
  name: "Kugel",
  domain: { width: 0.1, height: 0.1 },
  grid: { nx: 64, ny: 64 },
  initialTemperature: 293.15,
  background: { material: "air" },
  boundary: {
    west: { type: "adiabatic" },
    east: { type: "adiabatic" },
    south: { type: "adiabatic" },
    north: { type: "adiabatic" },
  },
  materials: { ...MAT },
  shapes: [],
  particles: [{ id: "P1", name: "Kugel", x: 0.05, y: 0.05, diameter: 0.006, density: 2500 }],
} as unknown as SceneDocument;

test("PNG-Export enthält die Partikel an ihrer Lage im Feld", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const frag = await encodeShareFragment(scene);
  await page.goto(`/#${frag}`);
  await expect(page.getByTestId("play")).toBeEnabled({ timeout: 30_000 });
  await expect(page.getByTestId("particles")).toHaveAttribute("data-count", "1");
  await expect.poll(() => page.getByTestId("sim-time").textContent()).not.toBe("00:00:00,0");
  await page.getByTestId("play").click(); // anhalten
  await page.waitForTimeout(300);
  const field = await page.locator(".ed-field").boundingBox();
  const dot = await page.locator(".ol-particle").first().boundingBox();
  if (!field || !dot) throw new Error("Feld oder Partikel fehlt");
  const ex = Math.round(((dot.x + dot.width / 2 - field.x) / field.width) * 1024);
  const ey = Math.round(((dot.y + dot.height / 2 - field.y) / field.height) * 1024);
  await page.getByTestId("file-menu").click();
  await page.getByTestId("file-share").click();
  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByTestId("export-png").click()]);
  const { readFileSync } = await import("node:fs");
  const b64 = readFileSync(await dl.path()).toString("base64");
  const px = await page.evaluate(
    async ({ data, ex, ey }) => {
      const img = new Image();
      img.src = `data:image/png;base64,${data}`;
      await img.decode();
      const c = new OffscreenCanvas(img.width, img.height);
      const ctx = c.getContext("2d") as OffscreenCanvasRenderingContext2D;
      ctx.drawImage(img, 0, 0);
      // hellster Punkt (Minimum über R, G, B) im 7 × 7-Fenster
      const bright = (x: number, y: number) => {
        const d = ctx.getImageData(x - 3, y - 3, 7, 7).data;
        let best = 0;
        for (let i = 0; i < d.length; i += 4)
          best = Math.max(best, Math.min(d[i] as number, d[i + 1] as number, d[i + 2] as number));
        return best;
      };
      // 12 mm = 123 px seitlich daneben
      return { h: img.height, at: bright(ex, ey), beside: bright(ex + 123, ey) };
    },
    { data: b64, ex, ey },
  );
  expect(px.h).toBe(1024);
  expect(px.at).toBeGreaterThan(230);
  expect(px.beside).toBeLessThan(200);
});
