import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vitest";
import "../../../src/ui/theme/tokens.css";
import "../../../src/ui/theme/components.css";
import "../../../src/ui/theme/editor.css";
import { CPU_MAX_GRID } from "../../../src/sim/cpu/limits";
import App from "../../../src/ui/App.svelte";
import type { CpuRuntime } from "../../../src/ui/cpu-runtime";
import { de } from "../../../src/ui/i18n/de";

// Task_12: App ohne WebGPU startet im CPU-Modus (f64-Referenzlöser im Web Worker, Canvas 2D), zeigt das
// deutlich an, rechnet die Beispielszene auf 128² herunter und bleibt während der Simulation bedienbar.

let app: ReturnType<typeof mount> | null = null;
let host: HTMLElement | null = null;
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
      nav: {},
      storage: memoryStorage(),
      initialLocale: "de",
      autoplay: true,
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
  cpu = null;
});

const waitFor = async (cond: () => boolean, ms = 20_000) => {
  const t0 = performance.now();
  while (!cond()) {
    if (performance.now() - t0 > ms) throw new Error("Zeitüberschreitung");
    await new Promise((r) => setTimeout(r, 20));
  }
};
const q = <T extends Element = HTMLElement>(el: HTMLElement, id: string) => {
  const e = el.querySelector<T & Element>(`[data-testid=${id}]`);
  if (!e) throw new Error(`${id} fehlt`);
  return e as unknown as T;
};
const sps = (el: HTMLElement) => Number(el.querySelector<HTMLElement>(".ed")?.dataset.sps ?? Number.NaN);

describe("CPU-Modus", () => {
  it("ohne navigator.gpu: Anzeige CPU-Modus, Hinweis mit Grund, Szene auf 128² heruntergerechnet, Simulation läuft", async () => {
    const el = start();
    await waitFor(() => cpu !== null);
    const root = el.querySelector<HTMLElement>(".ed") as HTMLElement;
    expect(root.dataset.backend).toBe("cpu");
    const badge = q(el, "gpu-badge");
    expect(badge.textContent).toContain(de["status.noGpu"]);
    expect(badge.getAttribute("title")).toContain("Web Worker");
    expect(el.textContent).toContain(de["status.precisionCpu"]);
    const toast = q(el, "cpu-toast");
    expect(toast.textContent).toContain(de["gpu.unsupported.title"]);
    expect(toast.textContent).toContain("256 × 256");
    expect(toast.textContent).toContain("128 × 128");
    // keine Fehlerkarte mehr in der Mitte
    expect(el.querySelector("[data-testid=gpu-message]")).toBeNull();
    const canvas = el.querySelector<HTMLCanvasElement>(".ed-field canvas") as HTMLCanvasElement;
    await waitFor(() => canvas.width === 128 && sps(el) > 0);
    expect(canvas.height).toBe(128);
    expect(q(el, "step-count").textContent).not.toContain(" 0");
    // Feld ist gezeichnet (nicht leer/schwarz überall)
    const px = canvas.getContext("2d")?.getImageData(0, 0, 128, 128).data;
    const colors = new Set<number>();
    for (let k = 0; px && k < px.length; k += 4 * 97)
      colors.add(((px[k] as number) << 16) | ((px[k + 1] as number) << 8) | (px[k + 2] as number));
    expect(colors.size).toBeGreaterThan(5);
    // Hinweis schließen
    q<HTMLButtonElement>(toast, "cpu-toast-close").click();
    flushSync();
    expect(el.querySelector("[data-testid=cpu-toast]")).toBeNull();
  });

  it("Auflösung: Auswahl nur bis 256 Zellen", async () => {
    const el = start();
    await waitFor(() => cpu !== null);
    q<HTMLButtonElement>(el, "grid-size").click();
    flushSync();
    const opts = [...el.querySelectorAll<HTMLElement>("[role=option]")].map((o) => Number(o.dataset.value));
    expect(opts.length).toBeGreaterThan(1);
    expect(Math.max(...opts)).toBeLessThanOrEqual(CPU_MAX_GRID);
  });

  it("Isothermen und Pfeile werden auf dem Overlay-Canvas (2D) gezeichnet", async () => {
    const el = start();
    await waitFor(() => cpu !== null && sps(el) > 0);
    const oc = q<HTMLCanvasElement>(el, "overlay-canvas");
    await waitFor(() => {
      const d = oc.getContext("2d")?.getImageData(0, 0, oc.width, oc.height).data;
      if (!d) return false;
      for (let k = 3; k < d.length; k += 4 * 13) if ((d[k] as number) > 0) return true;
      return false;
    });
  });

  it("stationär lösen im CPU-Modus: Ergebnis-Toast „erreicht“", async () => {
    const el = start({ autoplay: false });
    await waitFor(
      () => cpu !== null && (el.querySelector<HTMLCanvasElement>(".ed-field canvas")?.width ?? 0) === 128,
    );
    q<HTMLButtonElement>(el, "steady").click();
    await waitFor(() => el.querySelector("[data-testid=steady-toast]") !== null);
    expect(q(el, "steady-toast").dataset.level).toBe("ok");
  });

  it("der Haupt-Thread bleibt frei: Bildabstände < 100 ms und Bedienung wirkt während der Simulation", async () => {
    const el = start();
    await waitFor(() => cpu !== null && sps(el) > 0);
    const gaps: number[] = [];
    let last = performance.now();
    await new Promise<void>((resolve) => {
      const t0 = last;
      const tick = (t: number) => {
        gaps.push(t - last);
        last = t;
        if (t - t0 < 1500) requestAnimationFrame(tick);
        else resolve();
      };
      requestAnimationFrame(tick);
    });
    expect(Math.max(...gaps.slice(1))).toBeLessThan(100);
    // Bedienung: Theme umschalten während die Simulation läuft
    const root = el.querySelector<HTMLElement>(".ed") as HTMLElement;
    const before = root.dataset.theme;
    q<HTMLButtonElement>(el, "theme-toggle").click();
    flushSync();
    expect(root.dataset.theme).not.toBe(before);
    expect(sps(el)).toBeGreaterThan(0);
  });

  it("manuell gewählt (backend = cpu) trotz vorhandenem WebGPU", async () => {
    const el = start({ nav: navigator, backend: "cpu" });
    await waitFor(() => cpu !== null);
    expect(q(el, "gpu-badge").textContent).toContain(de["status.cpuForced"]);
    expect(q(el, "cpu-toast").textContent).toContain(de["cpu.forced.title"]);
  });

  it("Zeitraffer im CPU-Modus: Uhr läuft mit dem gewählten Faktor, keine Betriebsart ohne Strömung", async () => {
    const el = start();
    await waitFor(() => cpu !== null);
    const simT = () => (cpu as unknown as { latest: { time: number } | null }).latest?.time ?? 0;
    await waitFor(() => simT() > 0);
    expect(el.querySelector("[data-testid=time-mode]")).toBeNull();
    expect(q(el, "switch-tracers").getAttribute("aria-disabled")).toBe("true");
    q(el, "speed").click();
    flushSync();
    el.querySelector<HTMLElement>('[role=option][data-value="100"]')?.click();
    flushSync();
    expect(q(el, "speed").textContent).toContain("× 100");
    await new Promise((r) => setTimeout(r, 300));
    const t0 = simT();
    const w0 = performance.now();
    await new Promise((r) => setTimeout(r, 2500));
    const dt = simT() - t0;
    const wall = (performance.now() - w0) / 1000;
    const stepDt = (cpu as unknown as { latest: { plan: { dt: number } | null } }).latest.plan?.dt ?? 0;
    expect(Math.abs(dt - 100 * wall)).toBeLessThan(Math.max(0.25 * 100 * wall, 2 * stepDt));
  });
});
