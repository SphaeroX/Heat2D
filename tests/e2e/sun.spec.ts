import { expect, test } from "@playwright/test";

// E2E (Task_17): Beispiel „Haus in der Sonne mit geregelter Heizung“ über das Datei-Menü (Konvektion,
// Strahlung, Sonne mit Tagesgang, Zweipunkt-Thermostat): Sonne in der Statusleiste, Thermostat mit Stellgröße,
// Rechnung bleibt stabil (Raum 17,5…21,5 °C), Bilanz geschlossen. Mit Konvektion läuft die Szene nur einige-
// mal schneller als Echtzeit; das Regeln selbst prüfen die Tests am CPU-Rechenkern (sun-thermostat.test.ts).
// Ausgabe der Messwerte; Screenshots für den Design-Abgleich mit HEAT2D_E2E_SHOTS=<Ordner>.

const SHOTS = process.env.HEAT2D_E2E_SHOTS;
test.use({ locale: "de-DE" });

const celsius = (s: string | null) =>
  Number(
    (s ?? "")
      .replace(/[^\d,−-]/g, "")
      .replace(",", ".")
      .replace("−", "-"),
  );

test("Haus in der Sonne: stabil mit Sonne, Strahlung, Konvektion und Thermostat", async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await expect(page.getByTestId("play")).toBeEnabled({ timeout: 30_000 });
  await page.getByTestId("file-menu").click();
  await page.getByTestId("file-gallery").click();
  await page.getByTestId("gallery-open-haus").click();
  await expect(page.getByTestId("sun-status")).toContainText(/W\/m²|Horizont/, { timeout: 60_000 });
  await expect(page.getByTestId("thermostats")).toBeVisible({ timeout: 30_000 });
  const room = page.getByTestId("sensor-value").first();
  const samples: string[] = [];
  for (let k = 0; k < 12; k++) {
    await page.waitForTimeout(8000);
    const t = (await page.getByTestId("sim-time").textContent())?.trim();
    const T = (await room.textContent())?.trim();
    const u = (await page.getByTestId("thermostat-output").textContent())?.trim();
    const sun = (await page.getByTestId("sun-status").textContent())?.trim();
    samples.push(`${t} | ${T} | Heizung ${u} | ${sun}`);
    if (SHOTS && k === 5) await page.screenshot({ path: `${SHOTS}/app-haus-sonne.png` });
  }
  console.log(`[sun e2e]\n${samples.join("\n")}`);
  const last = celsius((await room.textContent()) ?? "");
  expect(last).toBeGreaterThan(17.5);
  expect(last).toBeLessThan(21.5);
  await expect(page.getByTestId("balance-error")).toContainText("%");
  await expect(page.getByTestId("flow-status")).not.toContainText("angehalten");
  if (SHOTS) {
    await page.screenshot({ path: `${SHOTS}/app-haus-sonne-spaeter.png` });
    await page.getByTestId("play").click();
    const sun = page.getByTestId("sun-section");
    await sun.scrollIntoViewIfNeeded();
    await sun.screenshot({ path: `${SHOTS}/inspector-sonne.png` });
    // Heizkörper im Feld anklicken (Weltlage x = 2,45 m, y = 1,35 m im 10 × 5 m-Gebiet)
    const field = page.locator(".ed-field canvas").first();
    const box = await field.boundingBox();
    if (box) {
      await page.mouse.click(box.x + (2.45 / 10) * box.width, box.y + (1 - 1.35 / 5) * box.height);
      await page.getByTestId("tab-object").click();
      const th = page.getByTestId("thermostat");
      await th.scrollIntoViewIfNeeded();
      await page
        .locator(".ed-inspector, [data-testid=inspector]")
        .first()
        .screenshot({ path: `${SHOTS}/inspector-thermostat.png` });
    }
  }
});
