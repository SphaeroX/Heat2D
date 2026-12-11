import { expect, test } from "@playwright/test";

// E2E (Task_49): Objektfang im echten Browser mit Maus – zwei Rechtecke zeichnen, das zweite neben das erste
// ziehen: während des Ziehens Hilfslinie und Versatz-Chip, danach liegen die Kanten aneinander (Inspector:
// Inspector: x-Lage von B = rechte Kante von A + halbe Breite von B). Exakte Zahlenwerte prüft der Browser-Test
// `tests/browser/ui/object-snap.test.ts`. Screenshot für den Design-Abgleich mit HEAT2D_E2E_SHOTS=<Ordner>.

const SHOTS = process.env.HEAT2D_E2E_SHOTS;
test.use({ locale: "de-DE" });

test("Objektfang: zweites Rechteck an das erste schieben, Hilfslinie sichtbar", async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await expect(page.getByTestId("play")).toBeEnabled({ timeout: 30_000 });
  // leere Szene: keine Beispielkörper, an denen B stattdessen einrasten könnte
  await page.getByTestId("file-menu").click();
  await page.getByTestId("file-new").click();
  await expect(page.locator(".ol-ink[data-shape]")).toHaveCount(0);
  const f = await page.locator(".ed-field").boundingBox();
  if (!f) throw new Error("Feld fehlt");
  const P = (u: number, v: number): [number, number] => [f.x + u * f.width, f.y + v * f.height];
  const drag = async (a: [number, number], b: [number, number], up = true) => {
    await page.mouse.move(a[0], a[1]);
    await page.mouse.down();
    for (let k = 1; k <= 8; k++)
      await page.mouse.move(a[0] + ((b[0] - a[0]) * k) / 8, a[1] + ((b[1] - a[1]) * k) / 8);
    if (up) await page.mouse.up();
  };
  // A unten links, B rechts daneben
  await page.keyboard.press("r");
  await drag(P(0.06, 0.94), P(0.16, 0.84));
  const mm = async (id: string) => Number((await page.getByTestId(id).inputValue()).replace(",", "."));
  const ax = await page.locator(".ol-ink[data-shape]").last().boundingBox();
  if (!ax) throw new Error("Auswahl fehlt");
  const aRight = ax.x + ax.width;
  const aRightMm = (await mm("pos-x")) + (await mm("size-w")) / 2;
  await page.keyboard.press("r");
  await drag(P(0.3, 0.94), P(0.36, 0.88));
  const bx = await page.locator(".ol-ink[data-shape]").last().boundingBox();
  if (!bx) throw new Error("Auswahl fehlt");
  const bHalfMm = (await mm("size-w")) / 2;
  // Konturen (.ol-ink, Hülle inkl. Strich) der zuletzt gezeichneten Form; B so ziehen, dass seine Kontur 1 px
  // rechts der Kontur von A liegt (geometrisch wenige px Abstand, innerhalb der Fangweite 6 px)
  const from: [number, number] = [bx.x + bx.width / 2, bx.y + bx.height / 2];
  const to: [number, number] = [from[0] - (bx.x - aRight) + 1, from[1]];
  await drag(from, to, false);
  // Hilfslinien sind senkrechte SVG-Linien (Hülle 0 px breit): Anwesenheit und Zahl prüfen statt Sichtbarkeit
  await expect(page.getByTestId("snap-guides")).toHaveCount(1);
  expect(Number(await page.getByTestId("snap-guides").getAttribute("data-count"))).toBeGreaterThan(0);
  await expect(page.getByTestId("offset")).toContainText("Δx");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/app-objektfang.png` });
  await page.mouse.up();
  await expect(page.getByTestId("snap-guides")).toHaveCount(0);
  expect(await mm("pos-x")).toBeCloseTo(aRightMm + bHalfMm, 6);
});
