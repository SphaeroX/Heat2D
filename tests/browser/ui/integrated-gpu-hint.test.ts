import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vitest";
import "../../../src/ui/theme/tokens.css";
import "../../../src/ui/theme/components.css";
import "../../../src/ui/theme/editor.css";
import App from "../../../src/ui/App.svelte";

// Task_68: Desktop-App auf einem Zwei-GPU-System – ist die integrierte GPU aktiv, erscheint ein Warnhinweis mit dem
// Namen der dedizierten GPU (schließbar). Die Tauri-Brücke wird nachgebildet (`__TAURI_INTERNALS__.invoke`), der
// echte Adapter erscheint mit Hersteller „intel“ bzw. dem echten Hersteller.

let app: ReturnType<typeof mount> | null = null;
let host: HTMLElement | null = null;
const g = globalThis as { __TAURI_INTERNALS__?: unknown };

afterEach(() => {
  if (app) unmount(app);
  host?.remove();
  app = null;
  host = null;
  delete g.__TAURI_INTERNALS__;
});

const waitFor = async (cond: () => boolean, ms = 30_000) => {
  const t0 = performance.now();
  while (!cond()) {
    if (performance.now() - t0 > ms) throw new Error("Zeitüberschreitung");
    await new Promise((r) => setTimeout(r, 25));
  }
};
const q = (el: HTMLElement, id: string) => el.querySelector<HTMLElement>(`[data-testid="${id}"]`);

function fakeTauri(gpus: string[]) {
  g.__TAURI_INTERNALS__ = {
    invoke: async (cmd: string) => (cmd === "system_gpus" ? gpus : cmd === "smoke_mode" ? false : null),
    transformCallback: () => 0,
  };
}

/** Navigator, dessen Adapter sich als `vendor` ausgibt (sonst echtes Gerät) */
function navAs(vendor: string) {
  const gpu = navigator.gpu;
  return {
    gpu: {
      getPreferredCanvasFormat: () => gpu.getPreferredCanvasFormat(),
      requestAdapter: async (o?: GPURequestAdapterOptions) => {
        const a = await gpu.requestAdapter(o);
        if (!a) return null;
        return new Proxy(a, {
          get(t, k) {
            if (k === "info") return { ...t.info, vendor, architecture: "gen-12lp", description: "" };
            const v = Reflect.get(t, k, t);
            return typeof v === "function" ? v.bind(t) : v;
          },
        });
      },
    } as unknown as GPU,
  };
}

function start(nav: { gpu: GPU }) {
  host = document.createElement("div");
  host.style.width = "1440px";
  host.style.height = "900px";
  document.body.append(host);
  app = mount(App, { target: host, props: { initialLocale: "de", autoplay: false, nav } });
  flushSync();
  return host;
}

describe("Hinweis integrierte GPU (Task_68)", () => {
  it("Intel aktiv, NVIDIA vorhanden: Warnhinweis mit GPU-Name, schließbar", async () => {
    fakeTauri(["Intel(R) UHD Graphics", "NVIDIA GeForce RTX 4080 Laptop GPU"]);
    const el = start(navAs("intel"));
    await waitFor(() => q(el, "integrated-gpu-toast") !== null);
    expect(q(el, "integrated-gpu-toast")?.textContent).toContain("NVIDIA GeForce RTX 4080 Laptop GPU");
    const toast = q(el, "integrated-gpu-toast") as HTMLElement;
    (toast.querySelector("button.icon-btn") as HTMLButtonElement).click();
    flushSync();
    expect(q(el, "integrated-gpu-toast")).toBeNull();
  }, 60_000);

  it("dedizierte GPU aktiv oder Browser ohne Tauri: kein Hinweis", async () => {
    fakeTauri(["Intel(R) UHD Graphics", "NVIDIA GeForce RTX 4080 Laptop GPU"]);
    const el = start(navAs("nvidia"));
    await waitFor(() => q(el, "adapter") !== null);
    await new Promise((r) => setTimeout(r, 300));
    expect(q(el, "integrated-gpu-toast")).toBeNull();
    unmount(app as ReturnType<typeof mount>);
    host?.remove();
    delete g.__TAURI_INTERNALS__;
    const el2 = start(navAs("intel"));
    await waitFor(() => q(el2, "adapter") !== null);
    await new Promise((r) => setTimeout(r, 300));
    expect(q(el2, "integrated-gpu-toast")).toBeNull();
  }, 60_000);
});
