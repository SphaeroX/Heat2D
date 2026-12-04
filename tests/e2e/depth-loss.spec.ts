import { expect, test } from "@playwright/test";

// E2E (Task_36): Verlust in die Tiefe im Szenen-Tab einschalten (Tiefe 2 mm, h = 25), Biot-Hinweis, Posten
// „davon Vorder-/Rückseite“ in der Energiebilanz; Randprofil an der Westseite setzen, ungültige Eingabe
// abgewiesen; Undo. Screenshot für den Design-Abgleich mit HEAT2D_E2E_SHOTS=<Ordner>.

const SHOTS = process.env.HEAT2D_E2E_SHOTS;
test.use({ locale: "de-DE" });

test("Tiefenverlust: einschalten, Biot-Hinweis, Bilanzposten, Randprofil, Undo", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await expect(page.getByTestId("play")).toBeEnabled({ timeout: 30_000 });
  if ((await page.getByTestId("play").getAttribute("aria-pressed")) !== "true")
    await page.getByTestId("play").click();
  await page.getByTestId("tab-scene").click();
  const depth = page.getByTestId("depth");
  await depth.fill("0,002");
  await depth.press("Enter");
  await page.getByTestId("depth-loss-on").click();
  await expect(page.getByTestId("depth-loss-on")).toHaveAttribute("aria-pressed", "true");
  const h = page.getByTestId("depth-loss-h");
  await h.fill("25");
  await h.press("Enter");
  await expect(page.getByTestId("depth-biot")).toBeVisible();
  await expect(page.getByTestId("balance-depth")).toBeVisible({ timeout: 15_000 });
  if (SHOTS) {
    await page.getByTestId("depth-biot").scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${SHOTS}/app-tiefenverlust-szene.png` });
  }

  // Westrand: feste Temperatur mit Profil
  await page.getByTestId("boundary-west").click();
  await page.getByRole("option", { name: /Feste Temp/ }).click();
  const prof = page.getByTestId("boundary-west-profile");
  await prof.fill("0,3=20; 0,1=80");
  await prof.press("Enter");
  await expect(page.getByTestId("boundary-west-profile-invalid")).toBeVisible();
  await prof.fill("0=80; 0,5=20");
  await prof.press("Enter");
  await expect(page.getByTestId("boundary-west-profile-invalid")).toHaveCount(0);
  await expect(prof).toHaveValue("0=80; 0,5=20");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/app-tiefenverlust.png` });

  await page.getByTestId("undo").click();
  await expect(prof).toHaveValue("");
});
