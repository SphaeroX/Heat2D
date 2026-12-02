import { expect, type Page, test } from "@playwright/test";

// E2E (Task_07): Bearbeiten bei laufender Simulation. Verschieben/Drehen per Maus und per Touch lösen
// Neu-Rasterungen aus, die Simulation läuft weiter, und die Bildrate bleibt bei 512² über 30 fps.
// Messwerte mit `npx playwright test --reporter=list` (console.log), Screenshots für den Design-Abgleich
// mit HEAT2D_E2E_SHOTS=<Ordner>.

const SHOTS = process.env.HEAT2D_E2E_SHOTS;

async function stat(page: Page, name: "scene-updates" | "edit-ms"): Promise<number> {
  return Number((await page.locator(".ed").getAttribute(`data-${name}`)) ?? Number.NaN);
}
async function steps(page: Page): Promise<number> {
  const s = (await page.getByTestId("step-count").first().textContent()) ?? "";
  return Number(s.replace(/\D/g, ""));
}
/** Bildschirmpunkt zu Weltkoordinaten (m) der Beispielszene (Gebiet 0,5 m × 0,5 m). */
async function fieldPoint(page: Page, x: number, y: number): Promise<[number, number]> {
  const b = await page.locator(".ed-field").boundingBox();
  if (!b) throw new Error("Feld fehlt");
  return [b.x + (x / 0.5) * b.width, b.y + (1 - y / 0.5) * b.height];
}
/** Zählt rAF-Bilder, während `action` läuft. */
async function fps(page: Page, action: () => Promise<void>): Promise<number> {
  await page.evaluate(() => {
    const w = window as unknown as { __frames: number; __run: boolean };
    w.__frames = 0;
    w.__run = true;
    const tick = () => {
      if (!w.__run) return;
      w.__frames++;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  const t0 = Date.now();
  await action();
  const dt = (Date.now() - t0) / 1000;
  const frames = await page.evaluate(() => {
    const w = window as unknown as { __frames: number; __run: boolean };
    w.__run = false;
    return w.__frames;
  });
  return frames / dt;
}
async function ready(page: Page, grid = 512) {
  await page.goto("/");
  await expect(page.getByTestId("play")).toBeEnabled({ timeout: 30_000 });
  if (grid !== 256) {
    await page.getByTestId("grid-size").first().click();
    await page.locator(`[role=option][data-value="${grid}"]`).click();
    await expect(
      page.locator(".ed-field canvas") /* Feld-Canvas; seit Task_10 gibt es zusätzlich den Overlay-Canvas */,
    ).toHaveAttribute("width", String(grid));
  }
  await expect.poll(() => page.getByTestId("sim-time").textContent()).not.toBe("00:00:00,0");
}

test("Maus: Verschieben und Drehen bei laufender Simulation (512²), flüssig über 30 fps", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await ready(page);
  const updates0 = await stat(page, "scene-updates");
  const steps0 = await steps(page);
  // Aluminiumscheibe (Wärmequelle) bei (0,36; 0,12) m ein Stück nach links oben ziehen
  const [x0, y0] = await fieldPoint(page, 0.36, 0.12);
  const lat: number[] = [];
  const moveFps = await fps(page, async () => {
    await page.mouse.move(x0, y0);
    await page.mouse.down();
    for (let k = 1; k <= 60; k++) {
      await page.mouse.move(x0 - k * 3, y0 - k * 2);
      await page.waitForTimeout(16);
      lat.push(await stat(page, "edit-ms"));
    }
    await page.mouse.up();
  });
  const sorted = lat.filter(Number.isFinite).sort((a, b) => a - b);
  const editMs = sorted[Math.floor(sorted.length / 2)] ?? Number.NaN;
  const editMax = sorted[sorted.length - 1] ?? Number.NaN;
  const updates1 = await stat(page, "scene-updates");
  await expect.poll(() => steps(page)).toBeGreaterThan(steps0);
  console.log(
    `Ziehen 512²: ${moveFps.toFixed(1)} fps, ${updates1 - updates0} Neu-Rasterungen, Übernahme Median ${editMs} ms / max ${editMax} ms`,
  );
  expect(updates1 - updates0).toBeGreaterThan(10);
  expect(moveFps).toBeGreaterThan(30);
  expect(editMs).toBeLessThan(33);
  // Drehen: knapp außerhalb der rechten oberen Ecke des (mitgedrehten) Auswahlrahmens ziehen
  const name0 = await page.getByTestId("shape-name").inputValue();
  const box = await page.getByTestId("sel-box").boundingBox();
  const h = await page.locator("[data-testid=sel-box] .h.tr").boundingBox();
  if (!box || !h) throw new Error("keine Auswahl");
  const c: [number, number] = [box.x + box.width / 2, box.y + box.height / 2];
  const hc: [number, number] = [h.x + h.width / 2, h.y + h.height / 2];
  const d = Math.hypot(hc[0] - c[0], hc[1] - c[1]);
  const start = [hc[0] + ((hc[0] - c[0]) / d) * 10, hc[1] + ((hc[1] - c[1]) / d) * 10] as const;
  const rot0 = await page.getByTestId("rotation").inputValue();
  const rotFps = await fps(page, async () => {
    await page.mouse.move(start[0], start[1]);
    await page.mouse.down();
    for (let k = 1; k <= 40; k++) {
      await page.mouse.move(start[0] - k * 2, start[1] + k * 3);
      await page.waitForTimeout(16);
    }
    await page.mouse.up();
  });
  console.log(`Drehen 512²: ${rotFps.toFixed(1)} fps`);
  expect(await page.getByTestId("shape-name").inputValue()).toBe(name0);
  expect(await page.getByTestId("rotation").inputValue()).not.toBe(rot0);
  expect(rotFps).toBeGreaterThan(30);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/desktop-1440x900.png` });
});

test("Touch (Tablet quer): Ziehen mit einem Finger verschiebt, Pinch zoomt, Simulation läuft weiter", async ({
  browser,
}) => {
  const ctx = await browser.newContext({ viewport: { width: 1180, height: 820 }, hasTouch: true });
  const page = await ctx.newPage();
  await ready(page, 256);
  await expect(page.locator(".ed")).toHaveAttribute("data-layout", "tablet-l");
  const cdp = await ctx.newCDPSession(page);
  const touch = (type: "touchStart" | "touchMove" | "touchEnd", points: [number, number][]) =>
    cdp.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: points.map(([x, y], id) => ({ x, y, id })),
    });
  const updates0 = await stat(page, "scene-updates");
  const steps0 = await steps(page);
  const [x0, y0] = await fieldPoint(page, 0.36, 0.12);
  const touchFps = await fps(page, async () => {
    await touch("touchStart", [[x0, y0]]);
    for (let k = 1; k <= 40; k++) {
      await touch("touchMove", [[x0 - k * 3, y0 - k * 2]]);
      await page.waitForTimeout(16);
    }
    await touch("touchEnd", []);
  });
  expect(await stat(page, "scene-updates")).toBeGreaterThan(updates0 + 5);
  await expect.poll(() => steps(page)).toBeGreaterThan(steps0);
  console.log(`Touch-Ziehen 256² (Tablet): ${touchFps.toFixed(1)} fps`);
  expect(touchFps).toBeGreaterThan(30);
  // Pinch: zwei Finger auseinander → Feld wird größer
  const w0 = (await page.locator(".ed-field").boundingBox())?.width ?? 0;
  const cx = 500;
  const cy = 400;
  await touch("touchStart", [
    [cx - 50, cy],
    [cx + 50, cy],
  ]);
  for (let k = 1; k <= 10; k++) {
    await touch("touchMove", [
      [cx - 50 - k * 10, cy],
      [cx + 50 + k * 10, cy],
    ]);
  }
  await touch("touchEnd", []);
  const w1 = (await page.locator(".ed-field").boundingBox())?.width ?? 0;
  expect(w1 / w0).toBeGreaterThan(1.8);
  if (SHOTS) {
    await page
      .getByRole("button", { name: /Zoom|Einpassen|Fit/ })
      .first()
      .isVisible();
    await page.keyboard.press("Control+0");
    await page.screenshot({ path: `${SHOTS}/tablet-quer-1180x820.png` });
  }
  await ctx.close();
});

test("Screenshots für den Design-Abgleich (Tablet hoch, Leerzustand)", async ({ browser }) => {
  test.skip(!SHOTS, "nur mit HEAT2D_E2E_SHOTS");
  const ctx = await browser.newContext({ viewport: { width: 820, height: 1180 }, hasTouch: true });
  const page = await ctx.newPage();
  await ready(page, 256);
  await page.getByTestId("rail-props").click();
  await page.screenshot({ path: `${SHOTS}/tablet-hoch-820x1180.png` });
  await ctx.close();
  const p2 = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await ready(p2, 256);
  await p2.getByTestId("file-menu").click();
  await p2.getByTestId("file-new").click();
  await p2.screenshot({ path: `${SHOTS}/desktop-leer-1440x900.png` });
});
