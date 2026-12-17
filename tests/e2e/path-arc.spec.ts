import { expect, test } from "@playwright/test";

// E2E (Task_73): Bogen im Pfad-Werkzeug mit echter Maus – Sehne als Linie (P), Taste A, Klick auf einen Punkt
// des Bogens (Durchgangspunkt sichtbar, Radius-Chip am Zeiger), Klick auf den Startpunkt schließt: ein Körper als
// Pfadform mit drei Knoten (Start, Ende der Sehne, Zwischenknoten des in zwei Stücke ≤ 90° zerlegten Bogens unter
// 180° – flacher als ein Halbkreis, damit das Fangraster den Winkel nicht über 180° schiebt). Erneutes A schaltet
// den Umschalter auf „Bogen tangential“, ein Klick darauf zurück.

test.use({ locale: "de-DE" });

test("Pfad: Linie, dann Bogen über drei Punkte, am Startpunkt schließen", async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await expect(page.getByTestId("play")).toBeEnabled({ timeout: 30_000 });
  await page.getByTestId("file-menu").click();
  await page.getByTestId("file-new").click();
  await expect(page.locator(".ol-ink[data-shape]")).toHaveCount(0);
  await page.getByTestId("empty-hint-close").click();
  const f = await page.locator(".ed-field").boundingBox();
  if (!f) throw new Error("Feld fehlt");
  const P = (u: number, v: number): [number, number] => [f.x + u * f.width, f.y + v * f.height];
  const click = async ([x, y]: [number, number]) => {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.up();
  };
  await page.keyboard.press("p");
  await click(P(0.3, 0.7));
  await click(P(0.6, 0.7));
  await page.keyboard.press("a");
  await expect(page.getByTestId("path-mode-arc")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("arc-hint")).toBeVisible();
  // tangential und zurück
  await page.keyboard.press("a");
  await expect(page.getByTestId("path-mode-arc")).toHaveAttribute("data-tangent", "true");
  await page.getByTestId("path-mode-arc").click();
  await expect(page.getByTestId("path-mode-arc")).toHaveAttribute("data-tangent", "false");
  const mid = P(0.45, 0.7);
  await click([mid[0], mid[1] - 0.1 * f.width]);
  await expect(page.getByTestId("arc-via")).toHaveCount(1);
  const sb = await page.locator("[data-fit-point]").first().boundingBox();
  if (!sb) throw new Error("Startmarker fehlt");
  await page.mouse.move(sb.x + sb.width / 2 + 30, sb.y + sb.height / 2 - 30);
  await expect(page.getByTestId("arc-radius")).toBeVisible();
  await page.mouse.move(sb.x + sb.width / 2, sb.y + sb.height / 2);
  await expect(page.getByTestId("spline-draft")).toHaveAttribute("data-closed", "true");
  await page.mouse.down();
  await page.mouse.up();
  await expect(page.locator(".ol-ink[data-shape]")).toHaveCount(1);
  await expect(page.getByTestId("path-nodes")).toHaveText("3");
});
