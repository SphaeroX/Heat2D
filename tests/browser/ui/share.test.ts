import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vitest";
import "../../../src/ui/theme/tokens.css";
import "../../../src/ui/theme/components.css";
import "../../../src/ui/theme/editor.css";
import sun from "../../../src/core/scene/examples/haus-sonne.json?raw";
import { parseScene, serializeScene } from "../../../src/core/scene/serialize";
import { decodeShareFragment, encodeShareFragment } from "../../../src/core/scene/share";
import { buildLut, COLORMAPS } from "../../../src/render/colormap";
import { legendModel } from "../../../src/render/scale";
import { fieldCsv } from "../../../src/sim/field-export";
import App from "../../../src/ui/App.svelte";
import { fieldPngWithLegend, LEGEND_WIDTH } from "../../../src/ui/field-image";
import type { SimRuntime } from "../../../src/ui/sim-runtime";
import { recordCanvas, videoMimeType } from "../../../src/ui/video";

// Task_20 in der App: Start aus einem geteilten Link, kaputter Link, Einbettungsmodus, Teilen-Dialog,
// Feldexport = GPU-Feld, PNG mit Legende, Videoaufnahme.

let app: ReturnType<typeof mount> | null = null;
let host: HTMLElement | null = null;
let runtime: SimRuntime | null = null;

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
  host.style.width = "1280px";
  host.style.height = "800px";
  document.body.append(host);
  app = mount(App, {
    target: host,
    props: {
      storage: memoryStorage(),
      initialLocale: "de",
      autoplay: true,
      onRuntime: (r: SimRuntime | null) => (runtime = r),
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
  runtime = null;
  history.replaceState(null, "", location.pathname + location.search);
});

describe("Teilen-Link in der App", () => {
  it("Start mit #s=…: geteilte Szene wird geladen", async () => {
    const doc = parseScene(sun);
    history.replaceState(
      null,
      "",
      `${location.pathname}${location.search}#${await encodeShareFragment(doc)}`,
    );
    const el = start();
    await waitFor(() => (el.textContent ?? "").includes(doc.name));
    expect(q(el, "file-error")).toBeNull();
  }, 60_000);

  it("kaputter Link: verständliche Meldung statt Absturz", async () => {
    history.replaceState(null, "", `${location.pathname}${location.search}#s=AAAA`);
    const el = start();
    await waitFor(() => q(el, "file-error") !== null);
    expect(q(el, "file-error")?.textContent).toMatch(/Link ist beschädigt/);
  }, 60_000);

  it("Dialog: Link und iframe-Snippet; Link enthält genau die aktuelle Szene", async () => {
    const el = start();
    await waitFor(() => q(el, "file-menu") !== null);
    q(el, "file-menu")?.click();
    flushSync();
    await waitFor(() => q(el, "file-share") !== null);
    q(el, "file-share")?.click();
    flushSync();
    await waitFor(() => ((q(el, "share-link") as HTMLInputElement | null)?.value ?? "").includes("#s="));
    const link = (q(el, "share-link") as HTMLInputElement).value;
    const back = await decodeShareFragment(new URL(link).hash);
    expect(back.name).toBe("Kupferstab in PVC");
    await waitFor(() =>
      ((q(el, "embed-snippet") as HTMLTextAreaElement | null)?.value ?? "").includes("embed=1"),
    );
    const snip = (q(el, "embed-snippet") as HTMLTextAreaElement).value;
    expect(snip).toMatch(
      /^<iframe src="[^"]*embed=1&amp;controls=1&amp;sensors=0#s=[A-Za-z0-9_-]+" width="800" height="450"/,
    );
  }, 60_000);
});

describe("Einbettungsmodus", () => {
  it("nur Feld und Zeitsteuerung: keine Menüs, Werkzeuge, Inspector, Statusleiste", async () => {
    const el = start({ embed: { embed: true, controls: true, sensors: false } });
    await waitFor(() => (q(el, "play") as HTMLButtonElement | null)?.disabled === false);
    expect(el.querySelector(".ed--embed")).not.toBeNull();
    expect(q(el, "embed-time")).not.toBeNull();
    expect(q(el, "file-menu")).toBeNull();
    expect(q(el, "edit-menu")).toBeNull();
    expect(el.querySelector(".ed-tools, .toolbar")).toBeNull();
    expect(el.querySelector(".ed-insp, [data-testid=inspector]")).toBeNull();
    expect(el.querySelector(".statusbar")).toBeNull();
    expect(el.querySelector(".ed-field canvas")).not.toBeNull();
    expect(q(el, "sensor-value")).toBeNull();
  }, 60_000);

  it("mit Messwerten, ohne Zeitsteuerung", async () => {
    const doc = parseScene(sun);
    history.replaceState(
      null,
      "",
      `${location.pathname}${location.search}#${await encodeShareFragment(doc)}`,
    );
    const el = start({ embed: { embed: true, controls: false, sensors: true } });
    await waitFor(() => q(el, "sensor-value") !== null);
    expect(q(el, "embed-time")).toBeNull();
    expect(q(el, "play")).toBeNull();
  }, 60_000);
});

describe("Export", () => {
  it("Feldexport (CSV) entspricht dem GPU-Feld", async () => {
    start({ autoplay: true });
    await waitFor(() => runtime !== null);
    const rt = runtime as SimRuntime;
    await new Promise((r) => setTimeout(r, 1500));
    rt.setRunning(false);
    await new Promise((r) => setTimeout(r, 300));
    const f = await rt.readField();
    expect(f).not.toBeNull();
    const solver = (rt as unknown as { solver: { readTemperature(): Promise<Float64Array> } }).solver;
    const T = await solver.readTemperature();
    const snap = f as NonNullable<typeof f>;
    const rows = fieldCsv({ ...snap, domain: { width: 0.5, height: 0.5 } }, "K")
      .trim()
      .split("\n")
      .slice(1);
    expect(rows.length).toBe(T.length);
    let maxDiff = 0;
    for (const [p, r] of rows.entries())
      maxDiff = Math.max(maxDiff, Math.abs(Number(r.split(",")[2]) - (T[p] as number)));
    // θ in f32 (Feldwerte bis ≈ 50 K über T_ref), CSV mit 10 signifikanten Stellen
    expect(maxDiff).toBeLessThan(1e-4);
  }, 60_000);

  it("PNG mit Legende: Maße und Farbskala rechts", async () => {
    const nx = 64;
    const ny = 32;
    const theta = Float32Array.from({ length: nx * ny }, (_, p) => ((p % nx) / (nx - 1)) * 40);
    const range = { min: 293.15, max: 333.15 };
    const legend = legendModel({ range, unit: "°C", locale: "de", isoStep: 5 });
    const r = await fieldPngWithLegend(
      { nx, ny, tRef: 293.15, theta },
      { colormap: "inferno", range },
      legend,
      {
        background: "#101010",
        text: "#eeeeee",
        muted: "#999999",
        font: "12px sans-serif",
      },
      512,
    );
    expect(r.field).toEqual({ width: 512, height: 256 });
    expect(r.width).toBe(512 + LEGEND_WIDTH);
    expect(r.height).toBe(320);
    const bmp = await createImageBitmap(r.blob);
    expect([bmp.width, bmp.height]).toEqual([r.width, r.height]);
    const c = new OffscreenCanvas(bmp.width, bmp.height);
    const ctx = c.getContext("2d") as OffscreenCanvasRenderingContext2D;
    ctx.drawImage(bmp, 0, 0);
    const px = (x: number, y: number) => Array.from(ctx.getImageData(x, y, 1, 1).data.slice(0, 3));
    const lut = buildLut(COLORMAPS.inferno);
    const near = (a: number[], b: number[]) => a.every((v, i) => Math.abs(v - (b[i] as number)) <= 6);
    // Farbskala (Balken von y = 36 bis 284): oben Maximum, unten Minimum, dazwischen die LUT-Zeile
    const at = (y: number) => {
      const k = Math.round((1 - (y - 36) / (284 - 36 - 1)) * 255) * 4;
      return Array.from(lut.slice(k, k + 3));
    };
    for (const y of [38, 100, 160, 220, 281]) expect(near(px(512 + 25, y), at(y)), `y=${y}`).toBe(true);
    expect(near(at(36), Array.from(lut.slice(1020, 1023)))).toBe(true);
    expect(near(at(283), Array.from(lut.slice(0, 3)))).toBe(true);
    // Beschriftung vorhanden: helle Pixel neben dem Balken
    let bright = 0;
    for (let y = 30; y < 290; y++)
      for (let x = 512 + 45; x < 512 + 120; x++) if ((px(x, y)[0] ?? 0) > 150) bright++;
    expect(bright).toBeGreaterThan(30);
  });

  it("Video: Aufnahme des Feld-Canvas liefert ein Video", async () => {
    const el = start({ autoplay: true });
    await waitFor(() => runtime !== null && (q(el, "play") as HTMLButtonElement | null)?.disabled === false);
    expect(videoMimeType()).not.toBeNull();
    const cv = el.querySelector(".ed-field canvas") as HTMLCanvasElement;
    const blob = await recordCanvas(cv, 1);
    expect(blob.type).toMatch(/^video\//);
    expect(blob.size).toBeGreaterThan(1000);
    // WebM/Matroska: EBML-Kennung 1A 45 DF A3
    const head = new Uint8Array(await blob.slice(0, 4).arrayBuffer());
    expect(Array.from(head)).toEqual([0x1a, 0x45, 0xdf, 0xa3]);
  }, 60_000);
});

// Rundreise-Kontrolle des Imports (verhindert, dass das Beispiel unbemerkt aus dem Test fällt)
it("Beispielszene serialisiert", () => {
  expect(serializeScene(parseScene(sun)).length).toBeGreaterThan(100);
});
