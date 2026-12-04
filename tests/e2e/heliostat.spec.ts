import { expect, test } from "@playwright/test";
import { encodeShareFragment } from "../../src/core/scene/share";
import type { SceneDocument } from "../../src/core/scene/types";
import { MAT } from "../unit/sim/raster/helpers";

// E2E (Task_40): Heliostat lenkt die Sonne auf einen Absorber, Photovoltaik-Platte meldet elektrische Leistung.
// Orakel: Spiegelebene und Ziel im Feld markiert, Statuszeile zeigt „PV“, Inspector-Abschnitt „Sonne“ schaltet
// Photovoltaik ab (Physik: tests/unit/sim/sun/specular.test.ts). Screenshot mit HEAT2D_E2E_SHOTS=<Ordner>.

const SHOTS = process.env.HEAT2D_E2E_SHOTS;
test.use({ locale: "de-DE" });

const rect = (id: string, name: string, w: number, h: number, x: number, y: number, material: string) => ({
  id,
  name,
  geometry: { kind: "rect", width: w, height: h },
  transform: { x, y, rotation: 0 },
  material,
  role: { kind: "none" },
});

const scene = {
  name: "Heliostat",
  domain: { width: 1, height: 0.6 },
  grid: { nx: 100, ny: 60 },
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
    mirror: {
      name: "Spiegel",
      k: 200,
      rho: 2700,
      cp: 900,
      phase: "solid",
      solarAbsorptance: 0.08,
      solarSpecular: 1,
    },
    black: { name: "Absorber", k: 50, rho: 7800, cp: 500, phase: "solid", solarAbsorptance: 0.95 },
  },
  sun: { kind: "angle", angle: (70 * Math.PI) / 180, irradiance: 800 },
  shapes: [
    { ...rect("M", "Heliostat", 0.2, 0.02, 0.65, 0.08, "mirror"), heliostat: { x: 0.12, y: 0.4 } },
    rect("A", "Absorber", 0.1, 0.24, 0.12, 0.4, "black"),
    { ...rect("PV", "Solarmodul", 0.16, 0.02, 0.82, 0.4, "black"), photovoltaic: { efficiency: 0.2 } },
  ],
} as unknown as SceneDocument;

test("Heliostat und Photovoltaik", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const frag = await encodeShareFragment(scene);
  await page.goto(`/#${frag}`);
  await expect(page.getByTestId("play")).toBeEnabled({ timeout: 30_000 });
  await expect(page.getByTestId("sun-status")).toContainText("PV", { timeout: 60_000 });
  await expect(page.locator("[data-heliostat=M]")).toHaveCount(1);
  await expect(page.locator("[data-heliostat-target=M]")).toHaveCount(1);
  if ((await page.getByTestId("play").getAttribute("aria-pressed")) !== "true")
    await page.getByTestId("play").click();
  await page.waitForTimeout(3000);
  // Solarmodul im Feld anklicken (Weltlage x = 0,82 m, y = 0,4 m im 1 × 0,6 m-Gebiet)
  const field = page.locator(".ed-field canvas").first();
  const box = await field.boundingBox();
  if (!box) throw new Error("kein Feld");
  await page.mouse.click(box.x + 0.82 * box.width, box.y + (1 - 0.4 / 0.6) * box.height);
  await page.getByTestId("tab-object").click();
  const sec = page.getByTestId("solar-section");
  await sec.scrollIntoViewIfNeeded();
  await expect(page.getByTestId("pv-on")).toHaveAttribute("aria-pressed", "true");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/app-heliostat.png` });
  await page.getByTestId("pv-off").click();
  await expect(page.getByTestId("pv-off")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("sun-status")).not.toContainText("PV", { timeout: 30_000 });
});
