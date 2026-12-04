import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vitest";
import "../../../src/ui/theme/tokens.css";
import "../../../src/ui/theme/components.css";
import "../../../src/ui/theme/editor.css";
import type { GpuFlowSolver } from "../../../src/sim/gpu/flow";
import type { GpuHeatSolver } from "../../../src/sim/gpu/heat-solver";
import App from "../../../src/ui/App.svelte";
import type { FlowRuntimeStats, SimRuntime } from "../../../src/ui/sim-runtime";
import { TIME_SETTINGS_STORAGE_KEY } from "../../../src/ui/time-control";

// Task_15: Zeit-Betriebsarten in der App. Leitungs-Zeitraffer: Strömungsfeld bleibt bitgenau unverändert,
// die Temperatur entwickelt sich weiter, die Uhr läuft mit dem gewählten Faktor (und zeigt ihn an).
// Zurück auf „Transient“ koppelt wieder. Tracer/Stromlinien-Schalter wirken in Strömungsszenen.

let app: ReturnType<typeof mount> | null = null;
let host: HTMLElement | null = null;
let runtime: SimRuntime | null = null;

const memoryStorage = () => {
  const map = new Map<string, string>();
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
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const q = (el: HTMLElement, id: string) => el.querySelector<HTMLElement>(`[data-testid=${id}]`);
type Internals = {
  flowStats(): FlowRuntimeStats | null;
  flow: GpuFlowSolver | null;
  solver: GpuHeatSolver | null;
};
const inner = (rt: SimRuntime) => rt as unknown as Internals;
const simTime = (rt: SimRuntime) => (rt as unknown as { simTime: number }).simTime;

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

describe("Zeit-Betriebsarten", () => {
  it("Leitungs-Zeitraffer: Strömung eingefroren, Temperatur läuft, Uhr mit gewähltem Faktor", async () => {
    const st = memoryStorage();
    const el = start(st);
    await waitFor(() => runtime !== null);
    expect(q(el, "time-mode")).toBeNull(); // nur in Strömungsszenen
    await loadFlowExample(el);
    const rt = runtime as SimRuntime;
    await waitFor(() => (inner(rt).flowStats()?.time ?? 0) > 0.1 && inner(rt).flowStats()?.coupled === true);

    choose(el, "time-mode", "conduction");
    await waitFor(() => inner(rt).flowStats()?.frozen === true && inner(rt).flowStats()?.coupled === false);
    expect(q(el, "flow-status")?.textContent).toMatch(/eingefroren · nur Leitung/);
    expect(JSON.parse(st.map.get(TIME_SETTINGS_STORAGE_KEY) ?? "{}").timeMode).toBe("conduction");
    choose(el, "speed", "10");
    expect(q(el, "speed")?.textContent).toContain("× 10");

    const flow = inner(rt).flow as GpuFlowSolver;
    const heat = inner(rt).solver as GpuHeatSolver;
    await sleep(200);
    const a = await flow.readState();
    const Ta = await heat.readTemperature();
    const t0 = simTime(rt);
    const w0 = performance.now();
    await sleep(2500);
    const b = await flow.readState();
    const Tb = await heat.readTemperature();
    const dt = simTime(rt) - t0;
    const wall = (performance.now() - w0) / 1000;
    // Strömung bitgenau unverändert
    expect(Array.from(b.u)).toEqual(Array.from(a.u));
    expect(Array.from(b.v)).toEqual(Array.from(a.v));
    // Temperatur entwickelt sich
    let change = 0;
    for (let p = 0; p < Ta.length; p++)
      change = Math.max(change, Math.abs((Tb[p] as number) - (Ta[p] as number)));
    expect(change).toBeGreaterThan(1e-6);
    // Uhr mit Faktor 10 (± ein Schritt bzw. 25 %)
    const stepDt = heat.plan?.dt ?? 0;
    expect(Math.abs(dt - 10 * wall)).toBeLessThan(Math.max(0.25 * 10 * wall, 2 * stepDt));
    // angezeigter Faktor ≈ 10
    await waitFor(() => /× \d+ erreicht/.test(q(el, "time-sub")?.textContent ?? ""));
    const shown = Number((q(el, "time-sub")?.textContent ?? "").match(/× (\d+)/)?.[1]);
    expect(shown).toBeGreaterThanOrEqual(6);
    expect(shown).toBeLessThanOrEqual(14);

    // zurück auf transient: wieder gekoppelt, Strömung läuft
    choose(el, "time-mode", "transient");
    const ft = inner(rt).flowStats()?.time ?? 0;
    await waitFor(() => inner(rt).flowStats()?.coupled === true && (inner(rt).flowStats()?.time ?? 0) > ft);
  });

  it("Tracer und Stromlinien schalten sich in Strömungsszenen ein", async () => {
    const el = start();
    await waitFor(() => runtime !== null);
    expect(q(el, "switch-tracers")?.getAttribute("aria-disabled")).toBe("true");
    await loadFlowExample(el);
    const rt = runtime as SimRuntime;
    await waitFor(
      () =>
        inner(rt).flowStats()?.coupled === true &&
        q(el, "switch-tracers")?.getAttribute("aria-disabled") !== "true",
    );
    q(el, "switch-tracers")?.click();
    q(el, "switch-streamlines")?.click();
    flushSync();
    expect(rt.visual.flowOverlay).toEqual({ tracers: true, streamlines: true });
    // Partikel werden im Fluid verteilt und bewegen sich
    const ov = (rt as unknown as { flowOverlay: { readParticles(): Promise<Float32Array> } }).flowOverlay;
    await sleep(500);
    const p1 = await ov.readParticles();
    await sleep(500);
    const p2 = await ov.readParticles();
    let moved = 0;
    for (let k = 0; k < p1.length; k += 4) if (p1[k] !== p2[k] || p1[k + 1] !== p2[k + 1]) moved++;
    expect(moved).toBeGreaterThan(p1.length / 4 / 2);
  });
});
