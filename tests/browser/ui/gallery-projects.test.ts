import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vitest";
import "../../../src/ui/theme/tokens.css";
import "../../../src/ui/theme/components.css";
import "../../../src/ui/theme/editor.css";
import type { HeatApi } from "../../../src/api/api";
import { parseProject } from "../../../src/core/project/serialize";
import { GALLERY } from "../../../src/gallery/examples";
import App from "../../../src/ui/App.svelte";

// Task_56 in der App: Projektbeispiele der Galerie tragen ein Badge „n Varianten“ und öffnen das ganze Projekt
// (Variantenleiste mit allen Varianten, aktive laut Datei) – wie „Datei → Öffnen“. Smoke-Test jeder Variante
// auf der GPU: ≥ 100 Schritte ohne Warnung der Genauigkeitsampel.

let app: ReturnType<typeof mount> | null = null;
let host: HTMLElement | null = null;
let api: HeatApi | null = null;

const memoryStorage = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
};
const q = (el: HTMLElement, id: string) => el.querySelector<HTMLElement>(`[data-testid=${id}]`);
const waitFor = async (cond: () => boolean, ms = 30_000, what = "") => {
  const t0 = performance.now();
  while (!cond()) {
    if (performance.now() - t0 > ms) throw new Error(`Zeitüberschreitung ${what}`);
    await new Promise((r) => setTimeout(r, 50));
  }
};

function start(locale: "de" | "en" = "de") {
  host = document.createElement("div");
  host.style.width = "1440px";
  host.style.height = "900px";
  document.body.append(host);
  app = mount(App, {
    target: host,
    props: {
      storage: memoryStorage(),
      initialLocale: locale,
      autoplay: true,
      onApi: (a: HeatApi) => (api = a),
    },
  });
  return host;
}

afterEach(() => {
  if (app) unmount(app);
  host?.remove();
  app = null;
  host = null;
  api = null;
});

async function openGallery(el: HTMLElement) {
  await waitFor(() => q(el, "file-menu") !== null);
  q(el, "file-menu")?.click();
  flushSync();
  await waitFor(() => q(el, "file-gallery") !== null);
  q(el, "file-gallery")?.click();
  flushSync();
  await waitFor(() => q(el, "gallery") !== null);
}

const projects = GALLERY.filter((g) => g.project !== undefined);

describe("Galerie: Projektbeispiele", () => {
  it("Kategorie „Varianten und Optimierung“, Badge „n Varianten“ nur an Projekten", async () => {
    const el = start();
    await openGallery(el);
    expect(el.textContent).toContain("Varianten und Optimierung");
    const badges = [...el.querySelectorAll<HTMLElement>("[data-testid=gallery-cases]")];
    expect(badges.map((b) => b.dataset.example)).toEqual(projects.map((g) => g.id));
    for (const b of badges) {
      const g = projects.find((x) => x.id === b.dataset.example);
      const n = parseProject(g?.project as string).cases.length;
      expect(b.textContent?.trim()).toBe(`${n} Varianten`);
    }
  }, 60_000);

  it("englisch: Badge „n variants“", async () => {
    const el = start("en");
    await openGallery(el);
    expect(el.textContent).toContain("Variants and optimisation");
    expect(q(el, "gallery-cases")?.textContent?.trim()).toBe("3 variants");
  }, 60_000);

  for (const g of projects)
    it(`${g.id}: „Öffnen“ lädt das Projekt mit allen Varianten`, async () => {
      const el = start();
      await openGallery(el);
      q(el, `gallery-open-${g.id}`)?.click();
      flushSync();
      const p = parseProject(g.project as string);
      await waitFor(
        () => el.querySelectorAll("[data-testid=case-tab]").length === p.cases.length,
        30_000,
        "Leiste",
      );
      expect(q(el, "gallery")).toBeNull();
      const tabs = [...el.querySelectorAll<HTMLElement>("[data-testid=case-tab]")];
      expect(
        tabs.map((t) => t.textContent ?? "").every((t, i) => t.includes(p.cases[i]?.name as string)),
      ).toBe(true);
      const a = api as HeatApi;
      const list = a.callSync("case.list") as { value: { active: string; cases: { id: string }[] } };
      expect(list.value.active).toBe(p.active);
      expect(list.value.cases.map((c) => c.id)).toEqual(p.cases.map((c) => c.id));
    }, 60_000);
});

describe("Smoke-Test jeder Variante der Projektbeispiele auf der GPU", () => {
  for (const g of projects)
    for (const c of parseProject(g.project as string).cases)
      it(`${g.id}/${c.id}: ≥ 100 Schritte ohne Warnung der Genauigkeitsampel`, async () => {
        start();
        await waitFor(() => api !== null);
        const a = api as HeatApi;
        expect((await a.call("scene.load", { scene: JSON.parse(JSON.stringify(c.scene)) })).ok).toBe(true);
        await a.call("sim.play");
        const status = () => (a.callSync("sim.status") as { value: { stepCount: number } }).value;
        await waitFor(() => status().stepCount >= 100, 90_000, `${g.id}/${c.id} Schritte`);
        let level = "";
        let checks = "";
        await waitFor(
          () => {
            const b = a.callSync("balance.get") as {
              value: { relError?: number; accuracy: { level: string; checks: unknown } | null };
            };
            level = b.value.accuracy?.level ?? "";
            checks = JSON.stringify(b.value.accuracy?.checks);
            return b.value.relError !== undefined && level !== "none" && level !== "";
          },
          30_000,
          `${g.id}/${c.id} Bilanz`,
        );
        expect(level, `${g.id}/${c.id}: ${checks}`).toBe("ok");
      }, 150_000);
});
