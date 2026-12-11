import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

// E2E (Task_52): Ergebnisse je Variante im echten Browser – zwei Varianten (B mit zusätzlichem Körper, angelegt
// über die Skriptkonsole), in der Vergleichsansicht Dauer-Lauf einstellen, „Alle rechnen“, Tabelle mit Δ, zwei
// Feldbilder, Differenzfeld, CSV-Export. Screenshot für den Design-Abgleich mit HEAT2D_E2E_SHOTS=<Ordner>.

const SHOTS = process.env.HEAT2D_E2E_SHOTS;
test.use({ locale: "de-DE" });

// Download über den Rückfallweg (die File System Access API ist in Playwright nicht bedienbar)
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "showSaveFilePicker", { value: undefined, configurable: true });
  });
});

test("Varianten rechnen und vergleichen: Tabelle mit Δ, Feldbilder, Differenzfeld, CSV", async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await expect(page.getByTestId("play")).toBeEnabled({ timeout: 30_000 });

  // Variante B mit zusätzlichem Körper (Skriptkonsole = Kommando-API)
  await page.getByTestId("edit-menu").click();
  await page.getByTestId("edit-console").click();
  const input = page.getByTestId("console-input");
  await expect(input).toBeFocused();
  await input.fill(`await heat.case.add({ from: "C1", name: "B" });
await heat.shape.add({ kind: "ellipse", x: "50 mm", y: "20 mm", width: "20 mm", height: "10 mm" });
return "bereit";`);
  await input.press("Control+Enter");
  await expect(page.getByTestId("console-output")).toContainText("bereit", { timeout: 10_000 });
  await page.getByTestId("console-close").click();
  await expect(page.getByTestId("case-tab")).toHaveCount(2);

  // Vergleichsansicht: noch keine Ergebnisse
  await page.getByTestId("case-compare").click();
  const dlg = page.getByTestId("compare-dialog");
  await expect(dlg).toBeVisible();
  await expect(page.getByTestId("compare-empty")).toBeVisible();

  // Dauer-Lauf 2 s, alle rechnen
  await page.getByTestId("compare-kind-duration").click();
  const dur = page.getByTestId("compare-duration");
  await dur.fill("2");
  await dur.press("Enter");
  await page.getByTestId("compare-run-all").click();
  await expect(page.getByTestId("compare-table")).toBeVisible({ timeout: 90_000 });
  await expect(page.getByTestId("compare-run-all")).toBeVisible({ timeout: 90_000 });
  await expect(page.locator("[data-testid=case-result][data-status=current]")).toHaveCount(2);

  // Tabelle: zwei Spalten, Δ in der zweiten
  await expect(page.getByTestId("compare-col")).toHaveCount(2);
  await expect(page.getByTestId("compare-delta").first()).toContainText("Δ");
  // zwei Feldbilder mit gemeinsamer Legende, Differenzfeld
  await expect(page.locator("[data-testid=compare-image] canvas")).toHaveCount(2);
  await expect(page.getByTestId("compare-legend")).toBeVisible();
  await expect(page.locator("[data-testid=compare-diff] canvas")).toBeVisible();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/app-vergleich.png` });

  // CSV-Export
  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByTestId("compare-csv").click()]);
  const path = await dl.path();
  const csv = readFileSync(path, "utf8").split("\n");
  expect(csv[0]).toContain("A");
  expect(csv[0]).toContain("Δ B");
  expect(csv.some((l) => l.startsWith("Gebiet · T max"))).toBe(true);

  await page.getByTestId("compare-close").click();
  await expect(dlg).toHaveCount(0);
});
