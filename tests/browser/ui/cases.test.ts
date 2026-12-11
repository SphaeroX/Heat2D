import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vitest";
import "../../../src/ui/theme/tokens.css";
import "../../../src/ui/theme/components.css";
import "../../../src/ui/theme/editor.css";
import type { HeatApi } from "../../../src/api/api";
import App from "../../../src/ui/App.svelte";
import { de } from "../../../src/ui/i18n/de";
import type { Runtime } from "../../../src/ui/runtime";

// Task_50: Varianten in der App (GPU und CPU-Modus). Variantenleiste erst ab zwei Varianten, Wechsel übernimmt
// die Szene in die Laufzeit (t = 0, eigene Undo-Historie je Variante); im CPU-Modus ist der Lauf einer Variante
// nach Wechsel und Rückwechsel bitgleich zum Lauf ohne Wechsel (f64-Rechenkern).

let app: ReturnType<typeof mount> | null = null;
let host: HTMLElement | null = null;
let rt: Runtime | null = null;
let api: HeatApi | null = null;

const memoryStorage = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
};

function start(cpu: boolean, width = 1440, height = 900) {
  host = document.createElement("div");
  host.style.width = `${width}px`;
  host.style.height = `${height}px`;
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
const tabs = (el: HTMLElement) => [...el.querySelectorAll<HTMLElement>("[data-testid=case-tab]")];
const tabNames = (el: HTMLElement) =>
  tabs(el).map((t) => t.querySelector(".ed-case-name")?.textContent?.trim());
const activeTab = (el: HTMLElement) => tabs(el).find((t) => t.getAttribute("aria-selected") === "true");
const fieldBytes = async (r: Runtime) => {
  const f = await r.readField();
  return new Uint8Array((f?.theta ?? new Float32Array()).buffer.slice(0));
};
/** k Einzelschritte (angehalten) und warten, bis die Laufzeit sie gerechnet hat */
async function steps(k: number) {
  const r = rt as Runtime;
  // Laufzeit bereit (erster GPU-Start kompiliert Shader): ein Schritt kommt an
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
function openFileEntry(el: HTMLElement, id: string) {
  q<HTMLButtonElement>(el, "file-menu").click();
  flushSync();
  q<HTMLButtonElement>(el, id).click();
  flushSync();
}

for (const cpu of [false, true]) {
  describe(`Varianten in der App (${cpu ? "CPU-Modus" : "GPU"})`, () => {
    it("Leiste ab zwei Varianten; Duplizieren, Wechsel ab t = 0, eigene Undo-Historie je Variante", async () => {
      const el = start(cpu);
      await waitFor(() => rt !== null && api !== null);
      expect(el.querySelector("[data-testid=case-bar]")).toBeNull();
      await sleep(500);
      await steps(3);
      expect(status().time).toBeGreaterThan(0);
      const shapesA = (api as HeatApi).host.doc().shapes.map((s) => s.id);
      expect(shapesA.length).toBeGreaterThan(0);

      // Datei → Variante anlegen: Kopie wird aktiv, Simulation beginnt bei t = 0
      openFileEntry(el, "file-case-add");
      await waitFor(() => el.querySelector("[data-testid=case-bar]") !== null);
      expect(tabNames(el)).toEqual(["A", "B"]);
      expect(activeTab(el)?.querySelector(".ed-case-name")?.textContent).toBe("B");
      expect(tabs(el)[1]?.querySelector(".ed-case-from")?.textContent).toBe(
        de["case.from"].replace("{name}", "A"),
      );
      await waitFor(() => status().time === 0);
      expect(status().steps).toBe(0);

      // in B einen Körper löschen
      const r = await (api as HeatApi).call("shape.delete", { id: shapesA[0] });
      expect(r.ok).toBe(true);
      flushSync();
      expect((api as HeatApi).host.doc().shapes).toHaveLength(shapesA.length - 1);

      // zurück zu A (Klick auf den Reiter): A unverändert, kein Undo-Schritt aus B
      tabs(el)[0]?.click();
      flushSync();
      await waitFor(() => (api as HeatApi).host.doc().shapes.length === shapesA.length);
      expect(q<HTMLButtonElement>(el, "undo").disabled).toBe(true);
      // B behält seine Historie
      tabs(el)[1]?.click();
      flushSync();
      expect(q<HTMLButtonElement>(el, "undo").disabled).toBe(false);
      (await (api as HeatApi).call("edit.undo")).ok;
      flushSync();
      expect((api as HeatApi).host.doc().shapes).toHaveLength(shapesA.length);
    });

    it("Ergebnis von A nach Wechsel und Rückwechsel gleich dem Lauf ohne Wechsel", async () => {
      const el = start(cpu);
      await waitFor(() => rt !== null && api !== null);
      await sleep(500);
      await steps(4);
      const want = await fieldBytes(rt as Runtime);
      const wantTime = status().time;
      (api as HeatApi).callSync("sim.reset");
      await waitFor(() => status().time === 0);
      // B anlegen (wechselt), dort rechnen, zurück zu A und dieselbe Schrittfolge
      expect((await (api as HeatApi).call("case.add", { from: "C1" })).ok).toBe(true);
      flushSync();
      await waitFor(() => status().time === 0);
      await steps(2);
      expect((await (api as HeatApi).call("case.select", { id: "C1" })).ok).toBe(true);
      flushSync();
      await waitFor(() => status().time === 0 && status().steps === 0);
      await sleep(300);
      await steps(4);
      expect(status().time).toBe(wantTime);
      const got = await fieldBytes(rt as Runtime);
      if (cpu) expect(got).toEqual(want);
      else expect(got.length).toBe(want.length);
      expect(tabNames(el)).toEqual(["A", "B"]);
    });
  });
}

describe("Variantenleiste: Bedienung", () => {
  it("Umbenennen (Doppelklick, F2), Notiz, Neu (leer), Umsortieren per Tastatur, Löschen mit Rückfrage", async () => {
    const el = start(true);
    await waitFor(() => rt !== null && api !== null);
    openFileEntry(el, "file-case-add");
    await waitFor(() => el.querySelector("[data-testid=case-bar]") !== null);

    // Doppelklick → Eingabe, Enter übernimmt
    tabs(el)[1]?.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
    flushSync();
    const input = q<HTMLInputElement>(el, "case-rename");
    input.value = "dicker";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    flushSync();
    expect(tabNames(el)).toEqual(["A", "dicker"]);
    // F2 → Eingabe, Escape verwirft
    tabs(el)[0]?.focus();
    tabs(el)[0]?.dispatchEvent(new KeyboardEvent("keydown", { key: "F2", bubbles: true }));
    flushSync();
    const input2 = q<HTMLInputElement>(el, "case-rename");
    input2.value = "x";
    input2.dispatchEvent(new Event("input", { bubbles: true }));
    input2.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    flushSync();
    expect(tabNames(el)).toEqual(["A", "dicker"]);

    // Notiz der aktiven Variante
    q<HTMLButtonElement>(el, "case-note").click();
    flushSync();
    const note = q<HTMLTextAreaElement>(el, "case-note-text");
    note.value = "Wand 2 cm";
    note.dispatchEvent(new Event("input", { bubbles: true }));
    q<HTMLButtonElement>(el, "case-note-save").click();
    flushSync();
    const list = (await (api as HeatApi).call("case.list")) as { value: { cases: { note: string }[] } };
    expect(list.value.cases[1]?.note).toBe("Wand 2 cm");
    expect(tabs(el)[1]?.getAttribute("title")).toContain("Wand 2 cm");

    // Neu (leer): dritte Variante ohne Körper, aktiv; Name = erster freier Buchstabe (B ist frei geworden)
    q<HTMLButtonElement>(el, "case-add-empty").click();
    flushSync();
    expect(tabNames(el)).toEqual(["A", "dicker", "B"]);
    await waitFor(() => (api as HeatApi).host.doc().shapes.length === 0);

    // Umsortieren: Alt+Pfeil links verschiebt den fokussierten Reiter
    tabs(el)[2]?.focus();
    tabs(el)[2]?.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowLeft", altKey: true, bubbles: true }),
    );
    flushSync();
    expect(tabNames(el)).toEqual(["A", "B", "dicker"]);

    // Löschen mit Rückfrage: Abbrechen lässt alles, Bestätigen löscht
    q<HTMLButtonElement>(el, "case-delete").click();
    flushSync();
    expect(q(el, "case-delete-dialog").textContent).toContain("„B“");
    q<HTMLButtonElement>(el, "case-delete-cancel").click();
    flushSync();
    expect(tabNames(el)).toEqual(["A", "B", "dicker"]);
    q<HTMLButtonElement>(el, "case-delete").click();
    flushSync();
    q<HTMLButtonElement>(el, "case-delete-confirm").click();
    flushSync();
    expect(tabNames(el)).toEqual(["A", "dicker"]);
    // dicker beruht auf A und wird jetzt aktiv (rechte Nachbarin)
    expect(activeTab(el)?.querySelector(".ed-case-name")?.textContent).toBe("dicker");
    // bei einer Variante verschwindet die Leiste
    q<HTMLButtonElement>(el, "case-delete").click();
    flushSync();
    q<HTMLButtonElement>(el, "case-delete-confirm").click();
    flushSync();
    expect(el.querySelector("[data-testid=case-bar]")).toBeNull();
  });

  it("Ziehen zum Umsortieren (Zeiger, auch Touch)", async () => {
    const el = start(true);
    await waitFor(() => rt !== null && api !== null);
    await (api as HeatApi).call("case.add", { select: false });
    await (api as HeatApi).call("case.add", { select: false });
    flushSync();
    expect(tabNames(el)).toEqual(["A", "B", "C"]);
    const [a, , c] = tabs(el) as HTMLElement[];
    const ra = (a as HTMLElement).getBoundingClientRect();
    const rc = (c as HTMLElement).getBoundingClientRect();
    const ev = (type: string, x: number) =>
      new PointerEvent(type, {
        bubbles: true,
        clientX: x,
        clientY: ra.top + ra.height / 2,
        pointerId: 7,
        pointerType: "touch",
        isPrimary: true,
      });
    (a as HTMLElement).dispatchEvent(ev("pointerdown", ra.left + 4));
    (a as HTMLElement).dispatchEvent(ev("pointermove", ra.left + 30));
    (a as HTMLElement).dispatchEvent(ev("pointermove", rc.right - 2));
    (a as HTMLElement).dispatchEvent(ev("pointerup", rc.right - 2));
    flushSync();
    expect(tabNames(el)).toEqual(["B", "C", "A"]);
  });

  it("Tablet hoch und Englisch: Leiste sichtbar, Ziele ≥ Touch-Größe, Texte übersetzt", async () => {
    host = document.createElement("div");
    host.style.width = "820px";
    host.style.height = "1180px";
    document.body.append(host);
    app = mount(App, {
      target: host,
      props: {
        nav: {},
        storage: memoryStorage(),
        initialLocale: "en",
        autoplay: false,
        forceLayout: "tablet-p",
        onCpuRuntime: (r: Runtime | null) => (rt = r),
        onApi: (a: HeatApi) => (api = a),
      },
    });
    const el = host;
    await waitFor(() => rt !== null && api !== null);
    await (api as HeatApi).call("case.add", {});
    flushSync();
    const bar = q(el, "case-bar");
    expect(bar.getAttribute("aria-label")).toBe("Cases");
    const h = (tabs(el)[0] as HTMLElement).getBoundingClientRect().height;
    expect(h).toBeGreaterThanOrEqual(44);
    expect(q(el, "case-add-empty").getAttribute("aria-label")).toBe("New empty case");
  });
});
