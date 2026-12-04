import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vitest";
import "../../../src/ui/theme/tokens.css";
import "../../../src/ui/theme/components.css";
import "../../../src/ui/theme/editor.css";
import type { HeatApi } from "../../../src/api/api";
import App from "../../../src/ui/App.svelte";
import { HISTORY_STORAGE_KEY } from "../../../src/ui/history-settings";
import { de } from "../../../src/ui/i18n/de";

// Task_26 in der Oberfläche: Zeitleiste neben der Zeitsteuerung (nur angehalten bedienbar), Schritt zurück,
// Komma/Pfeile, Graph-Cursor, Hinweis beim Verwerfen der Zukunft, Budget-Einstellung (heat2d.history).

let app: ReturnType<typeof mount> | null = null;
let host: HTMLElement | null = null;

const memoryStorage = () => {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
  };
};

function start(props: Record<string, unknown> = {}, storage = memoryStorage()) {
  host = document.createElement("div");
  host.style.width = "1440px";
  host.style.height = "900px";
  document.body.append(host);
  app = mount(App, { target: host, props: { storage, initialLocale: "de", autoplay: true, ...props } });
  flushSync();
  return host;
}

afterEach(() => {
  if (app) unmount(app);
  host?.remove();
  app = null;
  host = null;
});

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const waitFor = async (cond: () => boolean, ms = 20_000) => {
  const t0 = performance.now();
  while (!cond()) {
    if (performance.now() - t0 > ms) throw new Error("Zeitüberschreitung");
    await sleep(25);
  }
};
const q = <T extends HTMLElement = HTMLElement>(el: Element, id: string) =>
  el.querySelector<T>(`[data-testid="${id}"]`);
const key = (k: string, extra: KeyboardEventInit = {}) => {
  window.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, ...extra }));
  flushSync();
};
const range = (el: Element) => q<HTMLInputElement>(el, "history-range") as HTMLInputElement;
const simTime = (el: Element) => q(el, "sim-time")?.textContent ?? "";

for (const cpu of [false, true]) {
  describe(`Zeitleiste (${cpu ? "CPU-Modus" : "GPU"})`, () => {
    it("angehalten spulen mit Regler, Komma, Pfeilen und Knopf; Graph-Cursor; Hinweis beim Weiterrechnen", async () => {
      let api: HeatApi | null = null;
      const el = start({ ...(cpu ? { nav: {} } : {}), onApi: (a: HeatApi) => (api = a) });
      await waitFor(() => api !== null);
      // Sensor, damit der Graph Daten (und damit den Cursor) hat
      await (api as unknown as HeatApi).call("sensor.add", { kind: "thermometer", x: "100 mm", y: "50 mm" });
      await waitFor(() => range(el) !== null);
      expect(range(el).disabled).toBe(true); // läuft: nicht bedienbar
      await sleep(1500);
      key(" "); // Pause
      await waitFor(() => !range(el).disabled && Number(range(el).max) >= 1, 20_000);
      await sleep(500); // Eintrag beim Anhalten abwarten
      const top = Number(range(el).max);
      expect(Number(range(el).value)).toBe(top);
      expect(q(el, "history-readout")?.textContent).toContain(de["history.live"]);
      const t0 = simTime(el);

      key(",");
      await waitFor(() => Number(range(el).value) === top - 1);
      await waitFor(() => simTime(el) !== t0);
      expect(q(el, "history-readout")?.textContent).toMatch(/−/);
      expect(q(el, "graph-cursor")).not.toBeNull();

      key("ArrowRight"); // ohne Auswahl: vor
      await waitFor(() => Number(range(el).value) === top);
      (q(el, "history-back") as HTMLButtonElement).click();
      await waitFor(() => Number(range(el).value) === top - 1);

      const r = range(el);
      r.value = "0";
      r.dispatchEvent(new Event("input", { bubbles: true }));
      await waitFor(() => Number(range(el).value) === 0);

      key(" "); // weiterrechnen ab hier
      await waitFor(() => q(el, "history-discarded") !== null);
      expect(q(el, "history-discarded")?.textContent).toContain(de["history.discardedTitle"]);
    }, 60_000);
  });
}

describe("Verlaufs-Einstellung", () => {
  it("Aus: Zeitleiste zeigt den Grund; Auswahl schreibt heat2d.history", async () => {
    const storage = memoryStorage();
    storage.setItem(HISTORY_STORAGE_KEY, "off");
    const el = start({ autoplay: false }, storage);
    await waitFor(() => q(el, "history-off") !== null);
    expect(q(el, "history-off")?.getAttribute("title")).toBe(de["history.offHint"]);
    const sel = q(el, "history-budget") as HTMLElement;
    sel.click();
    flushSync();
    (
      (sel.parentElement as HTMLElement).querySelector('[role=option][data-value="128"]') as HTMLElement
    ).click();
    flushSync();
    expect(storage.map.get(HISTORY_STORAGE_KEY)).toBe("128");
    await waitFor(() => range(el) !== null);
  });
});
