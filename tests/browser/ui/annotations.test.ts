import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vitest";
import "../../../src/ui/theme/tokens.css";
import "../../../src/ui/theme/components.css";
import "../../../src/ui/theme/editor.css";
import App from "../../../src/ui/App.svelte";

// Task_34 in der App: Text setzen und bearbeiten (mit Undo), Beschriftung folgt dem Verschieben der Form,
// Bild aus Datei laden und als Hintergrund einpassen, Clipart und Feldgraph über das Einfügen-Menü.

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
const at = (el: HTMLElement, [u, v]: [number, number]) => {
  const f = (el.querySelector(".ed-field") as HTMLElement).getBoundingClientRect();
  return [f.left + u * f.width, f.top + v * f.height] as const;
};
function dragField(el: HTMLElement, from: [number, number], to: [number, number]) {
  const vp = el.querySelector("[data-testid=field-viewport]") as HTMLElement;
  const [x0, y0] = at(el, from);
  const [x1, y1] = at(el, to);
  pointer(vp, "pointerdown", x0, y0);
  for (let k = 1; k <= 5; k++) pointer(vp, "pointermove", x0 + ((x1 - x0) * k) / 5, y0 + ((y1 - y0) * k) / 5);
  pointer(vp, "pointerup", x1, y1);
}
function clickField(el: HTMLElement, p: [number, number]) {
  const vp = el.querySelector("[data-testid=field-viewport]") as HTMLElement;
  const [x, y] = at(el, p);
  pointer(vp, "pointerdown", x, y);
  pointer(vp, "pointerup", x, y);
}
const key = (k: string, mods: KeyboardEventInit = {}) => {
  window.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, ...mods }));
  flushSync();
};
const q = (el: HTMLElement, sel: string) => el.querySelector<HTMLElement>(sel);
function typeInto(input: HTMLInputElement, v: string) {
  input.value = v;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  flushSync();
}

const PNG =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

describe("Beschriftungen und Bilder in der App (Task_34)", () => {
  it("Text setzen (Taste T), im Inspector ändern, Undo", async () => {
    const el = start();
    await waitFor(() => el.querySelector("canvas")?.width === 256);
    key("t");
    expect(q(el, "[data-tool=text]")?.getAttribute("aria-pressed")).toBe("true");
    clickField(el, [0.3, 0.3]);
    const text = () => q(el, "[data-testid=annot-front] text[data-kind=text]");
    expect(text()?.textContent).toBe("Text");
    expect(q(el, "[data-testid=annot-selected]")).not.toBeNull();
    expect(q(el, "[data-tool=select]")?.getAttribute("aria-pressed")).toBe("true");
    typeInto(q(el, "[data-testid=annot-text]") as HTMLInputElement, "Kupferstab");
    expect(text()?.textContent).toBe("Kupferstab");
    key("z", { ctrlKey: true });
    expect(text()?.textContent).toBe("Text");
    // Entf löscht das ausgewählte Feldobjekt
    key("Delete");
    expect(text()).toBeNull();
  });

  it("Beschriftung folgt dem Verschieben der Form", async () => {
    const el = start();
    await waitFor(() => el.querySelector("canvas")?.width === 256);
    key("r");
    dragField(el, [0.1, 0.7], [0.3, 0.9]);
    q(el, "[data-testid=add-label]")?.click();
    flushSync();
    const label = () => q(el, "[data-testid=annot-front] text[data-kind=label]");
    expect(label()?.textContent).toMatch(/^Rechteck/);
    // die neue Beschriftung ist ausgewählt (Inspector zeigt sie)
    expect(q(el, "[data-testid=annotation-inspector]")?.dataset.kind).toBe("label");
    const x0 = Number(label()?.getAttribute("x"));
    // Form wieder auswählen (Klick auf den Rand neben dem Text) und verschieben
    clickField(el, [0.12, 0.72]);
    dragField(el, [0.12, 0.72], [0.32, 0.72]);
    const f = (el.querySelector(".ed-field") as HTMLElement).getBoundingClientRect();
    expect(Number(label()?.getAttribute("x")) - x0).toBeCloseTo(0.2 * f.width, 0);
  });

  it("Bild aus Datei laden, als Hintergrund einpassen; Clipart und Feldgraph einfügen", async () => {
    const el = start();
    await waitFor(() => el.querySelector("canvas")?.width === 256);
    const input = q(el, "[data-testid=insert-image-file]") as HTMLInputElement;
    const bytes = Uint8Array.from(atob(PNG), (c) => c.charCodeAt(0));
    const dt = new DataTransfer();
    dt.items.add(new File([bytes], "bild.png", { type: "image/png" }));
    input.files = dt.files;
    input.dispatchEvent(new Event("change", { bubbles: true }));
    await waitFor(() => q(el, "[data-testid=annot-front] image") !== null);
    expect(q(el, "[data-testid=annot-front] image")?.getAttribute("href")).toMatch(
      /^data:image\/png;base64,/,
    );
    flushSync();
    q(el, "[data-testid=annot-background]")?.click();
    flushSync();
    expect(q(el, "[data-testid=annot-back] image")).not.toBeNull();
    expect(q(el, ".ed-field")?.classList.contains("is-under")).toBe(true);
    const f = (el.querySelector(".ed-field") as HTMLElement).getBoundingClientRect();
    const img = q(el, "[data-testid=annot-back] image") as unknown as SVGImageElement;
    expect(Number(img.getAttribute("width"))).toBeCloseTo(f.width, 0);
    // Einfügen-Menü: Clipart und Feldgraph
    q(el, "[data-tool=insert]")?.click();
    flushSync();
    q(el, "[data-insert=clipart]")?.click();
    flushSync();
    expect(q(el, "[data-clipart=sun]")).not.toBeNull();
    q(el, "[data-tool=insert]")?.click();
    flushSync();
    q(el, "[data-insert=graph]")?.click();
    flushSync();
    expect(q(el, ".ed-fgraph")).not.toBeNull();
    expect(q(el, "[data-testid=annotation-inspector]")?.dataset.kind).toBe("graph");
    // Teilen: eigenes Bild fehlt im Link, der Dialog sagt es
    q(el, "[data-testid=file-menu]")?.click();
    flushSync();
    q(el, "[data-testid=file-share]")?.click();
    flushSync();
    await waitFor(() => q(el, "[data-testid=share-images-dropped]") !== null);
    expect(q(el, "[data-testid=share-images-dropped]")?.textContent).toContain("(1)");
  });
});
