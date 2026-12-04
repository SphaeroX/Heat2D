import { expect, test } from "@playwright/test";

// E2E (Task_13): Strömungsszene „Kanal mit Hindernis“ über das Datei-Menü laden, Feld
// „Geschwindigkeit“ zeigen, Strömungs-Teilschritte und sichtbare Bilder/s ausgeben. Screenshot für den
// Design-Abgleich mit HEAT2D_E2E_SHOTS=<Ordner> (Ansicht „Strömung“ in docs/design/haupt-editor.html).

const SHOTS = process.env.HEAT2D_E2E_SHOTS;
test.use({ locale: "de-DE" });

test("Kanal mit Hindernis läuft in der App", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await expect(page.getByTestId("play")).toBeEnabled({ timeout: 30_000 });
  await page.getByTestId("file-menu").click();
  await page.getByTestId("file-gallery").click();
  await page.getByTestId("gallery-open-kanal").click();
  const status = page.getByTestId("flow-status");
  await expect(status).toContainText("Strömung Δt", { timeout: 20_000 });
  await expect(page.getByTestId("field-speed")).toBeEnabled({ timeout: 20_000 });
  await page.getByTestId("field-speed").click();
  await expect(page.locator("[data-testid=legend] .legend-title")).toHaveAttribute("data-quantity", "speed");
  await page.waitForTimeout(3000);
  const text = ((await status.textContent()) ?? "").trim();
  const fps = Number(await page.locator(".ed").getAttribute("data-fps"));
  console.log(`[flow e2e] 512 × 128: ${text}, ${fps.toFixed(0)} sichtbare Bilder/s`);
  expect(fps).toBeGreaterThan(20);
  await expect(status).not.toContainText("angehalten");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/app-stroemung.png` });
});
