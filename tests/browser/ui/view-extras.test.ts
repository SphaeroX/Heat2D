import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vitest";
import "../../../src/ui/theme/tokens.css";
import "../../../src/ui/theme/components.css";
import "../../../src/ui/theme/editor.css";
import App from "../../../src/ui/App.svelte";
import type { SimRuntime } from "../../../src/ui/sim-runtime";
import { VIEW_SETTINGS_STORAGE_KEY } from "../../../src/ui/view-settings";

// Task_33 in der App: Zusatzansichten als SVG über dem Feld (Raster, Lineale, Wärmestromlinien,
// Geschwindigkeitspfeile, Sonnenstrahlen), Feld „Energie“ mit Legende in kJ/m³ bzw. MJ/m³, Feldleser am Zeiger.

let app: ReturnType<typeof mount> | null = null;
let host: HTMLElement | null = null;
let runtime: SimRuntime | null = null;

let cpuRt: unknown = null;
function start(view: Record<string, unknown>, extra: Record<string, unknown> = {}) {
  const m = new Map<string, string>([[VIEW_SETTINGS_STORAGE_KEY, JSON.stringify(view)]]);
  host = document.createElement("div");
  host.style.width = "1440px";
  host.style.height = "900px";
  document.body.append(host);
  app = mount(App, {
    target: host,
    props: {
      storage: {
        getItem: (k: string) => m.get(k) ?? null,
        setItem: (k: string, v: string) => void m.set(k, v),
      },
      initialLocale: "de",
      autoplay: true,
      onRuntime: (rt: SimRuntime | null) => (runtime = rt),
      onCpuRuntime: (rt: unknown) => (cpuRt = rt),
      ...extra,
    },
  });
  return host;
}

afterEach(() => {
  if (app) unmount(app);
  host?.remove();
  app = null;
  host = null;
  runtime = null;
  cpuRt = null;
});

const waitFor = async (cond: () => boolean, ms = 30_000) => {
  const t0 = performance.now();
  while (!cond()) {
    if (performance.now() - t0 > ms) throw new Error("Zeitüberschreitung");
    await new Promise((r) => setTimeout(r, 25));
  }
};
const q = (el: HTMLElement, id: string) => el.querySelector<HTMLElement>(`[data-testid=${id}]`);
const kinds = (el: HTMLElement, k: string) =>
  el.querySelectorAll(`[data-testid=view-extras] [data-kind=${k}]`).length;
async function loadExample(el: HTMLElement, id: string) {
  await waitFor(() => q(el, "file-menu") !== null);
  q(el, "file-menu")?.click();
  flushSync();
  // Beispiele liegen in der Galerie (Datei → Beispiele und Galerie)
  await waitFor(() => q(el, "file-gallery") !== null);
  q(el, "file-gallery")?.click();
  flushSync();
  await waitFor(() => q(el, `gallery-open-${id}`) !== null);
  q(el, `gallery-open-${id}`)?.click();
  flushSync();
}

describe("Zusatzansichten in der App (Task_33)", () => {
  it("Raster und Lineale sofort, Wärmestromlinien nach dem Start, Feldleser mit |q|", async () => {
    const el = start({ rulers: true, grid: true, fluxLines: true });
    await waitFor(() => runtime !== null);
    await waitFor(() => q(el, "view-extras") !== null);
    expect(kinds(el, "grid")).toBeGreaterThan(0);
    // Linien gleicher Art als ein Pfad: Linealstriche = mehrere Teilpfade (M…)
    const ruler = el.querySelector("[data-testid=view-extras] [data-kind=ruler]")?.getAttribute("d") ?? "";
    expect((ruler.match(/M/g) ?? []).length).toBeGreaterThan(2);
    expect(q(el, "view-extras")?.dataset.rulerUnit).toMatch(/^(mm|cm|m)$/);
    expect(el.querySelectorAll("[data-testid=view-extras] text").length).toBeGreaterThan(2);
    await waitFor(() => kinds(el, "flux") > 0);
    // Zeiger über dem Feld: Feldleser mit Wärmestrom und Energie
    const f = (el.querySelector(".ed-field") as HTMLElement).getBoundingClientRect();
    q(el, "field-viewport")?.dispatchEvent(
      new PointerEvent("pointermove", {
        bubbles: true,
        clientX: f.left + f.width / 2,
        clientY: f.top + f.height / 2,
        pointerType: "mouse",
      }),
    );
    flushSync();
    await waitFor(() => q(el, "pointer-flux") !== null && q(el, "pointer-energy") !== null);
    expect(q(el, "pointer-flux")?.textContent).toMatch(/W\/m²/);
    expect(q(el, "pointer-energy")?.textContent).toMatch(/J\/m³/);
  });

  it("Feld „Energie“: Legende e in kJ/m³ oder MJ/m³; Temperatur wieder zurück", async () => {
    const el = start({});
    await waitFor(() => runtime !== null && q(el, "field-energy") !== null);
    q(el, "field-energy")?.click();
    flushSync();
    expect(q(el, "field-energy")?.getAttribute("aria-pressed")).toBe("true");
    const title = () => el.querySelector<HTMLElement>("[data-testid=legend] .legend-title");
    await waitFor(() => title()?.dataset.quantity === "energy");
    expect(title()?.textContent).toMatch(/e\s+(kJ|MJ)\/m³/);
    q(el, "field-temperature")?.click();
    flushSync();
    expect(title()?.dataset.quantity).toBe("temperature");
  });

  it("Strömung: Geschwindigkeitspfeile; Sonnenbeispiel: Sonnenstrahlen", async () => {
    const el = start({ velocityArrows: true, sunRays: true });
    await waitFor(() => runtime !== null);
    await loadExample(el, "kanal");
    await waitFor(() => kinds(el, "velocity") > 0, 40_000);
    await loadExample(el, "haus");
    // „Haus in der Sonne“ hat Strömung (Raumluft): Pfeile bleiben, dazu Strahlen
    await waitFor(() => kinds(el, "sun") + kinds(el, "shadow") > 0, 40_000);
  });

  it("Ansicht-Leiste mit Strömung und Knopf „Energie“: nichts überlappt, nichts läuft über (1440 px)", async () => {
    const el = start({});
    await waitFor(() => runtime !== null);
    await loadExample(el, "kanal");
    await waitFor(() => q(el, "field-vorticity") !== null);
    const bar = el.querySelector(".ed-viewbar") as HTMLElement;
    expect(bar.scrollWidth).toBeLessThanOrEqual(bar.clientWidth);
    const kids = [...bar.children].filter((c) => (c as HTMLElement).offsetParent !== null);
    for (let k = 1; k < kids.length; k++) {
      // rechter Rand einschließlich eines überstehenden Inhalts (Auswahlfeld im Anker)
      const prev = kids[k - 1] as HTMLElement;
      const right = Math.max(
        prev.getBoundingClientRect().right,
        ...[...prev.querySelectorAll<HTMLElement>(".select")].map((e) => e.getBoundingClientRect().right),
      );
      const b = (kids[k] as HTMLElement).getBoundingClientRect();
      expect(b.left).toBeGreaterThanOrEqual(right - 0.5);
    }
    // nur die Farbskala der Leiste ist verdichtet, nicht die Auswahlfelder der Anzeigeoptionen
    q(el, "view-options")?.click();
    flushSync();
    const iso = q(el, "iso-step") as HTMLElement;
    expect(iso.getBoundingClientRect().width).toBeGreaterThan(100);
    expect(
      Number.parseFloat(getComputedStyle(iso.querySelector(".sel-value") as Element).fontSize),
    ).toBeGreaterThan(8);
  });

  it("CPU-Modus: Lineale und Raster gehen, Energie und Wärmestromlinien sichtbar gesperrt, Feldleser ohne e", async () => {
    // gespeichertes Feld „Energie“ fällt im CPU-Modus auf die Temperatur zurück
    const el = start({ field: "energy", rulers: true, fluxLines: true }, { nav: {} });
    await waitFor(() => cpuRt !== null && q(el, "view-extras") !== null);
    expect((q(el, "field-energy") as HTMLButtonElement).disabled).toBe(true);
    expect(el.querySelector<HTMLElement>("[data-testid=legend] .legend-title")?.dataset.quantity).toBe(
      "temperature",
    );
    q(el, "view-options")?.click();
    flushSync();
    const flux = q(el, "switch-fluxLines") as HTMLElement;
    expect(flux.getAttribute("aria-disabled") ?? String((flux as HTMLInputElement).disabled)).toBe("true");
    expect(flux.closest("[title]")?.getAttribute("title") ?? flux.title).toMatch(/CPU/);
    expect(kinds(el, "ruler")).toBe(1);
    expect(kinds(el, "flux")).toBe(0);
  });
});
