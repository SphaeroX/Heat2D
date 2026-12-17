import { expect, test } from "@playwright/test";

// E2E (Task_74): Ecken abrunden im Inspector, Abschnitt „Form“. Rechteck zeichnen, Radius 5 mm, „Alle Ecken
// abrunden“ → Pfadform mit 8 Knoten (je Ecke zwei Tangentenpunkte, Bogen 90° = ein Stück); Rückgängig stellt das
// Rechteck wieder her. Dann in Pfad umwandeln, Knotenmodus, Knoten 0 anklicken und Knoten 1 mit Umschalt-Klick
// dazunehmen (beide markiert), Fase an diesen zwei Ecken → 6 Knoten.

test.use({ locale: "de-DE" });

test("Ecken abrunden: alle Ecken eines Rechtecks, Undo, Fase an zwei gewählten Knoten", async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await expect(page.getByTestId("play")).toBeEnabled({ timeout: 30_000 });
  await page.getByTestId("file-menu").click();
  await page.getByTestId("file-new").click();
  await page.getByTestId("empty-hint-close").click();
  const f = await page.locator(".ed-field").boundingBox();
  if (!f) throw new Error("Feld fehlt");
  await page.keyboard.press("r");
  const x0 = f.x + 0.3 * f.width;
  const y0 = f.y + 0.4 * f.height;
  const x1 = f.x + 0.6 * f.width;
  const y1 = f.y + 0.8 * f.height;
  await page.mouse.move(x0, y0);
  await page.mouse.down();
  await page.mouse.move((x0 + x1) / 2, (y0 + y1) / 2, { steps: 4 });
  await page.mouse.move(x1, y1, { steps: 4 });
  await page.mouse.up();
  await expect(page.locator(".ol-ink[data-shape]")).toHaveCount(1);

  const size = page.getByTestId("fillet-size");
  await size.fill("5");
  await size.press("Enter");
  await expect(page.getByTestId("fillet-apply")).toHaveText("Alle Ecken abrunden");
  await page.getByTestId("fillet-apply").click();
  await expect(page.getByTestId("path-nodes")).toHaveText("8");
  await page.getByTestId("undo").click();
  await expect(page.getByTestId("to-path")).toBeVisible();

  await page.getByTestId("to-path").click();
  await page.getByTestId("edit-nodes").click();
  const nodes = page.locator("[data-node]");
  await expect(nodes).toHaveCount(4);
  const at = async (i: number) => {
    const b = await nodes.nth(i).boundingBox();
    if (!b) throw new Error(`Knoten ${i} fehlt`);
    return [b.x + b.width / 2, b.y + b.height / 2] as const;
  };
  const [ax, ay] = await at(0);
  await page.mouse.click(ax, ay);
  const [bx, by] = await at(1);
  await page.keyboard.down("Shift");
  await page.mouse.click(bx, by);
  await page.keyboard.up("Shift");
  await expect(page.locator("[data-node].is-active")).toHaveCount(2);
  await page.getByTestId("fillet-chamfer").click();
  await expect(page.getByTestId("fillet-apply")).toHaveText("2 Ecken abrunden");
  await page.getByTestId("fillet-apply").click();
  await expect(page.getByTestId("path-nodes")).toHaveText("6");
});
