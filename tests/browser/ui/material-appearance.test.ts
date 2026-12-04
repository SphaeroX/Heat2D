import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vitest";
import "../../../src/ui/theme/tokens.css";
import "../../../src/ui/theme/components.css";
import "../../../src/ui/theme/editor.css";
import { AUTO_PALETTE, libraryColor } from "../../../src/core/materials/appearance";
import App from "../../../src/ui/App.svelte";

// Task_25 im echten App-Baum: Materialebene standardmäßig an (Mischung), M schaltet, Ansicht „Material“
// deckt; Inspector-Zeile „Darstellung“ ändert Farbe/Textur als ein Undo-Schritt, „Zurücksetzen“ nimmt die
// Bibliotheksdarstellung zurück; Statuszeile nennt das Material unter dem Zeiger.

let app: ReturnType<typeof mount> | null = null;
let host: HTMLElement | null = null;

function start(props: Record<string, unknown> = {}, w = 1440, h = 900) {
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
const q = <T extends Element = HTMLElement>(el: Element, sel: string) => {
  const x = el.querySelector<T & Element>(sel);
  if (!x) throw new Error(`${sel} fehlt`);
  return x as T;
};
const tid = <T extends Element = HTMLElement>(el: Element, id: string) => q<T>(el, `[data-testid="${id}"]`);
const click = (e: Element) => {
  (e as HTMLElement).click();
  flushSync();
};
function choose(el: HTMLElement, testid: string, value: string) {
  const btn = tid<HTMLButtonElement>(el, testid);
  click(btn);
  click(q(btn.parentElement as HTMLElement, `[role=option][data-value="${value}"]`));
}
const key = (k: string, extra: KeyboardEventInit = {}) => {
  window.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, ...extra }));
  flushSync();
};
function clickField(el: HTMLElement, u: number, v: number) {
  const vp = tid(el, "field-viewport");
  const f = q(el, ".ed-field").getBoundingClientRect();
  const init = {
    bubbles: true,
    clientX: f.left + u * f.width,
    clientY: f.top + v * f.height,
    pointerId: 3,
    button: 0,
  };
  vp.dispatchEvent(new PointerEvent("pointerdown", { ...init, buttons: 1 }));
  vp.dispatchEvent(new PointerEvent("pointerup", { ...init, buttons: 0 }));
  flushSync();
}
function hover(el: HTMLElement, u: number, v: number) {
  const vp = tid(el, "field-viewport");
  const f = q(el, ".ed-field").getBoundingClientRect();
  vp.dispatchEvent(
    new PointerEvent("pointermove", {
      bubbles: true,
      clientX: f.left + u * f.width,
      clientY: f.top + v * f.height,
      pointerId: 3,
    }),
  );
  flushSync();
}
const updates = (el: HTMLElement) => Number(q(el, ".ed").dataset.sceneUpdates ?? 0);
const mode = (el: HTMLElement) =>
  el.querySelector<HTMLElement>('[data-testid="material-canvas"]')?.dataset.mode;

describe("Materialdarstellung im Editor", () => {
  it("Mischung ist Standard, M schaltet aus und an, Ansicht „Material“ deckt", async () => {
    const el = start({ autoplay: false });
    await waitFor(() => updates(el) > 0);
    expect(mode(el)).toBe("blend");
    expect(tid(el, "switch-materials").getAttribute("aria-checked")).toBe("true");
    key("m");
    expect(mode(el) ?? "off").toBe("off");
    key("m");
    expect(mode(el)).toBe("blend");
    click(tid(el, "field-material"));
    expect(mode(el)).toBe("full");
    expect(tid(el, "material-legend").textContent).toContain("Kupfer");
  });

  it("Inspector: Textur und Farbe ändern, Undo, Zurücksetzen", async () => {
    const el = start({ autoplay: false });
    await waitFor(() => updates(el) > 0);
    clickField(el, 0.5, 0.5); // Kupferstab
    await waitFor(() => el.querySelector('[data-testid="appearance-swatch"]') !== null);
    const swatch = () => tid(el, "appearance-swatch");
    expect(swatch().dataset.color).toBe(libraryColor("copper"));
    expect(swatch().dataset.source).toBe("library");
    expect(tid(el, "appearance-reset").hasAttribute("disabled")).toBe(true);

    choose(el, "appearance-texture", "dots");
    expect(tid(el, "appearance-texture").textContent).toMatch(/Punkte/);

    click(swatch());
    const picker = tid(el, "color-picker");
    const pick = AUTO_PALETTE[3] as string;
    click(q(picker, `[data-color="${pick}"]`));
    expect(swatch().dataset.color).toBe(pick);
    expect(swatch().dataset.source).toBe("own");

    // Hex-Eingabe: ungültig bleibt ohne Wirkung, gültig übernimmt
    click(swatch());
    const hex = tid<HTMLInputElement>(el, "color-hex");
    hex.value = "#12345";
    hex.dispatchEvent(new Event("input", { bubbles: true }));
    hex.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    flushSync();
    expect(hex.getAttribute("aria-invalid")).toBe("true");
    expect(swatch().dataset.color).toBe(pick);
    hex.value = "#112233";
    hex.dispatchEvent(new Event("input", { bubbles: true }));
    hex.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    flushSync();
    expect(swatch().dataset.color).toBe("#112233");

    key("z", { ctrlKey: true });
    expect(swatch().dataset.color).toBe(pick);

    click(tid(el, "appearance-reset"));
    expect(swatch().dataset.color).toBe(libraryColor("copper"));
    expect(swatch().dataset.source).toBe("library");
  });

  it("Statuszeile nennt das Material unter dem Zeiger", async () => {
    const el = start({ autoplay: false });
    await waitFor(() => updates(el) > 0);
    hover(el, 0.5, 0.5);
    await waitFor(() =>
      (el.querySelector('[data-testid="status-material"]')?.textContent ?? "").includes("Kupfer"),
    );
    hover(el, 0.03, 0.05);
    await waitFor(
      () => !(el.querySelector('[data-testid="status-material"]')?.textContent ?? "").includes("Kupfer"),
    );
  });
  it("eigenes Material bekommt eine Palettenfarbe, sichtbar in Bibliothek und Szenen-Tab", async () => {
    const el = start({ autoplay: false });
    await waitFor(() => updates(el) > 0);
    click(tid(el, "background-library"));
    const dlg = tid(el, "library");
    click(tid(dlg, "library-new"));
    for (const [id, v] of [
      ["own-name", "Testdämmung"],
      ["own-k", "0,04"],
      ["own-rho", "30"],
      ["own-cp", "1400"],
    ] as const) {
      const input = tid<HTMLInputElement>(dlg, id);
      input.value = v;
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
      flushSync();
    }
    click(tid(dlg, "own-apply"));
    const sw = q(dlg, '[data-material="eigen-testdaemmung"] .swatch');
    expect(AUTO_PALETTE).toContain(sw.dataset.color);
    click(tid(dlg, "library-assign"));
    expect(tid(el, "bg-appearance-swatch").dataset.color).toBe(sw.dataset.color);
  });
});
