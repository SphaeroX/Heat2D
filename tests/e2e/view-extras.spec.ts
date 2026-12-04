import { expect, test } from "@playwright/test";

// E2E (Task_33): Zusatzansichten im echten Browser – Strömungsbeispiel, in den Anzeigeoptionen Lineale, Raster,
// Wärmestromlinien und Geschwindigkeitspfeile einschalten, dann Feld „Energie“. Screenshots für den
// Design-Abgleich mit HEAT2D_E2E_SHOTS=<Ordner>.

const SHOTS = process.env.HEAT2D_E2E_SHOTS;
test.use({ locale: "de-DE" });

test("Zusatzansichten: Lineale, Raster, Wärmestromlinien, Pfeile, Energie", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await expect(page.getByTestId("play")).toBeEnabled({ timeout: 30_000 });
  await page.getByTestId("file-menu").click();
  await page.getByTestId("file-gallery").click();
  await page.getByTestId("gallery-open-kanal").click();
  await page.getByTestId("view-options").click();
  for (const k of ["rulers", "grid", "fluxLines", "velocityArrows"])
    await page.getByTestId(`switch-${k}`).click();
  const extras = page.getByTestId("view-extras");
  await expect(extras.locator("[data-kind=velocity]")).toHaveCount(1, { timeout: 20_000 });
  await expect(extras.locator("[data-kind=flux]")).toHaveCount(1, { timeout: 20_000 });
  await expect(extras.locator("[data-kind=ruler]")).toHaveCount(1);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/app-zusatzansichten-optionen.png` });
  await page.getByTestId("view-options").click();
  await page.getByTestId("field-energy").click();
  await expect(page.locator("[data-testid=legend] .legend-title")).toHaveAttribute("data-quantity", "energy");
  await page.waitForTimeout(1500);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/app-zusatzansichten-energie.png` });
});
