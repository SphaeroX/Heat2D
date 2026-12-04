import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vitest";
import "../../../src/ui/theme/tokens.css";
import "../../../src/ui/theme/components.css";
import "../../../src/ui/theme/editor.css";
import App from "../../../src/ui/App.svelte";

// Task_30 in der App: Austritt im Inspector (Auswahl, Winkel in Feldrichtung, Umkehren), Modus „Im Feld
// wählen“ mit einem Klick und Pfeile am Ventilator. Orakel: gewählte Kante ↔ Pfeilrichtung auf dem
// Bildschirm, Undo nimmt genau eine Änderung zurück.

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
/** mittlere Pfeilrichtung (Bildschirm) der Ventilatorpfeile */
function arrowDir(el: HTMLElement): [number, number] {
  const lines = [...el.querySelectorAll<SVGPolylineElement>("[data-fan-arrows] .ol-fan")];
  expect(lines.length).toBeGreaterThan(0);
  let dx = 0;
  let dy = 0;
  for (const l of lines) {
    const p = (l.getAttribute("points") ?? "")
      .trim()
      .split(/\s+/)
      .map((s) => s.split(",").map(Number));
    const a = p[0] as number[];
    const b = p[p.length - 1] as number[];
    dx += (b[0] as number) - (a[0] as number);
    dy += (b[1] as number) - (a[1] as number);
  }
  const n = Math.hypot(dx, dy);
  return [dx / n, dy / n];
}

async function fanSelected() {
  const el = start();
  await waitFor(() => el.querySelector("canvas")?.width === 256);
  key("r");
  dragField(el, [0.3, 0.5], [0.5, 0.7]);
  click(el, "role-fan");
  expect(q(el, "fan-outlet")).not.toBeNull();
  return el;
}

describe("Ventilator-Austritt im Inspector (Task_30)", () => {
  it("Rechteck: vier Kanten, Standard und Winkel; Kante wählen dreht die Pfeile, Undo eine Stufe", async () => {
    const el = await fanSelected();
    expect(options(el, "fan-outlet")).toEqual(["default", "e0", "e1", "e2", "e3", "angle"]);
    const [dx0] = arrowDir(el);
    expect(dx0).toBeGreaterThan(0.99); // Standard: lokal +x
    choose(el, "fan-outlet", "e1");
    const [, dy1] = arrowDir(el);
    expect(dy1).toBeLessThan(-0.99); // oben (Bildschirm −y)
    expect(q(el, "fan-outlet-angle")).toBeNull();
    choose(el, "fan-outlet", "angle");
    const inp = q(el, "fan-outlet-angle") as HTMLInputElement;
    expect(inp).not.toBeNull();
    expect(inp.value).toMatch(/^90/);
    inp.value = "180";
    inp.dispatchEvent(new Event("input", { bubbles: true }));
    inp.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    inp.dispatchEvent(new Event("change", { bubbles: true }));
    inp.blur();
    flushSync();
    const [dx2] = arrowDir(el);
    expect(dx2).toBeLessThan(-0.99);
    click(el, "undo");
    expect(arrowDir(el)[1]).toBeLessThan(-0.99);
  });

  it("Umkehren negiert die Geschwindigkeit, Pfeile zeigen in die Form", async () => {
    const el = await fanSelected();
    const speed = () => (q(el, "fan-speed") as HTMLInputElement).value;
    expect(speed()).toMatch(/^0,5/);
    click(el, "fan-reverse");
    expect(speed()).toMatch(/^[−-]0,5/);
    expect(arrowDir(el)[0]).toBeLessThan(-0.99);
  });

  it("„Im Feld wählen“: Knopf aktiv, ein Klick auf die linke Kante setzt sie, Modus endet", async () => {
    const el = await fanSelected();
    click(el, "fan-outlet-pick");
    expect(q(el, "fan-outlet-pick")?.getAttribute("aria-pressed")).toBe("true");
    const [x, y] = at(el, [0.3, 0.6]);
    pointer(vp(el), "pointermove", x + 1, y);
    expect(q(el, "outlet-hover")).not.toBeNull();
    pointer(vp(el), "pointerdown", x + 1, y);
    pointer(vp(el), "pointerup", x + 1, y);
    expect(q(el, "fan-outlet-pick")?.getAttribute("aria-pressed")).toBe("false");
    expect(arrowDir(el)[0]).toBeLessThan(-0.99);
    choose(el, "fan-outlet", "default");
    expect(arrowDir(el)[0]).toBeGreaterThan(0.99);
  });
});
