import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

// E2E (Task_50): Varianten im echten Browser mit Maus – leere Szene, Rechteck zeichnen, Variante duplizieren,
// in der Kopie das Rechteck verschieben, zurückwechseln (Original unverändert), als Projekt speichern und wieder
// laden (beide Varianten da), eine Szenendatei laden (eine Variante, keine Leiste). Speichern/Laden über die
// Rückfallwege (Download, <input type="file">), da die File System Access API in Playwright nicht bedienbar ist.
// Screenshot für den Design-Abgleich mit HEAT2D_E2E_SHOTS=<Ordner>.

const SHOTS = process.env.HEAT2D_E2E_SHOTS;
test.use({ locale: "de-DE" });

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "showSaveFilePicker", { value: undefined, configurable: true });
    Object.defineProperty(window, "showOpenFilePicker", { value: undefined, configurable: true });
  });
});

test("Varianten: duplizieren, Kopie ändern, Original unverändert, Projekt speichern und laden", async ({
  page,
}, info) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await expect(page.getByTestId("play")).toBeEnabled({ timeout: 30_000 });
  await page.getByTestId("file-menu").click();
  await page.getByTestId("file-new").click();
  await expect(page.locator(".ol-ink[data-shape]")).toHaveCount(0);
  await expect(page.getByTestId("case-bar")).toHaveCount(0);

  const f = await page.locator(".ed-field").boundingBox();
  if (!f) throw new Error("Feld fehlt");
  const P = (u: number, v: number): [number, number] => [f.x + u * f.width, f.y + v * f.height];
  const drag = async (a: [number, number], b: [number, number]) => {
    await page.mouse.move(a[0], a[1]);
    await page.mouse.down();
    for (let k = 1; k <= 8; k++)
      await page.mouse.move(a[0] + ((b[0] - a[0]) * k) / 8, a[1] + ((b[1] - a[1]) * k) / 8);
    await page.mouse.up();
  };
  const posX = async () => Number((await page.getByTestId("pos-x").inputValue()).replace(",", "."));

  // Rechteck in A (unten links, abseits des Hinweises „Zeichne den ersten Körper“)
  await page.keyboard.press("r");
  await drag(P(0.06, 0.94), P(0.2, 0.8));
  const xA = await posX();

  // Datei → Variante anlegen: Leiste mit A und B („von A“), B aktiv
  await page.getByTestId("file-menu").click();
  await page.getByTestId("file-case-add").click();
  const tabs = page.getByTestId("case-tab");
  await expect(tabs).toHaveCount(2);
  await expect(tabs.nth(1)).toHaveAttribute("aria-selected", "true");
  await expect(tabs.nth(1)).toContainText("von A");

  // in B das Rechteck nach rechts ziehen (Alt: ohne Objektfang)
  await page.keyboard.press("v");
  await page.mouse.click(...P(0.13, 0.87));
  await expect.poll(posX).toBeCloseTo(xA, 6);
  await page.keyboard.down("Alt");
  await drag(P(0.13, 0.87), P(0.33, 0.87));
  await page.keyboard.up("Alt");
  const xB = await posX();
  expect(xB).toBeGreaterThan(xA);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/app-varianten.png` });

  // zurück zu A: Rechteck an der alten Stelle
  await tabs.nth(0).click();
  await expect(tabs.nth(0)).toHaveAttribute("aria-selected", "true");
  await page.mouse.click(...P(0.13, 0.87));
  await expect.poll(posX).toBeCloseTo(xA, 6);

  // Speichern: Projektdatei mit beiden Varianten
  await page.getByTestId("file-menu").click();
  await expect(page.getByTestId("file-save")).toContainText("Projekt speichern");
  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByTestId("file-save").click()]);
  expect(dl.suggestedFilename()).toMatch(/\.heat2d-project\.json$/);
  const path = info.outputPath(dl.suggestedFilename());
  await dl.saveAs(path);
  const saved = JSON.parse(readFileSync(path, "utf8"));
  expect(saved.format).toBe("heat2d-project");
  expect(saved.cases.map((c: { name: string }) => c.name)).toEqual(["A", "B"]);
  expect(saved.cases[1].basedOn).toBe(saved.cases[0].id);

  // neu laden, Projektdatei öffnen: beide Varianten, B behält die verschobene Lage
  await page.reload();
  await expect(page.getByTestId("play")).toBeEnabled({ timeout: 30_000 });
  await expect(page.getByTestId("case-bar")).toHaveCount(0);
  await page.getByTestId("file-menu").click();
  const [chooser] = await Promise.all([
    page.waitForEvent("filechooser"),
    page.getByTestId("file-open").click(),
  ]);
  await chooser.setFiles(path);
  await expect(tabs).toHaveCount(2);
  await expect(tabs.nth(0)).toHaveAttribute("aria-selected", "true");
  await page.mouse.click(...P(0.13, 0.87));
  await expect.poll(posX).toBeCloseTo(xA, 6);
  await tabs.nth(1).click();
  await page.mouse.click(...P(0.33, 0.87));
  await expect.poll(posX).toBeCloseTo(xB, 6);

  // Variante als Szene exportieren, dann diese Szenendatei öffnen: eine Variante, keine Leiste
  await page.getByTestId("file-menu").click();
  const [scene] = await Promise.all([
    page.waitForEvent("download"),
    page.getByTestId("file-case-export").click(),
  ]);
  expect(scene.suggestedFilename()).toMatch(/\.heat2d\.json$/);
  const scenePath = info.outputPath(scene.suggestedFilename());
  await scene.saveAs(scenePath);
  expect(JSON.parse(readFileSync(scenePath, "utf8")).format).toBe("heat2d-scene");
  await page.getByTestId("file-menu").click();
  const [chooser2] = await Promise.all([
    page.waitForEvent("filechooser"),
    page.getByTestId("file-open").click(),
  ]);
  await chooser2.setFiles(scenePath);
  await expect(page.getByTestId("case-bar")).toHaveCount(0);
  await page.mouse.click(...P(0.33, 0.87));
  await expect.poll(posX).toBeCloseTo(xB, 6);
});
