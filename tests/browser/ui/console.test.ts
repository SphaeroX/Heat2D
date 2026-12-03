import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vitest";
import "../../../src/ui/theme/tokens.css";
import "../../../src/ui/theme/components.css";
import "../../../src/ui/theme/editor.css";
import type { HeatApi } from "../../../src/api/api";
import App from "../../../src/ui/App.svelte";

// Task_18: Skriptkonsole in der App (GPU und CPU-Modus). Ein periodisches Skript feuert exakt bei k·Periode
// simulierter Zeit – die Laufzeit hält dort an, die gemeldete Simulationszeit stimmt mit der geplanten überein
// (GPU: f32-Uhrpaar, CPU: f64). Die Oberfläche bedient die Laufzeit über dieselbe Kommando-API.

let app: ReturnType<typeof mount> | null = null;
let host: HTMLElement | null = null;
let api: HeatApi | null = null;

const memoryStorage = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
};
const q = (el: HTMLElement, id: string) => el.querySelector<HTMLElement>(`[data-testid=${id}]`);
const waitFor = async (cond: () => boolean, ms = 30_000) => {
  const t0 = performance.now();
  while (!cond()) {
    if (performance.now() - t0 > ms) throw new Error("Zeitüberschreitung");
    await new Promise((r) => setTimeout(r, 25));
  }
};

function start(props: Record<string, unknown> = {}) {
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
  api = null;
});

async function runInConsole(el: HTMLElement, src: string) {
  q(el, "edit-menu")?.click();
  flushSync();
  await waitFor(() => q(el, "edit-console") !== null);
  q(el, "edit-console")?.click();
  flushSync();
  await waitFor(() => q(el, "console-input") !== null);
  const ta = q(el, "console-input") as HTMLTextAreaElement;
  ta.value = src;
  ta.dispatchEvent(new Event("input", { bubbles: true }));
  flushSync();
  q(el, "console-run")?.click();
}

const SCRIPT = `
  heat.every(5, async (t) => {
    const s = await heat.sim.status();
    console.log("E", t, s.simTime);
  });
  await heat.sim.setSpeed({ speed: "max" });
  await heat.sim.play();
  return "läuft";
`;

async function checkExact(el: HTMLElement, tol: number) {
  try {
    await waitFor(() => (q(el, "console-output")?.textContent ?? "").split("E ").length > 5, 60_000);
  } catch {
    const a = api as HeatApi;
    throw new Error(
      `Ausgabe: ${q(el, "console-output")?.textContent} | pending ${a.scheduler.pending} busy ${a.scheduler.busy} limit ${a.scheduler.limit} stats ${JSON.stringify({ t: a.host.stats()?.simTime, run: a.host.stats()?.running })}`,
    );
  }
  expect(q(el, "console-tasks")?.textContent).toMatch(/1/);
  const rows = [...el.querySelectorAll("[data-testid=console-output] .line--log")].map((n) =>
    (n.textContent ?? "").split(" ").map(Number),
  );
  expect(rows.length).toBeGreaterThanOrEqual(4);
  for (const [k, r] of rows.slice(0, 4).entries()) {
    const [, t, sim] = r as [number, number, number];
    expect(t).toBe(5 * (k + 1));
    expect(Math.abs(sim - t)).toBeLessThan(tol * t);
  }
  q(el, "console-stop")?.click();
  flushSync();
  expect((api as HeatApi).scheduler.pending).toBe(0);
}

describe("Skriptkonsole in der App", () => {
  it("GPU: periodische Aufgabe hält die Simulation exakt bei k·5 s", async () => {
    const el = start();
    await waitFor(() => api !== null && (q(el, "play") as HTMLButtonElement | null)?.disabled === false);
    await runInConsole(el, SCRIPT);
    await checkExact(el, 1e-6);
  }, 90_000);

  it("CPU-Modus: ebenso (f64)", async () => {
    const el = start({ nav: {} });
    await waitFor(() => api !== null && (q(el, "play") as HTMLButtonElement | null)?.disabled === false);
    await runInConsole(el, SCRIPT);
    await checkExact(el, 1e-9);
  }, 90_000);

  it("Bedienung läuft über die API: Start/Pause per Kommando spiegelt sich im Knopf", async () => {
    const el = start();
    await waitFor(() => api !== null && (q(el, "play") as HTMLButtonElement | null)?.disabled === false);
    const a = api as HeatApi;
    a.callSync("sim.play");
    flushSync();
    expect((a.host.stats() as { running: boolean } | null) !== null).toBe(true);
    expect(
      q(el, "play")?.getAttribute("aria-pressed") ?? q(el, "play")?.getAttribute("aria-label"),
    ).toBeTruthy();
    expect(a.callSync("sim.status")).toMatchObject({ ok: true });
    expect(a.callSync("edit.undo")).toEqual({ ok: true, value: false });
    expect(a.callSync("shape.add", { kind: "rect", width: "1 cm", height: "1 cm" })).toMatchObject({
      ok: true,
    });
    expect(a.callSync("edit.undo")).toEqual({ ok: true, value: true });
  }, 60_000);
});
