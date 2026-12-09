import { expect, type Page, test } from "@playwright/test";
import { stlBinary, torus } from "../unit/core/mesh/fixtures";

// E2E (Task_47): 3D-Modell schneiden im echten Browser – Einfügen → 3D-Modell schneiden → STL (Torus,
// im Test erzeugt) → Achse wechseln, Ebene verschieben (leer → Hinweis, Weiter gesperrt) → Weiter →
// Übernahme-Dialog → eine Form mit Loch, ein Undo entfernt sie; kaputte Datei → Fehlermeldung.
// Screenshot mit HEAT2D_E2E_SHOTS=<Ordner>.

const SHOTS = process.env.HEAT2D_E2E_SHOTS;
test.use({ locale: "de-DE" });

const shapes = (page: Page) => page.locator(".ol-ink[data-shape]");

async function openMesh(page: Page, name: string, buffer: Buffer) {
  await page.locator("[data-tool=insert]").click();
  const chooser = page.waitForEvent("filechooser");
  await page.locator("[data-insert=mesh]").click();
  await (await chooser).setFiles({ name, mimeType: "model/stl", buffer });
}

test("3D-Modell: Schnitt wählen, verschieben, übernehmen, Undo; kaputte Datei", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await expect(page.getByTestId("play")).toBeEnabled({ timeout: 30_000 });
  const before = await shapes(page).count();

  await openMesh(page, "torus.stl", Buffer.from(stlBinary(torus(30, 10, 64, 32))));
  const dialog = page.getByTestId("mesh-dialog");
  await expect(dialog).toBeVisible();
  await expect(page.getByTestId("mesh-info")).toContainText(/4\s?096 Dreiecke · 80,0 × 80,0 × 20,0 mm/);
  // Standard Y-Schnitt durch die Mitte: zwei getrennte Kreise
  await expect(page.getByTestId("mesh-stats")).toContainText("2 Teile");
  await expect(page.getByTestId("mesh-stats")).toContainText("0 Löcher");

  // Z-Schnitt durch die Mitte: Ring
  await page.getByTestId("mesh-axis-z").click();
  await expect(page.getByTestId("mesh-stats")).toContainText("1 Teile");
  await expect(page.getByTestId("mesh-stats")).toContainText("1 Löcher");

  // Ebene an die Unterkante schieben → leer (Ecken auf der Ebene zählen als „darüber“)
  await page.getByTestId("mesh-position").fill("-10");
  await expect(page.getByTestId("mesh-empty")).toBeVisible();
  await expect(page.getByTestId("mesh-next")).toBeDisabled();

  // Ziehen in der Seitenansicht (Z: Linie waagerecht) zurück zur Mitte
  const side = page.getByTestId("mesh-side");
  const box = await side.boundingBox();
  if (!box) throw new Error("Seitenansicht fehlt");
  await page.mouse.move(box.x + box.width / 2, box.y + 4);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 5 });
  await page.mouse.up();
  await expect(page.getByTestId("mesh-empty")).toHaveCount(0);
  await expect(page.getByTestId("mesh-stats")).toContainText("1 Löcher");
  await page.waitForTimeout(200);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/task47-3d-schnitt.png` });

  await page.getByTestId("mesh-next").click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByTestId("import-dialog")).toBeVisible();
  await expect(page.getByTestId("import-stats")).toContainText("1 Formen");
  await expect(page.getByTestId("import-stats")).toContainText("1 Löcher");
  await page.getByTestId("import-apply").click();
  await expect(page.getByTestId("import-dialog")).toHaveCount(0);
  await expect(shapes(page)).toHaveCount(before + 1);
  await page.getByTestId("field-viewport").click({ position: { x: 5, y: 5 } });
  await page.keyboard.press("Control+z");
  await expect(shapes(page)).toHaveCount(before);

  // kaputte Datei
  await openMesh(page, "kaputt.stl", Buffer.from("das ist kein Modell"));
  await expect(page.getByTestId("file-error")).toContainText("3D-Modell kann nicht gelesen werden");
});
