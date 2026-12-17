import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vitest";
import "../../../src/ui/theme/tokens.css";
import "../../../src/ui/theme/components.css";
import "../../../src/ui/theme/editor.css";
import kanal from "../../../src/core/scene/examples/kanal-hindernis.json?raw";
import { parseScene } from "../../../src/core/scene/serialize";
import type { SceneDocument } from "../../../src/core/scene/types";
import App from "../../../src/ui/App.svelte";
import type { SimRuntime } from "../../../src/ui/sim-runtime";

// Task_66 Abnahme: „Mit 1000 Partikeln bei 1024² keine Vollfeld-Allokation je 100 ms“. Die Partikel lesen das
// Geschwindigkeitsfeld alle 100 ms; seit Task_66 nur u, v in f32 über einen festen Staging-Ring. Gezählt werden
// Rücklese-Puffer (MAP_READ) ab der Größe eines Vollfelds (nx·ny·4 Byte), die die laufende App in 2 s neu anlegt
// (vor Task_66: drei je Partikel-Lesung, also ≈ 60).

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

function scene(): SceneDocument {
  const d = parseScene(kanal);
  const particles = [];
  for (let k = 0; k < 1000; k++) {
    particles.push({
      id: `P${k + 1}`,
      name: `P${k + 1}`,
      x: 0.05 + 0.9 * ((k % 40) / 40),
      y: 0.05 + 0.9 * (Math.floor(k / 40) / 25),
      diameter: 1e-4,
      density: 1000,
    });
  }
  return {
    ...d,
    domain: { width: 1, height: 1 },
    grid: { nx: 1024, ny: 1024 },
    particles,
  } as SceneDocument;
}

describe("Partikel ohne Vollfeld-Allokation (Task_66)", () => {
  it("1000 Partikel bei 1024²: keine neuen Vollfeld-Puffer während des Laufs", async () => {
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
      },
    });
    await waitFor(() => runtime !== null);
    const rt = runtime as SimRuntime;
    const doc = scene();
    rt.loadScene(doc);
    flushSync();
    const inner = rt as unknown as {
      solver: { nx: number; ny: number } | null;
      flow: unknown;
      ctx: { device: GPUDevice };
      particles: { active: boolean };
    };
    await waitFor(() => inner.solver?.nx === 1024 && inner.solver.ny === 1024 && !!inner.flow, 60_000);
    await waitFor(() => rt.simTime > 0, 60_000);
    expect(inner.particles.active).toBe(true);
    await sleep(1000);
    const device = inner.ctx.device;
    const orig = device.createBuffer.bind(device);
    const full = 1024 * 1024 * 4;
    let big = 0;
    device.createBuffer = ((d: GPUBufferDescriptor) => {
      // Rücklese-Puffer (MAP_READ) ab Vollfeldgröße; die Plätze des Verlaufs wachsen einmalig bis zum Budget
      if (d.size >= full && (d.usage & GPUBufferUsage.MAP_READ) !== 0) big++;
      return orig(d);
    }) as GPUDevice["createBuffer"];
    const t0 = rt.simTime;
    try {
      await sleep(2000);
    } finally {
      device.createBuffer = orig;
    }
    expect(rt.simTime).toBeGreaterThan(t0);
    expect(big).toBe(0);
  }, 120_000);
});
