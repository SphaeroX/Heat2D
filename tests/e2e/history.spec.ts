import { expect, type Page, test } from "@playwright/test";

// E2E (Task_26): Verlaufspuffer im echten Browser – Pausieren, mit Komma/Pfeilen und Regler zurück und
// vor (die Simulationszeit folgt), Weiterrechnen ab einem früheren Eintrag mit Hinweis. GPU und CPU-Modus
// (WebGPU vor dem Laden entfernt). Screenshot für den Design-Abgleich mit HEAT2D_E2E_SHOTS=<Ordner>.

const SHOTS = process.env.HEAT2D_E2E_SHOTS;
test.use({ locale: "de-DE" });

const range = (page: Page) => page.getByTestId("history-range");

for (const cpu of [false, true]) {
  test(`Zeitleiste spulen und weiterrechnen (${cpu ? "CPU-Modus" : "GPU"})`, async ({ page }) => {
    test.setTimeout(120_000);
    if (cpu)
      await page.addInitScript(() => {
        Object.defineProperty(Navigator.prototype, "gpu", { get: () => undefined, configurable: true });
      });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");
    await expect(page.getByTestId("play")).toBeEnabled({ timeout: 30_000 });
    await expect(range(page)).toBeVisible();
    await page.waitForTimeout(2000); // einige Einträge aufzeichnen
    await page.getByTestId("field-viewport").click({ position: { x: 5, y: 5 } });
    await page.keyboard.press("Space");
    await expect(range(page)).toBeEnabled({ timeout: 20_000 });
    await page.waitForTimeout(500);
    const top = Number(await range(page).getAttribute("max"));
    expect(top).toBeGreaterThanOrEqual(1);
    const t0 = await page.getByTestId("sim-time").textContent();

    await page.keyboard.press(",");
    await expect(range(page)).toHaveValue(String(top - 1));
    await expect(page.getByTestId("sim-time")).not.toHaveText(t0 ?? "");
    await expect(page.getByTestId("history-readout")).toContainText("−");
    if (SHOTS && !cpu) await page.screenshot({ path: `${SHOTS}/app-verlauf.png` });

    await page.keyboard.press("ArrowRight");
    await expect(range(page)).toHaveValue(String(top));
    await expect(page.getByTestId("sim-time")).toHaveText(t0 ?? "");

    await range(page).fill("0");
    await expect(page.getByTestId("history-readout")).toContainText("−");
    await page.getByTestId("play").click();
    await expect(page.getByTestId("history-discarded")).toBeVisible({ timeout: 10_000 });
  });
}
