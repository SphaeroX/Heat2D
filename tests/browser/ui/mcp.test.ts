import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vitest";
import "../../../src/ui/theme/tokens.css";
import "../../../src/ui/theme/components.css";
import "../../../src/ui/theme/editor.css";
import type { HeatApi } from "../../../src/api/api";
import App from "../../../src/ui/App.svelte";

// Task_19 in der App: Bildexport `view.image` (PNG des Felds mit der eingestellten Farbskala, GPU und CPU) und
// der Dialog „KI-Verbindung (MCP)“: ohne Zustimmung keine Verbindung, Verbindungsversuch ohne Server zeigt Fehler.

let app: ReturnType<typeof mount> | null = null;
let host: HTMLElement | null = null;
let api: HeatApi | null = null;

const memoryStorage = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
};
const q = (el: HTMLElement, id: string) => el.querySelector<HTMLElement>(`[data-testid=${id}]`);
const waitFor = async (cond: () => boolean, ms = 30_000) => {
  const t0 = performance.now();
  while (!cond()) {
    if (performance.now() - t0 > ms) throw new Error("Zeitüberschreitung");
    await new Promise((r) => setTimeout(r, 25));
  }
};

function start(props: Record<string, unknown> = {}) {
  host = document.createElement("div");
  host.style.width = "1440px";
  host.style.height = "900px";
  document.body.append(host);
  app = mount(App, {
    target: host,
    props: {
      storage: memoryStorage(),
      initialLocale: "de",
      autoplay: true,
      onApi: (a: HeatApi) => (api = a),
      ...props,
    },
  });
  return host;
}

afterEach(() => {
  if (app) unmount(app);
  host?.remove();
  app = null;
  host = null;
  api = null;
});

async function decode(b64: string) {
  const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  const bmp = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
  const c = new OffscreenCanvas(bmp.width, bmp.height);
  const ctx = c.getContext("2d") as OffscreenCanvasRenderingContext2D;
  ctx.drawImage(bmp, 0, 0);
  return {
    w: bmp.width,
    h: bmp.height,
    px: (x: number, y: number) => Array.from(ctx.getImageData(x, y, 1, 1).data),
  };
}

async function checkImage(el: HTMLElement) {
  await waitFor(() => api !== null && (q(el, "play") as HTMLButtonElement | null)?.disabled === false);
  const a = api as HeatApi;
  // erst, wenn die Laufzeit gerechnet hat (unter Last kann der Aufbau dauern; davor ist „kein Feld“ richtig)
  await waitFor(() => {
    const st = a.callSync("sim.status");
    return st.ok && ((st.value as { stepCount: number }).stepCount ?? 0) > 0;
  }, 45_000);
  // etwas rechnen lassen, damit das Feld Kontrast hat
  await new Promise((r) => setTimeout(r, 1500));
  const r = await a.call("view.image", { maxSize: 128 });
  expect(r.ok, JSON.stringify(r)).toBe(true);
  const v = (
    r as {
      value: {
        data: string;
        width: number;
        height: number;
        mimeType: string;
        range: { minK: number; maxK: number };
      };
    }
  ).value;
  expect(v.mimeType).toBe("image/png");
  expect(Math.max(v.width, v.height)).toBeLessThanOrEqual(128);
  expect(v.range.maxK).toBeGreaterThan(v.range.minK);
  const img = await decode(v.data);
  expect([img.w, img.h]).toEqual([v.width, v.height]);
  // Beispiel Kupferstab: heißes Ende links (hell), Ecke unten rechts kühl (dunkel bei inferno)
  const lum = (p: number[]) => (p[0] ?? 0) + (p[1] ?? 0) + (p[2] ?? 0);
  const all: number[] = [];
  for (let y = 0; y < img.h; y += 4) for (let x = 0; x < img.w; x += 4) all.push(lum(img.px(x, y)));
  expect(Math.max(...all) - Math.min(...all)).toBeGreaterThan(200);
}

describe("view.image in der App", () => {
  it("GPU: PNG des Felds", async () => {
    await checkImage(start());
  }, 60_000);
  it("CPU-Modus: PNG des Felds", async () => {
    await checkImage(start({ nav: {} }));
  }, 60_000);
});

describe("Dialog KI-Verbindung (MCP)", () => {
  it("öffnet aus dem Menü, verbindet erst nach Klick; ohne Server Fehler und getrennt", async () => {
    const el = start();
    await waitFor(() => q(el, "file-menu") !== null);
    q(el, "file-menu")?.click();
    flushSync();
    await waitFor(() => q(el, "file-mcp") !== null);
    q(el, "file-mcp")?.click();
    flushSync();
    await waitFor(() => q(el, "mcp-dialog") !== null);
    expect(q(el, "mcp-status")?.textContent).toMatch(/Nicht verbunden/);
    expect(q(el, "mcp-badge")).toBeNull();
    (q(el, "mcp-port") as HTMLInputElement).value = "1";
    q(el, "mcp-port")?.dispatchEvent(new Event("input", { bubbles: true }));
    flushSync();
    q(el, "mcp-connect")?.click();
    await waitFor(() => /nicht erreichbar/.test(q(el, "mcp-status")?.textContent ?? ""), 15_000);
    expect(q(el, "mcp-badge")).toBeNull();
  }, 60_000);
});
