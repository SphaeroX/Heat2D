import { mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vitest";
import "../../../src/ui/theme/tokens.css";
import "../../../src/ui/theme/components.css";
import "../../../src/ui/theme/editor.css";
import type { HeatApi } from "../../../src/api/api";
import type { SceneDocument } from "../../../src/core/scene/types";
import App from "../../../src/ui/App.svelte";
import type { Runtime } from "../../../src/ui/runtime";

// Direkt nach „Stationär lösen“ gelten die Sensoren für das neue Feld (die simulierte Zeit ändert sich dabei nicht,
// eine alte Lesung ist an ihr also nicht zu erkennen). Mit Strahlung lehnt auch der CPU-Modus ab.
// Orakel: analytische ebene Wand, q = k·ΔT/L·H.

let app: ReturnType<typeof mount> | null = null;
let host: HTMLElement | null = null;
let rt: Runtime | null = null;
let api: HeatApi | null = null;

const memoryStorage = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
};

function start(cpu: boolean) {
  host = document.createElement("div");
  host.style.width = "1440px";
  host.style.height = "900px";
  document.body.append(host);
  const set = (r: Runtime | null) => {
    rt = r;
  };
  app = mount(App, {
    target: host,
    props: {
      ...(cpu ? { nav: {} } : {}),
      storage: memoryStorage(),
      initialLocale: "de",
      autoplay: false,
      onRuntime: set,
      onCpuRuntime: set,
      onApi: (a: HeatApi) => (api = a),
    },
  });
  return host;
}

afterEach(() => {
  if (app) unmount(app);
  host?.remove();
  app = null;
  host = null;
  rt = null;
  api = null;
});

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const waitFor = async (cond: () => boolean, ms = 30_000) => {
  const t0 = performance.now();
  while (!cond()) {
    if (performance.now() - t0 > ms) throw new Error("Zeitüberschreitung");
    await sleep(20);
  }
};

const W = 0.1;
const H = 0.02;
const mat = (k: number) => ({ name: "Wand", k, rho: 1000, cp: 1000, phase: "solid" as const });
function wall(k: number): SceneDocument {
  return {
    name: "Wand",
    domain: { width: W, height: H },
    grid: { nx: 40, ny: 8 },
    initialTemperature: 293.15,
    background: { material: "a" },
    boundary: {
      west: { type: "dirichlet", T: 373.15 },
      east: { type: "dirichlet", T: 293.15 },
      south: { type: "adiabatic" },
      north: { type: "adiabatic" },
    },
    materials: { a: mat(k) },
    shapes: [],
    sensors: [{ id: "Q1", name: "Q 1", kind: "heatFlux", x: W / 2, y: H / 2, length: H, angle: 0 }],
  };
}

function value<T>(r: Awaited<ReturnType<HeatApi["call"]>>): T {
  if (!r.ok) throw new Error(`${r.error.code}: ${r.error.message}`);
  return r.value as T;
}

for (const cpu of [false, true]) {
  describe(`Sensoren nach „Stationär lösen“ (${cpu ? "CPU-Modus" : "GPU"})`, () => {
    it("sensors.read unmittelbar danach: Wärmestrom der ebenen Wand, auch beim zweiten Material", async () => {
      start(cpu);
      await waitFor(() => rt !== null && api !== null);
      const a = api as HeatApi;
      for (const k of [1, 2]) {
        value(await a.call("scene.load", { scene: wall(k) }));
        await waitFor(() => rt?.settled === true);
        await sleep(200);
        expect(value<{ converged: boolean }>(await a.call("sim.solveSteady")).converged).toBe(true);
        const q = value<{ value: number }[]>(await a.call("sensors.read"))[0]?.value as number;
        const exact = ((k * 80) / W) * H;
        expect(Math.abs(q - exact) / exact).toBeLessThan(cpu ? 1e-3 : 1e-2);
      }
    }, 60_000);

    it("mit Strahlung: sim.solveSteady → unavailable", async () => {
      start(cpu);
      await waitFor(() => rt !== null && api !== null);
      const a = api as HeatApi;
      const env = { type: "environment", temperature: 293.15 } as const;
      const doc = { ...wall(1), radiation: { boundary: { west: env, east: env, south: env, north: env } } };
      value(await a.call("scene.load", { scene: doc }));
      await waitFor(() => rt?.settled === true);
      await sleep(200);
      expect(await a.call("sim.solveSteady")).toMatchObject({ ok: false, error: { code: "unavailable" } });
    }, 60_000);
  });
}
