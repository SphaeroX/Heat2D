import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vitest";
import "../../../src/ui/theme/tokens.css";
import "../../../src/ui/theme/components.css";
import "../../../src/ui/theme/editor.css";
import type { HeatApi } from "../../../src/api/api";
import { type CaseResult, DEFAULT_RUN_SETTINGS, encodeField } from "../../../src/core/project/results";
import type { ColorScales } from "../../../src/core/scene/color-scales";
import App from "../../../src/ui/App.svelte";
import CompareDialog from "../../../src/ui/components/CompareDialog.svelte";
import { createTranslator } from "../../../src/ui/i18n/translate";

// Task_84: Vergleichsansicht je Größe – Auswahl der Größe (nur Größen mit Ergebnisfeld), Feldbilder und
// Differenzfeld dieser Größe, feste Skala aus den Szenen der Varianten (bzw. der Bezugsvariante mit Hinweis),
// sonst gemeinsamer Auto-Bereich. Dazu im Legenden-Popover „Auf alle Varianten übertragen“ (nur im Projekt).

let app: ReturnType<typeof mount> | null = null;
let host: HTMLElement | null = null;

afterEach(() => {
  if (app) unmount(app);
  host?.remove();
  app = null;
  host = null;
});

const grid = (values: number[]) => ({ nx: 4, ny: 2, width: 0.4, height: 0.2, data: encodeField(values) });

function result(speed: number[] | null): CaseResult {
  return {
    fingerprint: "x",
    settings: { ...DEFAULT_RUN_SETTINGS },
    time: 1,
    steady: true,
    backend: "gpu",
    grid: { nx: 4, ny: 2 },
    field: { min: 293, max: 300, mean: 296 },
    bodies: [],
    sensors: [],
    balance: null,
    accuracy: { level: "ok", checks: [] },
    metrics: [],
    image: null,
    temperature: grid([293, 294, 295, 296, 297, 298, 299, 300]),
    ...(speed ? { fields: { speed: grid(speed) } } : {}),
  };
}

function open(cases: { id: string; name: string; speed: number[] | null; scales?: ColorScales }[]) {
  host = document.createElement("div");
  document.body.append(host);
  app = mount(CompareDialog, {
    target: host,
    props: {
      t: createTranslator("de"),
      locale: "de",
      tempUnit: "°C",
      colormap: "inferno",
      cases: cases.map((c) => ({
        id: c.id,
        name: c.name,
        status: "current" as const,
        result: result(c.speed),
        ...(c.scales ? { colorScales: c.scales } : {}),
      })),
      run: { ...DEFAULT_RUN_SETTINGS },
      compare: { reference: cases[0]?.id ?? "" },
      runState: null,
      onRunAll: () => {},
      onCancel: () => {},
      onSetRun: () => {},
      onSetCompare: () => {},
      onCsv: () => {},
      onClose: () => {},
    },
  });
  flushSync();
  return host;
}

const pick = (el: HTMLElement, value: string) => {
  const sel = el.querySelector("[data-testid=compare-field]") as HTMLSelectElement;
  sel.value = value;
  sel.dispatchEvent(new Event("change", { bubbles: true }));
  flushSync();
};
const legend = (el: HTMLElement) => el.querySelector("[data-testid=compare-legend]") as HTMLElement;

describe("Vergleichsansicht je Größe", () => {
  it("Größe wählen: nur Größen mit Feld, Bilder und Differenz der Größe, Auto-Bereich", () => {
    const el = open([
      { id: "C1", name: "A", speed: [0, 0.1, 0.2, 0.3, 0, 0.1, 0.2, 0.3] },
      { id: "C2", name: "B", speed: [0, 0.2, 0.4, 0.6, 0, 0.2, 0.4, 0.6] },
    ]);
    const sel = el.querySelector("[data-testid=compare-field]") as HTMLSelectElement;
    expect(Array.from(sel.options).map((o) => o.value)).toEqual(["temperature", "speed"]);
    expect(legend(el).dataset.fixed).toBe("false");
    pick(el, "speed");
    expect(el.querySelectorAll("[data-testid=compare-image] canvas")).toHaveLength(2);
    expect(legend(el).textContent).toContain("m/s");
    expect(legend(el).textContent).toContain("auto");
    expect(legend(el).textContent).toContain("0,6");
    expect(el.querySelector("[data-testid=compare-diff] canvas")).not.toBeNull();
    expect(el.querySelector("[data-testid=compare-diff]")?.textContent).toContain("m/s");
    expect(el.querySelector("[data-testid=compare-scale-mixed]")).toBeNull();
  });

  it("feste Skala aller Varianten: Legende „fest“ mit deren Grenzen", () => {
    const fix = { speed: { min: 0, max: 1 } };
    const el = open([
      { id: "C1", name: "A", speed: [0, 0.1, 0.2, 0.3, 0, 0.1, 0.2, 0.3], scales: fix },
      { id: "C2", name: "B", speed: [0, 0.2, 0.4, 0.6, 0, 0.2, 0.4, 0.6], scales: fix },
    ]);
    pick(el, "speed");
    expect(legend(el).dataset.fixed).toBe("true");
    expect(legend(el).textContent).toContain("fest");
    expect(legend(el).textContent).toMatch(/1,00\s*m\/s/);
    expect(el.querySelector("[data-testid=compare-scale-mixed]")).toBeNull();
  });

  it("unterschiedliche feste Skalen: Skala der Bezugsvariante und Hinweis; Variante ohne Feld → kein Bild", () => {
    const el = open([
      {
        id: "C1",
        name: "A",
        speed: [0, 0.1, 0.2, 0.3, 0, 0.1, 0.2, 0.3],
        scales: { speed: { min: 0, max: 2 } },
      },
      { id: "C2", name: "B", speed: [0, 0.2, 0.4, 0.6, 0, 0.2, 0.4, 0.6] },
      { id: "C3", name: "C", speed: null },
    ]);
    pick(el, "speed");
    expect(legend(el).dataset.fixed).toBe("true");
    expect(legend(el).textContent).toMatch(/2,00\s*m\/s/);
    expect(el.querySelector("[data-testid=compare-scale-mixed]")).not.toBeNull();
    expect(el.querySelectorAll("[data-testid=compare-image] canvas")).toHaveLength(2);
    expect(el.querySelectorAll("[data-testid=compare-image] .ed-cmp-none")).toHaveLength(1);
  });
});

describe("Legenden-Popover: Skalen auf alle Varianten übertragen", () => {
  const memoryStorage = () => {
    const m = new Map<string, string>();
    return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
  };

  it("nur im Projekt sichtbar; Klick überträgt die festen Skalen", async () => {
    let api: HeatApi | null = null;
    host = document.createElement("div");
    host.style.width = "1440px";
    host.style.height = "900px";
    document.body.append(host);
    app = mount(App, {
      target: host,
      props: {
        storage: memoryStorage(),
        initialLocale: "de",
        autoplay: false,
        onApi: (a: HeatApi) => (api = a),
      },
    });
    const t0 = performance.now();
    while (!host.querySelector("button.range-lock")) {
      if (performance.now() - t0 > 15_000) throw new Error("Zeitüberschreitung");
      await new Promise((r) => setTimeout(r, 20));
    }
    const lock = () => host?.querySelector("button.range-lock") as HTMLButtonElement;
    lock().click();
    flushSync();
    expect(host.querySelector("[data-testid=scale-popover]")).not.toBeNull();
    expect(host.querySelector("[data-testid=scale-apply-all]")).toBeNull();
    lock().click();
    flushSync();
    const a = api as unknown as HeatApi;
    expect(a.callSync("case.add", { from: "C1", select: false })).toMatchObject({ ok: true });
    expect(a.callSync("view.set", { scales: { temperature: { min: 280, max: 320 } } })).toMatchObject({
      ok: true,
    });
    flushSync();
    lock().click();
    flushSync();
    const btn = host.querySelector("[data-testid=scale-apply-all]") as HTMLButtonElement;
    expect(btn).not.toBeNull();
    btn.click();
    flushSync();
    const list = a.callSync("project.get", {}) as {
      value: { cases: { scene: { colorScales?: unknown } }[] };
    };
    expect(list.value.cases.map((c) => c.scene.colorScales)).toEqual([
      { temperature: { min: 280, max: 320 } },
      { temperature: { min: 280, max: 320 } },
    ]);
  });
});

describe("GPU-Laufzeit: weitere Ergebnisfelder beim Rechnen einer Variante", () => {
  const memoryStorage = () => {
    const m = new Map<string, string>();
    return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
  };
  const waitFor = async (cond: () => boolean, ms = 30_000) => {
    const t0 = performance.now();
    while (!cond()) {
      if (performance.now() - t0 > ms) throw new Error("Zeitüberschreitung");
      await new Promise((r) => setTimeout(r, 25));
    }
  };

  it("Kanal mit Strömung und Feuchte: |u|, ω, Energie und Feuchtefelder im Ergebnis, |u| ≤ umax", async () => {
    let api: HeatApi | null = null;
    host = document.createElement("div");
    host.style.width = "1440px";
    host.style.height = "900px";
    document.body.append(host);
    app = mount(App, {
      target: host,
      props: {
        storage: memoryStorage(),
        initialLocale: "de",
        autoplay: false,
        onApi: (a: HeatApi) => (api = a),
      },
    });
    const el = host;
    const q = (id: string) => el.querySelector<HTMLElement>(`[data-testid=${id}]`);
    await waitFor(() => api !== null && q("file-menu") !== null);
    q("file-menu")?.click();
    flushSync();
    await waitFor(() => q("file-gallery") !== null);
    q("file-gallery")?.click();
    flushSync();
    await waitFor(() => q("gallery-open-kanal") !== null);
    q("gallery-open-kanal")?.click();
    flushSync();
    const a = api as unknown as HeatApi;
    await waitFor(() => (a.callSync("scene.get") as { value: { flow?: unknown } }).value.flow !== undefined);
    const doc = (a.callSync("scene.get") as { value: { flow: Record<string, unknown> } }).value;
    const up = a.callSync("scene.update", { changes: { flow: { ...doc.flow, humidity: { ambient: 0.5 } } } });
    expect(up).toMatchObject({ ok: true });
    expect(
      a.callSync("case.setRunSettings", { kind: "duration", duration: 0.5, mode: "interactive" }),
    ).toMatchObject({
      ok: true,
    });
    const r = await a.call("case.run", {});
    expect(r).toMatchObject({ ok: true });
    const full = a.callSync("case.results", { full: true }) as {
      value: {
        cases: {
          result: {
            fields?: Record<string, { data: string; nx: number; ny: number }>;
            metrics: { name: string; value: number }[];
          };
        }[];
      };
    };
    const res = full.value.cases[0]?.result;
    expect(Object.keys(res?.fields ?? {})).toEqual(
      expect.arrayContaining(["energy", "speed", "vorticity", "humidity", "mixingRatio", "dewPoint"]),
    );
    const { decodeField } = await import("../../../src/core/project/results");
    const sp = res?.fields?.speed;
    const speed = sp ? decodeField(sp.data, sp.nx * sp.ny) : new Float64Array();
    const umax = res?.metrics.find((m) => m.name === "umax")?.value ?? Number.NaN;
    const max = Math.max(...speed);
    expect(max).toBeGreaterThan(0);
    // gemittelt auf ≤ 128 Zellen: nie über dem größten Zellwert der Laufzeit
    expect(max).toBeLessThanOrEqual(umax * 1.001);
    const hu = res?.fields?.humidity;
    const phi = hu ? decodeField(hu.data, hu.nx * hu.ny).filter((v) => !Number.isNaN(v)) : [];
    expect(phi.length).toBeGreaterThan(0);
    for (const v of phi) expect(v).toBeGreaterThan(0.3);
  });
});
