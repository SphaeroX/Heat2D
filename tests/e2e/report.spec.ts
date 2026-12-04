import { readFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";

// E2E (Task_29): Datei → Bericht erstellen im echten Browser. Speichern ohne Dateidialog (Download, der
// Dialog der File System Access API ist in der Automatisierung nicht bedienbar): HTML und PDF; die Sensorwerte
// im DOM erscheinen wörtlich im HTML-Bericht (gleiche Formatierer, gleiche Momentaufnahme). Screenshot der
// Vorschau für den Design-Abgleich mit HEAT2D_E2E_SHOTS=<Ordner>.

const SHOTS = process.env.HEAT2D_E2E_SHOTS;
test.use({ locale: "de-DE" });

async function openReport(page: Page) {
  await page.addInitScript(() => {
    // Download statt Speicherdialog
    Object.defineProperty(window, "showSaveFilePicker", { value: undefined, configurable: true });
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await expect(page.getByTestId("play")).toBeEnabled({ timeout: 30_000 });
  // Thermometer auf dem Kupferstab (Mitte der Beispielszene)
  await page.locator(".ed-field").hover();
  await page.keyboard.press("s");
  const b = await page.locator(".ed-field").boundingBox();
  if (!b) throw new Error("Feld fehlt");
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
  await expect(page.locator('[data-testid=sensor-list] [data-sensor="T1"]')).toContainText("°C");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(1500);
  await page.getByTestId("field-viewport").click({ position: { x: 5, y: 5 } });
  await page.keyboard.press("Space"); // anhalten: DOM und Bericht zeigen dieselbe Momentaufnahme
  await page.waitForTimeout(500);
  await page.getByTestId("file-menu").click();
  await page.getByTestId("file-report").click();
  await expect(page.getByTestId("report-dialog")).toBeVisible();
  await expect
    .poll(async () => (await page.getByTestId("report-preview").getAttribute("srcdoc")) ?? "")
    .toContain("<h2>");
}

test("Bericht als HTML und PDF speichern; Zahlen wie in der App", async ({ page }) => {
  test.setTimeout(120_000);
  await openReport(page);
  const values = (await page.getByTestId("sensor-value").allTextContents())
    .map((s) => s.trim())
    .filter(Boolean);
  expect(values.length).toBeGreaterThan(0);
  await page.getByTestId("report-title").fill("E2E-Bericht");
  await page.getByTestId("report-notes").fill("Fazit <script>x</script>");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/app-bericht.png` });

  await page.getByTestId("report-format").selectOption("html");
  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByTestId("report-save").click()]);
  expect(dl.suggestedFilename()).toBe("E2E-Bericht.html");
  const html = readFileSync(await dl.path(), "utf8");
  for (const v of values) expect(html).toContain(v.replace(/&/g, "&amp;"));
  expect(html).toContain("Fazit &lt;script&gt;x&lt;/script&gt;");
  expect(html).toContain("data:image/png;base64,");
  await expect(page.getByTestId("report-status")).toContainText("E2E-Bericht.html");

  await page.getByTestId("report-format").selectOption("pdf");
  const [pdf] = await Promise.all([page.waitForEvent("download"), page.getByTestId("report-save").click()]);
  expect(pdf.suggestedFilename()).toBe("E2E-Bericht.pdf");
  expect(
    readFileSync(await pdf.path())
      .subarray(0, 5)
      .toString(),
  ).toBe("%PDF-");
});
