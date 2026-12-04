import { expect, test } from "@playwright/test";
import { encodeShareFragment } from "../../src/core/scene/share";
import type { SceneDocument } from "../../src/core/scene/types";
import { MAT } from "../unit/sim/raster/helpers";

// E2E (Task_41): Wolke und Baum über „Einfügen“, Wolke zieht über das Feld (Lage der Grafik ändert sich mit der
// Zeit), Karten im Szenen-Tab, Löschen entfernt Grafik und Karte (Physik: tests/unit/sim/sun/shades.test.ts,
// tests/unit/sim/shade-dynamics.test.ts). Screenshot mit HEAT2D_E2E_SHOTS=<Ordner>.

const SHOTS = process.env.HEAT2D_E2E_SHOTS;
test.use({ locale: "de-DE" });

const scene = {
  name: "Wolken über Beton",
  domain: { width: 10, height: 5 },
  grid: { nx: 100, ny: 50 },
  initialTemperature: 293.15,
  background: { material: "air" },
  boundary: {
    west: { type: "adiabatic" },
    east: { type: "adiabatic" },
    south: { type: "adiabatic" },
    north: { type: "adiabatic" },
  },
  materials: {
    ...MAT,
    slab: { name: "Platte", k: 1.5, rho: 2200, cp: 900, phase: "solid", solarAbsorptance: 0.9 },
  },
  sun: { kind: "angle", angle: (75 * Math.PI) / 180, irradiance: 800 },
  shapes: [
    {
      id: "G",
      name: "Boden",
      geometry: { kind: "rect", width: 10, height: 0.5 },
      transform: { x: 5, y: 0.25, rotation: 0 },
      material: "slab",
      role: { kind: "none" },
    },
  ],
} as unknown as SceneDocument;

test("Wolke und Baum einfügen, Wolke zieht", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const frag = await encodeShareFragment(scene);
  await page.goto(`/#${frag}`);
  await expect(page.getByTestId("play")).toBeEnabled({ timeout: 30_000 });
  await page.locator("[data-tool=insert]").click();
  await page.locator("[data-insert=cloud]").click();
  await page.locator("[data-tool=insert]").click();
  await page.locator("[data-insert=tree]").click();
  await expect(page.getByTestId("shade-card")).toHaveCount(2);
  const cloud = page.locator("[data-shade=V1]");
  await expect(cloud).toHaveCount(1);
  await expect(page.locator("[data-shade=V2]")).toHaveCount(1);
  const x0 = (await cloud.boundingBox())?.x ?? 0;
  if ((await page.getByTestId("play").getAttribute("aria-pressed")) !== "true")
    await page.getByTestId("play").click();
  await expect
    .poll(async () => Math.abs(((await cloud.boundingBox())?.x ?? 0) - x0), { timeout: 30_000 })
    .toBeGreaterThan(20);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/app-verschatter.png` });
  await page.getByTestId("shade-delete").first().click();
  await expect(page.locator("[data-shade=V1]")).toHaveCount(0);
  await expect(page.getByTestId("shade-card")).toHaveCount(1);
});
