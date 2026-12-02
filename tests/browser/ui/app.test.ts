import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vitest";
import "../../../src/ui/theme/tokens.css";
import "../../../src/ui/theme/components.css";
import "../../../src/ui/theme/editor.css";
import App from "../../../src/ui/App.svelte";
import { de } from "../../../src/ui/i18n/de";
import { en } from "../../../src/ui/i18n/en";

let app: ReturnType<typeof mount> | null = null;
let host: HTMLElement | null = null;

function start(props: Record<string, unknown>) {
  host = document.createElement("div");
  host.style.width = "1440px";
  host.style.height = "900px";
  document.body.append(host);
  app = mount(App, { target: host, props });
  return host;
}

afterEach(() => {
  if (app) unmount(app);
  host?.remove();
  app = null;
  host = null;
});

const waitFor = async (cond: () => boolean, ms = 10_000) => {
  const t0 = performance.now();
  while (!cond()) {
    if (performance.now() - t0 > ms) throw new Error("Zeitüberschreitung");
    await new Promise((r) => setTimeout(r, 20));
  }
};

/**
 * Wählt im Design-Dropdown (`.select` + `.menu`, Task_07 statt nativem <select>) den Eintrag `value`.
 * (Bis Task_06 setzte der Test `select.value` und löste `change` aus.)
 */
function choose(el: HTMLElement, testid: string, value: string) {
  const btn = el.querySelector<HTMLButtonElement>(`[data-testid=${testid}]`);
  if (!btn) throw new Error(`Dropdown ${testid} fehlt`);
  btn.click();
  flushSync();
  const opt = btn.parentElement?.querySelector<HTMLElement>(`[role=option][data-value="${value}"]`);
  if (!opt) throw new Error(`Eintrag ${value} fehlt`);
  opt.click();
  flushSync();
}
const selectedValue = (el: HTMLElement, testid: string) => {
  const btn = el.querySelector<HTMLButtonElement>(`[data-testid=${testid}]`);
  btn?.click();
  flushSync();
  const v = btn?.parentElement?.querySelector<HTMLElement>("[role=option][aria-selected=true]")?.dataset
    .value;
  btn?.click();
  flushSync();
  return v;
};

const memoryStorage = () => {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
  };
};

describe("App ohne WebGPU", () => {
  it("zeigt eine verständliche Meldung auf Deutsch statt abzustürzen", async () => {
    const el = start({ nav: {}, storage: memoryStorage(), initialLocale: "de" });
    await waitFor(() => el.textContent?.includes(de["gpu.unsupported.title"]) ?? false);
    expect(el.textContent).toContain(de["gpu.unsupported.body"]);
    expect(el.textContent).toContain(de["status.noGpu"]);
  });

  it("zeigt die Meldung auf Englisch", async () => {
    const el = start({ nav: {}, storage: memoryStorage(), initialLocale: "en" });
    await waitFor(() => el.textContent?.includes(en["gpu.unsupported.title"]) ?? false);
    expect(el.textContent).toContain(en["status.noGpu"]);
  });

  it("ohne Adapter: eigene Meldung", async () => {
    const nav = { gpu: { requestAdapter: async () => null } };
    const el = start({ nav, storage: memoryStorage(), initialLocale: "de" });
    await waitFor(() => el.textContent?.includes(de["gpu.noAdapter.title"]) ?? false);
  });
});

describe("App-Hülle", () => {
  it("Theme-Umschalter wechselt data-theme und merkt sich die Wahl", async () => {
    const storage = memoryStorage();
    const el = start({ nav: {}, storage, initialLocale: "de" });
    const root = el.querySelector<HTMLElement>(".ed");
    expect(root?.dataset.theme).toBe("dark");
    el.querySelector<HTMLButtonElement>("[data-testid=theme-toggle]")?.click();
    flushSync();
    expect(root?.dataset.theme).toBe("light");
    expect(storage.getItem("heat2d.theme")).toBe("light");
    // Token wirkt: Hintergrund der App ist der helle Wert aus tokens.css
    expect(
      getComputedStyle(root as HTMLElement)
        .getPropertyValue("--bg-app")
        .trim()
        .toUpperCase(),
    ).toBe("#E6E8EC");
  });

  it("Sprachumschalter wechselt alle Texte", async () => {
    const el = start({ nav: {}, storage: memoryStorage(), initialLocale: "de" });
    expect(el.textContent).toContain(de["menu.file"]);
    el.querySelector<HTMLButtonElement>("[data-testid=locale-toggle]")?.click();
    flushSync();
    expect(el.textContent).toContain(en["menu.file"]);
    expect(el.textContent).not.toContain(de["inspector.resolution"]);
    expect(el.querySelector(".ed")?.getAttribute("lang")).toBe("en");
  });

  it("hat die Bereiche des Editor-Entwurfs (Desktop-Grid)", () => {
    const el = start({ nav: {}, storage: memoryStorage(), initialLocale: "de" });
    for (const sel of [".ed-top", ".ed-tools", ".ed-canvas", ".ed-insp", ".ed-bottom", ".statusbar"]) {
      expect(el.querySelector(sel), sel).not.toBeNull();
    }
    const cols = getComputedStyle(el.querySelector(".ed") as HTMLElement).gridTemplateColumns.split(" ");
    expect(cols[0]).toBe("48px");
    expect(cols[2]).toBe("300px");
  });
});

describe("App mit WebGPU", () => {
  it("startet, zeigt GPU-Badge, Gitter und eine Schrittrate", async () => {
    const el = start({ nav: navigator, storage: memoryStorage(), initialLocale: "de", autoplay: true });
    // badge--ok bei Hardware-Adapter, badge--warn bei Software-Adapter (SwiftShader)
    await waitFor(() => {
      const c = el.querySelector("[data-testid=gpu-badge]")?.classList;
      return Boolean(c?.contains("badge--ok") || c?.contains("badge--warn"));
    });
    expect(el.textContent).toContain("256 × 256");
    await waitFor(() => /\d/.test(el.querySelector("[data-testid=steps-per-second]")?.textContent ?? ""));
    expect(el.querySelector("canvas")?.width).toBe(256);
  });

  it("Auflösung im Inspector wechselt das Gitter (Canvas und Statusleiste)", async () => {
    const el = start({ nav: navigator, storage: memoryStorage(), initialLocale: "de", autoplay: true });
    await waitFor(() => el.querySelector("canvas")?.width === 256);
    const sel = el.querySelector<HTMLButtonElement>("[data-testid=grid-size]");
    await waitFor(() => sel?.disabled === false);
    if (!sel) throw new Error("Auswahl fehlt");
    choose(el, "grid-size", "512");
    await waitFor(() => el.querySelector("canvas")?.width === 512);
    expect(el.textContent).toContain("512 × 512");
  });

  it("rechnet die Zwei-Materialien-Testszene mit RKL2 (Statusleiste: Δt und Stufen, Schritte laufen)", async () => {
    const el = start({ nav: navigator, storage: memoryStorage(), initialLocale: "de", autoplay: true });
    await waitFor(() => (el.querySelector("[data-testid=time-step]")?.textContent ?? "").includes("RKL2"));
    expect(el.querySelector("[data-testid=time-step]")?.textContent).toContain("RKL2 · 10 Stufen");
    expect(el.textContent).toContain(de["inspector.sceneInfo"]);
    await waitFor(
      () => Number((el.querySelector("[data-testid=step-count]")?.textContent ?? "0").replace(/\D/g, "")) > 0,
    );
  });
});

describe("App mit Szenendokument (Task_06)", () => {
  it("lädt die Beispielszene aus JSON; Auflösung ist ein Kommando mit Undo/Redo", async () => {
    const el = start({ nav: navigator, storage: memoryStorage(), initialLocale: "de", autoplay: false });
    expect(el.querySelector("[data-testid=doc-name]")?.textContent).toContain("Kupferstab in PVC");
    expect(el.querySelector("[data-testid=doc-name]")?.textContent).toContain(de["app.docSaved"]);
    await waitFor(() => el.querySelector("canvas")?.width === 256);
    const undo = el.querySelector<HTMLButtonElement>("[data-testid=undo]");
    const redo = el.querySelector<HTMLButtonElement>("[data-testid=redo]");
    expect(undo?.disabled).toBe(true);
    const sel = el.querySelector<HTMLButtonElement>("[data-testid=grid-size]");
    await waitFor(() => sel?.disabled === false);
    if (!sel || !undo || !redo) throw new Error("Bedienelement fehlt");
    choose(el, "grid-size", "512");
    await waitFor(() => el.querySelector("canvas")?.width === 512);
    expect(undo.disabled).toBe(false);
    expect(el.querySelector("[data-testid=doc-name]")?.textContent).toContain(de["app.docModified"]);
    undo.click();
    flushSync();
    await waitFor(() => el.querySelector("canvas")?.width === 256);
    expect(selectedValue(el, "grid-size")).toBe("256");
    expect(redo.disabled).toBe(false);
    redo.click();
    flushSync();
    await waitFor(() => el.querySelector("canvas")?.width === 512);
  });

  it("Datei-Menü zeigt Öffnen und Speichern", () => {
    const el = start({ nav: {}, storage: memoryStorage(), initialLocale: "de" });
    el.querySelector<HTMLButtonElement>("[data-testid=file-menu]")?.click();
    flushSync();
    expect(el.querySelector("[data-testid=file-open]")?.textContent).toContain(de["file.open"]);
    expect(el.querySelector("[data-testid=file-save]")?.textContent).toContain(de["file.save"]);
  });
});
