import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vitest";
import "../../../src/ui/theme/tokens.css";
import "../../../src/ui/theme/components.css";
import "../../../src/ui/theme/editor.css";
import App from "../../../src/ui/App.svelte";
import { DISPLAY_UNITS_STORAGE_KEY } from "../../../src/ui/display-units";
import type { SimRuntime } from "../../../src/ui/sim-runtime";
import { VIEW_SETTINGS_STORAGE_KEY } from "../../../src/ui/view-settings";

// Task_10: Ansicht-Leiste (Farbskala, Schalter, Anzeigeoptionen), Legende mit Einheit und
// automatischen Grenzen, Anbindung an die Laufzeit (Overlay-Einstellungen).

let app: ReturnType<typeof mount> | null = null;
let host: HTMLElement | null = null;
let runtime: SimRuntime | null = null;

function start(storage: ReturnType<typeof memoryStorage>, extra: Record<string, unknown> = {}) {
  host = document.createElement("div");
  host.style.width = "1440px";
  host.style.height = "900px";
  document.body.append(host);
  app = mount(App, {
    target: host,
    props: { storage, initialLocale: "de", onRuntime: (rt: SimRuntime | null) => (runtime = rt), ...extra },
  });
  return host;
}

afterEach(() => {
  if (app) unmount(app);
  host?.remove();
  app = null;
  host = null;
  runtime = null;
});

const waitFor = async (cond: () => boolean, ms = 15_000) => {
  const t0 = performance.now();
  while (!cond()) {
    if (performance.now() - t0 > ms) throw new Error("Zeitüberschreitung");
    await new Promise((r) => setTimeout(r, 20));
  }
};

const memoryStorage = (init: Record<string, string> = {}) => {
  const m = new Map<string, string>(Object.entries(init));
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    map: m,
  };
};

const q = <T extends Element = HTMLElement>(el: HTMLElement, sel: string) => {
  const r = el.querySelector<T & Element>(sel);
  if (!r) throw new Error(`${sel} fehlt`);
  return r as unknown as T;
};
const ticks = (el: HTMLElement) =>
  [...el.querySelectorAll(".legend .ticks span")].map((s) => s.textContent?.trim());

describe("Visualisierung im Editor", () => {
  it("Legende zeigt Einheit °C bzw. K und automatische Grenzen aus dem Feld", async () => {
    const el = start(memoryStorage());
    await waitFor(() => runtime !== null && el.querySelector(".legend .ticks span") !== null);
    expect(q(el, ".legend-title").textContent).toContain("°C");
    // Beispielszene: Heizkörper 70 °C → automatischer Bereich 20…70 °C (Mindestspanne/Rundung)
    await waitFor(() => ticks(el).at(-1) === "70" && ticks(el)[0] === "20");
    unmount(app as never);
    host?.remove();
    app = null;
    const el2 = start(
      memoryStorage({ [DISPLAY_UNITS_STORAGE_KEY]: JSON.stringify({ temperature: "K", power: "W/m" }) }),
    );
    await waitFor(() => el2.querySelector(".legend .ticks span") !== null);
    expect(q(el2, ".legend-title").textContent).toContain("K");
    expect(q(el2, ".legend-title").textContent).not.toContain("°C");
    await waitFor(() => Number(ticks(el2)[0]?.replace(",", ".")) >= 290);
  });

  it("Farbskala wählbar: Legende und Laufzeit folgen, Einstellung wird gespeichert", async () => {
    const st = memoryStorage();
    const el = start(st);
    await waitFor(() => runtime !== null);
    const btn = q<HTMLButtonElement>(el, "[data-testid=colormap]");
    btn.click();
    flushSync();
    const opt = q(el, '[role=option][data-value="viridis"]');
    opt.click();
    flushSync();
    expect(btn.textContent).toContain("Viridis");
    // Verlauf der Legende beginnt mit der ersten Viridis-Stützstelle
    expect(q(el, ".legend .ramp").getAttribute("style")).toContain("rgb(68, 1, 84)");
    expect(runtime?.visual.colormap).toBe("viridis");
    expect(JSON.parse(st.map.get(VIEW_SETTINGS_STORAGE_KEY) ?? "{}").colormap).toBe("viridis");
  });

  it("Schalter Isothermen/Wärmestrom schalten die Overlays der Laufzeit; Stromlinien deaktiviert", async () => {
    const el = start(memoryStorage());
    await waitFor(() => runtime !== null);
    const iso = q(el, "[data-testid=switch-isotherms]");
    const flux = q(el, "[data-testid=switch-heatflow]");
    expect(iso.getAttribute("aria-checked")).toBe("true");
    expect(runtime?.visual.isotherms).not.toBeNull();
    iso.click();
    flushSync();
    expect(iso.getAttribute("aria-checked")).toBe("false");
    expect(runtime?.visual.isotherms).toBeNull();
    expect(el.querySelector(".legend-extra [data-testid=legend-iso]")).toBeNull();
    flux.click();
    flushSync();
    expect(runtime?.visual.arrows).toBeNull();
    expect(q(el, "[data-testid=switch-streamlines]").getAttribute("aria-disabled")).toBe("true");
    // Tastatur: Leertaste auf dem Schalter schaltet ihn (nicht Start/Pause)
    const running = runtime?.isRunning;
    iso.focus();
    iso.dispatchEvent(new KeyboardEvent("keydown", { key: " ", bubbles: true }));
    flushSync();
    expect(iso.getAttribute("aria-checked")).toBe("true");
    expect(runtime?.isRunning).toBe(running);
  });

  it("Bereich festhalten über die Legende und feste Grenzen im Optionen-Popover", async () => {
    const st = memoryStorage();
    const el = start(st);
    await waitFor(() => ticks(el).at(-1) === "70");
    const lock = q<HTMLButtonElement>(el, ".legend button.range-lock");
    expect(lock.textContent).toContain("auto");
    // Task_83: Klick öffnet das Skalen-Popover, „Fest“ hält den aktuellen Bereich in der Szene fest
    lock.click();
    flushSync();
    expect(lock.textContent).toContain("auto");
    const pop = q(el, "[data-testid=scale-popover]");
    q<HTMLButtonElement>(pop, "[data-testid=scale-fixed]").click();
    flushSync();
    expect(lock.textContent).toContain("fest");
    expect(lock.getAttribute("data-fixed")).toBe("true");
    expect(runtime?.visual.range.min).toBeCloseTo(293.15, 6);
    expect(runtime?.visual.range.max).toBeCloseTo(343.15, 6);
    // nicht mehr als Browser-Einstellung gespeichert
    const saved = JSON.parse(st.map.get(VIEW_SETTINGS_STORAGE_KEY) ?? "{}");
    expect(saved.rangeMode).not.toBe("fixed");
    pop.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    flushSync();
    expect(el.querySelector("[data-testid=scale-popover]")).toBeNull();
    // Popover: Maximum auf 100 °C setzen
    q<HTMLButtonElement>(el, "[data-testid=view-options]").click();
    flushSync();
    const max = q<HTMLInputElement>(el, "input[data-testid=range-max]");
    max.value = "100";
    max.dispatchEvent(new Event("input", { bubbles: true }));
    max.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    flushSync();
    await waitFor(() => ticks(el).at(-1) === "100");
    expect(runtime?.visual.range.max).toBeCloseTo(373.15, 6);
    // Esc schließt das Popover
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    flushSync();
    expect(el.querySelector(".ed-viewopts")).toBeNull();
  });

  it("Pfeillegende mit Referenzbetrag und Längenart", async () => {
    const el = start(memoryStorage());
    await waitFor(
      () => el.querySelector("[data-testid=legend-arrow]")?.textContent?.includes("W/m²") ?? false,
    );
    expect(q(el, "[data-testid=legend-arrow]").textContent).toContain("log.");
    expect(q(el, "[data-testid=legend-iso]").textContent).toMatch(/alle \d+(,\d+)? K/);
  });
});
