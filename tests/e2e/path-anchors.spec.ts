import { expect, type Page, test } from "@playwright/test";
import { carArea } from "../unit/core/trace/photo-fixtures";

// E2E (Task_82): Kantenfang-Anker verschieben. Selbst gezeichnetes Auto-„Foto“ (wie path-magnet.spec.ts, keine
// Fremdbilder) → Bild als Vorlage sperren → Pfad-Werkzeug, M → Klicks rund ums Auto, ein Dachpunkt absichtlich
// 40 px zu hoch → Schließen am Startpunkt (Form angelegt, Anker bleiben als Entwurf) → den falschen Anker auf die
// Dachkante ziehen → „Übernehmen“ → Fläche ≤ 2 % neben der analytischen Sollfläche, Bild unverändert und nicht
// gewählt. Screenshot mit HEAT2D_E2E_SHOTS=<Ordner>.

const SHOTS = process.env.HEAT2D_E2E_SHOTS;
const IW = 640;
const IH = 260;
test.use({ locale: "de-DE" });

async function carPng(page: Page): Promise<Buffer> {
  const b64 = await page.evaluate(
    ([w, h]) => {
      const c = document.createElement("canvas");
      c.width = w as number;
      c.height = h as number;
      const g = c.getContext("2d") as CanvasRenderingContext2D;
      // Grund: Himmel oben, Asphalt unten, festes Rauschen
      g.fillStyle = "#b8cde6";
      g.fillRect(0, 0, w as number, 150);
      g.fillStyle = "#70706c";
      g.fillRect(0, 150, w as number, (h as number) - 150);
      let seed = 7;
      const rnd = () => {
        seed = (seed * 16807) % 2147483647;
        return seed / 2147483647;
      };
      for (let k = 0; k < 6000; k++) {
        const v = Math.round(rnd() * 30 - 15);
        g.fillStyle = `rgba(${v > 0 ? 255 : 0},${v > 0 ? 255 : 0},${v > 0 ? 255 : 0},${Math.abs(v) / 100})`;
        g.fillRect(Math.floor(rnd() * (w as number)), Math.floor(rnd() * (h as number)), 2, 2);
      }
      // Auto (Sollform wie photo-fixtures.ts)
      g.fillStyle = "#be1c26";
      g.beginPath();
      g.roundRect(128, 120, 384, 70, 22);
      g.fill();
      g.beginPath();
      g.moveTo(180, 122);
      g.lineTo(225, 70);
      g.lineTo(390, 70);
      g.lineTo(450, 122);
      g.closePath();
      g.fill();
      g.fillStyle = "#1c1c1f";
      for (const x of [200, 440]) {
        g.beginPath();
        g.arc(x, 190, 32, 0, 2 * Math.PI);
        g.fill();
      }
      return c.toDataURL("image/png").split(",")[1] as string;
    },
    [IW, IH],
  );
  return Buffer.from(b64, "base64");
}

/** Punkte auf der Sollkontur (Bildpixel) mit Außennormale; Index 4 (Dach) wird 40 px zu hoch gesetzt */
const R = Math.SQRT1_2;
const PROBES: { at: [number, number]; n: [number, number]; off?: number }[] = [
  { at: [128, 160], n: [-1, 0] },
  { at: [134.4, 126.4], n: [-R, -R] },
  { at: [170, 120], n: [0, -1] },
  { at: [225, 70], n: [-R, -R] },
  { at: [340, 70], n: [0, -1], off: 40 },
  { at: [390, 70], n: [R, -R] },
  { at: [470, 120], n: [0, -1] },
  { at: [505.6, 126.4], n: [R, -R] },
  { at: [512, 165], n: [1, 0] },
  { at: [490, 190], n: [0, 1] },
  { at: [440, 222], n: [0, 1] },
  { at: [380, 190], n: [0, 1] },
  { at: [260, 190], n: [0, 1] },
  { at: [200, 222], n: [0, 1] },
  { at: [150, 190], n: [0, 1] },
];
const WRONG = 4;

/** Fläche eines Polygons aus einem SVG-Pfad „M x y L x y … Z“ (Bildschirmpixel²) */
function areaOf(d: string): number {
  const nums = (d.match(/-?\d+(\.\d+)?/g) ?? []).map(Number);
  let a = 0;
  const n = nums.length / 2;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    a +=
      (nums[2 * i] as number) * (nums[2 * j + 1] as number) -
      (nums[2 * j] as number) * (nums[2 * i + 1] as number);
  }
  return Math.abs(a) / 2;
}

test("Kantenfang-Anker: falsch gesetzten Dachpunkt im Entwurf auf die Kante ziehen, übernehmen, Fläche ≤ 2 %", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await expect(page.getByTestId("play")).toBeEnabled({ timeout: 30_000 });
  await page.getByTestId("file-menu").click();
  await page.getByTestId("file-new").click();
  await expect(page.locator(".ol-ink[data-shape]")).toHaveCount(0);
  await page.getByTestId("empty-hint-close").click();

  await page.getByTestId("insert-image-file").setInputFiles({
    name: "auto.png",
    mimeType: "image/png",
    buffer: await carPng(page),
  });
  const image = page.locator("[data-testid=annot-front] image[data-annotation]");
  await expect(image).toHaveCount(1);
  await page.getByTestId("annot-lock").click();
  await expect(page.getByTestId("template-bar")).toBeVisible();
  const b = await image.boundingBox();
  const f0 = await page.locator(".ed-field").boundingBox();
  if (!b) throw new Error("Bild fehlt");
  const k = b.width / IW;
  const screen = ([u, v]: [number, number], off = 0, n: [number, number] = [0, 0]): [number, number] => [
    b.x + u * k + off * n[0],
    b.y + v * k + off * n[1],
  ];

  await page.keyboard.press("p");
  await page.keyboard.press("m");
  await expect(page.getByTestId("path-magnet")).toHaveAttribute("aria-pressed", "true");

  const click = async ([x, y]: [number, number]) => {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.up();
  };
  const first = PROBES[0] as { at: [number, number]; n: [number, number] };
  const second = PROBES[1] as { at: [number, number]; n: [number, number] };
  // erster Punkt, warten, bis das Bild dekodiert ist (Live-Wire-Vorschau), erster Punkt neu
  await click(screen(first.at, 3, first.n));
  await expect
    .poll(async () => {
      const [x, y] = screen(second.at, 3, second.n);
      await page.mouse.move(x + 1, y);
      await page.mouse.move(x, y);
      return page.getByTestId("magnet-wire").count();
    })
    .toBe(1);
  await page.keyboard.press("Backspace");
  for (const p of PROBES) await click(screen(p.at, p.off ?? 3, p.n));
  await expect(page.locator("[data-anchor]")).toHaveCount(PROBES.length);
  await click(screen(first.at, 2, first.n)); // schließt am Startpunkt

  // Form angelegt, Anker bleiben als Entwurf
  const shape = page.locator(".ol-ink[data-shape]");
  await expect(shape).toHaveCount(1);
  const wrongArea = areaOf((await shape.getAttribute("d")) ?? "") / (k * k);
  expect(Math.abs(wrongArea - carArea()) / carArea()).toBeGreaterThan(0.02);
  await expect(page.getByTestId("anchors")).toHaveAttribute("data-closed", "true");
  await expect(page.getByTestId("path-draft")).toBeVisible();

  // Rechtsklick auf einen Anker → „Punkt löschen“, Strg+Z holt ihn zurück
  const other = await page.locator('[data-anchor="8"]').boundingBox();
  if (!other) throw new Error("Anker fehlt");
  await page.mouse.click(other.x + other.width / 2, other.y + other.height / 2, { button: "right" });
  await page.getByTestId("anchor-delete").click();
  await expect(page.locator("[data-anchor]")).toHaveCount(PROBES.length - 1);
  await page.keyboard.press("Control+z");
  await expect(page.locator("[data-anchor]")).toHaveCount(PROBES.length);
  await expect(shape).toHaveCount(1);

  // falschen Anker auf die Dachkante ziehen (2 px außerhalb)
  const box = await page.locator(`[data-anchor="${WRONG}"]`).boundingBox();
  if (!box) throw new Error("Anker fehlt");
  const from: [number, number] = [box.x + box.width / 2, box.y + box.height / 2];
  const to = screen((PROBES[WRONG] as { at: [number, number] }).at, 2, [0, -1]);
  await page.mouse.move(...from);
  await page.mouse.down();
  for (let s = 1; s <= 10; s++)
    await page.mouse.move(from[0] + ((to[0] - from[0]) * s) / 10, from[1] + ((to[1] - from[1]) * s) / 10);
  await page.mouse.up();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/app-kantenfang-anker.png` });
  await page.getByTestId("path-draft-apply").click();
  await expect(page.getByTestId("path-draft")).toHaveCount(0);
  await expect(page.getByTestId("anchors")).toHaveCount(0);

  await expect(shape).toHaveCount(1);
  const area = areaOf((await shape.getAttribute("d")) ?? "") / (k * k);
  expect(Math.abs(area - carArea()) / carArea()).toBeLessThanOrEqual(0.02);
  // Bild unverändert (Lage relativ zum Feld) und nicht gewählt
  const f1 = await page.locator(".ed-field").boundingBox();
  const b1 = await image.boundingBox();
  if (!f0 || !f1 || !b1) throw new Error("Feld oder Bild fehlt");
  expect(b1.width).toBeCloseTo(b.width, 0);
  expect(Math.abs(b1.x - f1.x - (b.x - f0.x))).toBeLessThan(3);
  expect(Math.abs(b1.y - f1.y - (b.y - f0.y))).toBeLessThan(3);
  await expect(page.getByTestId("annotation-inspector")).toHaveCount(0);
});
