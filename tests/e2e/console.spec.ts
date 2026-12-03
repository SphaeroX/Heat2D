import { expect, test } from "@playwright/test";

// E2E (Task_18): Skriptkonsole über das Menü Bearbeiten. Ein Skript baut eine Form, plant eine periodische
// Aufgabe in simulierter Zeit und startet die Simulation; Ausgabe, Aufgabenzähler und Stopp. Screenshot für den
// Design-Abgleich mit HEAT2D_E2E_SHOTS=<Ordner>.

const SHOTS = process.env.HEAT2D_E2E_SHOTS;
test.use({ locale: "de-DE" });

test("Skriptkonsole: Skript ausführen, Aufgabe in simulierter Zeit, Stopp", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await expect(page.getByTestId("play")).toBeEnabled({ timeout: 30_000 });
  await page.getByTestId("edit-menu").click();
  await page.getByTestId("edit-console").click();
  const input = page.getByTestId("console-input");
  await expect(input).toBeFocused();
  await input.fill(`const { id } = await heat.shape.add({ kind: "ellipse", x: "50 mm", y: "20 mm", width: "20 mm", height: "10 mm" });
await heat.sim.reset();
heat.every(10, async (t) => {
  const [s] = await heat.sensors.read();
  console.log(\`t = \${t} s\`, s ? (s.value - 273.15).toFixed(2) + " °C" : "");
});
await heat.sim.play();
return id;`);
  await input.press("Control+Enter");
  const out = page.getByTestId("console-output");
  await expect(out).toContainText("ellipse-", { timeout: 10_000 });
  await expect(out).toContainText("t = 30 s", { timeout: 60_000 });
  await expect(page.getByTestId("console-tasks")).toContainText("1");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/app-konsole.png` });
  await page.getByTestId("console-stop").click();
  await expect(page.getByTestId("console-tasks")).toHaveCount(0);
  await expect(out).toContainText("Sandbox beendet");
});
