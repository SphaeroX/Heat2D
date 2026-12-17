import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vitest";
import "../../../src/ui/theme/tokens.css";
import "../../../src/ui/theme/components.css";
import "../../../src/ui/theme/editor.css";
import type { HeatApi } from "../../../src/api/api";
import type { SceneDocument } from "../../../src/core/scene/types";
import { PARTICLE_SVG_MAX } from "../../../src/render/particle-layer";
import { PARTICLE_STRIDE, type ParticleView } from "../../../src/sim/particles/runner";
import App from "../../../src/ui/App.svelte";
import type { SimRuntime } from "../../../src/ui/sim-runtime";
import { MAT } from "../../unit/sim/raster/helpers";

// Task_67: Partikel als Canvas statt SVG-Kreisen. Orakel: an der Bildschirmlage jedes Partikels aus
// ParticleRunner.view() (Feldrechteck im Viewport, Welt → Bildschirm) ist das Partikel-Canvas gefüllt (Kern
// --overlay-ink, Pixeltoleranz ±1 px), daneben (außerhalb jedes Kreises) leer. Haken `data-testid="particles"` mit
// `data-count` bleibt; bis PARTICLE_SVG_MAX Partikel weiter SVG-Kreise (`.ol-particle`).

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
const frames = async (n: number) => {
  for (let i = 0; i < n; i++) await new Promise((r) => requestAnimationFrame(r));
};

function scene(n: number): SceneDocument {
  const particles = [];
  const cols = Math.ceil(Math.sqrt(n));
  for (let k = 0; k < n; k++)
    particles.push({
      id: `P${k + 1}`,
      name: `P${k + 1}`,
      x: 0.01 + 0.08 * ((k % cols) / cols),
      y: 0.01 + 0.08 * (Math.floor(k / cols) / cols),
      diameter: 1.2e-3,
      density: 1000,
      motion: undefined,
    });
  return {
    name: "Partikel",
    domain: { width: 0.1, height: 0.1 },
    grid: { nx: 64, ny: 64 },
    initialTemperature: 293.15,
    background: { material: "air" },
    boundary: {
      west: { type: "adiabatic" },
      east: { type: "adiabatic" },
      south: { type: "adiabatic" },
      north: { type: "adiabatic" },
    },
    materials: { ...MAT },
    shapes: [],
    particles,
  } as unknown as SceneDocument;
}

async function start(): Promise<{ rt: SimRuntime; api: HeatApi; el: HTMLElement }> {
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
      autoplay: false,
      onRuntime: (rt: SimRuntime | null) => (runtime = rt),
      onApi: (a: HeatApi) => (api = a),
    },
  });
  await waitFor(() => runtime !== null && api !== null);
  return { rt: runtime as SimRuntime, api: api as HeatApi, el: host };
}

describe("Partikelebene im Feld (Task_67)", () => {
  it("300 Partikel: Canvas an den Lagen aus ParticleRunner.view(), Haken data-count, keine SVG-Kreise", async () => {
    const { rt, api: a, el } = await start();
    const r = await a.call("scene.load", { scene: scene(300) });
    expect(r.ok).toBe(true);
    flushSync();
    const inner = rt as unknown as {
      particles: { view(): ParticleView | null };
      solver: { nx: number } | null;
    };
    await waitFor(() => inner.solver?.nx === 64 && inner.particles.view() !== null, 30_000);
    await waitFor(() => el.querySelector("[data-testid=particles]")?.getAttribute("data-count") === "300");
    await frames(4);
    expect(el.querySelectorAll(".ol-particle")).toHaveLength(0);
    const cv = el.querySelector<HTMLCanvasElement>("[data-testid=particle-canvas]");
    expect(cv).not.toBeNull();
    const canvas = cv as HTMLCanvasElement;
    const vp = el.querySelector("[data-testid=field-viewport]")?.getBoundingClientRect() as DOMRect;
    const fb = el.querySelector(".ed-field")?.getBoundingClientRect() as DOMRect;
    const kx = canvas.width / vp.width;
    const ky = canvas.height / vp.height;
    const img = canvas.getContext("2d")?.getImageData(0, 0, canvas.width, canvas.height) as ImageData;
    const at = (px: number, py: number) => {
      const o = 4 * (Math.round(py) * img.width + Math.round(px));
      return [img.data[o], img.data[o + 1], img.data[o + 2], img.data[o + 3]] as number[];
    };
    const v = inner.particles.view() as ParticleView;
    const n = v.data.length / PARTICLE_STRIDE;
    expect(n).toBe(300);
    let hit = 0;
    for (let k = 0; k < n; k++) {
      const x = v.data[PARTICLE_STRIDE * k] as number;
      const y = v.data[PARTICLE_STRIDE * k + 1] as number;
      const sx = (fb.left - vp.left + (x / 0.1) * fb.width) * kx;
      const sy = (fb.top - vp.top + (1 - y / 0.1) * fb.height) * ky;
      // Pixeltoleranz ±1 px: hellster Punkt im 3 × 3-Fenster ist deckend und hell (Kern --overlay-ink)
      let best = 0;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const [cr = 0, cg = 0, cb = 0, ca = 0] = at(sx + dx, sy + dy);
          if (ca > 200) best = Math.max(best, Math.min(cr, cg, cb));
        }
      if (best > 200) hit++;
    }
    expect(hit).toBe(n);
    // zwischen zwei Partikeln (halber Abstand diagonal) ist nichts gezeichnet
    const x0 = v.data[0] as number;
    const y0 = v.data[1] as number;
    const step = 0.08 / Math.ceil(Math.sqrt(300));
    const mx = (fb.left - vp.left + ((x0 + step / 2) / 0.1) * fb.width) * kx;
    const my = (fb.top - vp.top + (1 - (y0 + step / 2) / 0.1) * fb.height) * ky;
    expect(at(mx, my)[3]).toBe(0);
  }, 90_000);

  it(`bis ${PARTICLE_SVG_MAX} Partikel: SVG-Kreise wie bisher, kein Partikel-Canvas`, async () => {
    const { rt, api: a, el } = await start();
    const r = await a.call("scene.load", { scene: scene(3) });
    expect(r.ok).toBe(true);
    flushSync();
    const inner = rt as unknown as { solver: { nx: number } | null };
    await waitFor(() => inner.solver?.nx === 64);
    await waitFor(() => el.querySelector("[data-testid=particles]")?.getAttribute("data-count") === "3");
    expect(el.querySelectorAll(".ol-particle")).toHaveLength(3);
    expect(el.querySelector("[data-testid=particle-canvas]")).toBeNull();
  }, 60_000);
});
