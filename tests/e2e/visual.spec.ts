import { expect, type Page, test } from "@playwright/test";

// E2E (Task_10): Ansichtsoptionen im Editor schaltbar (Farbskala, Isothermen, Wärmestrompfeile,
// Skala fest/automatisch); Schrittrate mit allen Overlays ≥ 80 % der Rate ohne Overlays (gemessen bei
// GPU-gebundener Schrittzahl, 512² und 1024²; Werte stehen in docs/architecture.md). Screenshots für
// den Design-Abgleich mit HEAT2D_E2E_SHOTS=<Ordner> (Ansichten „Visualisierung“ in
// docs/design/haupt-editor.html).

const SHOTS = process.env.HEAT2D_E2E_SHOTS;
// deutsche Oberfläche wie die Entwurfsansicht „Visualisierung“
test.use({ locale: "de-DE" });

async function choose(page: Page, testid: string, value: string) {
  await page.getByTestId(testid).click();
  await page.locator(`[role=option][data-value="${value}"]`).first().click();
}

async function setSwitch(page: Page, testid: string, on: boolean) {
  const sw = page.getByTestId(testid);
  if ((await sw.getAttribute("aria-checked")) !== String(on)) await sw.click();
  await expect(sw).toHaveAttribute("aria-checked", String(on));
}

/** Median der Schrittrate (Statistikfenster 0,5 s) über `ms`, nach `warm` ms Einschwingen. */
async function stepRate(page: Page, ms = 4000, warm = 1500): Promise<number> {
  await page.waitForTimeout(warm);
  const vals: number[] = [];
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const v = Number(await page.locator(".ed").getAttribute("data-sps"));
    if (Number.isFinite(v) && v > 0) vals.push(v);
    await page.waitForTimeout(500);
  }
  vals.sort((a, b) => a - b);
  return vals[Math.floor(vals.length / 2)] ?? Number.NaN;
}

test("Ansichtsoptionen schaltbar, Schrittrate fällt mit Overlays um < 20 %", async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await expect(page.getByTestId("play")).toBeEnabled({ timeout: 30_000 });
  await page.getByTestId("tab-scene").click();
  // GPU-gebunden messen: höchste Schrittzahl je Bild (das Frame-Budget regelt herunter)
  await choose(page, "steps-per-frame", "5000");
  const results: string[] = [];
  for (const grid of ["512", "1024"]) {
    await choose(page, "grid-size", grid);
    await expect(page.locator(".ed")).toHaveAttribute("data-scene-updates", /[1-9]/);
    const rate: Record<string, number> = {};
    for (const [name, iso, arrows] of [
      ["aus", false, false],
      ["Isothermen", true, false],
      ["Pfeile", false, true],
      ["beide", true, true],
    ] as const) {
      await setSwitch(page, "switch-isotherms", iso);
      await setSwitch(page, "switch-heatflow", arrows);
      rate[name] = await stepRate(page);
    }
    const base = rate.aus as number;
    for (const [k, v] of Object.entries(rate)) {
      results.push(`${grid}²  ${k}: ${Math.round(v)} Schritte/s (${((v / base - 1) * 100).toFixed(1)} %)`);
    }
    for (const k of ["Isothermen", "Pfeile", "beide"])
      expect(rate[k] as number).toBeGreaterThanOrEqual(0.8 * base);
  }
  console.log(`[visual] Schrittrate mit Overlays (Schritte je Bild ≤ 5000):\n${results.join("\n")}`);
});

test("Farbskala, Skala fest/automatisch und Legende im Editor; Screenshots zum Design-Abgleich", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await expect(page.getByTestId("play")).toBeEnabled({ timeout: 30_000 });
  await setSwitch(page, "switch-isotherms", true);
  await setSwitch(page, "switch-heatflow", true);
  // Heizkörper 70 °C → Bereich automatisch 20…70 °C, Pfeillegende mit Betrag
  await expect(page.locator(".legend .ticks span").last()).toHaveText("70", { timeout: 20_000 });
  await expect(page.getByTestId("legend-arrow")).toContainText("W/m²", { timeout: 20_000 });
  await page.waitForTimeout(3000);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/app-visualisierung.png` });
  await page.getByTestId("view-options").click();
  await expect(page.locator(".ed-viewopts")).toBeVisible();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/app-visualisierung-optionen.png` });
  // fest: Maximum 100 °C
  await page.getByTestId("scale-fixed").click();
  const max = page.getByTestId("range-max");
  await max.fill("100");
  await max.press("Enter");
  await expect(page.locator(".legend .ticks span").last()).toHaveText("100");
  await page.keyboard.press("Escape");
  await expect(page.locator(".ed-viewopts")).toHaveCount(0);
  await expect(page.locator(".legend button.range-lock")).toHaveAttribute("data-fixed", "true");
  await expect(page.locator(".legend button.range-lock")).toContainText("fest");
  await choose(page, "colormap", "cividis");
  await expect(page.getByTestId("colormap")).toContainText("Cividis");
  await page.waitForTimeout(500);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/app-visualisierung-cividis-fest.png` });
  // zurück auf automatisch über das Skalen-Popover der Legende (Task_83)
  await page.locator(".legend button.range-lock").click();
  await page.getByTestId("scale-popover").getByTestId("scale-reset").click();
  await expect(page.locator(".legend .ticks span").last()).toHaveText("70");
});
