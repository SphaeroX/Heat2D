import { readdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";

// E2E (Task_68): Dialoge, Galerie, Bericht, CPU-Laufzeit u. a. sind eigene Chunks. Offline ab dem ersten Besuch
// heißt dann: Der Service Worker hält jeden Chunk des Builds vor, und Dialoge öffnen offline ohne vorheriges
// Laden. Gegen den Produktions-Build (Projekt „pwa“).

test.use({ locale: "de-DE", serviceWorkers: "allow" });

test("alle Chunks offline aus dem Vorab-Cache; Dialoge öffnen offline", async ({ page, context }) => {
  test.setTimeout(120_000);
  await page.goto("/");
  await expect(page.getByTestId("play")).toBeEnabled({ timeout: 30_000 });
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) {
      await new Promise<void>((r) =>
        navigator.serviceWorker.addEventListener("controllerchange", () => r(), { once: true }),
      );
    }
  });
  await context.setOffline(true);
  // jede JS-Datei des Builds kommt offline (Vorab-Cache vollständig)
  const files = readdirSync(join(process.cwd(), "dist", "assets")).filter((f) => f.endsWith(".js"));
  expect(files.length).toBeGreaterThan(10);
  const failed = await page.evaluate(async (names) => {
    const bad: string[] = [];
    for (const n of names) {
      const r = await fetch(new URL(`assets/${n}`, location.href)).catch(() => null);
      if (!r?.ok) bad.push(n);
    }
    return bad;
  }, files);
  expect(failed).toEqual([]);
  // frisch geladene Seite offline: Dialoge öffnen (Chunks noch nicht geladen, sofern nicht vorab geladen)
  await page.reload();
  await expect(page.getByTestId("play")).toBeEnabled({ timeout: 30_000 });
  await page.getByTestId("file-menu").click();
  await page.getByTestId("file-share").click();
  await expect(page.getByTestId("share-dialog")).toBeVisible();
  await page.getByTestId("share-close").click();
  await page.getByTestId("edit-menu").click();
  await page.getByTestId("edit-transform-all").click();
  await expect(page.getByTestId("xform-dialog")).toBeVisible();
  await page.getByTestId("xform-close").click();
  await page.getByTestId("file-menu").click();
  await page.getByTestId("file-optimize").click();
  await expect(page.getByTestId("optimize-dialog")).toBeVisible();
  await page.getByTestId("optimize-close").click();
  await page.getByTestId("file-menu").click();
  await page.getByTestId("file-gallery").click();
  await page.getByTestId("gallery-open-kanal").click();
  await expect(page.getByTestId("gallery")).toHaveCount(0);
  await context.setOffline(false);
});
