import { expect, test } from "@playwright/test";

// E2E (Task_20): Teilen-Link aus dem Dialog öffnet die Szene in einem frischen Browserprofil (neuer Kontext,
// leerer Speicher); das iframe-Snippet funktioniert in einer lokalen Testseite (Einbettung ohne Editor-
// Werkzeuge). Screenshots mit HEAT2D_E2E_SHOTS=<Ordner>.

const SHOTS = process.env.HEAT2D_E2E_SHOTS;
test.use({ locale: "de-DE" });

test("Teilen-Link und iframe-Einbettung", async ({ page, browser }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await expect(page.getByTestId("play")).toBeEnabled({ timeout: 30_000 });
  await page.getByTestId("file-menu").click();
  await page.getByTestId("file-gallery").click();
  await page.getByTestId("gallery-open-haus").click();
  await page.getByTestId("file-menu").click();
  await page.getByTestId("file-share").click();
  const linkBox = page.getByTestId("share-link");
  await expect(linkBox).toHaveValue(/#s=/);
  await page.getByTestId("embed-sensors").check();
  const snippet = page.getByTestId("embed-snippet");
  await expect(snippet).toHaveValue(/sensors=1/);
  if (SHOTS) await page.getByTestId("share-dialog").screenshot({ path: `${SHOTS}/share-dialog.png` });
  const link = await linkBox.inputValue();
  const html = await snippet.inputValue();

  // frisches Profil: neuer Kontext ohne gespeicherten Zustand
  const fresh = await browser.newContext({ locale: "de-DE", viewport: { width: 1280, height: 800 } });
  const p2 = await fresh.newPage();
  await p2.goto(link);
  await expect(p2.getByText("Haus in der Sonne").first()).toBeVisible({ timeout: 30_000 });
  await expect(p2.getByTestId("file-error")).toHaveCount(0);
  await expect(p2.getByTestId("sun-status")).toContainText(/Sonne/, { timeout: 60_000 });

  // lokale Testseite mit dem Snippet
  const p3 = await fresh.newPage();
  await p3.setViewportSize({ width: 1000, height: 760 });
  await p3.setContent(
    `<!doctype html><html><body style="margin:0;background:#888"><h1 style="font:16px sans-serif">Lernplattform</h1>${html}</body></html>`,
  );
  const frame = p3.frameLocator("iframe");
  await expect(frame.getByTestId("play")).toBeVisible({ timeout: 30_000 });
  await expect(frame.getByTestId("file-menu")).toHaveCount(0);
  await expect(frame.getByTestId("edit-menu")).toHaveCount(0);
  await expect(frame.locator(".statusbar")).toHaveCount(0);
  await expect(frame.getByTestId("sensor-value").first()).toBeVisible({ timeout: 30_000 });
  // die Einbettung startet von selbst; der Knopf pausiert sie
  await expect(frame.getByTestId("sim-time")).not.toHaveText("00:00:00,0", { timeout: 30_000 });
  await frame.getByTestId("play").click();
  await expect(frame.getByTestId("play")).toHaveAttribute("aria-pressed", "false");
  if (SHOTS) await p3.screenshot({ path: `${SHOTS}/embed.png` });
  await fresh.close();
});
