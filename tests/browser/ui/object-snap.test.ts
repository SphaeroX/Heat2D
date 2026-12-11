import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vitest";
import "../../../src/ui/theme/tokens.css";
import "../../../src/ui/theme/components.css";
import "../../../src/ui/theme/editor.css";
import type { HeatApi } from "../../../src/api/api";
import { shapeBounds } from "../../../src/core/scene/geometry";
import type { SceneDocument, Shape } from "../../../src/core/scene/types";
import App from "../../../src/ui/App.svelte";

// Objektfang im echten Browser (Task_49): zwei Rechtecke zeichnen, das zweite an das erste schieben → im
// Dokument haben die Kanten denselben Zahlenwert; während des Ziehens ist die Hilfslinie sichtbar. Schalter
// „Objektfang“ in den Anzeigeoptionen.

let app: ReturnType<typeof mount> | null = null;
let host: HTMLElement | null = null;
let api: HeatApi | null = null;

function start() {
  host = document.createElement("div");
  host.style.width = "1440px";
  host.style.height = "900px";
  document.body.append(host);
  app = mount(App, {
    target: host,
    props: {
      nav: navigator,
      storage: null,
      initialLocale: "de",
      autoplay: false,
      onApi: (a: HeatApi) => (api = a),
    },
  });
  flushSync();
  return host;
}

afterEach(() => {
  if (app) unmount(app);
  host?.remove();
  app = null;
  host = null;
  api = null;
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
const field = (el: HTMLElement) => (el.querySelector(".ed-field") as HTMLElement).getBoundingClientRect();
const vp = (el: HTMLElement) => el.querySelector("[data-testid=field-viewport]") as HTMLElement;
/** Weltpunkt (m) → Client-Pixel bei einem Gebiet der Breite W und Höhe H */
function px(el: HTMLElement, doc: SceneDocument, [x, y]: [number, number]): [number, number] {
  const f = field(el);
  return [f.left + (x / doc.domain.width) * f.width, f.top + (1 - y / doc.domain.height) * f.height];
}
function dragPx(el: HTMLElement, a: [number, number], b: [number, number], done = true) {
  pointer(vp(el), "pointerdown", a[0], a[1]);
  for (let k = 1; k <= 5; k++)
    pointer(vp(el), "pointermove", a[0] + ((b[0] - a[0]) * k) / 5, a[1] + ((b[1] - a[1]) * k) / 5);
  if (done) pointer(vp(el), "pointerup", b[0], b[1]);
}
const key = (k: string) => {
  window.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true }));
  flushSync();
};
const sceneOf = (a: HeatApi) => {
  const r = a.callSync("scene.get");
  if (!r.ok) throw new Error(r.error.message);
  return r.value as SceneDocument;
};

describe("Editor: Objektfang (Task_49)", () => {
  it("zweites Rechteck an das erste schieben: Kanten exakt aufeinander, Hilfslinie während des Ziehens", async () => {
    const el = start();
    await waitFor(() => api !== null && el.querySelector("canvas")?.width === 256);
    const a = api as HeatApi;
    const empty = { ...sceneOf(a), shapes: [], sensors: [], annotations: [] };
    const loaded = a.callSync("scene.load", { scene: empty });
    expect(loaded.ok).toBe(true);
    flushSync();
    const d = sceneOf(a);
    const W = d.domain.width;
    const H = d.domain.height;
    key("r");
    dragPx(el, px(el, d, [0.2 * W, 0.4 * H]), px(el, d, [0.4 * W, 0.2 * H]));
    key("r");
    dragPx(el, px(el, d, [0.6 * W, 0.8 * H]), px(el, d, [0.7 * W, 0.7 * H]));
    const [A, B] = sceneOf(a).shapes as [Shape, Shape];
    expect(sceneOf(a).shapes).toHaveLength(2);
    const ax1 = shapeBounds(A).x1;
    const bx0 = shapeBounds(B).x0;
    // B so ziehen, dass seine linke Kante 3 px rechts der rechten Kante von A landet
    const from = px(el, d, [B.transform.x, B.transform.y]);
    const scale = field(el).width / W;
    const to: [number, number] = [from[0] + (ax1 - bx0) * scale + 3, from[1]];
    dragPx(el, from, to, false);
    const guides = el.querySelector("[data-testid=snap-guides]");
    expect(guides).not.toBeNull();
    expect(Number(guides?.getAttribute("data-count"))).toBeGreaterThan(0);
    expect(el.querySelector("[data-testid=offset]")).not.toBeNull();
    pointer(vp(el), "pointerup", to[0], to[1]);
    expect(el.querySelector("[data-testid=snap-guides]")).toBeNull();
    const B2 = sceneOf(a).shapes.find((s) => s.id === B.id) as Shape;
    expect(shapeBounds(B2).x0).toBe(shapeBounds(A).x1);
  });

  it("Schalter „Objektfang“ in den Anzeigeoptionen: Standard an, schaltet aus", async () => {
    const el = start();
    await waitFor(() => api !== null && el.querySelector("canvas")?.width === 256);
    (el.querySelector("[data-testid=view-options]") as HTMLButtonElement).click();
    flushSync();
    const sw = () => el.querySelector("[data-testid=switch-objectSnap]") as HTMLElement;
    expect(sw()).not.toBeNull();
    const on = () => sw().getAttribute("aria-checked");
    expect(on()).toBe("true");
    sw().click();
    flushSync();
    expect(on()).toBe("false");
  });
});
