import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vitest";
import "../../../src/ui/theme/tokens.css";
import "../../../src/ui/theme/components.css";
import "../../../src/ui/theme/editor.css";
import type { HeatApi } from "../../../src/api/api";
import App from "../../../src/ui/App.svelte";
import type { Runtime } from "../../../src/ui/runtime";

// Task_51: Überlagerung der Ursprungsvariante, Zähler, Änderungsliste und Zurücksetzen in der App (CPU-Modus:
// f64-Rechenkern, bitgleich). Die Überlagerung ist reine Darstellung – das Feld nach gleicher Schrittfolge ist
// mit und ohne Überlagerung bitgleich.

let app: ReturnType<typeof mount> | null = null;
let host: HTMLElement | null = null;
let rt: Runtime | null = null;
let api: HeatApi | null = null;

const memoryStorage = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
};

function start() {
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
      nav: {},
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
const waitFor = async (cond: () => boolean, ms = 20_000) => {
  const t0 = performance.now();
  while (!cond()) {
    if (performance.now() - t0 > ms) throw new Error("Zeitüberschreitung");
    await sleep(20);
  }
};
const q = <T extends Element = HTMLElement>(el: ParentNode, id: string) => {
  const e = el.querySelector<T & Element>(`[data-testid=${id}]`);
  if (!e) throw new Error(`${id} fehlt`);
  return e as unknown as T;
};
const status = () => {
  const s = (api as HeatApi).host.stats();
  return { time: s?.simTime ?? Number.NaN, steps: s?.stepCount ?? Number.NaN };
};
const ghosts = (el: HTMLElement) => [...el.querySelectorAll<SVGPathElement>("[data-ghost]")];
const fieldBytes = async (r: Runtime) => {
  const f = await r.readField();
  return new Uint8Array((f?.theta ?? new Float32Array()).buffer.slice(0));
};
async function steps(k: number) {
  const r = rt as Runtime;
  const t0 = performance.now();
  let before = status().steps;
  while (!(status().steps > before)) {
    if (performance.now() - t0 > 60_000) throw new Error("Laufzeit rechnet nicht");
    before = Number.isFinite(status().steps) ? status().steps : before;
    r.stepOnce();
    await sleep(200);
    if (status().steps > before) break;
  }
  const first = status().steps;
  for (let i = 1; i < k; i++) {
    r.stepOnce();
    await sleep(30);
  }
  await waitFor(() => k === 1 || status().steps > first);
  await sleep(300);
}

/** Kopie anlegen (wird aktiv) und darin den ersten Körper um 10 mm nach rechts schieben */
async function movedCopy(el: HTMLElement) {
  const a = api as HeatApi;
  expect((await a.call("case.add", {})).ok).toBe(true);
  flushSync();
  await waitFor(() => el.querySelector("[data-testid=case-bar]") !== null);
  const s = a.host.doc().shapes[0];
  if (!s) throw new Error("Beispielszene ohne Körper");
  a.host.execute({ type: "transformShape", id: s.id, transform: { x: s.transform.x + 0.01 } });
  flushSync();
  return { id: s.id, x: s.transform.x, count: a.host.doc().shapes.length };
}

describe("Ursprungsvariante in der App (Task_51)", () => {
  it("Zähler, Geisterkonturen nur mit Schalter („nur geänderte“/„alle“), Liste, Zurücksetzen", async () => {
    const el = start();
    await waitFor(() => rt !== null && api !== null);
    const { id, x, count } = await movedCopy(el);
    expect(q(el, "case-changes-count").textContent?.trim()).toBe("1");
    // Schalter aus: keine Geister
    expect(ghosts(el)).toHaveLength(0);
    q<HTMLButtonElement>(el, "case-overlay").click();
    flushSync();
    expect(ghosts(el).map((g) => g.dataset.ghost)).toEqual([id]);
    // Liste öffnen, „alle“
    q<HTMLButtonElement>(el, "case-changes").click();
    flushSync();
    q<HTMLButtonElement>(el, "changes-mode-all").click();
    flushSync();
    expect(ghosts(el)).toHaveLength(count);
    const rows = [...el.querySelectorAll<HTMLElement>("[data-testid=change-row]")];
    expect(rows).toHaveLength(1);
    expect(rows[0]?.textContent).toContain("verschoben Δx +10,00");
    // Klick wählt den Körper aus
    rows[0]?.querySelector<HTMLButtonElement>(".ed-change-main")?.click();
    flushSync();
    expect(rows[0]?.querySelector(".ed-change-main")?.getAttribute("aria-current")).toBe("true");
    // Zurücksetzen: exakt, Liste leer, ein Undo-Schritt
    q<HTMLButtonElement>(el, "change-revert").click();
    flushSync();
    expect((api as HeatApi).host.doc().shapes[0]?.transform.x).toBe(x);
    expect(q(el, "case-changes-count").textContent?.trim()).toBe("0");
    expect(el.querySelector("[data-testid=changes-empty]")).not.toBeNull();
    expect((await (api as HeatApi).call("edit.undo")).ok).toBe(true);
    flushSync();
    expect((api as HeatApi).host.doc().shapes[0]?.transform.x).toBe(x + 0.01);
    // Schalter wieder aus
    q<HTMLButtonElement>(el, "case-overlay").click();
    flushSync();
    expect(ghosts(el)).toHaveLength(0);
  });

  it("Bearbeiten → Auf Ursprung zurücksetzen; gelöschter Körper wird wiederhergestellt", async () => {
    const el = start();
    await waitFor(() => rt !== null && api !== null);
    const { id, x } = await movedCopy(el);
    // auswählen über die Änderungsliste, dann Bearbeiten-Menü
    q<HTMLButtonElement>(el, "case-changes").click();
    flushSync();
    el.querySelector<HTMLButtonElement>("[data-testid=change-row] .ed-change-main")?.click();
    flushSync();
    q<HTMLButtonElement>(el, "edit-menu").click();
    flushSync();
    q<HTMLButtonElement>(el, "edit-revert-origin").click();
    flushSync();
    expect((api as HeatApi).host.doc().shapes[0]?.transform.x).toBe(x);
    // löschen und aus der Liste wiederherstellen
    expect((await (api as HeatApi).call("shape.delete", { id })).ok).toBe(true);
    flushSync();
    const row = el.querySelector<HTMLElement>("[data-testid=change-row][data-status=removed]");
    expect(row).not.toBeNull();
    row?.querySelector<HTMLButtonElement>("[data-testid=change-revert]")?.click();
    flushSync();
    expect((api as HeatApi).host.doc().shapes[0]?.id).toBe(id);
    expect(q(el, "case-changes-count").textContent?.trim()).toBe("0");
  });

  it("Physik unverändert: Feld nach gleicher Schrittfolge mit und ohne Überlagerung bitgleich", async () => {
    const el = start();
    await waitFor(() => rt !== null && api !== null);
    await movedCopy(el);
    // Vorlauf: Laufzeit hat die geänderte Szene übernommen, dann Anfangszustand
    await sleep(500);
    await steps(2);
    (api as HeatApi).callSync("sim.reset");
    await waitFor(() => status().time === 0);
    await sleep(300);
    await steps(4);
    const off = await fieldBytes(rt as Runtime);
    const tOff = status().time;
    (api as HeatApi).callSync("sim.reset");
    await waitFor(() => status().time === 0);
    q<HTMLButtonElement>(el, "case-overlay").click();
    flushSync();
    expect(ghosts(el).length).toBeGreaterThan(0);
    await sleep(300);
    await steps(4);
    expect(status().time).toBe(tOff);
    expect(await fieldBytes(rt as Runtime)).toEqual(off);
  });
});
