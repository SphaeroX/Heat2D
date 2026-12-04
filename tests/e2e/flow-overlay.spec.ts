import { expect, test } from "@playwright/test";

// E2E (Task_15): Tracer und Stromlinien im Strömungsbeispiel (512 × 128) bei laufender Simulation,
// sichtbare Bilder/s ≥ 30; Zeit-Betriebsart „Leitungs-Zeitraffer“ mit Zeitraffer × 100. Ausgabe der
// Messwerte; Screenshots für den Design-Abgleich mit HEAT2D_E2E_SHOTS=<Ordner>.

const SHOTS = process.env.HEAT2D_E2E_SHOTS;
test.use({ locale: "de-DE" });

async function fps(page: import("@playwright/test").Page, ms: number): Promise<number> {
  const samples: number[] = [];
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    await page.waitForTimeout(600);
    const f = Number(await page.locator(".ed").getAttribute("data-fps"));
    if (Number.isFinite(f) && f > 0) samples.push(f);
  }
  return samples.length ? samples.reduce((a, b) => a + b, 0) / samples.length : Number.NaN;
}

test("Tracer und Stromlinien flüssig, Leitungs-Zeitraffer bedienbar", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await expect(page.getByTestId("play")).toBeEnabled({ timeout: 30_000 });
  await page.getByTestId("file-menu").click();
  await page.getByTestId("file-gallery").click();
  await page.getByTestId("gallery-open-kanal").click();
  await expect(page.getByTestId("flow-status")).toContainText("Strömung Δt", { timeout: 20_000 });
  await expect(page.getByTestId("switch-tracers")).not.toHaveAttribute("aria-disabled", "true", {
    timeout: 20_000,
  });
  const plain = await fps(page, 3000);
  await page.getByTestId("switch-tracers").click();
  await page.getByTestId("switch-streamlines").click();
  const withOverlay = await fps(page, 4000);
  console.log(
    `[flow-overlay e2e] 512 × 128: ohne ${plain.toFixed(1)} fps, mit Tracern + Stromlinien ${withOverlay.toFixed(1)} fps`,
  );
  expect(withOverlay).toBeGreaterThanOrEqual(30);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/app-tracer-stromlinien.png` });

  await page.getByTestId("time-mode").click();
  await page.locator('[role=option][data-value="conduction"]').click();
  await page.getByTestId("speed").click();
  await page.locator('[role=option][data-value="100"]').click();
  await expect(page.getByTestId("flow-status")).toContainText("eingefroren");
  await expect(page.getByTestId("time-sub")).toContainText(/× \d+ erreicht/, { timeout: 10_000 });
  console.log(
    `[flow-overlay e2e] Leitungs-Zeitraffer: ${(await page.getByTestId("time-sub").textContent())?.trim()}`,
  );
  // Task_24: Konvektion fehlt – Warn-Toast mit Aktion, Warnsymbol neben der Betriebsart (dunkel und hell)
  await expect(page.getByTestId("convection-toast")).toBeVisible();
  await expect(page.getByTestId("convection-flag")).toBeVisible();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/app-leitungs-zeitraffer.png` });
  if (SHOTS) {
    await page.getByTestId("theme-toggle").click();
    await page.mouse.move(0, 0);
    await page.waitForTimeout(500); // Übergänge der Farben abwarten
    await page.screenshot({ path: `${SHOTS}/app-ohne-konvektion-hell.png` });
    await page.getByTestId("theme-toggle").click();
  }
  await page.getByTestId("switch-transient").click();
  await expect(page.getByTestId("convection-toast")).toHaveCount(0);
  await expect(page.getByTestId("convection-flag")).toHaveCount(0);
});
