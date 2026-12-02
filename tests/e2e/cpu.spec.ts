import { expect, type Page, test } from "@playwright/test";

// E2E (Task_12): App mit deaktiviertem WebGPU (navigator.gpu entfernt, bevor die Seite lädt) startet im
// CPU-Modus und simuliert; ≥ 20 sichtbare Bilder/s bei 128² (Akzeptanzkriterium, Messwert wird
// ausgegeben); Bedienung während der laufenden Simulation (Worker blockiert den Haupt-Thread nicht);
// Zeichnen einer Form wird live übernommen; stationär lösen. Screenshot für den Design-Abgleich mit
// HEAT2D_E2E_SHOTS=<Ordner> (Ansicht „CPU-Modus“ in docs/design/haupt-editor.html).

const SHOTS = process.env.HEAT2D_E2E_SHOTS;
test.use({ locale: "de-DE" });

async function disableWebGpu(page: Page) {
  await page.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, "gpu", { get: () => undefined, configurable: true });
  });
}

const attr = async (page: Page, name: string) => Number(await page.locator(".ed").getAttribute(name));

test("ohne WebGPU: CPU-Modus startet, simuliert flüssig und bleibt bedienbar", async ({ page }) => {
  test.setTimeout(120_000);
  await disableWebGpu(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  expect(await page.evaluate(() => "gpu" in navigator && navigator.gpu !== undefined)).toBe(false);
  await expect(page.locator(".ed")).toHaveAttribute("data-backend", "cpu", { timeout: 30_000 });
  await expect(page.getByTestId("gpu-badge")).toContainText("CPU-Modus");
  await expect(page.getByTestId("cpu-toast")).toContainText("128 × 128");
  await expect(page.getByTestId("gpu-message")).toHaveCount(0);
  await expect(page.locator(".ed")).toHaveAttribute("data-sps", /[1-9]/, { timeout: 30_000 });

  // sichtbare Bilder/s bei 128² (Mittel über mehrere Statistikfenster)
  await page.waitForTimeout(1500);
  const fps: number[] = [];
  for (let k = 0; k < 6; k++) {
    await page.waitForTimeout(500);
    fps.push(await attr(page, "data-fps"));
  }
  const sps = await attr(page, "data-sps");
  const mean = fps.reduce((a, b) => a + b, 0) / fps.length;
  console.log(`[cpu e2e] 128²: ${mean.toFixed(1)} Bilder/s (${fps.join(", ")}), ${sps} Schritte/s`);
  expect(mean).toBeGreaterThanOrEqual(20);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/app-cpu-modus.png` });

  // Haupt-Thread frei: rAF-Abstände während der Simulation
  const gaps = await page.evaluate(
    () =>
      new Promise<number[]>((resolve) => {
        const out: number[] = [];
        let last = performance.now();
        const t0 = last;
        const tick = (t: number) => {
          out.push(t - last);
          last = t;
          if (t - t0 < 2000) requestAnimationFrame(tick);
          else resolve(out);
        };
        requestAnimationFrame(tick);
      }),
  );
  const sorted = [...gaps.slice(1)].sort((a, b) => a - b);
  const p95 = sorted[Math.floor(0.95 * sorted.length)] ?? 0;
  console.log(`[cpu e2e] rAF-Abstand p95 ${p95.toFixed(1)} ms, max ${Math.max(...sorted).toFixed(1)} ms`);
  expect(p95).toBeLessThan(50);

  // Bedienung während der Simulation: Rechteck zeichnen → Szene wird live übernommen
  const before = await attr(page, "data-scene-updates");
  await page.keyboard.press("r");
  const box = await page.getByTestId("field-viewport").boundingBox();
  if (!box) throw new Error("kein Feld");
  await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.6);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.75, box.y + box.height * 0.7, { steps: 8 });
  await page.mouse.up();
  await expect.poll(() => attr(page, "data-scene-updates")).toBeGreaterThan(before);

  // Pause/Weiter und stationär lösen
  await page.getByTestId("play").click();
  await page.getByTestId("steady").click();
  await expect(page.getByTestId("steady-toast")).toHaveAttribute("data-level", "ok", { timeout: 20_000 });
});

test("?backend=cpu erzwingt den CPU-Modus trotz WebGPU", async ({ page }) => {
  await page.goto("/?backend=cpu");
  await expect(page.locator(".ed")).toHaveAttribute("data-backend", "cpu", { timeout: 30_000 });
  await expect(page.getByTestId("gpu-badge")).toHaveText(/CPU/);
  await expect(page.locator(".ed")).toHaveAttribute("data-sps", /[1-9]/, { timeout: 30_000 });
});

test("Messung 256² im CPU-Modus (größte wählbare Auflösung)", async ({ page }) => {
  test.setTimeout(120_000);
  await disableWebGpu(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await expect(page.locator(".ed")).toHaveAttribute("data-sps", /[1-9]/, { timeout: 30_000 });
  await page.getByTestId("tab-scene").click();
  await page.getByTestId("grid-size").first().click();
  await page.locator('[role=option][data-value="256"]').first().click();
  await expect(page.locator(".ed-field canvas")).toHaveJSProperty("width", 256, { timeout: 30_000 });
  await page.waitForTimeout(2000);
  const fps: number[] = [];
  for (let k = 0; k < 6; k++) {
    await page.waitForTimeout(500);
    fps.push(await attr(page, "data-fps"));
  }
  const mean = fps.reduce((a, b) => a + b, 0) / fps.length;
  console.log(`[cpu e2e] 256²: ${mean.toFixed(1)} Bilder/s, ${await attr(page, "data-sps")} Schritte/s`);
  expect(mean).toBeGreaterThan(5);
});
