import { expect, type Page, test } from "@playwright/test";

// E2E (Task_08): Bibliotheksmaterial bei laufender Simulation zuweisen – die Szene wird sofort neu gerastert,
// die simulierte Zeit läuft weiter. Ränder im Szenen-Tab umstellen. Screenshots für den Design-Abgleich
// mit HEAT2D_E2E_SHOTS=<Ordner> (Vergleich mit docs/design/haupt-editor.html, Ansichten „Materialbibliothek“,
// „Eigenes Material“, „Szene: Ränder“).

const SHOTS = process.env.HEAT2D_E2E_SHOTS;

async function updates(page: Page): Promise<number> {
  return Number((await page.locator(".ed").getAttribute("data-scene-updates")) ?? Number.NaN);
}
async function simSeconds(page: Page): Promise<number> {
  const s = ((await page.getByTestId("sim-time").textContent()) ?? "").replace(",", ".");
  const [h, m, sec] = s.split(":").map(Number);
  return (h ?? 0) * 3600 + (m ?? 0) * 60 + (sec ?? 0);
}

test("Bibliotheksmaterial zuweisen bei laufender Simulation; Simulation reagiert sofort", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await expect(page.getByTestId("play")).toBeEnabled({ timeout: 30_000 });
  await expect.poll(() => simSeconds(page)).toBeGreaterThan(0);
  // Kupferstab in der Feldmitte auswählen
  const b = await page.locator(".ed-field").boundingBox();
  if (!b) throw new Error("Feld fehlt");
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
  await expect(page.getByTestId("shape-name")).toHaveValue("Kupferstab");
  await page.getByTestId("open-library").click();
  const dlg = page.getByTestId("library");
  await expect(dlg).toBeVisible();
  await page.getByTestId("library-search").fill("cu");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/app-materialbibliothek.png` });
  await page.getByTestId("library-search").fill("");
  await dlg.locator('[data-material="stainless-316"]').click();
  const u0 = await updates(page);
  const t0 = await simSeconds(page);
  await page.getByTestId("library-assign").click();
  await expect(dlg).toBeHidden();
  await expect(page.getByTestId("material")).toContainText("AISI 316");
  await expect.poll(() => updates(page)).toBeGreaterThan(u0);
  await expect.poll(() => simSeconds(page)).toBeGreaterThan(t0);

  // eigenes Material (Englisch, hell) für den Abgleich mit der Entwurfsansicht
  if (SHOTS) {
    await page.getByTestId("open-library").click();
    await page.getByTestId("library-copy").click();
    await page.screenshot({ path: `${SHOTS}/app-eigenes-material.png` });
    await page.keyboard.press("Escape");
  }

  // Ränder im Szenen-Tab
  await page.keyboard.press("Escape");
  await page.getByTestId("tab-scene").click();
  await page.getByTestId("boundary-south").click();
  await page.locator('[role=option][data-value="dirichlet"]').click();
  const u1 = await updates(page);
  await page.getByTestId("boundary-south-T").fill("60 °C");
  await page.getByTestId("boundary-south-T").press("Enter");
  await expect(page.getByTestId("boundary-south")).toContainText(/60[,.]0/);
  await expect.poll(() => updates(page)).toBeGreaterThan(u1);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/app-szene-raender.png` });
});

test("Materialdarstellung (Task_25): Mischung standardmäßig, Ansicht „Material“, Farbwähler; Zeichenzeit", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await expect(page.getByTestId("play")).toBeEnabled({ timeout: 30_000 });
  const layer = page.getByTestId("material-canvas");
  await expect(layer).toHaveAttribute("data-mode", "blend");
  // Zeichenzeit der Ebene (letztes Neuzeichnen) im Budget
  const ms = Number(await layer.getAttribute("data-ms"));
  console.log(`Materialebene: ${ms.toFixed(2)} ms`);
  expect(ms).toBeLessThan(16);
  const b = await page.locator(".ed-field").boundingBox();
  if (!b) throw new Error("Feld fehlt");
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
  await page.getByTestId("appearance-swatch").click();
  await expect(page.getByTestId("color-picker")).toBeVisible();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/app-materialdarstellung.png` });
  await page.keyboard.press("Escape");
  await page.getByTestId("field-material").click();
  await expect(layer).toHaveAttribute("data-mode", "full");
  await expect(page.getByTestId("material-legend")).toBeVisible();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/app-ansicht-material.png` });
});
