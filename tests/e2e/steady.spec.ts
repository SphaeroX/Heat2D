import { expect, type Page, test } from "@playwright/test";

// E2E (Task_11): Modus Interaktiv/Genau umschalten, „Stationär lösen“ per Knopf bei 1024² mit
// Ergebnis-Toast (< 2 s, Akzeptanzkriterium) und per Strg+Enter. Screenshot für den Design-Abgleich
// mit HEAT2D_E2E_SHOTS=<Ordner> (Ansicht „Stationär lösen“ in docs/design/haupt-editor.html).

const SHOTS = process.env.HEAT2D_E2E_SHOTS;
test.use({ locale: "de-DE" });

async function choose(page: Page, testid: string, value: string) {
  await page.getByTestId(testid).click();
  await page.locator(`[role=option][data-value="${value}"]`).first().click();
}

test("Modus umschalten und stationär lösen bei 1024²", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await expect(page.getByTestId("play")).toBeEnabled({ timeout: 30_000 });

  // Modus: Genau → Interaktiv (Segmented, aria-pressed)
  await page.getByTestId("mode-accurate").click();
  await expect(page.getByTestId("mode-accurate")).toHaveAttribute("aria-pressed", "true");
  await page.getByTestId("mode-interactive").click();
  await expect(page.getByTestId("mode-interactive")).toHaveAttribute("aria-pressed", "true");

  await page.getByTestId("tab-scene").click();
  await choose(page, "grid-size", "1024");
  await expect(page.locator(".ed")).toHaveAttribute("data-scene-updates", /[1-9]/);
  await page.waitForTimeout(500);

  const t0 = Date.now();
  await page.getByTestId("steady").click();
  const toast = page.getByTestId("steady-toast");
  await expect(toast).toBeVisible({ timeout: 10_000 });
  const ms = Date.now() - t0;
  await expect(toast).toHaveAttribute("data-level", "ok");
  const text = (await toast.textContent()) ?? "";
  console.log(`[steady e2e] 1024²: Toast nach ${ms} ms – ${text.trim()}`);
  const solveMs = Number(/\((\d+(?:\s\d+)*) ms\)/.exec(text)?.[1]?.replace(/\s/g, ""));
  expect(solveMs).toBeLessThan(2000);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/app-stationaer.png` });

  // Strg+Enter (Fokus auf dem Feld, nicht auf einem Knopf)
  await page.getByTestId("field-viewport").click({ position: { x: 5, y: 5 } });
  await toast.getByRole("button").click();
  await expect(toast).toBeHidden();
  await page.keyboard.press("Control+Enter");
  await expect(page.getByTestId("steady-toast")).toHaveAttribute("data-level", "ok", { timeout: 10_000 });
});
