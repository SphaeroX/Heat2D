import { expect, type Page, test } from "@playwright/test";

// E2E (Task_43): Verlauf Stufe 2 im CPU-Modus (WebGPU vor dem Laden entfernt; im f64-Rechenkern ist jedes Bild
// nachrechenbar). Schritt zurück geht Bild für Bild (Zeit ändert sich je Schritt), beim Überfahren der
// Zeitleiste erscheint ein Vorschaubild, eine Bearbeitung leert den Verlauf nicht (Marke des Szenenstands),
// Spulen davor stellt die alte Szene im Editor her, Video aus dem Verlauf wird heruntergeladen.
// Screenshot mit HEAT2D_E2E_SHOTS=<Ordner>.

const SHOTS = process.env.HEAT2D_E2E_SHOTS;
test.use({ locale: "de-DE" });

const range = (page: Page) => page.getByTestId("history-range");

/** Fingerabdruck (Hash) des Szenendokuments über die Skriptkonsole */
async function fingerprint(page: Page): Promise<string> {
  await page.getByTestId("edit-menu").click();
  await page.getByTestId("edit-console").click();
  const input = page.getByTestId("console-input");
  await input.fill(
    `const d = await heat.scene.get();\nlet h = 0;\nfor (const c of JSON.stringify(d)) h = (h * 31 + c.charCodeAt(0)) >>> 0;\nreturn "FP" + h + "PF";`,
  );
  await input.press("Control+Enter");
  const out = page.getByTestId("console-output");
  // auf das Ergebnis warten, nicht auf den angezeigten Befehl (der enthält selbst „PF“)
  await expect(out).toContainText(/FP\d+PF/, { timeout: 10_000 });
  const text = (await out.textContent()) ?? "";
  await page.getByTestId("console-close").click();
  const all = [...text.matchAll(/FP([-\d_]*)PF/g)];
  return all.at(-1)?.[1] ?? "";
}

test("Bildgenaues Spulen, Vorschaubild, Szenenstand und Video aus dem Verlauf (CPU-Modus)", async ({
  page,
}) => {
  test.setTimeout(240_000);
  await page.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, "gpu", { get: () => undefined, configurable: true });
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await expect(page.getByTestId("play")).toBeEnabled({ timeout: 30_000 });
  const before = await fingerprint(page);
  await page.waitForTimeout(2500);
  await page.getByTestId("field-viewport").click({ position: { x: 5, y: 5 } });
  await page.keyboard.press("Space");
  await expect(range(page)).toBeEnabled({ timeout: 20_000 });
  await page.waitForTimeout(800); // Sichern beim Anhalten abwarten

  // Bild für Bild zurück: jede Position hat eine eigene Zeit
  const times = new Set<string>();
  times.add((await page.getByTestId("sim-time").textContent()) ?? "");
  for (let i = 0; i < 4; i++) {
    const top = await range(page).inputValue();
    await page.keyboard.press(",");
    await expect(range(page)).toHaveValue(String(Number(top) - 1));
    await expect(page.getByTestId("sim-time")).not.toHaveText([...times].at(-1) ?? "");
    times.add((await page.getByTestId("sim-time").textContent()) ?? "");
  }
  expect(times.size).toBe(5);

  // Vorschaubild beim Überfahren
  const box = await range(page).boundingBox();
  if (!box) throw new Error("keine Zeitleiste");
  await page.mouse.move(box.x + box.width * 0.3, box.y + box.height / 2);
  const preview = page.getByTestId("history-preview");
  await expect(preview).toBeVisible();
  await expect
    .poll(() => preview.locator("canvas").evaluate((c) => (c as HTMLCanvasElement).width))
    .toBeGreaterThan(1);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/app-verlauf-vorschau.png` });
  await page.mouse.move(box.x - 200, box.y + 200);

  // zurück in die Gegenwart, dann bearbeiten: der Verlauf bleibt, ein neuer Szenenstand beginnt
  await range(page).fill((await range(page).getAttribute("max")) ?? "0");
  await page.getByTestId("edit-menu").click();
  await page.getByTestId("edit-transform-all").click();
  const scale = page.getByTestId("xform-scale");
  await scale.fill("50");
  await scale.press("Enter");
  await page.getByTestId("xform-apply").click();
  await expect(page.getByTestId("xform-dialog")).toHaveCount(0);
  const after = await fingerprint(page);
  expect(after).not.toBe(before);
  await expect(range(page)).toBeEnabled();
  await expect(page.getByTestId("history-scene-mark")).toHaveCount(1, { timeout: 10_000 });

  // Spulen an den Anfang: der Editor zeigt wieder die Szene von damals
  await range(page).fill("0");
  await expect(page.getByTestId("history-readout")).toContainText("−");
  await expect.poll(() => fingerprint(page), { timeout: 15_000 }).toBe(before);

  // Video aus dem Verlauf
  await page.getByTestId("file-menu").click();
  await page.getByTestId("file-share").click();
  const btn = page.getByTestId("export-history-video");
  await expect(btn).toBeEnabled();
  const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 180_000 }), btn.click()]);
  expect(dl.suggestedFilename()).toMatch(/-verlauf\.(webm|mp4)$/);
});
