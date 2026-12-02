import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vitest";
import "../../../src/ui/theme/tokens.css";
import "../../../src/ui/theme/components.css";
import "../../../src/ui/theme/editor.css";
import App from "../../../src/ui/App.svelte";
import type { CpuRuntime } from "../../../src/ui/cpu-runtime";
import type { RadiationRuntimeStats, RuntimeStats, SimRuntime } from "../../../src/ui/sim-runtime";

// Task_16: Strahlung in der App (GPU und CPU-Modus) – im Szenen-Tab einschalten, Sichtfaktoren im Worker,
// Zufuhr „Strahlung“ in der Bilanz, Statusleiste, „Stationär lösen“ gesperrt, Rand je Seite umstellen.

let app: ReturnType<typeof mount> | null = null;
let host: HTMLElement | null = null;
let runtime: SimRuntime | null = null;
let cpu: CpuRuntime | null = null;

const memoryStorage = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
};

function start(props: Record<string, unknown> = {}) {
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
      onCpuRuntime: (rt: CpuRuntime | null) => (cpu = rt),
      ...props,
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
  cpu = null;
});

const waitFor = async (cond: () => boolean, ms = 30_000) => {
  const t0 = performance.now();
  while (!cond()) {
    if (performance.now() - t0 > ms) throw new Error("Zeitüberschreitung");
    await new Promise((r) => setTimeout(r, 25));
  }
};
const q = (el: HTMLElement, id: string) => el.querySelector<HTMLElement>(`[data-testid=${id}]`);
const radOf = (rt: SimRuntime) =>
  (rt as unknown as { radiationStats(): RadiationRuntimeStats | null }).radiationStats();

function choose(el: HTMLElement, select: string, value: string) {
  q(el, select)?.click();
  flushSync();
  el.querySelector<HTMLElement>(`[role=option][data-value="${value}"]`)?.click();
  flushSync();
}

async function enableRadiation(el: HTMLElement) {
  await waitFor(() => q(el, "tab-scene") !== null);
  q(el, "tab-scene")?.click();
  flushSync();
  await waitFor(() => q(el, "radiation-on") !== null);
  q(el, "radiation-on")?.click();
  flushSync();
}

describe("Strahlung in der App", () => {
  it("GPU: einschalten → Modell aktiv, Strahlung in der Bilanz, Status, Stationär gesperrt, Rand umstellen", async () => {
    const el = start();
    await waitFor(() => runtime !== null);
    const rt = runtime as SimRuntime;
    await enableRadiation(el);
    await waitFor(() => radOf(rt)?.active === true);
    const st = radOf(rt) as RadiationRuntimeStats;
    // Beispielszene: PVC-Hintergrund → nur Außenflächen an den Umgebungsseiten
    expect(st.patches + st.exterior).toBeGreaterThan(10);
    expect(st.viewFactorMs).toBeLessThan(1000);
    await waitFor(() => q(el, "radiation-status") !== null);
    expect(q(el, "radiation-status")?.textContent).toMatch(/Strahlung · [\d\u202f]+ Flächen/);
    const steady = q(el, "steady") as HTMLButtonElement;
    expect(steady.disabled).toBe(true);
    expect(steady.title).toMatch(/Strahlung/);
    // Zufuhr „Strahlung“ wird gebucht, die Bilanz bleibt geschlossen
    const solver = (rt as unknown as { solver: { readEnergy(): Promise<RuntimeStats["energy"]> } }).solver;
    await new Promise((r) => setTimeout(r, 800));
    const e = await solver.readEnergy();
    expect(Math.abs(e?.supplied.radiation ?? 0)).toBeGreaterThan(0);
    expect(Math.abs(e?.imbalance ?? 1)).toBeLessThan(
      1e-4 * Math.max(1e-9, Math.abs(e?.supplied.total ?? 0)) + 1e-6,
    );
    // Rand umstellen: neues Modell
    choose(el, "radiation-west", "reflective");
    await waitFor(() => radOf(rt)?.computing === false && radOf(rt)?.active === true);
    // ausschalten
    q(el, "radiation-off")?.click();
    flushSync();
    await waitFor(() => radOf(rt) === null);
    await waitFor(() => !(q(el, "steady") as HTMLButtonElement).disabled);
  });

  it("CPU-Modus: Strahlung rechnet im Worker mit (Status, Zufuhr)", async () => {
    const el = start({ nav: {} });
    await waitFor(() => cpu !== null);
    await enableRadiation(el);
    await waitFor(() => (q(el, "radiation-status")?.textContent ?? "").includes("Flächen"));
    const latest = () => (cpu as unknown as { latest: { energy: RuntimeStats["energy"] } | null }).latest;
    await waitFor(() => Math.abs(latest()?.energy?.supplied.radiation ?? 0) > 0);
  });
});
