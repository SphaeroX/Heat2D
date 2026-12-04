import { expect, test } from "@playwright/test";
import { encodeShareFragment } from "../../src/core/scene/share";
import type { SceneDocument } from "../../src/core/scene/types";
import { MAT } from "../unit/sim/raster/helpers";

// E2E (Task_38): Partikelquelle über „Einfügen“ anlegen, abspielen – Partikel erscheinen und fallen auf einen
// Kupferblock. Orakel: Anzahl der Kreise wächst mit der Zeit; Karte der Quelle im Szenen-Tab; Löschen der
// Quelle entfernt Partikel und Markierung (Physik: Unit-Tests). Screenshot mit HEAT2D_E2E_SHOTS=<Ordner>.

const SHOTS = process.env.HEAT2D_E2E_SHOTS;
test.use({ locale: "de-DE" });

const scene = {
  name: "Partikel auf Block",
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
  materials: { ...MAT, air: { ...MAT.air, mu: 1.81e-5 } },
  shapes: [
    {
      id: "B",
      name: "Block",
      geometry: { kind: "rect", width: 0.04, height: 0.02 },
      transform: { x: 0.05, y: 0.02, rotation: 0 },
      material: "copper",
      role: { kind: "none" },
    },
  ],
} as unknown as SceneDocument;

test("Partikelquelle einfügen, Partikel fallen und prallen ab", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const frag = await encodeShareFragment(scene);
  await page.goto(`/#${frag}`);
  await expect(page.getByTestId("play")).toBeEnabled({ timeout: 30_000 });
  await page.locator("[data-tool=insert]").click();
  await page.locator("[data-insert=feeder]").click();
  await expect(page.getByTestId("feeder-card")).toHaveCount(1);
  await expect(page.locator("[data-feeder=F1]")).toHaveCount(1);
  if ((await page.getByTestId("play").getAttribute("aria-pressed")) !== "true")
    await page.getByTestId("play").click();
  const dots = page.getByTestId("particles");
  await expect
    .poll(async () => Number(await dots.getAttribute("data-count")), { timeout: 30_000 })
    .toBeGreaterThan(5);
  const n1 = Number(await dots.getAttribute("data-count"));
  await expect
    .poll(async () => Number(await dots.getAttribute("data-count")), { timeout: 30_000 })
    .toBeGreaterThan(n1);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/app-partikel.png` });
  await page.getByTestId("feeder-delete").click();
  await expect(page.locator("[data-feeder=F1]")).toHaveCount(0);
  await expect(page.getByTestId("particles")).toHaveCount(0);
});

// E2E (Task_39): heiße Kugel mit Rückwirkung fällt auf den Block. Orakel: Schalter „Rückwirkung“ und „Wärme“
// schreiben ins Dokument (Karte zeigt die Temperatur bzw. nicht mehr), die Kugel ist im Feld als thermisch
// markiert (Physik und Bilanz: Unit-Tests tests/unit/sim/particles/).
test("heiße Kugel mit Rückwirkung erwärmt das Feld", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const hot = {
    ...scene,
    name: "Heiße Kugel",
    particles: [
      { id: "P1", name: "Kugel", x: 0.05, y: 0.06, diameter: 0.006, density: 2500, temperature: 600 },
    ],
  } as SceneDocument;
  const frag = await encodeShareFragment(hot);
  await page.goto(`/#${frag}`);
  await expect(page.getByTestId("play")).toBeEnabled({ timeout: 30_000 });
  await page.getByRole("tab", { name: /Szene/ }).click();
  await expect(page.getByTestId("particle-T")).toHaveCount(1);
  await page.getByTestId("particle-coupling").click();
  await expect(page.getByTestId("particle-coupling")).toBeChecked();
  await expect(page.locator(".ol-particle.is-thermal")).toHaveCount(1);
  if ((await page.getByTestId("play").getAttribute("aria-pressed")) !== "true")
    await page.getByTestId("play").click();
  await page.waitForTimeout(3000);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/app-partikel-waerme.png` });
  // „Wärme“ aus: Temperaturfeld der Karte verschwindet
  await page.getByTestId("particle-thermal").click();
  await expect(page.getByTestId("particle-T")).toHaveCount(0);
});
