import { expect, test } from "@playwright/test";

// E2E (Task_32): Schwerkraft im echten Browser – Strömungsbeispiel laden, im Szenen-Tab Mond und 30° wählen,
// Pfeil im Feld, radial mit Zentrumsmarke, Undo. Screenshot für den Design-Abgleich mit HEAT2D_E2E_SHOTS=<Ordner>.

const SHOTS = process.env.HEAT2D_E2E_SHOTS;
test.use({ locale: "de-DE" });

test("Schwerkraft: Mond, 30°, Pfeil im Feld, radial, Undo", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await expect(page.getByTestId("play")).toBeEnabled({ timeout: 30_000 });
  await page.getByTestId("file-menu").click();
  await page.getByTestId("file-gallery").click();
  await page.getByTestId("gallery-open-kanal").click();
  await page.getByTestId("tab-scene").click();
  const mag = page.getByTestId("gravity-magnitude");
  await mag.fill("1,62");
  await mag.press("Enter");
  await expect(page.getByTestId("gravity-mark")).toHaveAttribute("data-kind", "uniform");
  const angle = page.getByTestId("gravity-angle");
  await angle.fill("30");
  await angle.press("Enter");
  await expect(angle).toHaveValue(/^30/);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/app-schwerkraft.png` });
  await page.getByTestId("gravity-radial").click();
  await expect(page.getByTestId("gravity-mark")).toHaveAttribute("data-kind", "radial");
  await page.getByTestId("undo").click();
  await expect(page.getByTestId("gravity-mark")).toHaveAttribute("data-kind", "uniform");
});
