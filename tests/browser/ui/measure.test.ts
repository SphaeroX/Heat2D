import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vitest";
import "../../../src/ui/theme/tokens.css";
import "../../../src/ui/theme/components.css";
import "../../../src/ui/theme/editor.css";
import App from "../../../src/ui/App.svelte";
import { de } from "../../../src/ui/i18n/de";
import { en } from "../../../src/ui/i18n/en";
import type { SimRuntime } from "../../../src/ui/sim-runtime";

// Task_09 im App-Baum mit echter GPU: Sensor setzen (Kürzel S + Klick), Wert im Feld und in der Liste,
// Graph, Energiebilanz und Ampel (DE/EN), künstlicher Bilanzfehler über den Testhaken → Warnung + Toast.

let app: ReturnType<typeof mount> | null = null;
let host: HTMLElement | null = null;
let runtime: SimRuntime | null = null;

function start(props: Record<string, unknown>) {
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
      onRuntime: (rt: SimRuntime | null) => (runtime = rt),
      ...props,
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
  runtime = null;
});

const waitFor = async (cond: () => boolean, ms = 20_000) => {
  const t0 = performance.now();
  while (!cond()) {
    if (performance.now() - t0 > ms) throw new Error("Zeitüberschreitung");
    await new Promise((r) => setTimeout(r, 20));
  }
};

function click(el: HTMLElement, u: number, v: number) {
  const vp = el.querySelector("[data-testid=field-viewport]") as HTMLElement;
  const f = (el.querySelector(".ed-field") as HTMLElement).getBoundingClientRect();
  const x = f.left + u * f.width;
  const y = f.top + v * f.height;
  for (const type of ["pointerdown", "pointerup"]) {
    vp.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        clientX: x,
        clientY: y,
        pointerId: 3,
        pointerType: "mouse",
        button: 0,
      }),
    );
    flushSync();
  }
}

const level = (el: HTMLElement) => el.querySelector("[data-testid=accuracy]")?.getAttribute("data-level");

describe("Messwerte im Editor", () => {
  it("Thermometer setzen: Wert im Feld-Chip und in der Liste, Graph mit Serie, Bilanz und Ampel „gut“ (DE)", async () => {
    const el = start({});
    await waitFor(() => !!runtime && el.querySelector("[data-testid=play]") !== null);
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "s" }));
    flushSync();
    expect(el.querySelector("[data-tool=sensor]")?.getAttribute("aria-pressed")).toBe("true");
    click(el, 0.5, 0.5);
    await waitFor(() => /°C/.test(el.querySelector('[data-sensor="T1"] .chip')?.textContent ?? ""));
    expect(el.querySelector("[data-testid=sensor-list]")?.textContent).toContain("T1");
    // Inspector zeigt den Sensor
    expect((el.querySelector("[data-testid=sensor-name]") as HTMLInputElement).value).toBe(
      `${de["sensor.thermometer"]} 1`,
    );
    await waitFor(() => el.querySelectorAll("[data-testid=sensor-graph] polyline.series").length === 1);
    await waitFor(() => level(el) === "ok");
    const bal = el.querySelector("[data-testid=balance]")?.textContent ?? "";
    for (const k of ["balance.supplied", "balance.removed", "balance.stored", "balance.error"] as const) {
      expect(bal).toContain(de[k]);
    }
    expect(el.querySelector("[data-testid=accuracy]")?.textContent).toContain(de["accuracy.good"]);
  });

  it("künstlicher Bilanzfehler (Testhaken) schaltet die Ampel auf Warnung mit Toast; Beschriftung EN", async () => {
    const el = start({ initialLocale: "en" });
    await waitFor(() => level(el) === "ok");
    expect(el.querySelector("[data-testid=accuracy]")?.textContent).toContain(en["accuracy.good"]);
    expect(runtime?.injectBalanceErrorForTest(3e-3)).toBe(true);
    await waitFor(() => level(el) === "warn");
    expect(el.querySelector("[data-testid=accuracy]")?.textContent).toContain(en["accuracy.check"]);
    expect(el.querySelector("[data-testid=accuracy]")?.classList.contains("badge--warn")).toBe(true);
    expect(el.querySelector("[data-testid=balance-error]")?.classList.contains("badge--warn")).toBe(true);
    const toast = el.querySelector("[data-testid=accuracy-toast]");
    expect(toast?.textContent).toContain(en["accuracy.toastCheck"]);
    expect(el.querySelector("[data-testid=balance]")?.textContent).toContain(en["balance.error"]);
  });

  it("Sensor nur verschoben: Löser und Bilanz laufen weiter (keine Neu-Rasterung)", async () => {
    const el = start({});
    await waitFor(() => level(el) === "ok");
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "s" }));
    flushSync();
    click(el, 0.3, 0.3);
    await waitFor(() => el.querySelector('[data-sensor="T1"]') !== null);
    const updates = Number(el.querySelector(".ed")?.getAttribute("data-scene-updates"));
    // per Pfeiltaste verschieben (ausgewählter Sensor)
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight" }));
    flushSync();
    await new Promise((r) => setTimeout(r, 300));
    expect(Number(el.querySelector(".ed")?.getAttribute("data-scene-updates"))).toBe(updates);
    expect(level(el)).toBe("ok");
  });
});
