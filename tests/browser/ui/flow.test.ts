import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vitest";
import "../../../src/ui/theme/tokens.css";
import "../../../src/ui/theme/components.css";
import "../../../src/ui/theme/editor.css";
import App from "../../../src/ui/App.svelte";
import type { FlowRuntimeStats, SimRuntime } from "../../../src/ui/sim-runtime";

// Task_13: Strömungsszene „Kanal mit Hindernis“ läuft in der App (GPU): Laden über das Datei-Menü,
// Strömungszeit und Teilschritte in der Statusleiste, Feld „Geschwindigkeit“ mit Legende in m/s,
// Reset; im CPU-Modus sichtbar abgeschaltet.

let app: ReturnType<typeof mount> | null = null;
let host: HTMLElement | null = null;
let runtime: SimRuntime | null = null;

const memoryStorage = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
};

function start(extra: Record<string, unknown> = {}) {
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
      ...extra,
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

describe("Strömung in der App", () => {
  it("Kanal mit Hindernis läuft: Strömungszeit wächst, Δt nach CFL, Feld Geschwindigkeit mit Legende in m/s", async () => {
    const el = start();
    await waitFor(() => runtime !== null);
    await loadFlowExample(el);
    await waitFor(() => q(el, "flow-status") !== null);
    const rt = runtime as SimRuntime;
    await waitFor(() => (flowOf(rt)?.time ?? 0) > 0.5);
    const f = flowOf(rt) as FlowRuntimeStats;
    expect(f.failed).toBe(false);
    expect(f.error).toBeNull();
    // Einlass 0,05 m/s, Δ = 1,95 mm: CFL ½ → Δt ≈ 0,5·Δ/(|u|+|v|) im Bereich 1…20 ms
    expect(f.dt).toBeGreaterThan(1e-3);
    expect(f.dt).toBeLessThan(2e-2);
    expect(f.maxSpeed).toBeGreaterThan(0.05);
    expect(f.maxSpeed).toBeLessThan(0.5);
    expect(q(el, "flow-status")?.textContent).toMatch(/Strömung Δt/);
    // Feld umschalten
    await waitFor(() => !(q(el, "field-speed") as HTMLButtonElement).disabled);
    q(el, "field-speed")?.click();
    flushSync();
    expect(q(el, "field-speed")?.getAttribute("aria-pressed")).toBe("true");
    const title = el.querySelector("[data-testid=legend] .legend-title");
    expect(title?.getAttribute("data-quantity")).toBe("speed");
    expect(title?.textContent).toMatch(/m\/s/);
    expect(q(el, "switch-isotherms")?.getAttribute("aria-disabled")).toBe("true");
    // Reset: Strömungszeit zurück
    rt.reset();
    expect(flowOf(rt)?.time).toBe(0);
    await waitFor(() => (flowOf(rt)?.time ?? 0) > 0);
    q(el, "field-temperature")?.click();
    flushSync();
    expect(el.querySelector("[data-testid=legend] .legend-title")?.getAttribute("data-quantity")).toBe(
      "temperature",
    );
  }, 60_000);

  it("CPU-Modus: Strömung sichtbar abgeschaltet (Statusleiste, Feldwahl deaktiviert mit Begründung)", async () => {
    const el = start({ nav: {} });
    await waitFor(() => el.querySelector(".ed")?.getAttribute("data-backend") === "cpu");
    await loadFlowExample(el);
    await waitFor(() => q(el, "flow-status") !== null);
    expect(q(el, "flow-status")?.textContent).toMatch(/nur mit WebGPU/);
    const b = q(el, "field-speed") as HTMLButtonElement;
    expect(b.disabled).toBe(true);
    expect(b.title).toMatch(/WebGPU/);
  }, 60_000);
});
