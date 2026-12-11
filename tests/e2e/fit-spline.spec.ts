import { expect, test } from "@playwright/test";

// E2E (Task_57): Spline durch Passpunkte mit echter Maus in einer leeren Szene – Punkte klicken, die Vorschau
// zeigt die ganze Kurve, Rücktaste nimmt den letzten Punkt zurück, Esc verwirft den Entwurf, Klick auf den
// Startpunkt schließt: genau ein Körper, Kontur aus vier kubischen Kanten durch alle Klickpunkte.
// Screenshot für den Design-Abgleich mit HEAT2D_E2E_SHOTS=<Ordner>.

const SHOTS = process.env.HEAT2D_E2E_SHOTS;
test.use({ locale: "de-DE" });

test("Spline: Klicks = Passpunkte, Rücktaste, Esc, Schließen am Startpunkt", async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await expect(page.getByTestId("play")).toBeEnabled({ timeout: 30_000 });
  await page.getByTestId("file-menu").click();
  await page.getByTestId("file-new").click();
  await expect(page.locator(".ol-ink[data-shape]")).toHaveCount(0);
  // Hinweiskarte „Zeichne den ersten Körper“ liegt mitten im Feld: schließen
  await page.getByTestId("empty-hint-close").click();
  const f = await page.locator(".ed-field").boundingBox();
  const vp = await page.getByTestId("field-viewport").boundingBox();
  if (!f || !vp) throw new Error("Feld fehlt");
  const P = (u: number, v: number): [number, number] => [f.x + u * f.width, f.y + v * f.height];
  const click = async ([x, y]: [number, number]) => {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.up();
  };
  await page.keyboard.press("b");
  await expect(page.getByTestId("spline-hint")).toBeVisible();
  // Esc verwirft einen Entwurf
  await click(P(0.2, 0.2));
  await click(P(0.3, 0.3));
  await expect(page.getByTestId("spline-draft")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("spline-draft")).toHaveCount(0);
  // vier Punkte, ein überzähliger wird per Rücktaste zurückgenommen
  const pts = [P(0.15, 0.75), P(0.4, 0.8), P(0.45, 0.45), P(0.2, 0.4)];
  for (const p of pts) await click(p);
  await click(P(0.1, 0.55));
  await expect(page.locator("[data-fit-point]")).toHaveCount(5);
  await page.keyboard.press("Backspace");
  await expect(page.locator("[data-fit-point]")).toHaveCount(4);
  // Vorschau: ganze Kurve, am Startpunkt geschlossen
  await page.mouse.move(...(pts[0] as [number, number]));
  await expect(page.getByTestId("spline-draft")).toHaveAttribute("data-closed", "true");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/app-passpunkt-spline.png` });
  await page.mouse.down();
  await page.mouse.up();
  await expect(page.locator(".ol-ink[data-shape]")).toHaveCount(1);
  await expect(page.getByTestId("path-nodes")).toHaveText("4");
  const d = (await page.locator(".ol-ink[data-shape]").first().getAttribute("d")) ?? "";
  expect(d.match(/C/g)).toHaveLength(4);
  expect(d).not.toMatch(/L/);
  // Kontur geht durch die Klickpunkte (Fangraster: höchstens eine halbe Fangweite daneben)
  const ends = d
    .split("C")
    .slice(1)
    .map((s) => s.replace("Z", "").trim().split(/\s+/).map(Number).slice(4, 6) as [number, number]);
  for (const [x, y] of pts) {
    const near = ends.some(([ex, ey]) => Math.hypot(ex + vp.x - x, ey + vp.y - y) < 12);
    expect(near).toBe(true);
  }
});
