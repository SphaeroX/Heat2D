import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vitest";
import "../../../src/ui/theme/tokens.css";
import "../../../src/ui/theme/components.css";
import "../../../src/ui/theme/editor.css";
import { MODES } from "../../../src/sim/modes";
import App from "../../../src/ui/App.svelte";
import { de } from "../../../src/ui/i18n/de";
import { MODE_STORAGE_KEY } from "../../../src/ui/mode-setting";
import type { SimRuntime } from "../../../src/ui/sim-runtime";

// Task_11: Modi Interaktiv/Genau wirken nachweisbar auf die Löser-Konfiguration; „stationär lösen“ im
// App-Baum (Knopf, Strg+Enter, Ergebnis-Toast, Feld im Gleichgewicht); Aktion „Zu „Genau“ wechseln“.

let app: ReturnType<typeof mount> | null = null;
let host: HTMLElement | null = null;
let runtime: SimRuntime | null = null;

const memoryStorage = (init: Record<string, string> = {}) => {
  const m = new Map<string, string>(Object.entries(init));
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    map: m,
  };
};

function start(storage = memoryStorage(), autoplay = true) {
  host = document.createElement("div");
  host.style.width = "1440px";
  host.style.height = "900px";
  document.body.append(host);
  app = mount(App, {
    target: host,
    props: { storage, initialLocale: "de", autoplay, onRuntime: (rt: SimRuntime | null) => (runtime = rt) },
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

const waitFor = async (cond: () => boolean, ms = 20_000) => {
  const t0 = performance.now();
  while (!cond()) {
    if (performance.now() - t0 > ms) throw new Error("Zeitüberschreitung");
    await new Promise((r) => setTimeout(r, 20));
  }
};
const btn = (el: HTMLElement, id: string) => {
  const b = el.querySelector<HTMLButtonElement>(`[data-testid=${id}]`);
  if (!b) throw new Error(`${id} fehlt`);
  return b;
};
/** Plan und Toleranz des Lösers der Laufzeit (Testhaken: privates Feld, nur lesend) */
const solverOf = (rt: SimRuntime) =>
  (
    rt as unknown as {
      solver: { plan: { dt: number; dtPos: number; stages: number } | null; linearTolerance: number };
    }
  ).solver;

describe("Modi Interaktiv/Genau", () => {
  it("Umschalten ändert Zeitschritt, Stufen und Toleranz des Lösers; Einstellung wird gespeichert", async () => {
    const storage = memoryStorage();
    const el = start(storage);
    await waitFor(() => runtime !== null && !!solverOf(runtime)?.plan);
    const rt = runtime as SimRuntime;
    expect(btn(el, "mode-interactive").getAttribute("aria-pressed")).toBe("true");
    let s = solverOf(rt);
    expect((s.plan?.dt ?? 0) / (s.plan?.dtPos ?? 1)).toBeCloseTo(MODES.interactive.stepFactor, 9);
    expect(s.plan?.stages).toBe(10);
    expect(s.linearTolerance).toBe(1e-5);
    btn(el, "mode-accurate").click();
    flushSync();
    expect(runtime).toBe(rt);
    expect(btn(el, "mode-accurate").getAttribute("aria-pressed")).toBe("true");
    expect(rt.mode).toBe("accurate");
    s = solverOf(rt);
    expect((s.plan?.dt ?? 0) / (s.plan?.dtPos ?? 1)).toBeCloseTo(MODES.accurate.stepFactor, 9);
    expect(s.plan?.stages).toBe(4);
    expect(s.linearTolerance).toBe(1e-6);
    expect(storage.map.get(MODE_STORAGE_KEY)).toBe("accurate");
  });

  it("gespeicherter Modus Genau gilt beim Start", async () => {
    const el = start(memoryStorage({ [MODE_STORAGE_KEY]: "accurate" }));
    await waitFor(() => runtime !== null && !!solverOf(runtime)?.plan);
    expect(btn(el, "mode-accurate").getAttribute("aria-pressed")).toBe("true");
    expect(solverOf(runtime as SimRuntime).linearTolerance).toBe(1e-6);
  });

  it("Warn-Toast der Ampel bietet „Zu „Genau“ wechseln“ (nur im Modus Interaktiv)", async () => {
    const el = start();
    await waitFor(() => el.querySelector("[data-testid=accuracy]")?.getAttribute("data-level") === "ok");
    expect(runtime?.injectBalanceErrorForTest(3e-3)).toBe(true);
    await waitFor(() => el.querySelector("[data-testid=accuracy-toast]") !== null);
    const sw = btn(el, "switch-accurate");
    expect(sw.textContent).toContain(de["mode.switchAccurate"]);
    sw.click();
    flushSync();
    expect(runtime?.mode).toBe("accurate");
    expect(el.querySelector("[data-testid=switch-accurate]")).toBeNull();
  });
});

describe("Stationär lösen in der App", () => {
  it("Knopf löst das Gleichgewicht: Toast mit Residuum, Feld danach stationär", async () => {
    const el = start(memoryStorage(), false);
    await waitFor(() => runtime !== null && !!solverOf(runtime)?.plan && !btn(el, "steady").disabled);
    btn(el, "steady").click();
    await waitFor(() => el.querySelector("[data-testid=steady-toast]") !== null);
    const toast = el.querySelector("[data-testid=steady-toast]") as HTMLElement;
    expect(toast.getAttribute("data-level")).toBe("ok");
    expect(toast.textContent).toContain(de["steady.done"]);
    expect(toast.textContent).toMatch(/Residuum \d,\d · 10⁻[⁰¹²³⁴⁵⁶⁷⁸⁹]/);
    // Gleichgewicht: ein großer impliziter Schritt ändert das Feld praktisch nicht mehr
    const rt = runtime as SimRuntime;
    const s = (rt as unknown as { solver: import("../../../src/sim/gpu/heat-solver").GpuHeatSolver }).solver;
    const before = await s.readTemperature();
    s.setLinearTolerance(1e-5);
    s.setTimeStep(s.dtPos * 1e7, "implicit");
    s.step(1);
    const after = await s.readTemperature();
    let d = 0;
    let span = 0;
    let lo = Number.POSITIVE_INFINITY;
    let hi = Number.NEGATIVE_INFINITY;
    for (let p = 0; p < before.length; p++) {
      d = Math.max(d, Math.abs((after[p] as number) - (before[p] as number)));
      lo = Math.min(lo, before[p] as number);
      hi = Math.max(hi, before[p] as number);
    }
    span = hi - lo;
    console.log(
      `[App stationär] max. Änderung nach Schritt 1e7·Δt_pos: ${(d / span).toExponential(2)} der Spanne`,
    );
    expect(d / span).toBeLessThan(1e-3);
  });

  it("Strg+Enter startet ebenfalls", async () => {
    const el = start(memoryStorage(), false);
    await waitFor(() => runtime !== null && !!solverOf(runtime)?.plan && !btn(el, "steady").disabled);
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", ctrlKey: true }));
    await waitFor(() => el.querySelector("[data-testid=steady-toast]") !== null);
    expect(el.querySelector("[data-testid=steady-toast]")?.getAttribute("data-level")).toBe("ok");
  });
});
