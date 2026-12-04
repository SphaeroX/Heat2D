import { expect, test } from "@playwright/test";

// E2E (Task_31): Behälter im echten Browser – Rechteck zeichnen, „Behälter“ im Inspector, Füllstand 60 %,
// Simulation läuft weiter. Orakel: Innenkontur im SVG, eine Undo-Stufe je Änderung. Screenshot für den
// Design-Abgleich mit HEAT2D_E2E_SHOTS=<Ordner>.

const SHOTS = process.env.HEAT2D_E2E_SHOTS;
test.use({ locale: "de-DE" });

test("Rechteck als Behälter mit Wasserfüllung, Füllstand ändern, Undo", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await expect(page.getByTestId("play")).toBeEnabled({ timeout: 30_000 });
  await page.getByTestId("field-viewport").click({ position: { x: 5, y: 5 } });
  await page.keyboard.press("Space"); // anhalten
  const f = await page.locator(".ed-field").boundingBox();
  if (!f) throw new Error("Feld fehlt");
  await page.keyboard.press("r");
  const x0 = f.x + 0.3 * f.width;
  const y0 = f.y + 0.45 * f.height;
  const x1 = f.x + 0.6 * f.width;
  const y1 = f.y + 0.85 * f.height;
  await page.mouse.move(x0, y0);
  await page.mouse.down();
  await page.mouse.move((x0 + x1) / 2, (y0 + y1) / 2, { steps: 4 });
  await page.mouse.move(x1, y1, { steps: 4 });
  await page.mouse.up();
  await page.getByTestId("container-on").click();
  await expect(page.locator("[data-container-part]")).toHaveCount(1);
  const level = page.getByTestId("container-level");
  await level.fill("60");
  await level.press("Enter");
  await expect(level).toHaveValue(/^60/);
  await page.getByTestId("container-open").click();
  await expect(page.getByTestId("container-open")).toHaveAttribute("aria-pressed", "true");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/app-behaelter.png` });
  await page.getByTestId("undo").click();
  await expect(page.getByTestId("container-open")).toHaveAttribute("aria-pressed", "false");
  await page.getByTestId("play").click();
  await expect(page.getByTestId("container-section")).toBeVisible();
});
