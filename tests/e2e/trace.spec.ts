import { expect, type Page, test } from "@playwright/test";

// E2E (Task_45): Umrisse erkennen im echten Browser – Einfügen → Bild nachzeichnen (selbst gezeichnetes PNG einer
// Auto-Seitenansicht, keine Fremdbilder) → Dialog mit Vorschau und Kennzahlen (Fenster und Radnaben als Löcher) →
// Schließen → im Inspector „Umrisse erkennen …“ → Bild ausblenden → Weiter → Übernahme-Dialog (Task_44) →
// Übernehmen; ein Undo entfernt die Formen und blendet das Bild wieder ein. Screenshot mit HEAT2D_E2E_SHOTS=<Ordner>.

const SHOTS = process.env.HEAT2D_E2E_SHOTS;
test.use({ locale: "de-DE" });

const shapes = (page: Page) => page.locator(".ol-ink[data-shape]");

/** Auto-Seitenansicht 640 × 300 px: Karosserie, Dach, zwei Räder (schwarz), Fenster und Naben (weiß) */
async function carPng(page: Page): Promise<Buffer> {
  const b64 = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 640;
    c.height = 300;
    const g = c.getContext("2d") as CanvasRenderingContext2D;
    g.fillStyle = "#fff";
    g.fillRect(0, 0, 640, 300);
    g.fillStyle = "#111";
    g.beginPath();
    g.roundRect(40, 130, 560, 100, 30);
    g.fill();
    g.beginPath();
    g.moveTo(170, 135);
    g.lineTo(230, 60);
    g.lineTo(420, 60);
    g.lineTo(490, 135);
    g.closePath();
    g.fill();
    for (const x of [160, 480]) {
      g.beginPath();
      g.arc(x, 230, 48, 0, 2 * Math.PI);
      g.fill();
    }
    g.fillStyle = "#fff";
    g.beginPath();
    g.moveTo(205, 128);
    g.lineTo(240, 78);
    g.lineTo(315, 78);
    g.lineTo(315, 128);
    g.closePath();
    g.moveTo(335, 128);
    g.lineTo(335, 78);
    g.lineTo(410, 78);
    g.lineTo(455, 128);
    g.closePath();
    g.fill();
    for (const x of [160, 480]) {
      g.beginPath();
      g.arc(x, 230, 18, 0, 2 * Math.PI);
      g.fill();
    }
    return c.toDataURL("image/png").split(",")[1] as string;
  });
  return Buffer.from(b64, "base64");
}

test("Bild nachzeichnen: Dialog, Inspector-Einstieg, Übernahme mit Ausblenden, Undo", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await expect(page.getByTestId("play")).toBeEnabled({ timeout: 30_000 });
  const before = await shapes(page).count();
  const png = await carPng(page);

  // Einfügen → Bild nachzeichnen …
  await page.locator("[data-tool=insert]").click();
  const chooser = page.waitForEvent("filechooser");
  await page.locator("[data-insert=trace]").click();
  await (await chooser).setFiles({ name: "auto.png", mimeType: "image/png", buffer: png });
  const dialog = page.getByTestId("trace-dialog");
  await expect(dialog).toBeVisible();
  await expect(page.getByTestId("trace-parts")).toHaveText("1 Teile");
  await expect(page.getByTestId("trace-holes")).toHaveText("4 Löcher");
  await page.getByTestId("trace-close").click();
  await expect(dialog).toHaveCount(0);

  // Inspector des Bilds: Umrisse erkennen …
  await page.getByTestId("annot-trace").click();
  await expect(dialog).toBeVisible();
  await expect(page.getByTestId("trace-holes")).toHaveText("4 Löcher");
  await page.getByTestId("trace-hide-image").click();
  await page.waitForTimeout(300);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/task45-konturerkennung.png` });
  await page.getByTestId("trace-next").click();
  await expect(dialog).toHaveCount(0);

  // Übernahme-Dialog aus Task_44: Lage des Bilds, ein Teil mit vier Löchern
  await expect(page.getByTestId("import-dialog")).toBeVisible();
  await expect(page.getByTestId("import-stats")).toContainText("4 Löcher");
  await page.getByTestId("import-apply").click();
  await expect(page.getByTestId("import-dialog")).toHaveCount(0);
  await expect(shapes(page)).toHaveCount(before + 1);

  // ein Undo: Form weg, Bild wieder sichtbar (Deckkraft zurück)
  await page.getByTestId("field-viewport").click({ position: { x: 5, y: 5 } });
  await page.keyboard.press("Control+z");
  await expect(shapes(page)).toHaveCount(before);
});
