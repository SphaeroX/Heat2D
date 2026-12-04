import { expect, test } from "@playwright/test";

// E2E (Task_42): Lektion über die Adresse (?lesson=…), vor/zurück lädt die Szene des Schritts und setzt die
// Ansicht des Schritts (Graustufen); Lektion aus der Galerie; Ansicht per API aus der Skriptkonsole; Dialog
// „Alles verschieben/skalieren“ und Einheit °F. Orakel: Testids, Dokumentname, Farbskalen-Auswahl, Legende.
// Screenshot mit HEAT2D_E2E_SHOTS=<Ordner>.

const SHOTS = process.env.HEAT2D_E2E_SHOTS;
test.use({ locale: "de-DE" });

test("Lektion vor/zurück und Ansicht per API", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/?lesson=waermeleitung");
  await expect(page.getByTestId("play")).toBeEnabled({ timeout: 30_000 });
  const bar = page.getByTestId("lesson-bar");
  await expect(bar).toHaveAttribute("data-step", "1");
  await expect(page.getByTestId("lesson-count")).toHaveText("Schritt 1 von 3");
  await expect(page.getByTestId("lesson-prev")).toBeDisabled();
  await expect(page.getByTestId("lesson-title")).toHaveText("Leiter und Isolator");
  await page.getByTestId("lesson-next").click();
  await expect(bar).toHaveAttribute("data-step", "2");
  await expect(page.getByTestId("lesson-title")).toHaveText("Drei Löffel im Tee");
  await page.getByTestId("lesson-next").click();
  await expect(bar).toHaveAttribute("data-step", "3");
  await expect(page.getByTestId("lesson-next")).toBeDisabled();
  await expect(page.getByTestId("colormap")).toContainText("Graustufen");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/app-lektion.png` });
  await page.getByTestId("lesson-prev").click();
  await expect(bar).toHaveAttribute("data-step", "2");
  await page.getByTestId("lesson-collapse").click();
  await expect(page.getByTestId("lesson-text")).toHaveCount(0);
  await page.getByTestId("lesson-close").click();
  await expect(bar).toHaveCount(0);

  // Ansicht per API (Skriptkonsole)
  await page.getByTestId("edit-menu").click();
  await page.getByTestId("edit-console").click();
  const input = page.getByTestId("console-input");
  await input.fill(`await heat.view.set({ colormap: "viridis", range: { min: "20 °C", max: "60 °C" }, unit: "°F" });
const v = await heat.view.get();
return v.colormap + " " + v.unit + " " + JSON.stringify(v.range);`);
  await input.press("Control+Enter");
  await expect(page.getByTestId("console-output")).toContainText("viridis °F", { timeout: 10_000 });
  await page.getByTestId("console-close").click();
  await expect(page.getByTestId("colormap")).toContainText("Viridis");
  await expect(page.getByTestId("legend")).toContainText("°F");
});

test("Lektion aus der Galerie und Alles verschieben/skalieren", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await expect(page.getByTestId("play")).toBeEnabled({ timeout: 30_000 });
  await page.getByTestId("file-menu").click();
  await page.getByTestId("file-gallery").click();
  await page.getByTestId("gallery-tab-lessons").click();
  await expect(page.getByTestId("lesson-card")).toHaveCount(2);
  await page.getByTestId("lesson-start-strahlung").click();
  await expect(page.getByTestId("lesson-bar")).toHaveAttribute("data-step", "1");
  await expect(page.getByTestId("lesson-title")).toHaveText("Infrarotheizung");

  await page.getByTestId("edit-menu").click();
  await page.getByTestId("edit-transform-all").click();
  await expect(page.getByTestId("xform-apply")).toBeDisabled();
  const scale = page.getByTestId("xform-scale");
  await scale.fill("50");
  await scale.press("Enter");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/app-alles-skalieren.png` });
  await page.getByTestId("xform-apply").click();
  await expect(page.getByTestId("xform-dialog")).toHaveCount(0);
  await expect(page.getByTestId("undo")).toBeEnabled();
});
