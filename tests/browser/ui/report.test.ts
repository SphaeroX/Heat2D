import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vitest";
import "../../../src/ui/theme/tokens.css";
import "../../../src/ui/theme/components.css";
import "../../../src/ui/theme/editor.css";
import type { HeatApi } from "../../../src/api/api";
import App from "../../../src/ui/App.svelte";
import type { SimRuntime } from "../../../src/ui/sim-runtime";

// Task_29 in der App: Datei → Bericht erstellen; Vorschau folgt der Abschnittswahl, Einstellung wird gemerkt;
// report.create über die API der App liefert ein PDF mit Bild.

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

describe("Berichtsdialog", () => {
  it("Vorschau folgt der Abschnittswahl; Einstellung gemerkt", async () => {
    const el = start();
    await waitFor(() => runtime !== null && q(el, "file-menu") !== null);
    await new Promise((r) => setTimeout(r, 500));
    q(el, "file-menu")?.click();
    flushSync();
    await waitFor(() => q(el, "file-report") !== null);
    q(el, "file-report")?.click();
    flushSync();
    const frame = () => q(el, "report-preview") as HTMLIFrameElement | null;
    await waitFor(() => (frame()?.srcdoc ?? "").includes("<h2>"));
    expect(frame()?.getAttribute("sandbox")).toBe("");
    expect(frame()?.srcdoc).toContain('<section id="materials">');
    (q(el, "report-section-materials") as HTMLInputElement).click();
    flushSync();
    await waitFor(() => !(frame()?.srcdoc ?? "").includes('<section id="materials">'));
    expect(frame()?.srcdoc).toContain("2D-Schnitt");
    const paper = q(el, "report-paper") as HTMLSelectElement;
    paper.value = "Letter";
    paper.dispatchEvent(new Event("change"));
    flushSync();
    await waitFor(() => (store.get("heat2d.report") ?? "").includes("Letter"));
    expect(JSON.parse(store.get("heat2d.report") ?? "{}").sections).not.toContain("materials");
    q(el, "report-close")?.click();
    flushSync();
    expect(q(el, "report-dialog")).toBeNull();
  }, 90_000);

  it("report.create (pdf) in der App: PDF mit Ergebnisbild", async () => {
    const el = start();
    await waitFor(() => runtime !== null && api !== null && q(el, "file-menu") !== null);
    await new Promise((r) => setTimeout(r, 800));
    const r = await (api as HeatApi).call("report.create", { format: "pdf", template: "short" });
    expect(r.ok).toBe(true);
    const v = r.ok ? (r.value as { data: string; bytes: number; mimeType: string }) : null;
    expect(v?.mimeType).toBe("application/pdf");
    expect(atob(v?.data ?? "").slice(0, 5)).toBe("%PDF-");
    expect(atob(v?.data ?? "")).toContain("/Subtype /Image");
    const j = await (api as HeatApi).call("report.create", { format: "json" });
    const m = j.ok ? (j.value as { figures: { width: number; bytes: number }[] }) : null;
    expect(m?.figures).toHaveLength(1);
    expect(m?.figures[0]?.bytes).toBeGreaterThan(1000);
  }, 90_000);
});
