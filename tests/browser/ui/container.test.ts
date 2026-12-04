import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vitest";
import "../../../src/ui/theme/tokens.css";
import "../../../src/ui/theme/components.css";
import "../../../src/ui/theme/editor.css";
import App from "../../../src/ui/App.svelte";

// Task_31 in der App: Abschnitt „Behälter“ im Inspector (an/aus, Wanddicke, offen, Füllung, Füllstand,
// Auflösen), Innenkontur im Feld, Ventilator gesperrt. Orakel: Szenendokument nach jeder Eingabe, Undo nimmt
// genau eine Änderung zurück.

let app: ReturnType<typeof mount> | null = null;
let host: HTMLElement | null = null;

function start() {
  host = document.createElement("div");
  host.style.width = "1440px";
  host.style.height = "900px";
  document.body.append(host);
  app = mount(App, {
    target: host,
    props: { nav: navigator, storage: null, initialLocale: "de", autoplay: false },
  });
  flushSync();
  return host;
}

afterEach(() => {
  if (app) unmount(app);
  host?.remove();
  app = null;
  host = null;
});

const waitFor = async (cond: () => boolean, ms = 15_000) => {
  const t0 = performance.now();
  while (!cond()) {
    if (performance.now() - t0 > ms) throw new Error("Zeitüberschreitung");
    await new Promise((r) => setTimeout(r, 20));
  }
};

function pointer(el: Element, type: string, x: number, y: number) {
  el.dispatchEvent(
    new PointerEvent(type, {
      bubbles: true,
      clientX: x,
      clientY: y,
      pointerId: 7,
      pointerType: "mouse",
      button: 0,
      buttons: type === "pointerup" ? 0 : 1,
    }),
  );
  flushSync();
}
function at(el: HTMLElement, [u, v]: [number, number]): [number, number] {
  const f = (el.querySelector(".ed-field") as HTMLElement).getBoundingClientRect();
  return [f.left + u * f.width, f.top + v * f.height];
}
const vp = (el: HTMLElement) => el.querySelector("[data-testid=field-viewport]") as HTMLElement;
function dragField(el: HTMLElement, from: [number, number], to: [number, number]) {
  const [x0, y0] = at(el, from);
  const [x1, y1] = at(el, to);
  pointer(vp(el), "pointerdown", x0, y0);
  for (let k = 1; k <= 5; k++)
    pointer(vp(el), "pointermove", x0 + ((x1 - x0) * k) / 5, y0 + ((y1 - y0) * k) / 5);
  pointer(vp(el), "pointerup", x1, y1);
}
const key = (k: string) => {
  window.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true }));
  flushSync();
};
const q = (el: HTMLElement, id: string) => el.querySelector(`[data-testid=${id}]`) as HTMLElement | null;
const click = (el: HTMLElement, id: string) => {
  (q(el, id) as HTMLButtonElement).click();
  flushSync();
};
function choose(el: HTMLElement, testid: string, value: string) {
  click(el, testid);
  const opt = q(el, testid)?.parentElement?.querySelector<HTMLElement>(
    `[role=option][data-value="${value}"]`,
  );
  if (!opt) throw new Error(`Eintrag ${value} fehlt`);
  opt.click();
  flushSync();
}
const options = (el: HTMLElement, testid: string) => {
  click(el, testid);
  const v = [...(q(el, testid)?.parentElement?.querySelectorAll<HTMLElement>("[role=option]") ?? [])].map(
    (o) => o.dataset.value,
  );
  click(el, testid);
  return v;
};
const commit = (el: HTMLElement, id: string, v: string) => {
  const inp = q(el, id) as HTMLInputElement;
  inp.value = v;
  inp.dispatchEvent(new Event("input", { bubbles: true }));
  inp.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  flushSync();
  inp.blur();
  flushSync();
};

describe("Behälter im Inspector (Task_31)", () => {
  it("Rechteck als Behälter: Wasserfüllung, Füllstand, offen, zu dicke Wand abgelehnt, Auflösen, Undo", async () => {
    const el = start();
    await waitFor(() => el.querySelector("canvas")?.width === 256);
    key("r");
    dragField(el, [0.3, 0.4], [0.6, 0.7]);
    expect(q(el, "container-section")).not.toBeNull();
    expect(q(el, "container-wall")).toBeNull();
    click(el, "container-on");
    expect(q(el, "container-wall")).not.toBeNull();
    expect((q(el, "role-fan") as HTMLButtonElement).disabled).toBe(true);
    // Innenkontur der Füllung im Feld
    expect(el.querySelectorAll("[data-container-part]").length).toBe(1);
    expect(options(el, "container-fill")).toContain("water");
    commit(el, "container-level", "40");
    expect(el.querySelectorAll("[data-container-part]").length).toBe(1);
    expect(q(el, "container-empty")).not.toBeNull();
    click(el, "container-open");
    expect(q(el, "container-empty")).toBeNull();
    expect((q(el, "container-open") as HTMLElement).getAttribute("aria-pressed")).toBe("true");
    // offene Oberseite: Außenkontur als U (8 Ecken statt Rechteck)
    const inks = [...el.querySelectorAll(".ed-overlay .ol-ink[data-shape]")];
    const d = inks[inks.length - 1]?.getAttribute("d") ?? "";
    expect((d.match(/L/g) ?? []).length).toBe(8);
    click(el, "undo");
    expect((q(el, "container-open") as HTMLElement).getAttribute("aria-pressed")).toBe("false");
    // Wand dicker als die halbe Höhe: abgelehnt mit Hinweis, Dokument unverändert
    commit(el, "container-wall", "10000");
    expect(q(el, "container-rejected")).not.toBeNull();
    choose(el, "container-fill", "");
    expect(q(el, "container-level")).toBeNull();
    expect(el.querySelectorAll("[data-container-part]").length).toBe(0);
    click(el, "undo");
    expect(q(el, "container-level")).not.toBeNull();
    // Auflösen: drei Formen, Undo stellt den Behälter wieder her
    const n0 = el.querySelectorAll(".ed-overlay .ol-ink[data-shape]").length;
    click(el, "container-dissolve");
    expect(el.querySelectorAll(".ed-overlay .ol-ink[data-shape]").length).toBe(n0 + 2);
    click(el, "undo");
    expect(el.querySelectorAll(".ed-overlay .ol-ink[data-shape]").length).toBe(n0);
    click(el, "container-off");
    expect(q(el, "container-wall")).toBeNull();
  });
});
