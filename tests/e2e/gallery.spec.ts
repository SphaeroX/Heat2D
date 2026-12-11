import { expect, test } from "@playwright/test";

// E2E (Task_21): Galerie und Validierungsgalerie über Datei → Galerie und Validierung; schnelle Validierungsfälle
// ausführen (grüne Ampel), ein Beispiel öffnen. Screenshots für den Design-Abgleich mit HEAT2D_E2E_SHOTS.

const SHOTS = process.env.HEAT2D_E2E_SHOTS;
test.use({ locale: "de-DE" });

test("Galerie: Beispiele und Validierung", async ({ page }) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await expect(page.getByTestId("play")).toBeEnabled({ timeout: 30_000 });
  await page.getByTestId("file-menu").click();
  await page.getByTestId("file-gallery").click();
  await expect(page.getByTestId("gallery-card")).toHaveCount(19);
  if (SHOTS) await page.getByTestId("gallery").screenshot({ path: `${SHOTS}/galerie.png` });
  await page.getByTestId("gallery-tab-validation").click();
  await page.getByTestId("validation-run-quick").click();
  for (const id of [
    "iso-1",
    "iso-2-points",
    "iso-2-flow",
    "hottel-parallel",
    "dvd-1e4",
    "rb-1600",
    "rb-1800",
  ]) {
    await expect(page.getByTestId(`validation-${id}`)).toHaveAttribute("data-ok", "true", {
      timeout: 180_000,
    });
  }
  if (SHOTS) await page.getByTestId("gallery").screenshot({ path: `${SHOTS}/validierung.png` });
  await page.getByTestId("gallery-tab-examples").click();
  await page.getByTestId("gallery-open-schild").click();
  await expect(page.getByText("Strahlungsschild aus Aluminium").first()).toBeVisible();
  await expect(page.getByTestId("radiation-status")).toBeVisible({ timeout: 30_000 });
});
