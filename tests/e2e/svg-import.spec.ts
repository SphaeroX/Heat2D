import { readFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";

// E2E (Task_44): SVG als Körper im echten Browser – Einfügen → Formen aus SVG → Dialog mit Vorschau, Gruppen und
// Kennzahlen → Übernehmen (drei Formen, ein Undo entfernt alle); Ziehen einer .svg aufs Feld fragt Bild/Körper;
// das eingefügte SVG-Bild lässt sich im Inspector in Körper umwandeln. Screenshot mit HEAT2D_E2E_SHOTS=<Ordner>.

const SHOTS = process.env.HEAT2D_E2E_SHOTS;
const FIXTURE = new URL("../fixtures/svg/auto.svg", import.meta.url);
test.use({ locale: "de-DE" });

const shapes = (page: Page) => page.locator(".ol-ink[data-shape]");

test("SVG als Körper: Dialog, Übernehmen, Undo, Ziehen mit Rückfrage, Bild umwandeln", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await expect(page.getByTestId("play")).toBeEnabled({ timeout: 30_000 });
  const before = await shapes(page).count();

  // Einfügen → Formen aus SVG …
  await page.locator("[data-tool=insert]").click();
  const chooser = page.waitForEvent("filechooser");
  await page.locator("[data-insert=svg]").click();
  await (await chooser).setFiles(FIXTURE.pathname.replace(/^\/([A-Za-z]:)/, "$1"));
  const dialog = page.getByTestId("import-dialog");
  await expect(dialog).toBeVisible();
  await expect(page.getByTestId("import-group")).toHaveCount(4);
  await expect(page.getByTestId("import-stats")).toContainText("3 Formen");
  await expect(page.getByTestId("import-stats")).toContainText("2 Löcher");
  await expect(page.getByTestId("import-warnings")).toContainText("offene Striche");
  await page.getByTestId("import-true-size").click();
  await page.getByTestId("import-bottom").click();
  await expect(page.getByTestId("import-stats")).toContainText("420,0 mm");
  await page.waitForTimeout(300);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/task44-svg-import.png` });
  await page.getByTestId("import-apply").click();
  await expect(dialog).toHaveCount(0);
  await expect(shapes(page)).toHaveCount(before + 3);
  await page.getByTestId("field-viewport").click({ position: { x: 5, y: 5 } });
  await page.keyboard.press("Control+z");
  await expect(shapes(page)).toHaveCount(before);

  // Ziehen einer .svg aufs Feld: Rückfrage, „Als Bild“
  const text = readFileSync(FIXTURE, "utf8");
  await page.evaluate((svg) => {
    const dt = new DataTransfer();
    dt.items.add(new File([svg], "auto.svg", { type: "image/svg+xml" }));
    const stage = document.querySelector(".ed-stage") as HTMLElement;
    stage.dispatchEvent(new DragEvent("dragover", { dataTransfer: dt, bubbles: true, cancelable: true }));
    stage.dispatchEvent(new DragEvent("drop", { dataTransfer: dt, bubbles: true, cancelable: true }));
  }, text);
  await expect(page.getByTestId("svg-drop-dialog")).toBeVisible();
  await page.getByTestId("svg-drop-image").click();
  await expect(page.getByTestId("annot-convert")).toBeVisible();

  // Bild im Inspector in Körper umwandeln: Lage und Größe des Bilds als Vorgabe
  await page.getByTestId("annot-convert").click();
  await expect(dialog).toBeVisible();
  await expect(page.getByTestId("import-true-size")).toHaveCount(0);
  await page.getByTestId("import-apply").click();
  await expect(shapes(page)).toHaveCount(before + 3);
});
