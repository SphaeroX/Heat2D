import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

// E2E (Task_54): Vergleichsbericht im echten Browser – zwei Varianten (B mit zusätzlichem Körper, über die
// Skriptkonsole), Bericht → „Vergleich“, „Fehlende jetzt rechnen“, Zielgröße wählen, PDF und HTML speichern;
// Einstieg aus der Vergleichsansicht. Screenshot für den Design-Abgleich mit HEAT2D_E2E_SHOTS=<Ordner>.

const SHOTS = process.env.HEAT2D_E2E_SHOTS;
test.use({ locale: "de-DE" });

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "showSaveFilePicker", { value: undefined, configurable: true });
  });
});

test("Vergleichsbericht: Fehlende rechnen, Zielgröße, PDF und HTML", async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await expect(page.getByTestId("play")).toBeEnabled({ timeout: 30_000 });

  await page.getByTestId("edit-menu").click();
  await page.getByTestId("edit-console").click();
  const input = page.getByTestId("console-input");
  await expect(input).toBeFocused();
  await input.fill(`await heat.case.add({ from: "C1", name: "B" });
await heat.shape.add({ kind: "ellipse", x: "50 mm", y: "20 mm", width: "20 mm", height: "10 mm" });
await heat.case.setRunSettings({ kind: "duration", duration: 2 });
return "bereit";`);
  await input.press("Control+Enter");
  await expect(page.getByTestId("console-output")).toContainText("bereit", { timeout: 10_000 });
  await page.getByTestId("console-close").click();
  await expect(page.getByTestId("case-tab")).toHaveCount(2);

  await page.getByTestId("file-menu").click();
  await page.getByTestId("file-report").click();
  await expect(page.getByTestId("report-dialog")).toBeVisible();
  await page.getByTestId("report-mode-compare").click();
  const preview = async () => (await page.getByTestId("report-preview").getAttribute("srcdoc")) ?? "";
  await expect.poll(preview).toContain('<section id="overview">');
  await expect(page.getByTestId("report-missing")).toBeVisible();
  await page.getByTestId("report-run-missing").click();
  await expect(page.getByTestId("report-missing")).toBeHidden({ timeout: 120_000 });
  await expect.poll(preview).not.toContain("nicht gerechnet");

  await page.getByTestId("report-target").selectOption("field.max");
  await expect.poll(preview).toContain('data-table="ranking"');
  await expect.poll(preview).toContain('<section id="differences">');
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/app-vergleichsbericht.png` });

  await page.getByTestId("report-format").selectOption("pdf");
  const [pdf] = await Promise.all([page.waitForEvent("download"), page.getByTestId("report-save").click()]);
  expect(pdf.suggestedFilename()).toBe("Variantenvergleich.pdf");
  const bytes = readFileSync(await pdf.path());
  expect(bytes.subarray(0, 5).toString()).toBe("%PDF-");
  expect(bytes.toString("latin1")).toContain(".heat2d-project.json");

  await page.getByTestId("report-format").selectOption("html");
  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByTestId("report-save").click()]);
  const html = readFileSync(await dl.path(), "utf8");
  expect(html).toContain('<section id="case-C2">');
  expect(html).toContain("★ bester");
  await page.getByTestId("report-close").click();

  // Einstieg aus der Vergleichsansicht
  await page.getByTestId("case-compare").click();
  await expect(page.getByTestId("compare-dialog")).toBeVisible();
  await page.getByTestId("compare-report").click();
  await expect(page.getByTestId("report-dialog")).toBeVisible();
  await expect(page.getByTestId("report-mode-compare")).toHaveAttribute("aria-pressed", "true");
});
