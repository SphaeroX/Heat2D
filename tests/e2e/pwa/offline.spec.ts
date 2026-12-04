import { expect, test } from "@playwright/test";

// E2E (Task_22): installierbare PWA. Gegen den Produktions-Build (vite preview, Projekt „pwa“): Manifest mit
// Icons, Service Worker übernimmt die Seite, danach startet die App offline (Neu laden ohne Netz) und rechnet.

test.use({ locale: "de-DE", serviceWorkers: "allow" });

test("Manifest und Icons", async ({ page, request }) => {
  await page.goto("/");
  const href = await page.locator('link[rel="manifest"]').getAttribute("href");
  expect(href).toBeTruthy();
  const res = await request.get(new URL(href as string, page.url()).toString());
  expect(res.ok()).toBe(true);
  const m = await res.json();
  expect(m.name).toBe("Heat2D");
  expect(m.display).toBe("standalone");
  const sizes = (m.icons as { sizes: string; purpose?: string }[]).map(
    (i) => `${i.sizes}${i.purpose ? `:${i.purpose}` : ""}`,
  );
  expect(sizes).toEqual(expect.arrayContaining(["192x192", "512x512", "512x512:maskable"]));
});

test("lädt offline nach einmaligem Besuch", async ({ page, context }) => {
  test.setTimeout(120_000);
  await page.goto("/");
  await expect(page.getByTestId("play")).toBeEnabled({ timeout: 30_000 });
  // Service Worker aktiv und Seite kontrolliert (Vorab-Cache vollständig)
  await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) {
      await new Promise<void>((r) =>
        navigator.serviceWorker.addEventListener("controllerchange", () => r(), { once: true }),
      );
    }
    return reg.active?.state;
  });
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByTestId("play")).toBeEnabled({ timeout: 30_000 });
  await expect(page.getByTestId("sim-time")).not.toHaveText("00:00:00,0", { timeout: 30_000 });
  // Beispiel-Szene aus dem Cache (Galerie) offline öffnen
  await page.getByTestId("file-menu").click();
  await page.getByTestId("file-gallery").click();
  await page.getByTestId("gallery-open-loeffel").click();
  await expect(page.getByText("Löffel im heißen Tee").first()).toBeVisible();
  // Bericht offline (Task_29): pdfmake-Chunk und Schrift (ttf) kommen aus dem Vorab-Cache
  await page.evaluate(() => {
    Object.defineProperty(window, "showSaveFilePicker", { value: undefined, configurable: true });
  });
  await page.getByTestId("file-menu").click();
  await page.getByTestId("file-report").click();
  for (const f of ["pdf", "html"] as const) {
    await page.getByTestId("report-format").selectOption(f);
    const [dl] = await Promise.all([page.waitForEvent("download"), page.getByTestId("report-save").click()]);
    expect(dl.suggestedFilename().endsWith(`.${f}`)).toBe(true);
  }
  await context.setOffline(false);
});
