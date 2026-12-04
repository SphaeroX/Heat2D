import { expect, type Page, test } from "@playwright/test";

// E2E (Task_46): Fotos nachzeichnen im echten Browser. Selbst gezeichnetes „Foto“ (Auto vor Haus, Himmel, Straße,
// Rauschen, JPEG; keine Fremdbilder). Schwelle verschmilzt Auto und Umgebung → Foto-Hinweis → Pinsel: ein Strich
// mit der Maus um das Auto → ein Teil → Rücktaste nimmt den Strich zurück, Strg+Z/Strg+Y im Dialog → Weiter →
// Übernahme. Nachfahren: zehn Anker, Rücktaste, Schließen am ersten Anker, Anker nachträglich ziehen. Auswahl über die Teileliste.
// Screenshot mit HEAT2D_E2E_SHOTS=<Ordner>.

const SHOTS = process.env.HEAT2D_E2E_SHOTS;
test.use({ locale: "de-DE" });

const shapes = (page: Page) => page.locator(".ol-ink[data-shape]");
const IW = 960;
const IH = 390;

async function photoJpeg(page: Page): Promise<Buffer> {
  const b64 = await page.evaluate(async () => {
    const c = document.createElement("canvas");
    c.width = 960;
    c.height = 390;
    const g = c.getContext("2d") as CanvasRenderingContext2D;
    const sky = g.createLinearGradient(0, 0, 0, 230);
    sky.addColorStop(0, "#96bae8");
    sky.addColorStop(1, "#d4e2f4");
    g.fillStyle = sky;
    g.fillRect(0, 0, 960, 230);
    g.fillStyle = "#dec05c";
    g.fillRect(30, 40, 420, 190);
    g.fillStyle = "#78787e";
    for (const x of [60, 165, 270, 375]) g.fillRect(x, 90, 45, 75);
    g.fillStyle = "#5f6268";
    g.fillRect(840, 60, 120, 170);
    g.fillStyle = "#706c67";
    g.fillRect(0, 225, 960, 165);
    g.fillStyle = "#be1c26";
    g.beginPath();
    g.roundRect(192, 180, 576, 105, 33);
    g.fill();
    g.beginPath();
    g.moveTo(270, 183);
    g.lineTo(337, 105);
    g.lineTo(585, 105);
    g.lineTo(675, 183);
    g.closePath();
    g.fill();
    g.fillStyle = "#485666";
    g.beginPath();
    g.moveTo(310, 177);
    g.lineTo(345, 117);
    g.lineTo(470, 117);
    g.lineTo(470, 177);
    g.closePath();
    g.moveTo(485, 177);
    g.lineTo(485, 117);
    g.lineTo(580, 117);
    g.lineTo(640, 177);
    g.closePath();
    g.fill();
    for (const x of [300, 660]) {
      g.fillStyle = "#1c1c1f";
      g.beginPath();
      g.arc(x, 285, 48, 0, 7);
      g.fill();
      g.fillStyle = "#a0a0a6";
      g.beginPath();
      g.arc(x, 285, 22, 0, 7);
      g.fill();
    }
    const d = g.getImageData(0, 0, 960, 390);
    let s = 7;
    const rnd = () => {
      s = (s * 1103515245 + 12345) & 0x7fffffff;
      return s / 0x7fffffff;
    };
    for (let p = 0; p < d.data.length; p += 4) {
      const n = (rnd() + rnd() + rnd() - 1.5) * 8;
      for (let k = 0; k < 3; k++) d.data[p + k] = (d.data[p + k] as number) + n;
    }
    g.putImageData(d, 0, 0);
    return c.toDataURL("image/jpeg", 0.85).split(",")[1] as string;
  });
  return Buffer.from(b64, "base64");
}

/** Umriss des Autos in Bildpixeln (geschlossen) */
const OUTLINE: [number, number][] = [
  [192, 232],
  [192, 200],
  [230, 182],
  [270, 183],
  [337, 105],
  [585, 105],
  [675, 183],
  [740, 182],
  [768, 210],
  [768, 262],
  [740, 285],
  [708, 285],
  [700, 315],
  [660, 333],
  [620, 315],
  [612, 285],
  [348, 285],
  [340, 315],
  [300, 333],
  [260, 315],
  [252, 285],
  [220, 285],
  [192, 262],
  [192, 232],
];

async function open(page: Page) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await expect(page.getByTestId("play")).toBeEnabled({ timeout: 30_000 });
  const jpg = await photoJpeg(page);
  await page.locator("[data-tool=insert]").click();
  const chooser = page.waitForEvent("filechooser");
  await page.locator("[data-insert=trace]").click();
  await (await chooser).setFiles({ name: "auto-foto.jpg", mimeType: "image/jpeg", buffer: jpg });
  await expect(page.getByTestId("trace-dialog")).toBeVisible();
  await expect(page.getByTestId("trace-stats")).toBeVisible();
}

/** Bildpixel → Seitenkoordinaten (Ansicht eingepasst, Rand 4 px wie in trace-tools fitView) */
async function mapper(page: Page) {
  await page.waitForTimeout(400); // Vorschau nach Verfahrenswechsel eingepasst
  const r = (await page.getByTestId("trace-preview").boundingBox()) as {
    x: number;
    y: number;
    width: number;
    height: number;
  };
  const s = Math.min((r.width - 8) / IW, (r.height - 8) / IH);
  const ox = r.x + (r.width - s * IW) / 2;
  const oy = r.y + (r.height - s * IH) / 2;
  return (x: number, y: number) => [ox + s * x, oy + s * y] as const;
}

test("Foto: Hinweis → Pinsel um das Auto → ein Teil; Rücktaste, Rückgängig im Dialog; Übernahme", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await open(page);
  const before = await shapes(page).count();
  await expect(page.getByTestId("trace-photo-hint")).toBeVisible();
  await page.getByTestId("trace-photo-try").click();
  await expect(page.getByTestId("trace-mode-brush")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("trace-empty")).toBeVisible();

  const at = await mapper(page);
  const pts: (readonly [number, number])[] = [];
  for (let k = 1; k < OUTLINE.length; k++) {
    const [a, b] = [OUTLINE[k - 1] as [number, number], OUTLINE[k] as [number, number]];
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 8));
    for (let i = 0; i < n; i++) pts.push(at(a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n));
  }
  const first = pts[0] as readonly [number, number];
  await page.mouse.move(first[0], first[1]);
  await page.mouse.down();
  for (const [x, y] of pts.slice(1)) await page.mouse.move(x, y);
  await page.mouse.move(first[0], first[1]);
  await page.mouse.up();
  await expect(page.getByTestId("trace-parts")).toHaveText("1 Teile", { timeout: 10_000 });
  await expect(page.getByTestId("trace-holes")).toHaveText("0 Löcher");
  await page.waitForTimeout(200);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/task46-konturauswahl.png` });

  // Rücktaste nimmt den Strich zurück, Strg+Z/Strg+Y im Dialog
  await page.keyboard.press("Backspace");
  await expect(page.getByTestId("trace-empty")).toBeVisible();
  await page.keyboard.press("Control+z");
  await expect(page.getByTestId("trace-parts")).toHaveText("1 Teile", { timeout: 10_000 });
  await page.keyboard.press("Control+z");
  await expect(page.getByTestId("trace-empty")).toBeVisible();
  await page.keyboard.press("Control+y");
  await expect(page.getByTestId("trace-parts")).toHaveText("1 Teile", { timeout: 10_000 });

  await page.getByTestId("trace-next").click();
  await expect(page.getByTestId("import-dialog")).toBeVisible();
  await page.getByTestId("import-apply").click();
  await expect(shapes(page)).toHaveCount(before + 1);
});

test("Nachfahren: zehn Anker, Rücktaste, Schließen am ersten Anker → ein Teil; Anker ziehen, Strg+Z", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await open(page);
  await page.getByTestId("trace-mode-path").click();
  const at = await mapper(page);
  const anchors: [number, number][] = [
    [194, 215],
    [270, 183],
    [337, 106],
    [585, 106],
    [675, 183],
    [766, 230],
    [700, 318],
    [620, 318],
    [340, 318],
    [260, 318],
  ];
  for (const [x, y] of anchors) {
    const [px, py] = at(x, y);
    await page.mouse.click(px, py);
  }
  // ein Anker zu viel und zurück
  const [ex, ey] = at(230, 300);
  await page.mouse.click(ex, ey);
  await page.keyboard.press("Backspace");
  await expect(page.getByTestId("trace-empty")).toBeVisible();
  const [fx, fy] = at(194, 215);
  await page.mouse.click(fx, fy);
  await expect(page.getByTestId("trace-parts")).toHaveText("1 Teile", { timeout: 10_000 });
  await expect(page.getByTestId("trace-next")).toBeEnabled();

  // Anker nachträglich ziehen: Dachanker (585, 106) nach unten → andere Kontur; Strg+Z stellt sie wieder her
  const stage = page.getByTestId("trace-preview");
  await page.waitForTimeout(300);
  const before = await stage.screenshot();
  const at2 = await mapper(page); // Leer-Hinweis ist weg → Vorschau höher, neu eingepasst
  const [ax, ay] = at2(585, 106);
  const [, by] = at2(585, 170);
  await page.mouse.move(ax, ay);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(ax, ay + ((by - ay) * i) / 8);
  await page.mouse.up();
  await expect(page.getByTestId("trace-parts")).toHaveText("1 Teile");
  await page.waitForTimeout(300);
  expect((await stage.screenshot()).equals(before)).toBe(false);
  await page.keyboard.press("Control+z");
  await page.waitForTimeout(300);
  expect((await stage.screenshot()).equals(before)).toBe(true);
});

test("Schwelle: Teileliste wählt ab und wieder an, „Nur größtes“", async ({ page }) => {
  test.setTimeout(120_000);
  await open(page);
  const sel = page.getByTestId("trace-selected");
  const total = Number(((await page.getByTestId("trace-parts").textContent()) ?? "").split(" ")[0]);
  expect(total).toBeGreaterThan(1);
  await expect(sel).toHaveText(`${total} von ${total} gewählt`);
  await page.getByTestId("trace-part-0").click();
  await expect(sel).toHaveText(`${total - 1} von ${total} gewählt`);
  await page.getByTestId("trace-part-0").click();
  await expect(sel).toHaveText(`${total} von ${total} gewählt`);
  await page.getByTestId("trace-select-largest").click();
  await expect(sel).toHaveText(`1 von ${total} gewählt`);
});
