import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vitest";
import "../../../src/ui/theme/tokens.css";
import "../../../src/ui/theme/components.css";
import "../../../src/ui/theme/editor.css";
import type { HeatApi } from "../../../src/api/api";
import { GALLERY } from "../../../src/gallery/examples";
import App from "../../../src/ui/App.svelte";

// Task_21 in der App: Galerie öffnen, Beispiel laden; Smoke-Test jeder Galerie-Szene auf der GPU (inkl. Strömung):
// mindestens 100 Schritte ohne Warnung der Genauigkeitsampel; Validierungsfall aus der Tabelle ausführen.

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

function start() {
  host = document.createElement("div");
  host.style.width = "1440px";
  host.style.height = "900px";
  document.body.append(host);
  app = mount(App, {
    target: host,
    props: {
      storage: memoryStorage(),
      initialLocale: "de",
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

describe("Galerie in der App", () => {
  it("zeigt alle Beispiele nach Kategorien und öffnet eines", async () => {
    const el = start();
    await openGallery(el);
    expect(el.querySelectorAll("[data-testid=gallery-card]").length).toBe(GALLERY.length);
    q(el, "gallery-open-loeffel")?.click();
    flushSync();
    await waitFor(() => (el.textContent ?? "").includes("Löffel im heißen Tee"));
    expect(q(el, "gallery")).toBeNull();
  }, 60_000);

  it("Validierungstabelle: ISO 10211 Fall 1 und Sichtfaktor ausführen → erfüllt", async () => {
    const el = start();
    await waitFor(() => (q(el, "play") as HTMLButtonElement | null)?.disabled === false);
    await openGallery(el);
    q(el, "gallery-tab-validation")?.click();
    flushSync();
    for (const id of ["iso-1", "hottel-parallel"]) {
      q(el, `validation-run-${id}`)?.click();
      flushSync();
      await waitFor(() => q(el, `validation-${id}`)?.dataset.state === "done", 60_000, id);
      expect(q(el, `validation-${id}`)?.dataset.ok, id).toBe("true");
    }
  }, 120_000);
});

describe("Smoke-Test der Galerie-Szenen auf der GPU", () => {
  for (const g of GALLERY) {
    it(`${g.id}: ≥ 100 Schritte ohne Warnung der Genauigkeitsampel (coarse: nur Auflösung)`, async () => {
      start();
      await waitFor(() => api !== null);
      const a = api as HeatApi;
      const loaded = await a.call("scene.load", { scene: JSON.parse(g.file) });
      expect(loaded.ok).toBe(true);
      await a.call("sim.play");
      const status = () => (a.callSync("sim.status") as { value: { stepCount: number } }).value;
      await waitFor(() => status().stepCount >= 100, 90_000, `${g.id} Schritte`);
      // Bilanz liegt nach dem nächsten Diagnoseintervall vor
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
        `${g.id} Bilanz`,
      );
      if (g.coarse) {
        // Ausnahme (Freigabe des Nutzers 2026-12-04): nur die Auflösung darf warnen, alles andere muss gut sein
        for (const c of JSON.parse(checks) as { key: string; level: string }[])
          expect(c.level, `${g.id}: ${checks}`).toBe(c.key === "resolution" ? "warn" : "ok");
      } else expect(level, `${g.id}: ${checks}`).toBe("ok");
      const st = a.callSync("sim.status") as { value: { flow: { failed: boolean } | null } };
      expect(st.value.flow?.failed ?? false).toBe(false);
    }, 150_000);
  }
});
