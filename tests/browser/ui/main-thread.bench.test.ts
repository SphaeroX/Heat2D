import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vitest";
import { cdp } from "vitest/browser";
import "../../../src/ui/theme/tokens.css";
import "../../../src/ui/theme/components.css";
import "../../../src/ui/theme/editor.css";
import type { HeatApi } from "../../../src/api/api";
import kanal from "../../../src/core/scene/examples/kanal-hindernis.json?raw";
import { parseScene } from "../../../src/core/scene/serialize";
import type { SceneDocument } from "../../../src/core/scene/types";
import App from "../../../src/ui/App.svelte";
import type { SimRuntime } from "../../../src/ui/sim-runtime";
import { requireDevice } from "../helpers/gpu";

// Task_67 Abnahme: Hauptthread und Darstellung. Gemessen werden die requestAnimationFrame-Rate (sichtbare Bilder
// je Sekunde des Hauptthreads), die Darstellungsaufträge der Laufzeit je Sekunde und – über das Chrome DevTools
// Protocol (Performance.getMetrics) – die Skriptzeit, Stil- und Layoutzeit des Renderer-Hauptthreads je Bild.
// Szenen: (1) „Kanal mit Hindernis“ auf 512² mit 5000 Partikeln einer Quelle (Strömung, mit und ohne Stöße),
// (2) Leerlauf = Standardszene läuft ohne Eingabe, (3) angehalten. Kriterien (nur echte GPU): (1) ≥ 55 rAF/s und
// ≤ 2 ms Skript je Bild, (2) und (3) Skriptzeit ≤ 1 ms je Bild.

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

type Metrics = Record<string, number>;
async function metrics(): Promise<Metrics> {
  const r = (await cdp().send("Performance.getMetrics", {})) as {
    metrics: { name: string; value: number }[];
  };
  return Object.fromEntries(r.metrics.map((m) => [m.name, m.value]));
}

interface Sample {
  raf: number;
  p95: number;
  renders: number;
  scriptMs: number;
  styleMs: number;
  layoutMs: number;
  taskMs: number;
}

/** Misst `ms` Millisekunden: rAF je Sekunde, p95-Abstand, Darstellungsaufträge je Sekunde, Hauptthread je Bild. */
async function measure(rt: SimRuntime, ms: number): Promise<Sample> {
  const inner = rt as unknown as { renderSeq: number };
  const gaps: number[] = [];
  let last = Number.NaN;
  let on = true;
  const tick = (t: number) => {
    if (Number.isFinite(last)) gaps.push(t - last);
    last = t;
    if (on) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  await sleep(100);
  const m0 = await metrics();
  const r0 = inner.renderSeq;
  const n0 = gaps.length;
  const t0 = performance.now();
  await sleep(ms);
  const m1 = await metrics();
  const wall = (performance.now() - t0) / 1000;
  const frames = Math.max(1, gaps.length - n0);
  const renders = (inner.renderSeq - r0) / wall;
  on = false;
  const g = gaps.slice(n0).sort((a, b) => a - b);
  const per = (k: string) => ((((m1[k] ?? 0) - (m0[k] ?? 0)) * 1000) / frames) as number;
  return {
    raf: frames / wall,
    p95: g[Math.floor(0.95 * (g.length - 1))] ?? Number.NaN,
    renders,
    scriptMs: per("ScriptDuration"),
    styleMs: per("RecalcStyleDuration"),
    layoutMs: per("LayoutDuration"),
    taskMs: per("TaskDuration"),
  };
}

const fmt = (name: string, s: Sample) =>
  `[main-thread] ${name}: rAF ${s.raf.toFixed(1)}/s (p95 ${s.p95.toFixed(1)} ms), Darstellung ${s.renders.toFixed(1)}/s, ` +
  `je Bild Skript ${s.scriptMs.toFixed(2)} ms, Stil ${s.styleMs.toFixed(2)} ms, Layout ${s.layoutMs.toFixed(2)} ms, ` +
  `Aufgaben gesamt ${s.taskMs.toFixed(2)} ms`;

/**
 * „Kanal mit Hindernis“ auf 512² (Gebiet 1 m × 1 m, Zuluft 0,05 m/s) mit einer Partikelquelle, die in der ersten
 * simulierten Sekunde 5000 Partikel über die Höhe verteilt erzeugt (sie verlassen das Gebiet erst nach ≈ 18 s).
 * Eine Quelle statt 5000 Dokumentpartikeln: so misst der Test die Partikeldarstellung, nicht 5000 Karten im
 * Szenen-Tab.
 */
function particleScene(n: number): SceneDocument {
  const d = parseScene(kanal);
  const feeders = [
    {
      id: "F1",
      name: "Quelle",
      x: 0.06,
      y: 0.5,
      width: 0.9,
      angle: 0,
      rate: n,
      speed: 0.05,
      diameter: 2e-3,
      density: 1.2,
      max: n,
    },
  ];
  return {
    ...d,
    domain: { width: 1, height: 1 },
    grid: { nx: 512, ny: 512 },
    particleFeeders: feeders,
  } as SceneDocument;
}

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
  await cdp().send("Performance.enable", {});
  return { rt: runtime as SimRuntime, api: api as HeatApi };
}

describe("Hauptthread und Darstellung (Task_67)", () => {
  it("5000 Partikel bei 512² mit Strömung (mit und ohne Stöße): Bilder je Sekunde", async () => {
    const { adapter } = await requireDevice();
    const fallback = adapter.info.isFallbackAdapter;
    const { rt, api: a } = await start();
    const inner = rt as unknown as { solver: { nx: number } | null; flow: unknown };
    const out: Sample[] = [];
    for (const collisions of [false, true]) {
      const r = await a.call("scene.load", {
        scene: { ...particleScene(5000), particleCollisions: collisions },
      });
      expect(r.ok).toBe(true);
      flushSync();
      await waitFor(() => inner.solver?.nx === 512 && !!inner.flow, 60_000);
      await waitFor(() => (rt.simTime ?? 0) > 0, 60_000);
      await waitFor(
        () => Number(host?.querySelector("[data-testid=particles]")?.getAttribute("data-count")) === 5000,
        60_000,
      );
      await sleep(1500);
      const s = await measure(rt, 5000);
      console.log(fmt(`5000 Partikel 512², Stöße ${collisions ? "an" : "aus"}`, s));
      out.push(s);
    }
    if (!fallback)
      for (const s of out) {
        // Bildtakt flüssig, Darstellung und Oberfläche ≤ 2 ms Skript je Bild (vorher 5000 SVG-Kreise: 20 Bilder/s,
        // 18 ms Skript). Die Darstellungsaufträge je Sekunde begrenzt die Partikelphysik auf der CPU (≈ 0,7 s je
        // Sekunde bei 5000 Partikeln, Task_67 „Erkenntnisse“) – nur Ausgabe, kein Kriterium.
        expect(s.raf).toBeGreaterThanOrEqual(55);
        expect(s.scriptMs).toBeLessThanOrEqual(2);
      }
  }, 180_000);

  it("Leerlauf (Standardszene läuft ohne Eingabe) und angehalten: Skriptzeit je Bild", async () => {
    const { adapter } = await requireDevice();
    const fallback = adapter.info.isFallbackAdapter;
    const { rt, api: a } = await start();
    await waitFor(() => rt.simTime > 0, 60_000);
    await sleep(2000);
    const run = await measure(rt, 4000);
    console.log(fmt("Leerlauf (läuft)", run));
    await a.call("sim.pause", {});
    await sleep(500);
    const paused = await measure(rt, 3000);
    console.log(fmt("angehalten", paused));
    if (!fallback) {
      expect(run.scriptMs).toBeLessThanOrEqual(1);
      expect(paused.scriptMs).toBeLessThanOrEqual(1);
    }
  }, 120_000);
});
