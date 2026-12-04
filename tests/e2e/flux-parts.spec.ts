import { expect, test } from "@playwright/test";
import { encodeShareFragment } from "../../src/core/scene/share";
import type { SceneDocument } from "../../src/core/scene/types";
import { MAT } from "../unit/sim/raster/helpers";

// E2E (Task_37): Wärmestromsensor zwischen einem heißen Kupferblock und einem Stahlblock mit Flächenstrahlung,
// geladen über einen Teilen-Link. Orakel: Liste zeigt unter dem Sensor die Anteile „Leitung · Strömung ·
// Strahlung“ mit Strahlung > 0 (Werte selbst: Unit- und GPU-Tests). Screenshot mit HEAT2D_E2E_SHOTS=<Ordner>.

const SHOTS = process.env.HEAT2D_E2E_SHOTS;
test.use({ locale: "de-DE" });

const block = (id: string, x: number, material: string, T?: number) => ({
  id,
  name: id,
  geometry: { kind: "rect", width: 0.1, height: 0.2 },
  transform: { x, y: 0.25, rotation: 0 },
  material,
  role: { kind: "none" },
  ...(T ? { initialTemperature: T } : {}),
});

const scene = {
  name: "Strahlung zwischen zwei Blöcken",
  domain: { width: 0.5, height: 0.5 },
  grid: { nx: 128, ny: 128 },
  initialTemperature: 293.15,
  background: { material: "air" },
  boundary: {
    west: { type: "adiabatic" },
    east: { type: "adiabatic" },
    south: { type: "adiabatic" },
    north: { type: "adiabatic" },
  },
  materials: { ...MAT, copper: { ...MAT.copper, emissivity: 0.9 }, steel: { ...MAT.steel, emissivity: 0.6 } },
  shapes: [block("A", 0.15, "copper", 600), block("B", 0.35, "steel")],
  radiation: {
    boundary: {
      west: { type: "reflective" },
      east: { type: "reflective" },
      south: { type: "reflective" },
      north: { type: "reflective" },
    },
  },
  sensors: [{ id: "Q1", name: "Spalt", kind: "heatFlux", x: 0.25, y: 0.25, length: 0.5, angle: 0 }],
} as unknown as SceneDocument;

test("Wärmestromsensor zeigt Leitung, Strömung und Strahlung getrennt", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const frag = await encodeShareFragment(scene);
  await page.goto(`/#${frag}`);
  await expect(page.getByTestId("play")).toBeEnabled({ timeout: 30_000 });
  if ((await page.getByTestId("play").getAttribute("aria-pressed")) !== "true")
    await page.getByTestId("play").click();
  const parts = page.getByTestId("sensor-parts");
  await expect(parts).toBeVisible({ timeout: 30_000 });
  await expect(parts).toContainText("Leitung");
  await expect(parts).toContainText("Strahlung");
  const m = /Strahlung\s+(-?\d+(?:[.,]\d+)?)/.exec((await parts.textContent()) ?? "");
  expect(Number((m?.[1] ?? "NaN").replace(",", "."))).toBeGreaterThan(0);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/app-waermestromanteile.png` });
});
