import { readFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";

// E2E (Task_09): Sensoren setzen (Thermometer per Klick, Wärmestrom per Ziehen, Bereichsmittel über das
// Flyout), Werte im Feld/in der Liste/im Graph, Energiebilanz und Ampel „gut“, CSV-Download, Verzögerung
// Auswertung → Anzeige ≤ 3 Bilder bei flüssiger Bildrate. Screenshots für den Design-Abgleich mit
// HEAT2D_E2E_SHOTS=<Ordner> (Vergleich mit docs/design/haupt-editor.html, Ansicht „Messwerte“).

const SHOTS = process.env.HEAT2D_E2E_SHOTS;

/** Bildschirmpunkt zu Weltkoordinaten (m) der Beispielszene (Gebiet 0,5 m × 0,5 m). */
async function fieldPoint(page: Page, x: number, y: number): Promise<[number, number]> {
  const b = await page.locator(".ed-field").boundingBox();
  if (!b) throw new Error("Feld fehlt");
  return [b.x + (x / 0.5) * b.width, b.y + (1 - y / 0.5) * b.height];
}

async function framesPerSecond(page: Page, ms: number): Promise<number> {
  return page.evaluate(
    (dur) =>
      new Promise<number>((resolve) => {
        let n = 0;
        const t0 = performance.now();
        const tick = () => {
          n++;
          if (performance.now() - t0 < dur) requestAnimationFrame(tick);
          else resolve((n * 1000) / (performance.now() - t0));
        };
        requestAnimationFrame(tick);
      }),
    ms,
  );
}

test("Sensoren setzen, Live-Werte, Graph, Bilanz, CSV", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await expect(page.getByTestId("play")).toBeEnabled({ timeout: 30_000 });

  // Thermometer: S, dann Klick auf den Kupferstab (Mitte der Szene)
  await page.locator(".ed-field").hover();
  await page.keyboard.press("s");
  const [cx, cy] = await fieldPoint(page, 0.25, 0.25);
  await page.mouse.click(cx, cy);
  await expect(page.locator('[data-testid=sensor-marker][data-sensor="T1"] .pin')).toBeVisible();
  // Wert erscheint (°C) – im Feld-Chip und in der Liste
  await expect(page.locator('[data-sensor="T1"] .chip')).toContainText("°C");
  await expect(page.locator('[data-testid=sensor-list] [data-sensor="T1"]')).toContainText("°C");

  // Wärmestrom: Flyout → Wärmestromsensor, Linie von unten nach oben ziehen
  await page.locator("[data-tool=sensor]").first().click();
  await page.locator("[data-sensor-tool=heatFlux]").first().click();
  const [ax, ay] = await fieldPoint(page, 0.38, 0.18);
  const [bx, by] = await fieldPoint(page, 0.38, 0.32);
  await page.mouse.move(ax, ay);
  await page.mouse.down();
  await page.mouse.move((ax + bx) / 2, (ay + by) / 2, { steps: 4 });
  await page.mouse.move(bx, by, { steps: 4 });
  await page.mouse.up();
  await expect(page.locator('[data-sensor="Q1"] .chip')).toContainText("W/m");

  // Bereichsmittel per Flyout und Klick
  await page.locator("[data-tool=sensor]").first().click();
  await page.locator("[data-sensor-tool=areaMean]").first().click();
  const [mx, my] = await fieldPoint(page, 0.12, 0.38);
  await page.mouse.click(mx, my);
  await expect(page.locator('[data-sensor="M1"] .chip')).toContainText("°C");

  // Graph zeichnet drei Serien, Bilanz und Ampel stehen auf „gut“
  await expect(page.locator("[data-testid=sensor-graph] polyline.series")).toHaveCount(3, {
    timeout: 10_000,
  });
  await expect(page.getByTestId("accuracy")).toHaveAttribute("data-level", "ok", { timeout: 15_000 });
  await expect(page.getByTestId("balance-error")).toHaveClass(/badge--ok/);

  // Verzögerung und Bildrate bei laufender Simulation und Sensoren
  const fps = await framesPerSecond(page, 2000);
  await expect
    .poll(async () => Number(await page.locator(".ed").getAttribute("data-sensor-lag")))
    .toBeLessThanOrEqual(3);
  console.log(
    `Bildrate mit Sensoren: ${fps.toFixed(1)} fps, Verzögerung ${await page.locator(".ed").getAttribute("data-sensor-lag")} Bilder`,
  );
  expect(fps).toBeGreaterThan(30);

  if (SHOTS) {
    await page.locator('[data-testid=sensor-list] [data-sensor="T1"]').click();
    await page.screenshot({ path: `${SHOTS}/app-messwerte.png` });
  }

  // CSV-Download mit Kopfzeile und Einheiten
  const dl = page.waitForEvent("download", { timeout: 10_000 });
  await page.getByTestId("graph-csv").click();
  const file = await (await dl).path();
  const text = readFileSync(file, "utf8");
  const [head, first] = text.split("\n");
  expect(head).toMatch(/^t \(s\),T1 .*\(°C\),Q1 .*\(W\/m\),M1 .*\(°C\)$/);
  expect(first?.split(",")).toHaveLength(4);

  // Löschen per Entf (ausgewählter Sensor), Undo stellt ihn wieder her
  await page.locator('[data-testid=sensor-list] [data-sensor="Q1"]').click();
  await page.locator(".ed-field").hover();
  await page.keyboard.press("Delete");
  await expect(page.locator('[data-sensor="Q1"]')).toHaveCount(0);
  await page.keyboard.press("Control+z");
  await expect(page.locator('[data-testid=sensor-marker][data-sensor="Q1"] .pin')).toBeVisible();
});
