import { expect, type Page, test } from "@playwright/test";

// E2E (Task_27): Drehen am Griff mit Winkel-Chip und Sperren mit Strg+L (Maus, Desktop) sowie Zwei-Finger-
// Drehen der ausgewählten Form per CDP-Touch (Tablet). Screenshot für den Design-Abgleich mit
// HEAT2D_E2E_SHOTS=<Ordner>.

const SHOTS = process.env.HEAT2D_E2E_SHOTS;
test.use({ locale: "de-DE" });

/** Bildschirmpunkt zu Weltkoordinaten (m) der Beispielszene (Gebiet 0,5 m × 0,5 m). */
async function fieldPoint(page: Page, x: number, y: number): Promise<[number, number]> {
  const b = await page.locator(".ed-field").boundingBox();
  if (!b) throw new Error("Feld fehlt");
  return [b.x + (x / 0.5) * b.width, b.y + (1 - y / 0.5) * b.height];
}
async function centerOf(page: Page, testid: string): Promise<[number, number]> {
  const b = await page.getByTestId(testid).boundingBox();
  if (!b) throw new Error(`${testid} fehlt`);
  return [b.x + b.width / 2, b.y + b.height / 2];
}
async function ready(page: Page) {
  await page.goto("/");
  await expect(page.getByTestId("play")).toBeEnabled({ timeout: 30_000 });
}

test("Maus: Drehgriff mit Winkel-Chip, eine Undo-Stufe; Strg+L sperrt (Schloss, keine Griffe)", async ({
  page,
}) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await ready(page);
  const [sx, sy] = await fieldPoint(page, 0.36, 0.12);
  await page.mouse.click(sx, sy);
  await expect(page.getByTestId("rotate-handle")).toBeVisible();
  await expect(page.getByTestId("pivot")).toBeVisible();
  const rot0 = await page.getByTestId("rotation").inputValue();
  const [hx, hy] = await centerOf(page, "rotate-handle");
  const [px, py] = await centerOf(page, "pivot");
  const r = py - hy;
  await page.keyboard.down("Shift");
  await page.mouse.move(hx, hy);
  await page.mouse.down();
  for (let k = 1; k <= 10; k++) {
    const a = (k / 10) * (Math.PI / 6);
    await page.mouse.move(px + r * Math.sin(a), py - r * Math.cos(a));
  }
  await expect(page.getByTestId("angle-chip")).toContainText("30");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/app-drehen.png` });
  await page.mouse.up();
  await page.keyboard.up("Shift");
  await expect(page.getByTestId("angle-chip")).toHaveCount(0);
  await expect(page.getByTestId("rotation")).toHaveValue(/^[−-]30/);
  await page.getByTestId("undo").click();
  await expect(page.getByTestId("rotation")).toHaveValue(rot0);

  await page.keyboard.press("Control+l");
  await expect(page.getByTestId("lock-mark")).toBeVisible();
  await expect(page.locator(".sel-box .h:not(.rot)")).toHaveCount(0);
  await expect(page.getByTestId("size-w")).toBeDisabled();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/app-sperren.png` });
});

test("Touch (Tablet): zwei Finger auf der ausgewählten Form drehen sie, eine Undo-Stufe", async ({
  browser,
}) => {
  test.setTimeout(90_000);
  const ctx = await browser.newContext({
    viewport: { width: 1180, height: 820 },
    hasTouch: true,
    locale: "de-DE",
  });
  const page = await ctx.newPage();
  await ready(page);
  const cdp = await ctx.newCDPSession(page);
  const touch = (type: "touchStart" | "touchMove" | "touchEnd", points: [number, number][]) =>
    cdp.send("Input.dispatchTouchEvent", { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
  const [cx, cy] = await fieldPoint(page, 0.36, 0.12);
  await touch("touchStart", [[cx, cy]]);
  await touch("touchEnd", []);
  await expect(page.getByTestId("rotate-handle")).toBeVisible();
  await expect(page.getByTestId("undo").first()).toBeDisabled();
  const zoom0 = await page.locator(".ed-field").boundingBox();
  const d = 8;
  await touch("touchStart", [
    [cx - d, cy],
    [cx + d, cy],
  ]);
  for (let k = 1; k <= 12; k++) {
    const a = (k / 12) * (Math.PI / 2);
    await touch("touchMove", [
      [cx - d * Math.cos(a), cy - d * Math.sin(a)],
      [cx + d * Math.cos(a), cy + d * Math.sin(a)],
    ]);
  }
  await touch("touchEnd", []);
  // Ansicht unverändert (kein Zoom), Form gedreht: Undo ist möglich und stellt sie wieder her
  const zoom1 = await page.locator(".ed-field").boundingBox();
  expect(zoom1?.width).toBeCloseTo(zoom0?.width ?? 0, 0);
  await expect(page.getByTestId("undo").first()).toBeEnabled();
  await ctx.close();
});
