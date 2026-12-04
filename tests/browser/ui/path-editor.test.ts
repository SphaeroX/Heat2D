import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vitest";
import "../../../src/ui/theme/tokens.css";
import "../../../src/ui/theme/components.css";
import "../../../src/ui/theme/editor.css";
import App from "../../../src/ui/App.svelte";
import { de } from "../../../src/ui/i18n/de";

// Pfadformen im echten Browser (Task_23): Freihand per Maus und Touch, Spline per Klicks/Ziehen,
// Knotenmodus, Mehrfachauswahl und Vereinigen – je Geste genau eine Undo-Stufe; die Simulation läuft weiter.

let app: ReturnType<typeof mount> | null = null;
let host: HTMLElement | null = null;

function start(props: Record<string, unknown>, w = 1440, h = 900) {
  host = document.createElement("div");
  host.style.width = `${w}px`;
  host.style.height = `${h}px`;
  document.body.append(host);
  app = mount(App, { target: host, props: { nav: navigator, storage: null, initialLocale: "de", ...props } });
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

function pointer(el: Element, type: string, x: number, y: number, extra: PointerEventInit = {}) {
  el.dispatchEvent(
    new PointerEvent(type, {
      bubbles: true,
      clientX: x,
      clientY: y,
      pointerId: 7,
      pointerType: "mouse",
      button: 0,
      buttons: type === "pointerup" ? 0 : 1,
      ...extra,
    }),
  );
  flushSync();
}

/** Feldanteile (0…1, y nach unten) → Client-Pixel. */
function at(el: HTMLElement, [u, v]: [number, number]): [number, number] {
  const f = (el.querySelector(".ed-field") as HTMLElement).getBoundingClientRect();
  return [f.left + u * f.width, f.top + v * f.height];
}
const vp = (el: HTMLElement) => el.querySelector("[data-testid=field-viewport]") as HTMLElement;

function clickField(el: HTMLElement, p: [number, number], extra: PointerEventInit = {}) {
  const [x, y] = at(el, p);
  pointer(vp(el), "pointerdown", x, y, extra);
  pointer(vp(el), "pointerup", x, y, extra);
}

function dragField(
  el: HTMLElement,
  from: [number, number],
  to: [number, number],
  extra: PointerEventInit = {},
) {
  const [x0, y0] = at(el, from);
  const [x1, y1] = at(el, to);
  pointer(vp(el), "pointerdown", x0, y0, extra);
  for (let k = 1; k <= 5; k++)
    pointer(vp(el), "pointermove", x0 + ((x1 - x0) * k) / 5, y0 + ((y1 - y0) * k) / 5, extra);
  pointer(vp(el), "pointerup", x1, y1, extra);
}

/** Kreisspur um (u, v) mit Radius r (Feldanteil). */
function circleStroke(el: HTMLElement, c: [number, number], r: number, extra: PointerEventInit = {}) {
  const pts = Array.from({ length: 121 }, (_, i) => {
    const a = (2 * Math.PI * i) / 120;
    return at(el, [c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)]);
  });
  const [x0, y0] = pts[0] as [number, number];
  pointer(vp(el), "pointerdown", x0, y0, extra);
  for (const [x, y] of pts.slice(1)) pointer(vp(el), "pointermove", x, y, extra);
  pointer(vp(el), "pointerup", x0, y0, extra);
}

const shapes = (el: HTMLElement) => el.querySelectorAll(".ol-ink[data-shape]").length;
const key = (k: string, mods: KeyboardEventInit = {}) => {
  window.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, ...mods }));
  flushSync();
};
const undo = (el: HTMLElement) => {
  (el.querySelector("[data-testid=undo]") as HTMLButtonElement).click();
  flushSync();
};
const badge = (el: HTMLElement) => el.querySelector(".ed-objhead .badge")?.textContent?.trim();

describe("Editor: Pfadformen (Task_23)", () => {
  it("Freihand per Maus und per Touch: je ein Körper (Pfadform) und eine Undo-Stufe", async () => {
    const el = start({ autoplay: false });
    await waitFor(() => el.querySelector("canvas")?.width === 256);
    const n0 = shapes(el);
    key("f");
    expect(el.querySelector("[data-tool=freehand]")?.getAttribute("aria-pressed")).toBe("true");
    circleStroke(el, [0.2, 0.8], 0.08);
    expect(shapes(el)).toBe(n0 + 1);
    expect(badge(el)).toBe(de["shape.path"]);
    undo(el);
    expect(shapes(el)).toBe(n0);
    (el.querySelector("[data-tool=freehand]") as HTMLButtonElement).click();
    flushSync();
    circleStroke(el, [0.2, 0.8], 0.08, { pointerType: "touch" });
    expect(shapes(el)).toBe(n0 + 1);
  });

  it("Acht per Freihand wird abgewiesen: kein Körper, Hinweis erscheint", async () => {
    const el = start({ autoplay: false });
    await waitFor(() => el.querySelector("canvas")?.width === 256);
    const n0 = shapes(el);
    key("f");
    const pts = Array.from({ length: 160 }, (_, i) => {
      const t = (2 * Math.PI * i) / 160;
      return at(el, [0.3 + 0.15 * Math.sin(t), 0.8 + 0.08 * Math.sin(2 * t)]);
    });
    const [x0, y0] = pts[0] as [number, number];
    pointer(vp(el), "pointerdown", x0, y0);
    for (const [x, y] of pts.slice(1)) pointer(vp(el), "pointermove", x, y);
    pointer(vp(el), "pointerup", x0, y0);
    expect(shapes(el)).toBe(n0);
    expect(el.querySelector("[data-testid=shape-notice]")?.textContent).toContain(
      de["notice.freehand.selfIntersection"],
    );
  });

  it("Spline: Ziehen = glatter Knoten, Klicks = Ecken, Klick auf den Start schließt; Knoten ziehen = eine Undo-Stufe", async () => {
    const el = start({ autoplay: false });
    await waitFor(() => el.querySelector("canvas")?.width === 256);
    const n0 = shapes(el);
    key("b");
    dragField(el, [0.1, 0.9], [0.15, 0.9]);
    clickField(el, [0.3, 0.9]);
    clickField(el, [0.2, 0.7]);
    expect(el.querySelector("[data-testid=spline-draft]")).not.toBeNull();
    clickField(el, [0.1, 0.9]);
    expect(shapes(el)).toBe(n0 + 1);
    expect(badge(el)).toBe(de["shape.path"]);
    expect(el.querySelector("[data-testid=path-nodes]")?.textContent).toBe("3");
    // Knotenmodus über den Inspector, Ecke (0,3; 0,9) nach (0,35; 0,9) ziehen
    (el.querySelector("[data-testid=edit-nodes]") as HTMLButtonElement).click();
    flushSync();
    expect(el.querySelectorAll("[data-node]").length).toBe(3);
    const lastD = () =>
      ([...el.querySelectorAll(".ol-ink[data-shape]")].at(-1) as SVGPathElement).getAttribute("d");
    const before = lastD();
    dragField(el, [0.3, 0.9], [0.35, 0.9]);
    expect(lastD()).not.toBe(before);
    undo(el);
    expect(shapes(el)).toBe(n0 + 1);
    undo(el);
    expect(shapes(el)).toBe(n0);
  });

  it("Zwei Körper per Umschalt-Klick auswählen und vereinigen; Undo stellt beide wieder her", async () => {
    const el = start({ autoplay: false });
    await waitFor(() => el.querySelector("canvas")?.width === 256);
    const n0 = shapes(el);
    key("r");
    dragField(el, [0.1, 0.7], [0.3, 0.9]);
    key("r");
    dragField(el, [0.2, 0.6], [0.4, 0.8]);
    expect(shapes(el)).toBe(n0 + 2);
    clickField(el, [0.15, 0.72], { shiftKey: true });
    expect(el.querySelector("[data-testid=combine-hint]")?.textContent).toContain("2");
    (el.querySelector("[data-testid=shape-union]") as HTMLButtonElement).click();
    flushSync();
    expect(shapes(el)).toBe(n0 + 1);
    expect(badge(el)).toBe(de["shape.path"]);
    // Fläche: zwei 100 × 100 mm minus Überlappung 50 × 50 mm → 17 500 mm² (Ecken auf dem Fangraster)
    expect(el.querySelector("[data-testid=shape-area]")?.textContent?.replace(/[\s. ]/g, "")).toContain(
      "17500",
    );
    undo(el);
    expect(shapes(el)).toBe(n0 + 2);
  });
});
