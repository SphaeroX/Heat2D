import { expect, test } from "@playwright/test";

// E2E (Task_72): Pfad-Werkzeug mit echter Maus in einer leeren Szene – Unterboden als Linie (P), Taste S,
// Front/Dach/Heck als Spline, Klick auf den Startpunkt schließt: genau ein Körper als Pfadform mit fünf
// Knoten, gerade Unterkante (eine Kante ohne Krümmung) und Kurven durch die Passpunkte. Umschalter
// Linie | Spline zeigt den Modus. Screenshot für den Design-Abgleich mit HEAT2D_E2E_SHOTS=<Ordner>.

const SHOTS = process.env.HEAT2D_E2E_SHOTS;
test.use({ locale: "de-DE" });

test("Pfad: Linie, dann Spline, am Startpunkt schließen", async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await expect(page.getByTestId("play")).toBeEnabled({ timeout: 30_000 });
  await page.getByTestId("file-menu").click();
  await page.getByTestId("file-new").click();
  await expect(page.locator(".ol-ink[data-shape]")).toHaveCount(0);
  await page.getByTestId("empty-hint-close").click();
  const f = await page.locator(".ed-field").boundingBox();
  if (!f) throw new Error("Feld fehlt");
  const P = (u: number, v: number): [number, number] => [f.x + u * f.width, f.y + v * f.height];
  const click = async ([x, y]: [number, number]) => {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.up();
  };
  await page.keyboard.press("p");
  await expect(page.getByTestId("path-hint")).toBeVisible();
  await expect(page.getByTestId("path-mode-line")).toHaveAttribute("aria-pressed", "true");
  const start = P(0.15, 0.7);
  await click(start);
  await click(P(0.6, 0.7));
  await page.keyboard.press("s");
  await expect(page.getByTestId("path-mode-spline")).toHaveAttribute("aria-pressed", "true");
  for (const p of [P(0.62, 0.5), P(0.45, 0.3), P(0.2, 0.45)]) await click(p);
  await expect(page.getByTestId("spline-draft")).toHaveCount(1);
  await expect(page.locator("[data-fit-point=corner]")).toHaveCount(2);
  await expect(page.locator("[data-fit-point=smooth]")).toHaveCount(3);
  // Startpunkt frisch vom Marker nehmen: die Feldbreite kann sich während des Laufs um wenige px ändern
  const sb = await page.locator("[data-fit-point]").first().boundingBox();
  if (!sb) throw new Error("Startmarker fehlt");
  await page.mouse.move(sb.x + sb.width / 2, sb.y + sb.height / 2);
  await expect(page.getByTestId("spline-draft")).toHaveAttribute("data-closed", "true");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/app-pfad-werkzeug.png` });
  await page.mouse.down();
  await page.mouse.up();
  await expect(page.locator(".ol-ink[data-shape]")).toHaveCount(1);
  await expect(page.getByTestId("path-nodes")).toHaveText("5");
  await expect(page.getByTestId("path-mode")).toHaveCount(0);
  // genau eine gerade Kante (Unterboden): als „L“ oder als kubische Kante mit Kontrollpunkten auf den Enden
  const d = (await page.locator(".ol-ink[data-shape]").first().getAttribute("d")) ?? "";
  const cmds = [...d.matchAll(/([MLC])([^MLCZ]*)/g)].map((m) => ({
    c: m[1],
    v: (m[2] ?? "")
      .trim()
      .split(/[\s,]+/)
      .map(Number),
  }));
  let straight = 0;
  let prev: number[] = cmds[0]?.v ?? [];
  for (const k of cmds.slice(1)) {
    const end = k.v.slice(-2);
    if (k.c === "L") straight++;
    else if (k.c === "C") {
      const [ax, ay, bx, by] = k.v as number[];
      const near = (x: number, y: number, q: number[]) =>
        Math.hypot(x - (q[0] as number), y - (q[1] as number)) < 0.01;
      if (near(ax as number, ay as number, prev) && near(bx as number, by as number, end)) straight++;
    }
    prev = end;
  }
  expect(straight).toBe(1);
});
