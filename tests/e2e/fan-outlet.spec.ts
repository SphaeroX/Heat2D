import { expect, test } from "@playwright/test";

// E2E (Task_30): Ventilator-Austritt im echten Browser – Rechteck zeichnen, Rolle Ventilator, Kante „oben“ im
// Inspector, danach „Im Feld wählen“ und Klick auf die linke Kante. Orakel: Pfeilrichtung im SVG, eine
// Undo-Stufe je Änderung. Screenshot für den Design-Abgleich mit HEAT2D_E2E_SHOTS=<Ordner>.

const SHOTS = process.env.HEAT2D_E2E_SHOTS;
test.use({ locale: "de-DE" });

/** mittlere Bildschirmrichtung der Ventilatorpfeile */
async function arrowDir(page: import("@playwright/test").Page): Promise<[number, number]> {
  return page.evaluate(() => {
    let dx = 0;
    let dy = 0;
    for (const l of document.querySelectorAll("[data-fan-arrows] polyline.ol-ink")) {
      const p = (l.getAttribute("points") ?? "")
        .trim()
        .split(/\s+/)
        .map((s) => s.split(",").map(Number));
      const a = p[0] as number[];
      const b = p[p.length - 1] as number[];
      dx += (b[0] as number) - (a[0] as number);
      dy += (b[1] as number) - (a[1] as number);
    }
    const n = Math.hypot(dx, dy) || 1;
    return [dx / n, dy / n] as [number, number];
  });
}

test("Austrittsfläche im Inspector und im Feld wählen, Pfeile folgen", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await expect(page.getByTestId("play")).toBeEnabled({ timeout: 30_000 });
  await page.getByTestId("field-viewport").click({ position: { x: 5, y: 5 } });
  await page.keyboard.press("Space"); // anhalten
  const f = await page.locator(".ed-field").boundingBox();
  if (!f) throw new Error("Feld fehlt");
  await page.keyboard.press("r");
  const x0 = f.x + 0.35 * f.width;
  const y0 = f.y + 0.6 * f.height;
  const x1 = f.x + 0.6 * f.width;
  const y1 = f.y + 0.8 * f.height;
  await page.mouse.move(x0, y0);
  await page.mouse.down();
  await page.mouse.move((x0 + x1) / 2, (y0 + y1) / 2, { steps: 4 });
  await page.mouse.move(x1, y1, { steps: 4 });
  await page.mouse.up();
  await page.getByTestId("role-fan").click();
  await expect(page.locator("[data-fan-arrows]")).toHaveCount(1);
  expect((await arrowDir(page))[0]).toBeGreaterThan(0.99);

  await page.getByTestId("fan-outlet").click();
  await page.locator('[role=option][data-value="e1"]').click();
  expect((await arrowDir(page))[1]).toBeLessThan(-0.99);

  await page.getByTestId("fan-outlet-pick").click();
  await expect(page.getByTestId("fan-outlet-pick")).toHaveAttribute("aria-pressed", "true");
  await page.mouse.move(x0 + 1, (y0 + y1) / 2);
  await expect(page.getByTestId("outlet-hover")).toHaveCount(1); // senkrechte Linie: Box ohne Breite gilt als „hidden“
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/app-ausstroemrichtung.png` });
  await page.mouse.click(x0 + 1, (y0 + y1) / 2);
  await expect(page.getByTestId("fan-outlet-pick")).toHaveAttribute("aria-pressed", "false");
  expect((await arrowDir(page))[0]).toBeLessThan(-0.99);

  await page.getByTestId("undo").click();
  expect((await arrowDir(page))[1]).toBeLessThan(-0.99);
});
