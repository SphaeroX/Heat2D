import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vitest";
import "../../../src/ui/theme/tokens.css";
import "../../../src/ui/theme/components.css";
import "../../../src/ui/theme/editor.css";
import { specificHumidity } from "../../../src/sim/humidity";
import App from "../../../src/ui/App.svelte";
import type { FlowRuntimeStats, SimRuntime } from "../../../src/ui/sim-runtime";

// Task_63: Einströmzustand je Seite im Szenen-Tab – Schalter „eigener Zustand“ am Einlass des Kanal-Beispiels,
// Temperatur und Feuchte der Zuluft; die Laufzeit übernimmt sie in die Kopplung (Temperatur je Seite, Feuchte-Skalar
// mit w_ein = q(T, φ) − q_b), Undo nimmt sie zurück.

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
const commit = (el: HTMLElement, id: string, text: string) => {
  const inp = q(el, id) as HTMLInputElement;
  inp.value = text;
  inp.dispatchEvent(new Event("input", { bubbles: true }));
  inp.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  flushSync();
};

type ConvView = {
  parameters: { tb: number; tin?: Record<string, number> };
  scalars: { fields: { spec: { win: number | Record<string, number> } }[] } | null;
};

describe("Einströmzustand je Seite in der App (Task_63)", () => {
  it("Zuluft 40 °C / 30 % am Einlass, Laufzeit übernimmt die Werte, Undo", async () => {
    const el = start();
    await waitFor(() => runtime !== null);
    q(el, "file-menu")?.click();
    flushSync();
    await waitFor(() => q(el, "file-gallery") !== null);
    q(el, "file-gallery")?.click();
    flushSync();
    await waitFor(() => q(el, "gallery-open-kanal") !== null);
    q(el, "gallery-open-kanal")?.click();
    flushSync();
    const rt = runtime as SimRuntime;
    await waitFor(() => flowOf(rt)?.coupled === true);
    const conv = () => (rt as unknown as { conv: ConvView | null }).conv;
    expect(conv()?.parameters.tin).toBeUndefined();
    q(el, "tab-scene")?.click();
    flushSync();
    await waitFor(() => q(el, "flow-west-own") !== null);
    expect(q(el, "flow-east-own")).not.toBeNull(); // Auslass
    expect(q(el, "flow-south-own")).toBeNull(); // Wand
    expect(q(el, "flow-west-temperature")).toBeNull();
    q(el, "flow-west-own")?.click();
    flushSync();
    await waitFor(() => q(el, "flow-west-temperature") !== null);
    commit(el, "flow-west-temperature", "40");
    await waitFor(() => Math.abs((conv()?.parameters.tin?.west ?? 0) - 313.15) < 1e-9);
    const tb = conv()?.parameters.tb as number;
    expect(conv()?.parameters.tin?.east).toBe(tb);
    // Feuchte einschalten: Zuluft bekommt die Umgebungsfeuchte (w = q(313,15 K; 50 %) − q_b), dann 30 %
    q(el, "humidity-on")?.click();
    flushSync();
    await waitFor(() => q(el, "flow-west-humidity") !== null);
    commit(el, "flow-west-humidity", "30");
    const qb = specificHumidity(tb, 0.5);
    const want = specificHumidity(313.15, 0.3) - qb;
    const win = () => {
      const f = conv()?.scalars?.fields.at(-1)?.spec.win;
      return (typeof f === "object" ? f.west : f) ?? Number.NaN;
    };
    await waitFor(() => Math.abs(win() - want) < 1e-12);
    expect(want).toBeGreaterThan(0);
    // Randänderungen behalten die übrigen Strömungseinstellungen (Feuchte war vor Task_63 danach weg)
    const applied = () => (rt as unknown as { applied: { flow?: { humidity?: unknown } } }).applied;
    expect(applied().flow?.humidity).toBeDefined();
    q(el, "undo")?.click();
    flushSync();
    await waitFor(() => Math.abs(win() - want) > 1e-6);
    expect(applied().flow?.humidity).toBeDefined();
  });
});
