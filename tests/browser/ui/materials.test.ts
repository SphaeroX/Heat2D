import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vitest";
import "../../../src/ui/theme/tokens.css";
import "../../../src/ui/theme/components.css";
import "../../../src/ui/theme/editor.css";
import { libraryMaterial } from "../../../src/core/materials/library";
import App from "../../../src/ui/App.svelte";

// Task_08 im echten App-Baum (mit GPU): Materialbibliothek-Dialog, eigenes Material, Tiefe, Ränder,
// Anzeigeeinheiten. Die Simulation läuft während der Änderungen weiter (Szenen-Updates zählen hoch).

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
function type(input: HTMLInputElement, text: string) {
  input.value = text;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  flushSync();
}
/** Feld in Anteilen anklicken (Auswahlwerkzeug). */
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
const updates = (el: HTMLElement) => Number(q(el, ".ed").dataset.sceneUpdates ?? 0);

describe("Materialbibliothek im Editor", () => {
  it("Teil auswählen, Bibliothek öffnen, suchen, zuweisen: Inspector zeigt Bibliothekswerte, Simulation übernimmt", async () => {
    const el = start();
    await waitFor(() => updates(el) > 0);
    clickField(el, 0.5, 0.5); // Kupferstab in der Mitte der Beispielszene
    await waitFor(() => el.querySelector('[data-testid="shape-name"]') !== null);
    expect(tid<HTMLInputElement>(el, "shape-name").value).toBe("Kupferstab");
    click(tid(el, "open-library"));
    const dlg = tid(el, "library");
    // aktuelles Material ist vorausgewählt und zeigt seine Quellen
    expect(q(dlg, '[aria-selected="true"]').dataset.material).toBe("copper");
    expect(tid(dlg, "library-sources").textContent).toMatch(/Aurubis/);
    const search = tid<HTMLInputElement>(dlg, "library-search");
    search.value = "eps";
    search.dispatchEvent(new Event("input", { bubbles: true }));
    flushSync();
    click(q(dlg, '[data-material="eps"]'));
    const before = updates(el);
    click(tid(dlg, "library-assign"));
    expect(el.querySelector('[data-testid="library"]')).toBeNull();
    const eps = libraryMaterial("eps");
    const props = [...el.querySelectorAll(".ed-prop b")].map((b) => b.textContent);
    expect(props[0]).toContain("0,04"); // λ = 0,037 W/(m·K), zwei Nachkommastellen
    expect(tid(el, "material").textContent).toContain(eps?.name.de);
    await waitFor(() => updates(el) > before);
  });

  it("Kategorie filtern, Esc schließt ohne Änderung", async () => {
    const el = start({ autoplay: false });
    await waitFor(() => updates(el) > 0);
    click(tid(el, "background-library"));
    const dlg = tid(el, "library");
    choose(dlg, "library-category", "insulation");
    const items = [...dlg.querySelectorAll<HTMLElement>("[data-material]")];
    expect(items.length).toBeGreaterThan(3);
    for (const i of items) expect(libraryMaterial(i.dataset.material ?? "")?.category).toBe("insulation");
    tid(dlg, "library-search").dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    flushSync();
    expect(el.querySelector('[data-testid="library"]')).toBeNull();
    // Esc ohne Fokus im Dialog (z. B. nach einem Klick, der den fokussierten Knopf entfernt) schließt ebenfalls
    click(tid(el, "background-library"));
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    flushSync();
    expect(el.querySelector('[data-testid="library"]')).toBeNull();
  });

  it("eigenes Material anlegen (Eingabe mit Einheit) und dem Hintergrund zuweisen; Undo nimmt es zurück", async () => {
    const el = start({ autoplay: false });
    await waitFor(() => updates(el) > 0);
    click(tid(el, "background-library"));
    const dlg = tid(el, "library");
    click(tid(dlg, "library-new"));
    type(tid<HTMLInputElement>(dlg, "own-name"), "Testdämmung");
    type(tid<HTMLInputElement>(dlg, "own-k"), "40 mW/(m·K)");
    type(tid<HTMLInputElement>(dlg, "own-rho"), "0,03 g/cm³");
    type(tid<HTMLInputElement>(dlg, "own-cp"), "1,4 kJ/(kg·K)");
    click(tid(dlg, "own-apply"));
    expect(q(dlg, '[aria-selected="true"]').dataset.material).toBe("eigen-testdaemmung");
    expect(tid<HTMLInputElement>(dlg, "own-k").value).toBe("0,040");
    click(tid(dlg, "library-assign"));
    expect(tid(el, "background-material").textContent).toContain("Testdämmung");
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "z", ctrlKey: true, bubbles: true }));
    flushSync();
    expect(tid(el, "background-material").textContent).not.toContain("Testdämmung");
  });
});

describe("Szenen-Tab: Tiefe, Ränder, Einheiten", () => {
  it("Randbedingung je Seite umstellen und Parameter mit Einheit eingeben", async () => {
    const el = start({ autoplay: false });
    await waitFor(() => updates(el) > 0);
    choose(el, "boundary-north", "dirichlet");
    type(tid<HTMLInputElement>(el, "boundary-north-T"), "80 °C");
    expect(tid(el, "boundary-north").textContent).toMatch(/80,0\s°C/);
    choose(el, "boundary-west", "neumann");
    type(tid<HTMLInputElement>(el, "boundary-west-q"), "250");
    expect(tid(el, "boundary-west").textContent).toMatch(/250\sW\/m²/);
    choose(el, "boundary-east", "adiabatic");
    expect(el.querySelector('[data-testid="boundary-east-h"]')).toBeNull();
    type(tid<HTMLInputElement>(el, "boundary-south-h"), "25 W/(m²·K)");
    expect(tid(el, "boundary-south").textContent).toMatch(/25\sW\/\(m²·K\)/);
  });

  it("Tiefe 0,5 m: Leistung in W zeigt W/m × Tiefe; Eingabe in W wird intern W/m", async () => {
    const el = start({ autoplay: false });
    await waitFor(() => updates(el) > 0);
    type(tid<HTMLInputElement>(el, "depth"), "0,5 m");
    expect(tid<HTMLInputElement>(el, "depth").value).toBe("0,50");
    click(tid(el, "unit-w"));
    clickField(el, 0.72, 0.76); // Aluminiumscheibe mit Heizung 15 W/m
    await waitFor(() => el.querySelector('[data-testid="power"]') !== null);
    expect(tid<HTMLInputElement>(el, "power").value).toBe("7,5");
    expect(q(el, ".per-depth").textContent).toContain("0,50");
    type(tid<HTMLInputElement>(el, "power"), "10 W");
    click(tid(el, "tab-scene"));
    click(tid(el, "unit-wpm"));
    click(tid(el, "tab-object"));
    expect(tid<HTMLInputElement>(el, "power").value).toBe("20,0");
  });

  it("Temperatur in K: Eingaben und Anzeigen folgen der Einheit", async () => {
    const el = start({ autoplay: false });
    await waitFor(() => updates(el) > 0);
    click(tid(el, "unit-kelvin"));
    expect(tid<HTMLInputElement>(el, "ambient").value).toBe("293,2"); // 293,15 K mit einer Stelle
    type(tid<HTMLInputElement>(el, "ambient"), "300");
    click(tid(el, "unit-celsius"));
    expect(tid<HTMLInputElement>(el, "ambient").value).toBe("26,9");
  });
});
