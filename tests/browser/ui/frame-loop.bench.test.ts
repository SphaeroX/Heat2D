import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vitest";
import "../../../src/ui/theme/tokens.css";
import "../../../src/ui/theme/components.css";
import "../../../src/ui/theme/editor.css";
import App from "../../../src/ui/App.svelte";
import type { FlowRuntimeStats, SimRuntime } from "../../../src/ui/sim-runtime";
import { requireDevice } from "../helpers/gpu";

// Task_66 Abnahme: App „Kanal mit Hindernis“ – simulierte Strömungszeit je Sekunde Wanduhr, sichtbare Bilder je
// Sekunde und Abstand der requestAnimationFrame-Aufrufe (p95). Einlauf 3 s, Messung 6 s. Vorher-Wert (Stand
// Task_65, ein Auftrag je Bild) auf dem Referenzgerät in `BASELINE_FLOW_RATE`; Kriterium ≥ 1,3× bei ≥ 55 Bildern/s
// und rAF-p95 ≤ 18 ms – geprüft nur auf echter GPU (im Software-Modus nur Ausgabe).

/** Ausgangswert (Task_65, RTX 4080 Laptop): simulierte Strömungszeit je Sekunde, s/s – siehe docs/architecture.md */
const BASELINE_FLOW_RATE = 0.35;

let app: ReturnType<typeof mount> | null = null;
let host: HTMLElement | null = null;
let runtime: SimRuntime | null = null;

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
  fps: number;
  sps: number;
  solver: { nx: number; ny: number } | null;
};

describe("Bildschleife (Task_66)", () => {
  it("Kanal mit Hindernis: Strömungszeit je Sekunde, Bilder je Sekunde, rAF-Abstand", async () => {
    const { adapter } = await requireDevice();
    const fallback = adapter.info.isFallbackAdapter;
    host = document.createElement("div");
    host.style.width = "1440px";
    host.style.height = "900px";
    document.body.append(host);
    const el = host;
    const m = new Map<string, string>();
    app = mount(App, {
      target: host,
      props: {
        storage: {
          getItem: (k: string) => m.get(k) ?? null,
          setItem: (k: string, v: string) => void m.set(k, v),
        },
        initialLocale: "de",
        autoplay: true,
        onRuntime: (rt: SimRuntime | null) => (runtime = rt),
      },
    });
    await waitFor(() => runtime !== null && q(el, "file-menu") !== null);
    q(el, "file-menu")?.click();
    flushSync();
    await waitFor(() => q(el, "file-gallery") !== null);
    q(el, "file-gallery")?.click();
    flushSync();
    await waitFor(() => q(el, "gallery-open-kanal") !== null);
    q(el, "gallery-open-kanal")?.click();
    flushSync();
    const rt = runtime as unknown as Internals;
    await waitFor(() => (rt.flowStats()?.time ?? 0) > 0);
    await sleep(3000);
    // rAF-Abstände im selben Hauptthread
    const gaps: number[] = [];
    let last = Number.NaN;
    let on = true;
    const tick = (t: number) => {
      if (Number.isFinite(last)) gaps.push(t - last);
      last = t;
      if (on) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    const t0 = performance.now();
    const f0 = rt.flowStats()?.time ?? 0;
    const fps: number[] = [];
    while (performance.now() - t0 < 6000) {
      await sleep(250);
      if (Number.isFinite(rt.fps)) fps.push(rt.fps);
    }
    const f1 = rt.flowStats()?.time ?? 0;
    const wall = (performance.now() - t0) / 1000;
    on = false;
    const rate = (f1 - f0) / wall;
    gaps.sort((a, b) => a - b);
    const p95 = gaps[Math.floor(0.95 * (gaps.length - 1))] ?? Number.NaN;
    fps.sort((a, b) => a - b);
    const fpsMed = fps[Math.floor(fps.length / 2)] ?? Number.NaN;
    const rafRate = gaps.length / wall;
    console.log(
      `[frame-loop] Strömungszeit ${rate.toFixed(4)} s/s (Ausgang ${BASELINE_FLOW_RATE}, ×${(rate / BASELINE_FLOW_RATE).toFixed(2)}), ` +
        `Teilschritte/s ${rt.sps.toFixed(0)} (je Auftrag ${rt.flowStats()?.substepsPerFrame}, Δt ${rt.flowStats()?.dt.toExponential(3)} s, ${rt.solver?.nx}×${rt.solver?.ny}), ` +
        `Bilder/s ${fpsMed.toFixed(1)}, rAF ${rafRate.toFixed(1)}/s, p95 ${p95.toFixed(2)} ms, max ${(gaps.at(-1) ?? 0).toFixed(1)} ms`,
    );
    expect(rate).toBeGreaterThan(0);
    expect(rt.flowStats()?.failed).toBe(false);
    if (!fallback && Number.isFinite(BASELINE_FLOW_RATE)) {
      expect(rate).toBeGreaterThanOrEqual(1.3 * BASELINE_FLOW_RATE);
      expect(fpsMed).toBeGreaterThanOrEqual(55);
      expect(p95).toBeLessThanOrEqual(18);
    }
  }, 120_000);
});
