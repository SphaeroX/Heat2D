import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vitest";
import "../../../src/ui/theme/tokens.css";
import "../../../src/ui/theme/components.css";
import "../../../src/ui/theme/editor.css";
import App from "../../../src/ui/App.svelte";
import type { SimRuntime } from "../../../src/ui/sim-runtime";
import { VIEW_SETTINGS_STORAGE_KEY } from "../../../src/ui/view-settings";

// Task_83: Klick auf die Legende öffnet das Skalen-Popover (Automatisch/Fest, Min/Max in der Anzeigeeinheit,
// aktuellen Bereich übernehmen, zurücksetzen). Die feste Skala gilt je Größe, liegt in der Szene (Undo) und die
// Legende zeigt „fest“ mit den Grenzen. Alte Browser-Einstellung „fest“ wird verworfen.

let app: ReturnType<typeof mount> | null = null;
let host: HTMLElement | null = null;
let runtime: SimRuntime | null = null;
let doc: (() => unknown) | null = null;

const memoryStorage = (init: Record<string, string> = {}) => {
  const m = new Map<string, string>(Object.entries(init));
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    map: m,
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
      onRuntime: (rt: SimRuntime | null) => (runtime = rt),
      onApi: (api: { callSync: (n: string, p?: unknown) => { ok: boolean; value?: unknown } }) => {
        doc = () => api.callSync("scene.get").value;
      },
    },
  });
  return host;
}

afterEach(() => {
  if (app) unmount(app);
  host?.remove();
  app = null;
  host = null;
  runtime = null;
  doc = null;
});

const waitFor = async (cond: () => boolean, ms = 15_000) => {
  const t0 = performance.now();
  while (!cond()) {
    if (performance.now() - t0 > ms) throw new Error("Zeitüberschreitung");
    await new Promise((r) => setTimeout(r, 20));
  }
};
const q = <T extends Element = HTMLElement>(el: HTMLElement, sel: string) => {
  const r = el.querySelector<T & Element>(sel);
  if (!r) throw new Error(`${sel} fehlt`);
  return r as unknown as T;
};
const ticks = (el: HTMLElement) =>
  [...el.querySelectorAll(".legend .ticks span")].map((s) => s.textContent?.trim());
/** feste Skalen der Szene (scene.get) */
const scalesOf = () =>
  (doc?.() as { colorScales?: Record<string, { min: number; max: number }> } | undefined)?.colorScales;
const type = (inp: HTMLInputElement, v: string, key = "Enter") => {
  inp.value = v;
  inp.dispatchEvent(new Event("input", { bubbles: true }));
  inp.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
  flushSync();
};

describe("Skalen-Popover an der Legende", () => {
  it("öffnet beim Klick, Fest mit Min/Max → Legende zeigt die Grenzen, Esc schließt mit Fokus-Rückgabe", async () => {
    const el = start();
    await waitFor(() => ticks(el).at(-1) === "70");
    const lock = q<HTMLButtonElement>(el, ".legend button.range-lock");
    expect(lock.textContent).toContain("auto");
    expect(lock.getAttribute("aria-expanded")).toBe("false");
    lock.click();
    flushSync();
    // Klick friert nicht ein, sondern öffnet das Popover
    expect(lock.textContent).toContain("auto");
    const pop = q(el, "[data-testid=scale-popover]");
    expect(lock.getAttribute("aria-expanded")).toBe("true");
    expect(pop.textContent).toContain("°C");
    const min = q<HTMLInputElement>(pop, "input[data-testid=scale-min]");
    const max = q<HTMLInputElement>(pop, "input[data-testid=scale-max]");
    expect(min.value).toBe("20");
    expect(max.value).toBe("70");
    type(max, "100");
    await waitFor(() => ticks(el).at(-1) === "100");
    expect(lock.textContent).toContain("fest");
    expect(runtime?.visual.range).toEqual({ min: 293.15, max: 373.15 });
    expect(q(el, "[data-testid=legend-fixed]").textContent).toMatch(/20.*100/);
    expect(scalesOf()).toEqual({
      temperature: { min: 293.15, max: 373.15 },
    });
    // Esc schließt und gibt den Fokus an die Legende zurück
    pop.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    flushSync();
    expect(el.querySelector("[data-testid=scale-popover]")).toBeNull();
    expect(document.activeElement).toBe(lock);
  });

  it("je Größe eigene Skala, aktuellen Bereich übernehmen, Zurücksetzen, Undo stellt zurück", async () => {
    const el = start();
    await waitFor(() => ticks(el).at(-1) === "70");
    // öffnen (ein programmatischer Klick daneben schließt nicht – kein pointerdown)
    const open = () => {
      if (!el.querySelector("[data-testid=scale-popover]")) {
        q<HTMLButtonElement>(el, ".legend button.range-lock").click();
        flushSync();
      }
      return q(el, "[data-testid=scale-popover]");
    };
    // Temperatur: aktuellen Bereich übernehmen
    q<HTMLButtonElement>(open(), "[data-testid=scale-take]").click();
    flushSync();
    expect(scalesOf()).toEqual({
      temperature: { min: 293.15, max: 343.15 },
    });
    expect(q(el, ".legend button.range-lock").textContent).toContain("fest");
    // Energie hat eine eigene (automatische) Skala
    q<HTMLButtonElement>(el, "[data-testid=field-energy]").click();
    flushSync();
    await waitFor(() => q(el, ".legend-title").getAttribute("data-quantity") === "energy");
    expect(q(el, ".legend button.range-lock").textContent).toContain("auto");
    const pop = open();
    expect(pop.textContent).toMatch(/kJ\/m³|MJ\/m³/);
    q<HTMLButtonElement>(pop, "[data-testid=scale-fixed]").click();
    flushSync();
    type(q<HTMLInputElement>(pop, "input[data-testid=scale-min]"), "-50");
    type(q<HTMLInputElement>(pop, "input[data-testid=scale-max]"), "150");
    const cs = scalesOf();
    expect(cs?.temperature).toEqual({ min: 293.15, max: 343.15 });
    expect(cs?.energy?.min).toBeLessThan(cs?.energy?.max ?? 0);
    expect(q(el, ".legend button.range-lock").textContent).toContain("fest");
    // Zurücksetzen → automatisch, nur für die Energie
    q<HTMLButtonElement>(q(el, "[data-testid=scale-popover]"), "[data-testid=scale-reset]").click();
    flushSync();
    expect(scalesOf()).toEqual({
      temperature: { min: 293.15, max: 343.15 },
    });
    // zurück zur Temperatur: deren feste Skala gilt weiter
    q<HTMLButtonElement>(el, "[data-testid=field-temperature]").click();
    flushSync();
    expect(q(el, ".legend button.range-lock").textContent).toContain("fest");
    // Undo nimmt die Schritte einzeln zurück (Zurücksetzen, Max, Min, Fest …) bis zur automatischen Skala
    const undo = q<HTMLButtonElement>(el, "[data-testid=undo]");
    for (let i = 0; i < 10 && scalesOf(); i++) {
      undo.click();
      flushSync();
    }
    expect(scalesOf()).toBeUndefined();
    expect(q(el, ".legend button.range-lock").textContent).toContain("auto");
  });

  it("Anzeigeoptionen bedienen dieselbe Skala der angezeigten Größe", async () => {
    const el = start();
    await waitFor(() => ticks(el).at(-1) === "70");
    q<HTMLButtonElement>(el, "[data-testid=view-options]").click();
    flushSync();
    q<HTMLButtonElement>(el, ".ed-viewopts [data-testid=scale-fixed]").click();
    flushSync();
    type(q<HTMLInputElement>(el, ".ed-viewopts input[data-testid=range-max]"), "100");
    await waitFor(() => ticks(el).at(-1) === "100");
    expect(scalesOf()).toEqual({
      temperature: { min: 293.15, max: 373.15 },
    });
    expect(q(el, ".legend button.range-lock").textContent).toContain("fest");
    q<HTMLButtonElement>(el, ".ed-viewopts [data-testid=scale-auto]").click();
    flushSync();
    await waitFor(() => ticks(el).at(-1) === "70");
    expect(scalesOf()).toBeUndefined();
  });

  it("alte Browser-Einstellung „fest“ wird verworfen (Skala automatisch)", async () => {
    const el = start(
      memoryStorage({
        [VIEW_SETTINGS_STORAGE_KEY]: JSON.stringify({ rangeMode: "fixed", fixedMin: 280, fixedMax: 400 }),
      }),
    );
    await waitFor(() => ticks(el).at(-1) === "70");
    expect(q(el, ".legend button.range-lock").textContent).toContain("auto");
    expect(scalesOf()).toBeUndefined();
  });
});
