import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vitest";
import "../../../src/ui/theme/tokens.css";
import "../../../src/ui/theme/components.css";
import "../../../src/ui/theme/editor.css";
import type { HeatApi } from "../../../src/api/api";
import App from "../../../src/ui/App.svelte";
import type { SimRuntime } from "../../../src/ui/sim-runtime";

// Task_54 in der App: Berichtsdialog mit Umschalter „Diese Variante | Vergleich“ (nur bei mehr als einer
// Variante), Varianten- und Zielgrößenwahl, „Fehlende jetzt rechnen“; Einstieg aus der Vergleichsansicht;
// report.compare (pdf) über die API der App.

let app: ReturnType<typeof mount> | null = null;
let host: HTMLElement | null = null;
let api: HeatApi | null = null;
let runtime: SimRuntime | null = null;
const store = new Map<string, string>();
const storage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
};
const q = (el: HTMLElement, id: string) => el.querySelector<HTMLElement>(`[data-testid=${id}]`);
const waitFor = async (cond: () => boolean, ms = 30_000) => {
  const t0 = performance.now();
  while (!cond()) {
    if (performance.now() - t0 > ms) throw new Error("Zeitüberschreitung");
    await new Promise((r) => setTimeout(r, 25));
  }
};

function start() {
  host = document.createElement("div");
  host.style.width = "1280px";
  host.style.height = "800px";
  document.body.append(host);
  app = mount(App, {
    target: host,
    props: {
      storage,
      initialLocale: "de",
      autoplay: true,
      onRuntime: (r: SimRuntime | null) => (runtime = r),
      onApi: (a: HeatApi) => (api = a),
    },
  });
  return host;
}

afterEach(() => {
  if (app) unmount(app);
  host?.remove();
  app = null;
  host = null;
});

async function ready(el: HTMLElement) {
  await waitFor(() => runtime !== null && api !== null && q(el, "file-menu") !== null);
  await new Promise((r) => setTimeout(r, 500));
}

async function call(name: string, params: Record<string, unknown> = {}) {
  const r = await (api as HeatApi).call(name, params);
  if (!r.ok) throw new Error(`${name}: ${r.error.message}`);
  return r.value;
}

function openReport(el: HTMLElement) {
  q(el, "file-menu")?.click();
  flushSync();
  q(el, "file-report")?.click();
  flushSync();
}

const frame = (el: HTMLElement) => q(el, "report-preview") as HTMLIFrameElement | null;

describe("Berichtsdialog – Vergleich", () => {
  it("Umschalter nur bei mehreren Varianten; Vorschau, Zielgröße, Auswahl, Fehlende rechnen", async () => {
    const el = start();
    await ready(el);
    openReport(el);
    await waitFor(() => (frame(el)?.srcdoc ?? "").includes("<h2>"));
    expect(q(el, "report-mode")).toBeNull(); // eine Variante: kein Umschalter
    q(el, "report-close")?.click();
    flushSync();

    await call("case.add", { from: "C1", name: "Zweite" });
    openReport(el);
    await waitFor(() => q(el, "report-mode-compare") !== null);
    q(el, "report-mode-compare")?.click();
    flushSync();
    await waitFor(() => (frame(el)?.srcdoc ?? "").includes('<section id="overview">'));
    expect(frame(el)?.getAttribute("sandbox")).toBe("");
    expect(frame(el)?.srcdoc).toContain("Variantenvergleich");
    expect(frame(el)?.srcdoc).toContain("nicht gerechnet");
    expect(q(el, "report-missing")).not.toBeNull();

    q(el, "report-run-missing")?.click();
    flushSync();
    await waitFor(() => q(el, "report-missing") === null, 90_000);
    await waitFor(() => !(frame(el)?.srcdoc ?? "").includes("nicht gerechnet"));

    const target = q(el, "report-target") as HTMLSelectElement;
    await waitFor(() => target.options.length > 1);
    target.value = "field.max";
    target.dispatchEvent(new Event("change"));
    flushSync();
    await waitFor(() => (frame(el)?.srcdoc ?? "").includes('data-table="ranking"'));
    expect(frame(el)?.srcdoc).toContain("★ bester");

    (q(el, "report-case-C2") as HTMLInputElement).click();
    flushSync();
    await waitFor(() => q(el, "report-cases-hint") !== null);
    expect((q(el, "report-save") as HTMLButtonElement).disabled).toBe(true);
    (q(el, "report-case-C2") as HTMLInputElement).click();
    flushSync();
    await waitFor(() => !(q(el, "report-save") as HTMLButtonElement).disabled);

    q(el, "report-mode-single")?.click();
    flushSync();
    await waitFor(() => (frame(el)?.srcdoc ?? "").includes('<section id="scene">'));
    q(el, "report-close")?.click();
    flushSync();
  }, 180_000);

  it("Einstieg aus der Vergleichsansicht; report.compare (pdf) über die API", async () => {
    const el = start();
    await ready(el);
    await call("case.add", { from: "C1", name: "Zweite" });
    await call("case.run", { all: true });
    flushSync();
    await waitFor(() => q(el, "case-compare") !== null);
    q(el, "case-compare")?.click();
    flushSync();
    await waitFor(() => q(el, "compare-report") !== null);
    q(el, "compare-report")?.click();
    flushSync();
    await waitFor(() => q(el, "report-dialog") !== null);
    expect(q(el, "report-mode-compare")?.getAttribute("aria-pressed")).toBe("true");
    await waitFor(() => (frame(el)?.srcdoc ?? "").includes('<section id="overview">'));
    q(el, "report-close")?.click();
    flushSync();

    const v = (await call("report.compare", { format: "pdf", template: "short" })) as {
      data: string;
      mimeType: string;
      fileName: string;
    };
    expect(v.mimeType).toBe("application/pdf");
    expect(v.fileName).toBe("Variantenvergleich.pdf");
    const bin = atob(v.data);
    expect(bin.slice(0, 5)).toBe("%PDF-");
    expect(bin).toContain(".heat2d-project.json");
  }, 180_000);
});
