import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vitest";
import "../../../src/ui/theme/tokens.css";
import "../../../src/ui/theme/components.css";
import "../../../src/ui/theme/editor.css";
import App from "../../../src/ui/App.svelte";

// Drehen und Sperren im echten Browser (Task_27): Drehgriff mit Winkel-Chip (eine Undo-Stufe), Tasten [ ],
// Bearbeiten-Menü, Sperren im Inspector (Felder gesperrt, Griffe weg, Schloss-Marke) und Strg+L.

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

const key = (k: string, mods: KeyboardEventInit = {}) => {
  window.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, ...mods }));
  flushSync();
};
const undo = (el: HTMLElement) => {
  (el.querySelector("[data-testid=undo]") as HTMLButtonElement).click();
  flushSync();
};
const q = (el: HTMLElement, id: string) => el.querySelector(`[data-testid=${id}]`) as HTMLElement | null;
const val = (el: HTMLElement, id: string) => (q(el, id) as HTMLInputElement).value;
const center = (e: Element): [number, number] => {
  const r = e.getBoundingClientRect();
  return [r.left + r.width / 2, r.top + r.height / 2];
};

async function rectSelected() {
  const el = start({ autoplay: false });
  await waitFor(() => el.querySelector("canvas")?.width === 256);
  key("r");
  dragField(el, [0.3, 0.6], [0.5, 0.7]);
  expect(q(el, "rotate-handle")).not.toBeNull();
  return el;
}

describe("Editor: Drehen und Sperren (Task_27)", () => {
  it("Drehgriff ziehen: Winkel-Chip während der Geste, mit Umschalt auf 15° gerastet, eine Undo-Stufe", async () => {
    const el = await rectSelected();
    expect(val(el, "rotation")).toMatch(/^0/);
    const [hx, hy] = center(q(el, "rotate-handle") as HTMLElement);
    const [px, py] = center(q(el, "pivot") as HTMLElement);
    const r = py - hy;
    const sh = { shiftKey: true };
    pointer(vp(el), "pointerdown", hx, hy, sh);
    pointer(vp(el), "pointermove", px + r * 0.5, py - r * 0.85, sh);
    expect(q(el, "angle-chip")).not.toBeNull();
    pointer(vp(el), "pointermove", px + r, py + 1, sh);
    expect(q(el, "angle-chip")?.textContent).toContain("90");
    pointer(vp(el), "pointerup", px + r, py + 1, sh);
    expect(q(el, "angle-chip")).toBeNull();
    expect(val(el, "rotation")).toMatch(/^[−-]90/);
    undo(el);
    expect(val(el, "rotation")).toMatch(/^0/);
  });

  it("Tasten ] und [ drehen um 15°, Menü spiegelt", async () => {
    const el = await rectSelected();
    key("]");
    expect(val(el, "rotation")).toMatch(/^[−-]15/);
    key("[");
    key("[");
    expect(val(el, "rotation")).toMatch(/^15/);
    (q(el, "edit-menu") as HTMLButtonElement).click();
    flushSync();
    (q(el, "edit-flip-h") as HTMLButtonElement).click();
    flushSync();
    expect(val(el, "rotation")).toMatch(/^165/);
  });

  it("Sperren im Inspector: Felder gesperrt, keine Griffe, Schloss-Marke; Strg+L entsperrt", async () => {
    const el = await rectSelected();
    const n0 = el.querySelectorAll(".sel-box .h:not(.rot)").length;
    expect(n0).toBeGreaterThan(0);
    (q(el, "lock-size") as HTMLButtonElement).click();
    flushSync();
    expect(q(el, "lock-size")?.getAttribute("aria-pressed")).toBe("true");
    expect((q(el, "size-w") as HTMLInputElement).disabled).toBe(true);
    expect((q(el, "pos-x") as HTMLInputElement).disabled).toBe(false);
    expect(el.querySelectorAll(".sel-box .h:not(.rot)").length).toBe(0);
    expect(q(el, "lock-mark")).not.toBeNull();
    expect(q(el, "lock-badge")).not.toBeNull(); // Schloss auch im Objektkopf des Inspectors
    (q(el, "lock-all") as HTMLButtonElement).click();
    flushSync();
    expect((q(el, "rotation") as HTMLInputElement).disabled).toBe(true);
    expect(q(el, "rotate-handle")).toBeNull();
    key("]");
    expect(val(el, "rotation")).toMatch(/^0/);
    key("l", { ctrlKey: true });
    expect(q(el, "lock-mark")).toBeNull();
    expect(q(el, "lock-badge")).toBeNull();
    expect((q(el, "size-w") as HTMLInputElement).disabled).toBe(false);
    key("l", { ctrlKey: true });
    expect(q(el, "lock-size")?.getAttribute("aria-pressed")).toBe("true");
    undo(el);
    undo(el);
    expect(q(el, "lock-mark")).not.toBeNull();
  });
});
