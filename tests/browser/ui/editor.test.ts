import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vitest";
import "../../../src/ui/theme/tokens.css";
import "../../../src/ui/theme/components.css";
import "../../../src/ui/theme/editor.css";
import App from "../../../src/ui/App.svelte";
import { de } from "../../../src/ui/i18n/de";

// Editor im echten Browser (Task_07): Zeichnen per Pointer-Ereignissen, Undo/Redo, Inspector-Eingabe mit
// Einheiten, Tastaturkürzel, Breakpoints. GPU läuft mit (Simulation während des Bearbeitens).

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

/** Ziehen in Bildschirmkoordinaten relativ zum Feld (Gebiet) in Anteilen 0…1, y nach unten. */
function dragField(el: HTMLElement, from: [number, number], to: [number, number]) {
  const vp = el.querySelector("[data-testid=field-viewport]") as HTMLElement;
  const f = (el.querySelector(".ed-field") as HTMLElement).getBoundingClientRect();
  const at = ([u, v]: [number, number]) => [f.left + u * f.width, f.top + v * f.height] as const;
  const [x0, y0] = at(from);
  const [x1, y1] = at(to);
  pointer(vp, "pointerdown", x0, y0);
  for (let k = 1; k <= 5; k++) pointer(vp, "pointermove", x0 + ((x1 - x0) * k) / 5, y0 + ((y1 - y0) * k) / 5);
  pointer(vp, "pointerup", x1, y1);
}

const shapes = (el: HTMLElement) => el.querySelectorAll(".ol-ink[data-shape]").length;
const val = (el: HTMLElement, id: string) =>
  (el.querySelector(`[data-testid=${id}]`) as HTMLInputElement).value;
const key = (k: string, mods: KeyboardEventInit = {}) => {
  window.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, ...mods }));
  flushSync();
};

describe("Editor: Zeichnen und Bearbeiten", () => {
  it("Rechteck per Pointer-Ereignissen zeichnen; Inspector zeigt Weltmaße; Undo/Redo", async () => {
    const el = start({ autoplay: false });
    await waitFor(() => el.querySelector("canvas")?.width === 256);
    const n0 = shapes(el);
    key("r");
    expect(el.querySelector("[data-tool=rect]")?.getAttribute("aria-pressed")).toBe("true");
    // Beispielszene 500 mm × 500 mm: von 10 % auf 30 % (x) und 70 % auf 90 % (y, unten) → 100 × 100 mm
    dragField(el, [0.1, 0.7], [0.3, 0.9]);
    expect(shapes(el)).toBe(n0 + 1);
    expect(el.querySelector("[data-testid=sel-box]")).not.toBeNull();
    expect(val(el, "size-w")).toBe("100");
    expect(val(el, "size-h")).toBe("100");
    expect(val(el, "pos-x")).toBe("100");
    expect(val(el, "pos-y")).toBe("100"); // y nach oben: Mitte bei 20 % von unten
    expect(el.querySelector("[data-tool=select]")?.getAttribute("aria-pressed")).toBe("true");
    (el.querySelector("[data-testid=undo]") as HTMLButtonElement).click();
    flushSync();
    expect(shapes(el)).toBe(n0);
    key("y", { ctrlKey: true });
    expect(shapes(el)).toBe(n0 + 1);
  });

  it("Messer (K): Rechteck durchschneiden, ein Teil anklicken und mit Entf löschen (Task_48)", async () => {
    const el = start({ autoplay: false });
    await waitFor(() => el.querySelector("canvas")?.width === 256);
    const n0 = shapes(el);
    key("r");
    dragField(el, [0.1, 0.7], [0.3, 0.9]);
    expect(shapes(el)).toBe(n0 + 1);
    key("k");
    expect(el.querySelector("[data-tool=knife]")?.getAttribute("aria-pressed")).toBe("true");
    // Schnitt bei 25 % senkrecht durch das ausgewählte Rechteck
    dragField(el, [0.25, 0.65], [0.25, 0.95]);
    expect(shapes(el)).toBe(n0 + 2);
    key("v");
    const vp = el.querySelector("[data-testid=field-viewport]") as HTMLElement;
    const f = (el.querySelector(".ed-field") as HTMLElement).getBoundingClientRect();
    const [x, y] = [f.left + 0.28 * f.width, f.top + 0.8 * f.height];
    pointer(vp, "pointerdown", x, y);
    pointer(vp, "pointerup", x, y);
    expect(val(el, "size-w")).toBe("25,0"); // 25…30 % von 500 mm, minus halbe Schnittbreite
    key("Delete");
    expect(shapes(el)).toBe(n0 + 1);
    expect(el.querySelector("[data-testid=knife-line]")).toBeNull();
  });

  it("Inspector-Eingabe „25 mm“ setzt die Breite auf 0,025 m (Auswahlrahmen in Pixeln)", async () => {
    const el = start({ autoplay: false });
    await waitFor(() => el.querySelector("canvas")?.width === 256);
    key("e");
    dragField(el, [0.1, 0.7], [0.3, 0.9]);
    const input = el.querySelector("[data-testid=size-w]") as HTMLInputElement;
    input.focus();
    input.value = "25 mm";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    flushSync();
    expect(val(el, "size-w")).toBe("25,0");
    const field = (el.querySelector(".ed-field") as HTMLElement).getBoundingClientRect();
    const box = el.querySelector("[data-testid=sel-box]") as HTMLElement;
    // Feld = 0,5 m breit → 25 mm = 5 % der Feldbreite
    expect(box.offsetWidth / field.width).toBeCloseTo(0.05, 3);
    // ungültige Eingabe: Fehlerzustand, Wert bleibt
    input.value = "abc";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    flushSync();
    expect(input.closest(".input-wrap")?.classList.contains("is-error")).toBe(true);
  });

  it("Verschieben per Ziehen, Entf löscht, Strg+C/Strg+V fügt eine Kopie ein, Esc hebt die Auswahl auf", async () => {
    const el = start({ autoplay: false });
    await waitFor(() => el.querySelector("canvas")?.width === 256);
    key("r");
    dragField(el, [0.1, 0.7], [0.3, 0.9]);
    const n = shapes(el);
    dragField(el, [0.2, 0.8], [0.3, 0.7]);
    expect(val(el, "pos-x")).toBe("150");
    expect(val(el, "pos-y")).toBe("150");
    key("c", { ctrlKey: true });
    key("v", { ctrlKey: true });
    expect(shapes(el)).toBe(n + 1);
    expect((el.querySelector("[data-testid=shape-name]") as HTMLInputElement).value).toContain(
      de["shape.copySuffix"],
    );
    key("Delete");
    expect(shapes(el)).toBe(n);
    key("Escape");
    expect(el.querySelector("[data-testid=sel-box]")).toBeNull();
  });

  it("Rolle Wärmequelle mit Leistung; Zeitsteuerung: Einzelschritt, Reset auf t = 0", async () => {
    const el = start({ autoplay: false });
    await waitFor(() => el.querySelector("canvas")?.width === 256);
    key("r");
    dragField(el, [0.1, 0.7], [0.3, 0.9]);
    (el.querySelector("[data-testid=role-heater]") as HTMLButtonElement).click();
    flushSync();
    expect(el.textContent).toContain(de["inspector.perDepth"]);
    const step = el.querySelector("[data-testid=step]") as HTMLButtonElement;
    await waitFor(() => !step.disabled);
    const time = () => el.querySelector("[data-testid=sim-time]")?.textContent ?? "";
    expect(time()).toBe("00:00:00,0");
    step.click();
    flushSync();
    await waitFor(() => time() !== "00:00:00,0");
    (el.querySelector("[data-testid=reset]") as HTMLButtonElement).click();
    flushSync();
    await waitFor(() => time() === "00:00:00,0");
  });

  it("Neue Szene zeigt den Leerzustand; „Rechteck zeichnen“ wählt das Werkzeug", async () => {
    const el = start({ autoplay: false });
    await waitFor(() => el.querySelector("canvas")?.width === 256);
    (el.querySelector("[data-testid=file-menu]") as HTMLButtonElement).click();
    flushSync();
    (el.querySelector("[data-testid=file-new]") as HTMLButtonElement).click();
    flushSync();
    await waitFor(() => el.querySelector("[data-testid=empty-hint]") !== null);
    (el.querySelector("[data-testid=empty-hint] .btn--primary") as HTMLButtonElement).click();
    flushSync();
    expect(el.querySelector("[data-tool=rect]")?.getAttribute("aria-pressed")).toBe("true");
  });

  it("Leerzustand lässt sich mit dem X schließen und bleibt in der Sitzung zu", async () => {
    const el = start({ autoplay: false });
    await waitFor(() => el.querySelector("canvas")?.width === 256);
    const newScene = () => {
      (el.querySelector("[data-testid=file-menu]") as HTMLButtonElement).click();
      flushSync();
      (el.querySelector("[data-testid=file-new]") as HTMLButtonElement).click();
      flushSync();
    };
    newScene();
    await waitFor(() => el.querySelector("[data-testid=empty-hint]") !== null);
    const close = el.querySelector("[data-testid=empty-hint-close]") as HTMLButtonElement;
    expect(close.getAttribute("aria-label")).toBe("Schließen");
    close.click();
    flushSync();
    expect(el.querySelector("[data-testid=empty-hint]")).toBeNull();
    newScene();
    expect(el.querySelector("[data-testid=empty-hint]")).toBeNull();
  });
});

describe("Breakpoints", () => {
  it("compact (1100 px): Inspector 280 px, Messbereich einklappbar", () => {
    const el = start({ nav: {} }, 1100, 800);
    const ed = el.querySelector(".ed") as HTMLElement;
    expect(ed.dataset.layout).toBe("compact");
    expect(getComputedStyle(ed).gridTemplateColumns.split(" ")[2]).toBe("280px");
    (el.querySelector("[data-testid=bottom-collapse]") as HTMLButtonElement).click();
    flushSync();
    expect(getComputedStyle(ed).gridTemplateRows.split(" ")[2]).toBe("30px");
  });

  it("Tablet quer: Touch-Dichte, Rail; Eigenschaften öffnen als Sheet von rechts", () => {
    const el = start({ nav: {}, forceLayout: "tablet-l" }, 1180, 820);
    const ed = el.querySelector(".ed") as HTMLElement;
    expect(ed.classList.contains("ed--tablet-l")).toBe(true);
    expect(ed.dataset.density).toBe("touch");
    expect(getComputedStyle(el.querySelector(".tool") as HTMLElement).width).toBe("48px");
    (el.querySelector("[data-testid=rail-props]") as HTMLButtonElement).click();
    flushSync();
    const sheet = el.querySelector("[data-testid=sheet]") as HTMLElement;
    expect(sheet.classList.contains("ed-sheet--right")).toBe(true);
    expect(sheet.getBoundingClientRect().width).toBeCloseTo(320, 0);
  });

  it("Tablet hoch: Zeitleiste, Dock mit Werkzeugen, Bottom-Sheet", () => {
    const el = start({ nav: {}, forceLayout: "tablet-p" }, 820, 1180);
    expect(el.querySelector(".ed-time .time")).not.toBeNull();
    expect(el.querySelector(".ed-dock .toolbar--h")).not.toBeNull();
    (el.querySelector("[data-testid=rail-props]") as HTMLButtonElement).click();
    flushSync();
    const sheet = el.querySelector("[data-testid=sheet]") as HTMLElement;
    expect(sheet.querySelector(".ed-grip")).not.toBeNull();
    expect(sheet.getBoundingClientRect().height).toBeCloseTo(470, 0);
  });
});
