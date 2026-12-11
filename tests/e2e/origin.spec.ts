import { expect, test } from "@playwright/test";

// E2E (Task_51): Ursprungsvariante im echten Browser mit Maus – leere Szene, Rechteck zeichnen, Variante
// duplizieren, in der Kopie das Rechteck verschieben (Alt: ohne Objektfang) → Zähler 1, Geisterkontur sichtbar,
// Liste zeigt „verschoben“ mit Δx; Zurücksetzen → Liste leer, Lage wie im Ursprung. Danach wieder wegziehen und
// in die Nähe der alten Lage zurückziehen: rastet mit Objektfang exakt auf dem Ursprung ein.
// Screenshot für den Design-Abgleich mit HEAT2D_E2E_SHOTS=<Ordner>.

const SHOTS = process.env.HEAT2D_E2E_SHOTS;
test.use({ locale: "de-DE" });

test("Ursprung: Geisterkontur, Änderungsliste, Zurücksetzen, Einrasten auf dem Ursprung", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await expect(page.getByTestId("play")).toBeEnabled({ timeout: 30_000 });
  await page.getByTestId("file-menu").click();
  await page.getByTestId("file-new").click();
  await expect(page.locator(".ol-ink[data-shape]")).toHaveCount(0);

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

  await page.keyboard.press("r");
  await drag(P(0.06, 0.94), P(0.2, 0.8));
  const xA = await posX();

  await page.getByTestId("file-menu").click();
  await page.getByTestId("file-case-add").click();
  await expect(page.getByTestId("case-tab")).toHaveCount(2);
  await expect(page.getByTestId("case-changes-count")).toHaveText("0");

  // verschieben ohne Objektfang
  await page.keyboard.press("v");
  await page.mouse.click(...P(0.13, 0.87));
  await expect.poll(posX).toBeCloseTo(xA, 6);
  await page.keyboard.down("Alt");
  await drag(P(0.13, 0.87), P(0.33, 0.87));
  await page.keyboard.up("Alt");
  expect(await posX()).toBeGreaterThan(xA);
  await expect(page.getByTestId("case-changes-count")).toHaveText("1");

  // Überlagerung an: eine Geisterkontur
  await expect(page.locator("[data-ghost]")).toHaveCount(0);
  await page.getByTestId("case-overlay").click();
  await expect(page.locator("[data-ghost]")).toHaveCount(1);

  // Änderungsliste: „verschoben“ mit Δx
  await page.getByTestId("case-changes").click();
  const rows = page.getByTestId("change-row");
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("verschoben Δx +");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/app-ursprung.png` });

  // Zurücksetzen → Liste leer, Lage wie im Ursprung
  await page.getByTestId("change-revert").click();
  await expect(page.getByTestId("changes-empty")).toBeVisible();
  await expect(page.getByTestId("case-changes-count")).toHaveText("0");
  await page.mouse.click(...P(0.13, 0.87));
  await expect.poll(posX).toBeCloseTo(xA, 6);

  // wegziehen (ohne Fang), dann nahe an die alte Lage zurückziehen (mit Fang): exakt auf dem Ursprung
  await page.keyboard.down("Alt");
  await drag(P(0.13, 0.87), P(0.3, 0.87));
  await page.keyboard.up("Alt");
  await expect(page.getByTestId("case-changes-count")).toHaveText("1");
  await drag(P(0.3, 0.87), P(0.1305, 0.8705));
  await expect(page.getByTestId("case-changes-count")).toHaveText("0");
  await expect.poll(posX).toBe(xA);
});
