import { expect, type Page, test } from "@playwright/test";
import { stlBinary } from "../unit/core/mesh/fixtures";
import { cone } from "../unit/core/mesh/series-fixtures";

// E2E (Task_53): mehrere Schnitte eines 3D-Modells als Varianten – neue leere Szene, Kegel (im Test erzeugt)
// laden, Serie mit 3 Schnitten erzeugen, Weiter, übernehmen → 3 Varianten mit Körpern (die leere Variante
// übernimmt den ersten Schnitt), Vergleich lässt sich öffnen, „Schnitt neu legen“ ersetzt die Schnittkörper
// (Undo stellt sie wieder her), „Rückgängig“ im Hinweis nimmt die ganze Serie zurück.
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

test("3D-Modell: Serie mit 3 Schnitten → 3 Varianten, Vergleich, Schnitt neu legen, Serie zurücknehmen", async ({
  page,
}) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await expect(page.getByTestId("play")).toBeEnabled({ timeout: 30_000 });
  await page.getByTestId("file-menu").click();
  await page.getByTestId("file-new").click();
  await expect(shapes(page)).toHaveCount(0);

  // Kegel R = 40 mm, H = 80 mm (Spitze oben)
  await openMesh(page, "kegel.stl", Buffer.from(stlBinary(cone(40, 80, 64))));
  const dialog = page.getByTestId("mesh-dialog");
  await expect(dialog).toBeVisible();
  await page.getByTestId("mesh-axis-z").click();
  await expect(page.getByTestId("mesh-slices-empty")).toBeVisible();

  // Serie: 3 Ebenen zwischen 0 und 80 mm ohne Ränder → 20, 40, 60 mm
  const count = page.getByTestId("mesh-series-count");
  await count.fill("3");
  await count.press("Enter");
  await page.getByTestId("mesh-series-create").click();
  const planes = page.getByTestId("mesh-plane");
  await expect(planes).toHaveCount(3);
  await expect(planes.nth(0)).toContainText("20");
  await expect(planes.nth(2)).toContainText("60");
  // einen Eintrag zusätzlich anlegen und wieder entfernen
  await page.getByTestId("mesh-add").click();
  await expect(planes).toHaveCount(4);
  await page.getByTestId("mesh-plane-remove").nth(3).click();
  await expect(planes).toHaveCount(3);
  await expect(page.getByTestId("mesh-embed")).toHaveAttribute("aria-checked", "true");
  await page.waitForTimeout(200);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/task53-schnittserie.png` });
  await expect(page.getByTestId("mesh-next")).toContainText("3");
  await page.getByTestId("mesh-next").click();

  await expect(page.getByTestId("import-dialog")).toBeVisible();
  await expect(page.getByTestId("import-target-series")).toContainText("3 Schnitte");
  await page.getByTestId("import-apply").click();
  await expect(page.getByTestId("import-dialog")).toHaveCount(0);

  // drei Varianten mit Namen aus Achse und Lage, jede mit einem Körper
  const tabs = page.getByTestId("case-tab");
  await expect(tabs).toHaveCount(3);
  await expect(tabs.nth(0)).toContainText("Z = 20 mm");
  await expect(tabs.nth(1)).toContainText("Z = 40 mm");
  await expect(tabs.nth(2)).toContainText("Z = 60 mm");
  await expect(page.getByTestId("slices-toast")).toBeVisible();
  for (let i = 0; i < 3; i++) {
    await tabs.nth(i).click();
    await expect(tabs.nth(i)).toHaveAttribute("aria-selected", "true");
    await expect(shapes(page)).toHaveCount(1);
  }

  // Vergleich (Task_52) lässt sich öffnen
  await page.getByTestId("case-compare").click();
  await expect(page.getByTestId("compare-dialog")).toBeVisible();
  await page.getByTestId("compare-close").click();
  await expect(page.getByTestId("compare-dialog")).toHaveCount(0);

  // Schnitt neu legen in der dritten Variante (Z = 60 mm → 10 mm): Körper wird größer, ein Undo
  await tabs.nth(2).click();
  const ink = shapes(page).first();
  const small = await ink.boundingBox();
  await page.getByTestId("case-reslice").click();
  await expect(dialog).toBeVisible();
  await expect(page.getByTestId("mesh-axis-x")).toBeDisabled();
  await page.getByTestId("mesh-position").fill("10");
  await page.getByTestId("mesh-reslice-apply").click();
  await expect(dialog).toHaveCount(0);
  await expect(shapes(page)).toHaveCount(1);
  await expect
    .poll(async () => ((await shapes(page).first().boundingBox())?.width ?? 0) > (small?.width ?? 0) * 2)
    .toBe(true);
  await page.getByTestId("field-viewport").click({ position: { x: 5, y: 5 } });
  await page.keyboard.press("Control+z");
  await expect
    .poll(async () =>
      Math.abs(((await shapes(page).first().boundingBox())?.width ?? 0) - (small?.width ?? 0)),
    )
    .toBeLessThan(1);

  // ganze Serie zurücknehmen
  await page.getByTestId("slices-undo").click();
  await expect(page.getByTestId("case-tab")).toHaveCount(0); // nur noch eine (leere) Variante → keine Leiste
  await expect(shapes(page)).toHaveCount(0);
});
