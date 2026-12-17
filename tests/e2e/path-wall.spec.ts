import { expect, test } from "@playwright/test";

// E2E (Task_75): offener Linienzug als Wand mit echter Maus und Tastatur – Pfad-Werkzeug (P), drei Klicks (L-Winkel),
// Umschalt gehalten zeigt die halbtransparente Vorschau, Umschalt+Enter übernimmt: ein Körper als Pfadform mit
// sechs Knoten (L-Winkel mit Gehrung: Außen- und Innenecke, je zwei Stirnkanten). Zweiter Durchgang über den Knopf
// „Als Wand beenden“ mit runden Enden und Lage links.

test.use({ locale: "de-DE" });

test("Pfad: offener Linienzug als Wand (Umschalt+Enter und Knopf)", async ({ page }) => {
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
  await expect(page.getByTestId("path-wall")).toBeVisible();
  await expect(page.getByTestId("path-wall-finish")).toBeDisabled();
  await click(P(0.3, 0.55));
  await click(P(0.6, 0.55));
  await click(P(0.6, 0.25));
  await expect(page.getByTestId("path-wall-finish")).toBeEnabled();
  await expect(page.getByTestId("wall-preview")).toHaveCount(0);
  await page.keyboard.down("Shift");
  await expect(page.getByTestId("wall-preview")).toHaveCount(1);
  await page.keyboard.press("Enter");
  await page.keyboard.up("Shift");
  await expect(page.locator(".ol-ink[data-shape]")).toHaveCount(1);
  await expect(page.getByTestId("path-nodes")).toHaveText("6");
  await expect(page.getByTestId("wall-preview")).toHaveCount(0);

  // zweite Wand: Lage links, runde Enden, über den Knopf
  await page.keyboard.press("Escape");
  await page.keyboard.press("p");
  await page.getByTestId("wall-align-left").click();
  await page.getByTestId("wall-cap-round").click();
  await expect(page.getByTestId("wall-cap-round")).toHaveAttribute("aria-pressed", "true");
  await click(P(0.2, 0.2));
  await click(P(0.4, 0.25));
  await page.getByTestId("path-wall").hover();
  await expect(page.getByTestId("wall-preview")).toHaveCount(1);
  await page.getByTestId("path-wall-finish").click();
  await expect(page.locator(".ol-ink[data-shape]")).toHaveCount(2);
});
