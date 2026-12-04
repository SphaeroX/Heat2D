import { expect, type Page, test } from "@playwright/test";

// E2E (Task_35): Wärmetropfer. Werkzeug „Wärme“ wählen, bei laufender Simulation drücken und halten → das
// Thermometer unter dem Zeiger steigt, der Bilanzposten „Wärmetropfer“ erscheint; mit Umschalt kühlt der
// Tropfer (Ring mit data-cool); Touch-Zeiger wirkt wie die Maus. Screenshot mit HEAT2D_E2E_SHOTS=<Ordner>.

const SHOTS = process.env.HEAT2D_E2E_SHOTS;

async function fieldPoint(page: Page, x: number, y: number): Promise<[number, number]> {
  const b = await page.locator(".ed-field").boundingBox();
  if (!b) throw new Error("Feld fehlt");
  return [b.x + (x / 0.5) * b.width, b.y + (1 - y / 0.5) * b.height];
}

async function sensorC(page: Page): Promise<number> {
  const t = (await page.locator('[data-sensor="T1"] .chip').textContent()) ?? "";
  const m = t.replace(/−/g, "-").match(/(-?\d+(?:[.,]\d+)?)\s*°C/);
  if (!m) throw new Error(`kein Wert: ${t}`);
  return Number((m[1] as string).replace(",", "."));
}

async function hold(page: Page, x: number, y: number, ms: number, shift = false) {
  if (shift) await page.keyboard.down("Shift");
  await page.mouse.move(x, y);
  await page.mouse.down();
  const t0 = Date.now();
  let k = 0;
  while (Date.now() - t0 < ms) {
    await page.mouse.move(x + (k++ % 2), y);
    await page.waitForTimeout(100);
  }
  await expect(page.getByTestId("brush-ring")).toHaveAttribute("data-cool", shift ? "true" : "false");
  await page.mouse.up();
  if (shift) await page.keyboard.up("Shift");
}

test("Wärmetropfer heizt und kühlt, eigener Bilanzposten, Touch", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await expect(page.getByTestId("play")).toBeEnabled({ timeout: 30_000 });

  // Thermometer in der Luft (links oben, weit weg von den Körpern)
  await page.locator(".ed-field").hover();
  await page.keyboard.press("s");
  const [sx, sy] = await fieldPoint(page, 0.08, 0.42);
  await page.mouse.click(sx, sy);
  await expect(page.locator('[data-sensor="T1"] .chip')).toContainText("°C");

  if ((await page.getByTestId("play").getAttribute("aria-pressed")) !== "true")
    await page.getByTestId("play").click();
  await expect(page.getByTestId("play")).toHaveAttribute("aria-pressed", "true");
  await page.locator("[data-tool=heat]").first().click();
  await expect(page.getByTestId("brush-panel")).toBeVisible();
  await page.getByTestId("brush-power").fill("2000");
  await page.getByTestId("brush-power").press("Enter");

  const before = await sensorC(page);
  await hold(page, sx, sy, 2500);
  await expect.poll(() => sensorC(page), { timeout: 10_000 }).toBeGreaterThan(before + 0.5);
  await expect(page.getByTestId("balance-brush")).toBeVisible();
  await expect(page.getByTestId("brush-ring")).toHaveCount(0);

  if (SHOTS) await page.screenshot({ path: `${SHOTS}/app-waermetropfer.png` });

  // Umschalt kühlt
  const hot = await sensorC(page);
  await hold(page, sx, sy, 3000, true);
  await expect.poll(() => sensorC(page), { timeout: 10_000 }).toBeLessThan(hot - 0.5);

  // Touch-Zeiger: synthetische PointerEvents mit pointerType „touch“
  const cold = await sensorC(page);
  await page.evaluate(
    async ([x, y]) => {
      const el = document.querySelector("[data-testid=field-viewport]") as HTMLElement;
      const o = {
        clientX: x,
        clientY: y,
        pointerId: 7,
        pointerType: "touch",
        isPrimary: true,
        bubbles: true,
      };
      el.dispatchEvent(new PointerEvent("pointerdown", { ...o, button: 0 }));
      for (let i = 0; i < 25; i++) {
        await new Promise((r) => setTimeout(r, 100));
        el.dispatchEvent(new PointerEvent("pointermove", o));
      }
      el.dispatchEvent(new PointerEvent("pointerup", o));
    },
    [sx, sy] as [number, number],
  );
  await expect.poll(() => sensorC(page), { timeout: 10_000 }).toBeGreaterThan(cold + 0.5);
});
