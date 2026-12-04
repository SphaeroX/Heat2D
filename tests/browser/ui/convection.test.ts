import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vitest";
import "../../../src/ui/theme/tokens.css";
import "../../../src/ui/theme/components.css";
import "../../../src/ui/theme/editor.css";
import App from "../../../src/ui/App.svelte";
import type { FlowRuntimeStats, SimRuntime } from "../../../src/ui/sim-runtime";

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

describe("Konvektion in der App", () => {
  it("koppelt Strömung und Wärme: Kennzahlen mit Regime, Stationär lösen gesperrt", async () => {
    const el = start();
    await waitFor(() => runtime !== null);
    await loadFlowExample(el);
    const rt = runtime as SimRuntime;
    await waitFor(() => (flowOf(rt)?.time ?? 0) > 0.2 && flowOf(rt)?.coupled === true);
    await waitFor(() => q(el, "regime") !== null);
    expect(["laminar", "underresolved", "turbulent"]).toContain(q(el, "regime")?.dataset.regime);
    expect(q(el, "num-ra")?.textContent).toBeTruthy();
    const steady = q(el, "steady") as HTMLButtonElement;
    expect(steady.disabled).toBe(true);
    expect(steady.title).toMatch(/Strömung/);
    // gemeinsame Uhr: die simulierte Zeit der App folgt der Strömungsuhr
    const sim = (rt as unknown as { simTime: number }).simTime;
    expect(sim).toBeGreaterThan(0.2);
  });

  it("schaltet die Strömung im Szenen-Tab aus und wieder ein", async () => {
    const el = start();
    await waitFor(() => runtime !== null);
    await loadFlowExample(el);
    const rt = runtime as SimRuntime;
    await waitFor(() => flowOf(rt)?.coupled === true);
    q(el, "tab-scene")?.click();
    flushSync();
    await waitFor(() => q(el, "flow-off") !== null);
    q(el, "flow-off")?.click();
    flushSync();
    await waitFor(() => flowOf(rt) === null);
    expect(q(el, "regime")).toBeNull();
    expect((q(el, "steady") as HTMLButtonElement).disabled).toBe(false);
    q(el, "flow-on")?.click();
    flushSync();
    await waitFor(() => flowOf(rt)?.coupled === true);
    expect(q(el, "flow-west")).not.toBeNull();
  });

  it("Schwerkraft (Task_32): Betrag und Art im Szenen-Tab, Pfeil im Feld, Löser übernimmt, Undo", async () => {
    const el = start();
    await waitFor(() => runtime !== null);
    await loadFlowExample(el);
    const rt = runtime as SimRuntime;
    await waitFor(() => flowOf(rt)?.coupled === true);
    const conv = () =>
      (rt as unknown as { conv: { parameters: { gBeta: number; gravity?: unknown } } | null }).conv;
    const gb0 = conv()?.parameters.gBeta as number;
    expect(conv()?.parameters.gravity).toBeUndefined();
    q(el, "tab-scene")?.click();
    flushSync();
    await waitFor(() => q(el, "gravity-magnitude") !== null);
    expect(q(el, "gravity-mark")).toBeNull(); // Standard: kein Pfeil
    const inp = q(el, "gravity-magnitude") as HTMLInputElement;
    inp.value = "1,62";
    inp.dispatchEvent(new Event("input", { bubbles: true }));
    inp.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    flushSync();
    await waitFor(() => q(el, "gravity-mark")?.dataset.kind === "uniform");
    await waitFor(
      () => Math.abs((conv()?.parameters.gBeta as number) - (gb0 * 1.62) / 9.80665) < 1e-12 * gb0,
    );
    q(el, "gravity-radial")?.click();
    flushSync();
    await waitFor(() => q(el, "gravity-mark")?.dataset.kind === "radial");
    await waitFor(() => (conv()?.parameters.gravity as { kind?: string } | undefined)?.kind === "radial");
    expect(q(el, "gravity-x")).not.toBeNull();
    q(el, "undo")?.click();
    flushSync();
    await waitFor(() => q(el, "gravity-mark")?.dataset.kind === "uniform");
  });
});
