import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vitest";
import "../../../src/ui/theme/tokens.css";
import "../../../src/ui/theme/components.css";
import "../../../src/ui/theme/editor.css";
import type { HeatApi } from "../../../src/api/api";
import App from "../../../src/ui/App.svelte";
import type { RuntimeStats, SimRuntime } from "../../../src/ui/sim-runtime";

// Task_67: Hauptthread im Leerlauf. (1) Angehalten zeichnet die Laufzeit nicht jedes Bild neu: Die Oberfläche bildet
// `visual` bei jeder Statistik neu, die Laufzeit zeichnet nur bei inhaltlicher Änderung (vorher Schleife
// Feldstatistik → Darstellung → Zeichnen → Feldstatistik mit 60 Bildern/s). (2) Laufend gehen schwere Statistiken
// höchstens mit 15 Hz an die Oberfläche, die Min/Max-Statistik des Overlays läuft nicht in jedem Bild;
// Zeit und Schritte kommen je Bild über den leichten Weg (onLive).

let app: ReturnType<typeof mount> | null = null;
let host: HTMLElement | null = null;
let runtime: SimRuntime | null = null;
let api: HeatApi | null = null;

afterEach(() => {
  if (app) unmount(app);
  host?.remove();
  app = null;
  host = null;
  runtime = null;
  api = null;
});

const waitFor = async (cond: () => boolean, ms = 30_000) => {
  const t0 = performance.now();
  while (!cond()) {
    if (performance.now() - t0 > ms) throw new Error("Zeitüberschreitung");
    await new Promise((r) => setTimeout(r, 25));
  }
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type Inner = {
  renderSeq: number;
  onStats: (s: RuntimeStats) => void;
  overlay: { encode: (...a: unknown[]) => unknown } | null;
  onLive: ((l: { simTime: number; stepCount: number }) => void) | null;
};

async function start(): Promise<{ rt: SimRuntime; api: HeatApi }> {
  host = document.createElement("div");
  host.style.width = "1440px";
  host.style.height = "900px";
  document.body.append(host);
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
      onApi: (a: HeatApi) => (api = a),
    },
  });
  await waitFor(() => runtime !== null && api !== null);
  flushSync();
  return { rt: runtime as SimRuntime, api: api as HeatApi };
}
describe("Leerlauf der Darstellung (Task_67)", () => {
  it("angehalten: keine Darstellungsaufträge ohne Änderung", async () => {
    const { rt, api: a } = await start();
    await waitFor(() => rt.simTime > 0, 60_000);
    await a.call("sim.pause", {});
    await sleep(800);
    const inner = rt as unknown as Inner;
    const r0 = inner.renderSeq;
    await sleep(1000);
    expect(inner.renderSeq - r0).toBeLessThanOrEqual(2);
  }, 90_000);

  it("laufend: schwere Statistik ≤ 16 Hz, Overlay-Statistik nicht je Bild, Zeit je Bild über onLive", async () => {
    const { rt } = await start();
    await waitFor(() => rt.simTime > 0, 60_000);
    await sleep(500);
    const inner = rt as unknown as Inner;
    let heavy = 0;
    const onStats = inner.onStats;
    (inner as { onStats: (s: RuntimeStats) => void }).onStats = (s) => {
      heavy++;
      onStats(s);
    };
    let live = 0;
    const onLive = inner.onLive;
    inner.onLive = (l) => {
      live++;
      onLive?.(l);
    };
    let tickets = 0;
    const ov = inner.overlay;
    const enc = ov?.encode.bind(ov);
    if (ov && enc)
      ov.encode = (...args: unknown[]) => {
        const t = enc(...args);
        if (t) tickets++;
        return t;
      };
    const r0 = inner.renderSeq;
    const t0 = performance.now();
    await sleep(2000);
    const wall = (performance.now() - t0) / 1000;
    const renders = (inner.renderSeq - r0) / wall;
    console.log(
      `[render-idle] Darstellung ${renders.toFixed(1)}/s, schwere Statistik ${(heavy / wall).toFixed(1)}/s, ` +
        `leicht ${(live / wall).toFixed(1)}/s, Overlay-Statistik ${(tickets / wall).toFixed(1)}/s`,
    );
    expect(renders).toBeGreaterThan(5);
    expect(heavy / wall).toBeLessThanOrEqual(16);
    expect(live / wall).toBeGreaterThanOrEqual(0.8 * renders - heavy / wall);
    expect(tickets / wall).toBeLessThanOrEqual(0.5 * renders + 1);
  }, 90_000);
});
