import { type Browser, chromium, expect, type Page, test } from "@playwright/test";

// Task_68: Startzeit gegen den Produktions-Build (Projekt „pwa“, vite preview). Je Probe ein frisch gestarteter
// Browser (kalter GPU-Prozess, leeres Profil), gemessen ab Navigationsbeginn (performance.timeOrigin):
// - erstes Feldbild: Marke `heat2d:first-field` (onSubmittedWorkDone des ersten Darstellungsauftrags),
// - Stillstand: größter Abstand der requestAnimationFrame-Aufrufe von 300 ms nach Navigationsbeginn bis 3 s nach
//   dem ersten Feldbild (Befund Task_67: einmal ≈ 1,7 s, während der GPU-Prozess Pipelines synchron übersetzte),
// - Szenenwechsel: Zeit vom Klick auf „Kanal mit Hindernis“ (Galerie) bis zum ersten Strömungsteilschritt, Marke
//   `heat2d:first-flow-substep` (onSubmittedWorkDone des ersten Batches mit Strömungsteilschritt),
// - Neu laden im selben Browser (gleiches Profil): erstes Feldbild,
// - erster Besuch bei laufendem Browser (warmer GPU-Prozess, neues Profil): erstes Feldbild – der übliche Fall.
// Vorab ein Aufwärmstart (nicht gewertet, nur ausgegeben): Der erste Start nach einem Build- oder Treiberwechsel war
// in Messungen bis zu ≈ 5 s langsam (Shader-Cache des Grafiktreibers vermutet). Die Messung braucht eine sonst
// untätige GPU – andere GPU-Last (z. B. ein laufender Browser des Nutzers) verfälscht sie um ein Mehrfaches.
// Vergleich im selben Lauf: jede Probe auch mit `?warmup=off` (synchroner Weg wie vor Task_68, abwechselnd), damit
// die Kriterien unabhängig vom Zustand der Maschine gelten (Mediane): erstes Feldbild kalt und erster
// Strömungsteilschritt ≤ 0,7 × synchron, größter rAF-Abstand ≤ max(100 ms, ¼ des synchronen). Ausgegeben
// werden auch die Ausgangswerte vor Task_68 (BASELINE, RTX 4080 Laptop, untätige GPU). Nur auf echter GPU geprüft
// (Software-Adapter: nur Ausgabe). Messwerte: `npx playwright test --project=pwa tests/e2e/pwa/startup.bench.spec.ts`.

const SAMPLES = 3;
/** Ausgangswerte vor Task_68 (ms, Median aus 3 kalten Starts, untätige GPU) – siehe docs/architecture.md */
const BASELINE = { firstField: 2469, firstFlow: 1485, warmField: 2010, gap: 1667 };
/** größter zulässiger rAF-Abstand nach dem Start (ms), sofern der synchrone Weg im selben Lauf nicht viel schlechter ist */
const MAX_GAP_MS = 100;
const software = process.env.HEAT2D_WEBGPU === "swiftshader" || process.platform !== "win32";

test.use({ locale: "de-DE", serviceWorkers: "block" });

const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] ?? Number.NaN;

async function markTime(page: Page, name: string, timeout = 60_000): Promise<number> {
  await page.waitForFunction((n) => performance.getEntriesByName(n, "mark").length > 0, name, { timeout });
  return page.evaluate((n) => performance.getEntriesByName(n, "mark")[0]?.startTime ?? Number.NaN, name);
}

/** größter rAF-Abstand im Fenster [from, to] (ms ab Navigationsbeginn), aus dem früh gestarteten Rekorder */
async function maxGap(page: Page, from: number, to: number): Promise<number> {
  return page.evaluate(
    ([a, b]) => {
      const ts = (window as unknown as { __raf: number[] }).__raf.filter((t) => t >= a && t <= b);
      let g = 0;
      for (let k = 1; k < ts.length; k++) g = Math.max(g, (ts[k] as number) - (ts[k - 1] as number));
      return g;
    },
    [from, to] as const,
  );
}

interface Sample {
  field: number;
  gap: number;
  flow: number;
  reload: number;
  warm: number;
}

/** eine Probe: frischer Browser, erstes Feldbild, Stillstand, Szenenwechsel, Neu laden, zweites Profil */
async function sample(launch: object, url: string): Promise<Sample> {
  const browser: Browser = await chromium.launch({ ...launch, headless: true });
  try {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "de-DE" });
    // rAF-Rekorder ab dem ersten Skript der Seite
    await ctx.addInitScript(() => {
      const w = window as unknown as { __raf: number[] };
      w.__raf = [];
      const tick = (t: number) => {
        w.__raf.push(t);
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    const page = await ctx.newPage();
    await page.goto(url);
    const field = await markTime(page, "heat2d:first-field");
    await page.waitForTimeout(3000);
    const gap = await maxGap(page, 300, field + 3000);
    // Szenenwechsel auf eine strömende Szene: Zeit vom Klick bis zum ersten Strömungsteilschritt
    await page.getByTestId("file-menu").click();
    await page.getByTestId("file-gallery").click();
    const open = page.getByTestId("gallery-open-kanal");
    await open.waitFor();
    const t0 = await page.evaluate(() => performance.now());
    await open.click();
    const flow = (await markTime(page, "heat2d:first-flow-substep")) - t0;
    // Neu laden (gleiches Profil)
    await page.reload();
    const reload = await markTime(page, "heat2d:first-field");
    await ctx.close();
    // erster Besuch bei laufendem Browser: neues Profil (eigener Pipeline-Zwischenspeicher), GPU-Prozess warm
    const ctx2 = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "de-DE" });
    const page2 = await ctx2.newPage();
    await page2.goto(url);
    const warm = await markTime(page2, "heat2d:first-field");
    await ctx2.close();
    return { field, gap, flow, reload, warm };
  } finally {
    await browser.close();
  }
}

test("Start: erstes Feldbild, kein Stillstand, Szenenwechsel auf Strömung, Neu laden", async ({
  browserName,
}, info) => {
  test.setTimeout(600_000);
  expect(browserName).toBe("chromium");
  const launch = info.project.use.launchOptions ?? {};
  const baseURL = info.project.use.baseURL as string;
  const syncURL = new URL("?warmup=off", baseURL).toString();
  // Aufwärmstart (nicht gewertet)
  {
    const browser = await chromium.launch({ ...launch, headless: true });
    try {
      const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
      await page.goto(baseURL);
      const f0 = await markTime(page, "heat2d:first-field");
      await page.waitForTimeout(3000);
      console.log(`[startup] Aufwärmstart: erstes Feldbild ${f0.toFixed(0)} ms`);
    } finally {
      await browser.close();
    }
  }
  const fast: Sample[] = [];
  const slow: Sample[] = [];
  for (let k = 0; k < SAMPLES; k++) {
    fast.push(await sample(launch, baseURL));
    slow.push(await sample(launch, syncURL));
  }
  const list = (xs: Sample[], key: keyof Sample) => xs.map((x) => x[key].toFixed(0)).join(", ");
  const med = (xs: Sample[], key: keyof Sample) => median(xs.map((x) => x[key]));
  const line = (name: string, xs: Sample[]) =>
    `[startup] ${name}: erstes Feldbild ${med(xs, "field").toFixed(0)} ms (${list(xs, "field")}), ` +
    `größter rAF-Abstand bis 3 s danach ${list(xs, "gap")} ms, ` +
    `erster Strömungsteilschritt nach Galerie-Klick ${med(xs, "flow").toFixed(0)} ms (${list(xs, "flow")}), ` +
    `Neu laden ${med(xs, "reload").toFixed(0)} ms (${list(xs, "reload")}), ` +
    `laufender Browser, neues Profil ${med(xs, "warm").toFixed(0)} ms (${list(xs, "warm")})`;
  console.log(line("vorgebaut", fast));
  console.log(line("synchron (?warmup=off)", slow));
  console.log(
    `[startup] Ausgang vor Task_68 (untätige GPU): erstes Feldbild ${BASELINE.firstField} ms, Strömung ${BASELINE.firstFlow} ms, ` +
      `laufender Browser ${BASELINE.warmField} ms, rAF-Abstand ${BASELINE.gap} ms`,
  );
  expect(med(fast, "field")).toBeGreaterThan(0);
  expect(med(fast, "flow")).toBeGreaterThan(0);
  if (!software) {
    expect(med(fast, "field")).toBeLessThanOrEqual(0.7 * med(slow, "field"));
    expect(med(fast, "flow")).toBeLessThanOrEqual(0.7 * med(slow, "flow"));
    // Mediane: eine einzelne Probe in einem Lastmoment der Maschine entscheidet nicht
    expect(med(fast, "gap")).toBeLessThanOrEqual(Math.max(MAX_GAP_MS, 0.25 * med(slow, "gap")));
  }
});
