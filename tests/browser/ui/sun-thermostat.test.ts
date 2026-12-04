import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vitest";
import "../../../src/ui/theme/tokens.css";
import "../../../src/ui/theme/components.css";
import "../../../src/ui/theme/editor.css";
import App from "../../../src/ui/App.svelte";
import type { CpuRuntime } from "../../../src/ui/cpu-runtime";
import type { RuntimeStats, SimRuntime } from "../../../src/ui/sim-runtime";

// Task_17: Beispiel „Haus in der Sonne mit geregelter Heizung“ in der App (GPU und CPU-Modus): Sonne berechnet
// und in der Statusleiste, Thermostat mit Stellgröße im Messbereich, Zufuhr über die dynamischen Zellquellen,
// „Stationär lösen“ gesperrt; Thermostat im Inspector umstellen.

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

async function loadExample(el: HTMLElement) {
  await waitFor(() => q(el, "file-menu") !== null);
  q(el, "file-menu")?.click();
  flushSync();
  await waitFor(() => q(el, "file-gallery") !== null);
  q(el, "file-gallery")?.click();
  flushSync();
  await waitFor(() => q(el, "gallery-open-haus") !== null);
  q(el, "gallery-open-haus")?.click();
  flushSync();
}

describe("Sonne und Thermostat in der App", () => {
  it("GPU: Sonne berechnet, Thermostat aktiv, Zufuhr gebucht, Stationär gesperrt", async () => {
    const el = start();
    await waitFor(() => runtime !== null);
    await loadExample(el);
    const rt = runtime as SimRuntime;
    await waitFor(() => /W\/m²/.test(q(el, "sun-status")?.textContent ?? ""), 60_000);
    expect(q(el, "sun-status")?.textContent).toMatch(/^Sonne [\d,]+\s?° · [\d\u202f]+\s?W\/m²$/);
    await waitFor(() => q(el, "thermostats") !== null);
    expect(q(el, "thermostats")?.textContent).toContain("Heizkörper");
    const steady = q(el, "steady") as HTMLButtonElement;
    expect(steady.disabled).toBe(true);
    expect(steady.title).toMatch(/Strahlung|Sonne/);
    const solver = (rt as unknown as { solver: { readEnergy(): Promise<RuntimeStats["energy"]> } }).solver;
    await new Promise((r) => setTimeout(r, 1000));
    const e = await solver.readEnergy();
    expect(Math.abs(e?.supplied.radiation ?? 0)).toBeGreaterThan(0);
    // Toleranz: 1e-4 der Zufuhr plus die f32-Genauigkeit der gespeicherten Energie (Haus ≈ 6·10⁷ J relativ zu
    // T_ref, GPU-Summe in f32 → einige 10⁻⁸ relativ, d. h. Joule). Ohne den zweiten Term schlug der Test nach
    // 1 s Laufzeit (Zufuhr ≈ 600 J) zufällig mit 0,1…1,7 J fehl – Rundung, kein Bilanzfehler.
    expect(Math.abs(e?.imbalance ?? 1)).toBeLessThan(
      1e-4 * Math.abs(e?.supplied.total ?? 0) + 1e-7 * Math.abs(e?.stored ?? 0) + 1e-3,
    );
  }, 90_000);

  it("CPU-Modus: Sonne und Thermostat laufen im Worker mit", async () => {
    const el = start({ nav: {} });
    await waitFor(() => cpu !== null);
    await loadExample(el);
    await waitFor(() => /W\/m²|Horizont/.test(q(el, "sun-status")?.textContent ?? ""), 60_000);
    await waitFor(() => q(el, "thermostats") !== null, 60_000);
  }, 90_000);

  // Task_26 (Research 3.3): GPU-Laufzeit wie der CPU-Rechenkern – Reset setzt die Regler zurück, ein
  // Einzelschritt nimmt denselben Weg wie ein Bild (dynamische Quellen: Sonne, Thermostate, Strahlung)
  it("GPU: Reset setzt die Regler zurück, Einzelschritt rechnet die dynamischen Quellen", async () => {
    const el = start();
    await waitFor(() => runtime !== null);
    await loadExample(el);
    const rt = runtime as SimRuntime;
    const inner = rt as unknown as { ctlTime: number; bank: { capture(): unknown } };
    await waitFor(() => Number.isFinite(inner.ctlTime) && rt.simTime > 0, 60_000);
    rt.setRunning(false);
    rt.reset();
    expect(Number.isNaN(inner.ctlTime)).toBe(true);
    // wie ThermostatBank.reset(): Regler nicht gestartet, Stellgrößen geregelter Quellen 0
    const st = inner.bank.capture() as { u: Float64Array; ctl: ({ started: boolean } | null)[] };
    st.ctl.forEach((c, i) => {
      if (!c) return;
      expect(c.started).toBe(false);
      expect(st.u[i]).toBe(0);
    });
    const t0 = rt.simTime;
    rt.stepOnce();
    await waitFor(() => rt.simTime > t0);
    expect(Number.isFinite(inner.ctlTime)).toBe(true);
  }, 90_000);
});
