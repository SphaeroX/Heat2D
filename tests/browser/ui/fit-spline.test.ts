import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vitest";
import "../../../src/ui/theme/tokens.css";
import "../../../src/ui/theme/components.css";
import "../../../src/ui/theme/editor.css";
import App from "../../../src/ui/App.svelte";
import { de } from "../../../src/ui/i18n/de";

// Spline durch Passpunkte im echten Browser (Task_57): nur Klicks → geschlossene glatte Pfadform (alle Kanten
// kubisch, an jedem Knoten tangentenstetig, gelesen aus dem SVG-Pfad der Kontur), Hinweis im Feld, Knoten
// glatt ↔ Ecke im Inspector, Knoten ziehen hält die Kurve glatt. Alt schaltet den Fang aus (Lage = Klick).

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
      altKey: true,
      ...extra,
    }),
  );
  flushSync();
}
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
const shapes = (el: HTMLElement) => el.querySelectorAll(".ol-ink[data-shape]").length;
const lastD = (el: HTMLElement) =>
  ([...el.querySelectorAll(".ol-ink[data-shape]")].at(-1) as SVGPathElement).getAttribute("d") ?? "";

/** Segmente aus „M x y C … Z“: je Segment [c1, c2, Ende]; null bei Strecken. */
function cubicsOf(d: string): [number, number][][] {
  const segs = d.split(/(?=[CL])/).slice(1);
  return segs.map((s) => {
    if (s.startsWith("L")) throw new Error("Strecke im Pfad");
    const v = s.replace(/[CZ]/g, " ").trim().split(/\s+/).map(Number);
    return [
      [v[0] as number, v[1] as number],
      [v[2] as number, v[3] as number],
      [v[4] as number, v[5] as number],
    ];
  });
}
/** Größter Knick (|sin| zwischen Ein- und Ausgangstangente) über alle Knoten. */
function maxKink(d: string): number {
  const c = cubicsOf(d);
  let k = 0;
  c.forEach((seg, i) => {
    const [q1, q2] = (c[(i + 1) % c.length] as [number, number][])[0] as [number, number];
    const [px, py] = seg[2] as [number, number];
    const [c2x, c2y] = seg[1] as [number, number];
    const [ax, ay] = [px - c2x, py - c2y];
    const [bx, by] = [q1 - px, q2 - py];
    const s = Math.abs(ax * by - ay * bx) / (Math.hypot(ax, ay) * Math.hypot(bx, by));
    k = Math.max(k, s);
  });
  return k;
}

describe("Spline durch Passpunkte (Task_57)", () => {
  it("Klicks → glatte geschlossene Pfadform; Hinweis; glatt ↔ Ecke; Knoten ziehen bleibt glatt", async () => {
    const el = start();
    await waitFor(() => el.querySelector("canvas")?.width === 256);
    const n0 = shapes(el);
    key("b");
    expect(el.querySelector("[data-testid=spline-hint]")?.textContent).toBe(de["spline.hint"]);
    const pts: [number, number][] = [
      [0.1, 0.85],
      [0.3, 0.9],
      [0.35, 0.65],
      [0.15, 0.6],
    ];
    for (const p of pts) clickField(el, p);
    expect(el.querySelectorAll("[data-fit-point=smooth]").length).toBe(4);
    expect(el.querySelector("[data-testid=spline-draft]")).not.toBeNull();
    clickField(el, pts[0] as [number, number]);
    expect(shapes(el)).toBe(n0 + 1);
    expect(el.querySelector("[data-testid=spline-hint]")).toBeNull();
    expect(el.querySelector("[data-testid=path-nodes]")?.textContent).toBe("4");
    // Kontur geht durch die Klickpunkte und ist überall glatt (Rundung des SVG-Pfads auf 0,01 px)
    const field = (el.querySelector("[data-testid=field-viewport]") as HTMLElement).getBoundingClientRect();
    const ends = cubicsOf(lastD(el)).map((s) => s[2] as [number, number]);
    const want = pts.map((p): [number, number] => {
      const [x, y] = at(el, p);
      return [x - field.left, y - field.top];
    });
    for (const [wx, wy] of want) expect(ends.some((e) => Math.hypot(e[0] - wx, e[1] - wy) < 1.5)).toBe(true);
    expect(maxKink(lastD(el))).toBeLessThan(1e-3);
    // Knotenmodus: Knoten wählen, Ecke ↔ glatt
    (el.querySelector("[data-testid=edit-nodes]") as HTMLButtonElement).click();
    flushSync();
    clickField(el, pts[1] as [number, number]);
    (el.querySelector("[data-testid=toggle-node]") as HTMLButtonElement).click();
    flushSync();
    expect(maxKink(lastD(el))).toBeGreaterThan(0.05);
    (el.querySelector("[data-testid=toggle-node]") as HTMLButtonElement).click();
    flushSync();
    expect(maxKink(lastD(el))).toBeLessThan(1e-3);
    // Knoten ziehen: Kurve bleibt glatt
    const before = lastD(el);
    dragField(el, pts[2] as [number, number], [0.4, 0.6]);
    expect(lastD(el)).not.toBe(before);
    expect(maxKink(lastD(el))).toBeLessThan(1e-3);
  });
});
