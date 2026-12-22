import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vitest";
import "../../../src/ui/theme/tokens.css";
import "../../../src/ui/theme/components.css";
import "../../../src/ui/theme/editor.css";
import type { HeatApi } from "../../../src/api/api";
import type { SceneDocument } from "../../../src/core/scene/types";
import App from "../../../src/ui/App.svelte";
import type { Runtime } from "../../../src/ui/runtime";

// Task_52: Ergebnisse je Variante in der App (GPU und CPU-Modus). Orakel: analytische Lösung der ebenen Wand
// (q = k·ΔT/L·H), nicht die eigene GPU-Ausgabe. „Alle rechnen“ hält je Variante ein Ergebnis fest; die
// Vergleichsansicht zeigt Tabelle mit Δ, zwei Feldbilder und das Differenzfeld.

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
  describe(`Ergebnisse je Variante (${cpu ? "CPU-Modus" : "GPU"})`, () => {
    it("ebene Wand k gegen 2k: Wärmestromverhältnis 2, Vergleichsansicht mit Δ, Bildern und Differenzfeld", async () => {
      const el = start(cpu);
      await waitFor(() => rt !== null && api !== null);
      const a = api as HeatApi;
      value(await a.call("scene.load", { scene: wall(1) }));
      value(await a.call("case.add", { from: "C1", name: "B" }));
      value(await a.call("material.set", { key: "a", material: mat(2) }));
      flushSync();
      const run = value<{ cases: { status: string; error?: string }[]; active: string }>(
        await a.call("case.run", { all: true }),
      );
      expect(
        run.cases.map((c) => c.status),
        JSON.stringify(run),
      ).toEqual(["computed", "computed"]);
      expect(run.active).toBe("C2");
      const res = value<{ cases: { status: string; result: { sensors: { value: number }[] } }[] }>(
        await a.call("case.results", {}),
      );
      const q = res.cases.map((c) => c.result.sensors[0]?.value as number);
      const exact = ((1 * 80) / W) * H; // W/m
      expect(Math.abs((q[0] as number) - exact) / exact).toBeLessThan(cpu ? 1e-3 : 1e-2);
      expect(Math.abs((q[1] as number) / (q[0] as number) - 2)).toBeLessThan(cpu ? 1e-4 : 1e-2);
      flushSync();
      // Reiter zeigen „aktuell“
      await waitFor(() => el.querySelectorAll("[data-testid=case-result][data-status=current]").length === 2);

      // Vergleichsansicht
      (el.querySelector("[data-testid=case-compare]") as HTMLButtonElement).click();
      flushSync();
      // der Dialog ist ein eigener Chunk (Task_68) und kann beim Klick noch laden
      await waitFor(() => el.querySelector("[data-testid=compare-dialog]") !== null);
      const dlg = el.querySelector("[data-testid=compare-dialog]") as HTMLElement;
      expect(dlg).not.toBeNull();
      const row = dlg.querySelector('[data-row="sensor.Q1"]') as HTMLElement;
      expect(row).not.toBeNull();
      expect(row.querySelector("[data-testid=compare-delta]")?.textContent).toMatch(/Δ \+/);
      expect(dlg.querySelectorAll("[data-testid=compare-image] canvas")).toHaveLength(2);
      const diff = dlg.querySelector("[data-testid=compare-diff] canvas") as HTMLCanvasElement;
      expect(diff).not.toBeNull();
      expect(diff.width).toBeGreaterThan(0);
      // Bearbeiten macht das Ergebnis der aktiven Variante veraltet
      (dlg.querySelector("[data-testid=compare-close]") as HTMLButtonElement).click();
      value(await a.call("material.set", { key: "a", material: mat(3) }));
      flushSync();
      await waitFor(() => el.querySelectorAll("[data-testid=case-result][data-status=stale]").length === 1);
      await sleep(50);
    }, 120_000);
  });
}
