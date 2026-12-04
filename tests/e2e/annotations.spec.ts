import { expect, test } from "@playwright/test";

// E2E (Task_34): Beschriftungen und Bilder im echten Browser – Text setzen und ändern, Beschriftung an einer
// Form, Clipart und Feldgraph über „Einfügen“. Screenshot für den Design-Abgleich mit HEAT2D_E2E_SHOTS=<Ordner>.

const SHOTS = process.env.HEAT2D_E2E_SHOTS;
test.use({ locale: "de-DE" });

test("Text, Beschriftung, Clipart und Feldgraph", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await expect(page.getByTestId("play")).toBeEnabled({ timeout: 30_000 });
  const field = page.locator(".ed-field");
  const box = await field.boundingBox();
  if (!box) throw new Error("kein Feld");
  // Beschriftung an der ersten Form
  const shape = await page.locator(".ol-ink[data-shape]").first().boundingBox();
  if (!shape) throw new Error("keine Form");
  await page.mouse.click(shape.x + shape.width / 2, shape.y + shape.height / 2);
  await page.getByTestId("add-label").click();
  await expect(page.locator("[data-testid=annot-front] text[data-kind=label]")).toHaveCount(1);
  await page.getByTestId("annot-text").fill("{name}: {T}");
  await page.getByTestId("annot-text").press("Enter");
  // Text oben links
  await page.keyboard.press("Escape");
  await page.getByTestId("field-viewport").focus();
  await page.locator("[data-tool=text]").click();
  await page.mouse.click(box.x + box.width * 0.06, box.y + box.height * 0.08);
  await page.getByTestId("annot-text").fill("Wärmeleitung im Querschnitt");
  await page.getByTestId("annot-text").press("Enter");
  await expect(page.locator("[data-testid=annot-front] text[data-kind=text]")).toHaveText(
    "Wärmeleitung im Querschnitt",
  );
  // Clipart und Feldgraph
  await page.locator("[data-tool=insert]").click();
  await page.locator("[data-insert=clipart]").click();
  await expect(page.locator("[data-clipart=sun]")).toHaveCount(1);
  await page.locator("[data-tool=insert]").click();
  await page.locator("[data-insert=graph]").click();
  await expect(page.locator(".ed-fgraph")).toHaveCount(1);
  await page.getByTestId("play").click();
  // {T} wird nach dem ersten Abfragetakt zur Temperatur
  await expect(page.locator("[data-testid=annot-front] text[data-kind=label]")).toContainText(/°C|K/, {
    timeout: 10_000,
  });
  await page.waitForTimeout(1500);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/app-beschriftungen.png` });
});
