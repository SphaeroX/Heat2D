import { expect, type Page, test } from "@playwright/test";

// E2E (Task_76): über eine Bildvorlage nachzeichnen. Selbst gezeichnete Fahrzeug-Seitenansicht (PNG, 1000 × 400 px,
// Radmitten bei x = 250 und 650 px, also 400 px auseinander; keine Fremdbilder) → Einfügen → Bild → im Inspector
// „Als Vorlage sperren“ → Vorlagen-Leiste: Deckkraft, „Maßstab …“ (zwei Klicks auf die Radmitten, doppelte Länge
// eingeben → Bild doppelt so groß, Mittelpunkt der Radmitten bleibt) → Form mit Linie + Spline darüber zeichnen
// (Pfad-Werkzeug, Enter): ein Körper, Bild unverändert und nicht gewählt → Entsperren. Screenshot mit
// HEAT2D_E2E_SHOTS=<Ordner>.

const SHOTS = process.env.HEAT2D_E2E_SHOTS;
test.use({ locale: "de-DE" });

async function carPng(page: Page): Promise<Buffer> {
  const b64 = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 1000;
    c.height = 400;
    const g = c.getContext("2d") as CanvasRenderingContext2D;
    g.fillStyle = "#e8eef4";
    g.fillRect(0, 0, 1000, 400);
    g.fillStyle = "#3a4c66";
    g.beginPath();
    g.moveTo(90, 300);
    g.lineTo(90, 230);
    g.lineTo(300, 200);
    g.lineTo(400, 120);
    g.lineTo(640, 120);
    g.lineTo(760, 200);
    g.lineTo(910, 225);
    g.lineTo(910, 300);
    g.closePath();
    g.fill();
    for (const x of [250, 650]) {
      g.fillStyle = "#111";
      g.beginPath();
      g.arc(x, 300, 55, 0, 7);
      g.fill();
      g.fillStyle = "#bbb";
      g.beginPath();
      g.arc(x, 300, 8, 0, 7);
      g.fill();
    }
    return c.toDataURL("image/png").split(",")[1] as string;
  });
  return Buffer.from(b64, "base64");
}

test("Bildvorlage: sperren, Maßstab über Bezugsmaß, Linie + Spline darüber zeichnen", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await expect(page.getByTestId("play")).toBeEnabled({ timeout: 30_000 });
  await page.getByTestId("file-menu").click();
  await page.getByTestId("file-new").click();
  await expect(page.locator(".ol-ink[data-shape]")).toHaveCount(0);
  await page.getByTestId("empty-hint-close").click();

  await page.getByTestId("insert-image-file").setInputFiles({
    name: "fahrzeug.png",
    mimeType: "image/png",
    buffer: await carPng(page),
  });
  const image = page.locator("[data-testid=annot-front] image[data-annotation]");
  await expect(image).toHaveCount(1);
  await expect(page.getByTestId("annotation-inspector")).toHaveAttribute("data-kind", "image");

  // als Vorlage sperren → Vorlagen-Leiste
  await page.getByTestId("annot-lock").click();
  await expect(page.getByTestId("annot-lock")).toHaveAttribute("aria-checked", "true");
  await expect(page.getByTestId("template-bar")).toBeVisible();
  await page.getByTestId("template-opacity").fill("0.5");
  await expect(image).toHaveAttribute("opacity", "0.5");

  // Maßstab: Radmitten anklicken, doppelte Länge eingeben
  const b0 = await image.boundingBox();
  if (!b0) throw new Error("Bild fehlt");
  const at = (b: { x: number; y: number; width: number; height: number }, u: number, v: number) =>
    [b.x + (u / 1000) * b.width, b.y + (v / 400) * b.height] as const;
  await page.getByTestId("template-scale").click();
  await expect(page.getByTestId("image-scale-hint")).toBeVisible();
  for (const u of [250, 650]) {
    const [x, y] = at(b0, u, 300);
    await page.mouse.click(x, y);
  }
  await expect(page.locator("[data-ref-point]")).toHaveCount(2);
  const input = page.getByTestId("image-scale-length");
  const measured = Number(((await input.inputValue()) || "").replace(",", "."));
  expect(measured).toBeGreaterThan(0);
  await input.fill(String(measured * 2).replace(".", ","));
  await input.press("Enter");
  await expect(page.getByTestId("image-scale-bar")).toHaveCount(0);
  await expect.poll(async () => ((await image.boundingBox())?.width ?? 0) / b0.width).toBeGreaterThan(1.5);
  const b1 = await image.boundingBox();
  if (!b1) throw new Error("Bild fehlt");
  // gerundete Anzeige der gemessenen Länge (3 Nachkommastellen in m) → Faktor ≈ 2
  expect(b1.width / b0.width).toBeGreaterThan(1.9);
  expect(b1.width / b0.width).toBeLessThan(2.1);
  const mid0 = at(b0, 450, 300);
  const mid1 = at(b1, 450, 300);
  expect(Math.abs(mid1[0] - mid0[0])).toBeLessThan(3);
  expect(Math.abs(mid1[1] - mid0[1])).toBeLessThan(3);

  // Form mit Linie + Spline über dem gesperrten Bild
  const f = await page.locator(".ed-field").boundingBox();
  if (!f) throw new Error("Feld fehlt");
  const P = (u: number, v: number): [number, number] => [f.x + u * f.width, f.y + v * f.height];
  const click = async ([x, y]: [number, number]) => {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.up();
  };
  await page.keyboard.press("p");
  await click(P(0.25, 0.55));
  await click(P(0.65, 0.55));
  await page.keyboard.press("s");
  await click(P(0.62, 0.35));
  await click(P(0.35, 0.3));
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/app-bildvorlage.png` });
  await page.keyboard.press("Enter");
  await expect(page.locator(".ol-ink[data-shape]")).toHaveCount(1);
  const b2 = await image.boundingBox();
  expect(b2).toEqual(b1);
  await expect(page.getByTestId("annotation-inspector")).toHaveCount(0);

  // entsperren: Leiste verschwindet
  await page.getByTestId("template-unlock").click();
  await expect(page.getByTestId("template-bar")).toHaveCount(0);
});
