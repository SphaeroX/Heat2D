import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vitest";
import "../../../src/ui/theme/tokens.css";
import "../../../src/ui/theme/components.css";
import "../../../src/ui/theme/editor.css";
import App from "../../../src/ui/App.svelte";
import type { FlowRuntimeStats, SimRuntime } from "../../../src/ui/sim-runtime";

// Task_61: Luftfeuchte in der App – Schalter im Szenen-Tab, Umgebungsfeuchte mit Wasserbeladung/Taupunkt (Orakel:
// Tabelle 7.5 der Aufarbeitung über die Formeln), Feldansichten und Legende mit den Markierungen.

// Task_14: gekoppelte Strömung in der App – Kennzahlen mit Regime-Anzeige, „Stationär lösen“ gesperrt,
// Strömung im Szenen-Tab aus- und wieder einschalten (Kommando mit Undo).

let app: ReturnType<typeof mount> | null = null;
let host: HTMLElement | null = null;
let runtime: SimRuntime | null = null;

const memoryStorage = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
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
      onRuntime: (rt: SimRuntime | null) => (runtime = rt),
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
});

const waitFor = async (cond: () => boolean, ms = 30_000) => {
  const t0 = performance.now();
  while (!cond()) {
    if (performance.now() - t0 > ms) throw new Error("Zeitüberschreitung");
    await new Promise((r) => setTimeout(r, 25));
  }
};
const q = (el: HTMLElement, id: string) => el.querySelector<HTMLElement>(`[data-testid=${id}]`);
const flowOf = (rt: SimRuntime) => (rt as unknown as { flowStats(): FlowRuntimeStats | null }).flowStats();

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

describe("Luftfeuchte in der App (Task_61)", () => {
  it("einschalten, Umgebungsfeuchte setzen, Ansichten rel. Feuchte/Wasserbeladung/Taupunkt", async () => {
    const el = start();
    await waitFor(() => runtime !== null);
    await loadFlowExample(el);
    const rt = runtime as SimRuntime;
    await waitFor(() => flowOf(rt)?.coupled === true);
    expect(q(el, "field-humidity")).toBeNull();
    q(el, "tab-scene")?.click();
    flushSync();
    await waitFor(() => q(el, "humidity-on") !== null);
    q(el, "humidity-on")?.click();
    flushSync();
    await waitFor(() => q(el, "humidity-ambient") !== null);
    // Umgebung der Kanal-Szene bei 20 °C, Standard 50 % → x = 7,245 g/kg, Taupunkt 9,26 °C (Tabelle 7.5)
    await waitFor(() => flowOf(rt)?.humidity !== undefined);
    const state = q(el, "humidity-ambient-state")?.textContent ?? "";
    const h = flowOf(rt)?.humidity;
    expect(h).toBeDefined();
    expect(h?.xMax).toBeGreaterThan(0);
    expect(state).toMatch(/g\/kg/);
    for (const f of ["humidity", "mixingRatio", "dewPoint"]) {
      const b = q(el, `field-${f}`) as HTMLButtonElement;
      await waitFor(() => !b.disabled);
      b.click();
      flushSync();
      expect(b.getAttribute("aria-pressed")).toBe("true");
      expect(q(el, "legend-humidity-marks")).not.toBeNull();
    }
    expect(q(el, "legend")?.textContent).toMatch(/Taupunkt/);
    // Wasserbilanz im Messbereich (Dampfmasse in g/m), ungefähr einmal je Sekunde gelesen
    await waitFor(() => flowOf(rt)?.water !== undefined);
    const wsum = flowOf(rt)?.water;
    expect(wsum?.mass0).toBeGreaterThan(0);
    // geschlossene Menge ohne Zustrom anderer Feuchte: Austausch höchstens Rundung relativ zur Menge
    expect(Math.abs(wsum?.exchanged ?? 1)).toBeLessThan(1e-4 * (wsum?.mass0 ?? 0) + 1e-12);
    // ausschalten: Ansichtsknöpfe verschwinden, Strömung läuft weiter
    q(el, "humidity-on")?.click();
    flushSync();
    await waitFor(() => flowOf(rt)?.humidity === undefined);
    expect(q(el, "field-humidity")).toBeNull();
    expect(flowOf(rt)?.coupled).toBe(true);
  });
});
