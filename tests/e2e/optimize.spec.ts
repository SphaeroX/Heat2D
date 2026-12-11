import { expect, test } from "@playwright/test";

// E2E (Task_55): Dialog „Optimieren“ im echten Browser – eine Stellgröße (Vorschlag aus der Szene), kleines Budget,
// Verlauf und Tabelle sichtbar, „Besten übernehmen“ legt eine Variante an, ein zweiter Lauf lässt sich abbrechen.
// Screenshot für den Design-Abgleich mit HEAT2D_E2E_SHOTS=<Ordner>.

const SHOTS = process.env.HEAT2D_E2E_SHOTS;
test.use({ locale: "de-DE" });

test("Optimieren: eine Stellgröße, Verlauf, Übernehmen als Variante, Abbrechen", async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await expect(page.getByTestId("play")).toBeEnabled({ timeout: 30_000 });

  // kurzer Dauer-Lauf je Auswertung (Skriptkonsole = Kommando-API)
  await page.getByTestId("edit-menu").click();
  await page.getByTestId("edit-console").click();
  const input = page.getByTestId("console-input");
  await expect(input).toBeFocused();
  await input.fill(`await heat.case.setRunSettings({ kind: "duration", duration: 0.5 });
return "bereit";`);
  await input.press("Control+Enter");
  await expect(page.getByTestId("console-output")).toContainText("bereit", { timeout: 10_000 });
  await page.getByTestId("console-close").click();

  // Dialog über das Datei-Menü (eine Variante: keine Variantenleiste)
  await page.getByTestId("file-menu").click();
  await page.getByTestId("file-optimize").click();
  const dlg = page.getByTestId("optimize-dialog");
  await expect(dlg).toBeVisible();
  await expect(page.getByTestId("optimize-empty")).toBeVisible();
  await expect(page.getByTestId("optimize-var")).toHaveCount(1);
  // Grenzen sind vorgeschlagen
  await expect(page.getByTestId("optimize-var-lo")).not.toHaveValue("");
  await expect(page.getByTestId("optimize-var-hi")).not.toHaveValue("");

  await page.getByTestId("optimize-budget").fill("8");
  await page.getByTestId("optimize-start").click();
  await expect(page.getByTestId("optimize-history")).toBeVisible({ timeout: 120_000 });
  await expect(page.getByTestId("optimize-start")).toBeVisible({ timeout: 180_000 });
  await expect(page.getByTestId("optimize-row")).toHaveCount(8);
  await expect(page.getByTestId("optimize-summary")).toContainText("Auswertung");
  await expect(dlg.locator(".ed-cmp-best")).toHaveCount(1);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/app-optimieren.png` });

  // Übernehmen: neue Variante, Hilfsvariante nicht sichtbar
  await page.getByTestId("optimize-adopt").click();
  await page.getByTestId("optimize-close").click();
  await expect(page.getByTestId("case-tab")).toHaveCount(2);
  await expect(page.getByTestId("case-optimize")).toBeVisible();

  // zweiter Lauf mit großem Budget, abbrechen
  await page.getByTestId("case-optimize").click();
  await expect(dlg).toBeVisible();
  await page.getByTestId("optimize-budget").fill("40");
  await page.getByTestId("optimize-start").click();
  await expect(page.getByTestId("optimize-cancel")).toBeVisible();
  await expect(page.getByTestId("optimize-row").first()).toBeVisible({ timeout: 60_000 });
  await page.getByTestId("optimize-cancel").click();
  await expect(page.getByTestId("optimize-start")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId("optimize-summary")).toContainText("abgebrochen");
  await page.keyboard.press("Escape");
  await expect(dlg).toBeHidden();
  await expect(page.getByTestId("case-tab")).toHaveCount(2);
});
