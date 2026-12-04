import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vitest";
import "../../../src/ui/theme/tokens.css";
import "../../../src/ui/theme/components.css";
import "../../../src/ui/theme/editor.css";
import App from "../../../src/ui/App.svelte";
import type { SimRuntime } from "../../../src/ui/sim-runtime";
import { TIME_SETTINGS_STORAGE_KEY } from "../../../src/ui/time-control";

// Task_24: Im Leitungs-Zeitraffer wird bei eingeschalteter Strömung keine Konvektion gerechnet. Das muss
// deutlich sichtbar sein: Warn-Toast mit Aktion „Zu „Transient“ wechseln“ beim Umschalten und beim Laden,
// Statusleisten-Badge in Warnstufe solange der Zustand gilt; ohne Strömung kein Hinweis.

let app: ReturnType<typeof mount> | null = null;
let host: HTMLElement | null = null;
let runtime: SimRuntime | null = null;

const memoryStorage = (init: Record<string, string> = {}) => {
  const map = new Map<string, string>(Object.entries(init));
  return {
    map,
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
  };
};

function start(storage = memoryStorage()) {
  host = document.createElement("div");
  host.style.width = "1440px";
  host.style.height = "900px";
  document.body.append(host);
  app = mount(App, {
    target: host,
    props: {
      storage,
      initialLocale: "de",
      autoplay: false,
      onRuntime: (rt: SimRuntime | null) => (runtime = rt),
    },
  });
  flushSync();
  return host;
}

afterEach(() => {
  if (app) unmount(app);
  host?.remove();
  app = null;
  host = null;
  runtime = null;
});

const waitFor = async (cond: () => boolean, ms = 30_000) => {
  const t0 = performance.now();
  while (!cond()) {
    if (performance.now() - t0 > ms) throw new Error("Zeitüberschreitung");
    await new Promise((r) => setTimeout(r, 25));
  }
};
const q = (el: HTMLElement, id: string) => el.querySelector<HTMLElement>(`[data-testid=${id}]`);

function choose(el: HTMLElement, select: string, value: string) {
  q(el, select)?.click();
  flushSync();
  el.querySelector<HTMLElement>(`[role=option][data-value="${value}"]`)?.click();
  flushSync();
}

async function loadFlowExample(el: HTMLElement) {
  await waitFor(() => q(el, "file-menu") !== null);
  q(el, "file-menu")?.click();
  flushSync();
  await waitFor(() => q(el, "file-gallery") !== null);
  q(el, "file-gallery")?.click();
  flushSync();
  await waitFor(() => q(el, "gallery-open-kanal") !== null);
  q(el, "gallery-open-kanal")?.click();
  flushSync();
}

describe("Hinweis „Konvektion nicht gerechnet“ (Task_24)", () => {
  it("Umschalten zeigt Toast und Warn-Badge; Aktion wechselt zu „Transient“, Hinweis verschwindet", async () => {
    const st = memoryStorage();
    const el = start(st);
    await waitFor(() => runtime !== null);
    expect(q(el, "convection-toast")).toBeNull(); // ohne Strömung kein Hinweis
    await loadFlowExample(el);
    await waitFor(() => q(el, "time-mode") !== null);
    expect(q(el, "convection-toast")).toBeNull(); // „Transient“: kein Hinweis
    choose(el, "time-mode", "conduction");
    await waitFor(() => q(el, "convection-toast") !== null);
    expect(q(el, "convection-toast")?.textContent).toContain("Konvektion");
    await waitFor(() => q(el, "flow-status")?.querySelector(".badge--warn") !== null);
    expect(q(el, "convection-flag")).not.toBeNull(); // dauerhaft neben der Betriebsart
    // Schließen: Toast weg, Kennzeichnung bleibt
    q(el, "convection-toast")?.querySelector<HTMLButtonElement>("button.icon-btn")?.click();
    flushSync();
    expect(q(el, "convection-toast")).toBeNull();
    expect(q(el, "convection-flag")).not.toBeNull();
    // erneut umschalten → Toast erscheint wieder
    choose(el, "time-mode", "transient");
    choose(el, "time-mode", "conduction");
    expect(q(el, "convection-toast")).not.toBeNull();
    q(el, "switch-transient")?.click();
    flushSync();
    expect(JSON.parse(st.map.get(TIME_SETTINGS_STORAGE_KEY) ?? "{}").timeMode).toBe("transient");
    expect(q(el, "convection-toast")).toBeNull();
    expect(q(el, "convection-flag")).toBeNull();
    await waitFor(() => q(el, "flow-status")?.querySelector(".badge--warn") === null);
  });

  it("gespeicherte Betriebsart „Leitungs-Zeitraffer“: Strömungsbeispiel öffnen zeigt den Hinweis sofort", async () => {
    const el = start(
      memoryStorage({
        [TIME_SETTINGS_STORAGE_KEY]: JSON.stringify({ speed: "max", timeMode: "conduction" }),
      }),
    );
    await waitFor(() => runtime !== null);
    expect(q(el, "convection-toast")).toBeNull(); // Startszene ohne Strömung
    await loadFlowExample(el);
    await waitFor(() => q(el, "convection-toast") !== null, 5_000);
    expect(q(el, "switch-transient")).not.toBeNull();
  });
});
