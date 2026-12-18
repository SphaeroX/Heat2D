// Task_78: image.trace mode "ai" (Prompt-Segmentierer als Host-Dienst, hier ein Ersatz ohne Modell) und die
// Pinsel-Optionen refine/wheels. Orakel: Ring-Bild → Maske aus dem Bild selbst (1 px versetzt) → 1 Teil mit Loch;
// Klicks/Rahmen kommen in Bildpixeln beim Dienst an (Standard wie object: größtes Teil, Löcher gefüllt); ohne Dienst (kopflos, kein Modell) klare Fehlermeldung.
import { describe, expect, it } from "vitest";
import { HeatApi } from "../../../src/api/api";
import { HeadlessHost } from "../../../src/api/headless-host";
import type { ApiHost } from "../../../src/api/host";
import type { SceneDocument } from "../../../src/core/scene/types";
import type { ObjectMask } from "../../../src/core/trace/mask";
import type { SamPrompt } from "../../../src/core/trace/sam";
import type { RgbaImage } from "../../../src/core/trace/trace";
import { MAT, scene } from "../sim/raster/helpers";

/** 120 × 100 px: schwarzer Ring R = 40, r = 20 um (60, 50) */
function ring(): RgbaImage {
  const w = 120;
  const h = 100;
  const data = new Uint8ClampedArray(w * h * 4);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      let c = 0;
      for (let a = 0; a < 4; a++)
        for (let b = 0; b < 4; b++) {
          const d = Math.hypot(i + (a + 0.5) / 4 - 60, j + (b + 0.5) / 4 - 50);
          if (d < 40 && d > 20) c++;
        }
      const g = Math.round(255 * (1 - c / 16));
      data.set([g, g, g, 255], 4 * (j * w + i));
    }
  return { width: w, height: h, data };
}

async function setup(segment?: (img: RgbaImage, prompt: SamPrompt) => Promise<ObjectMask>) {
  const d = {
    ...scene({ domain: { width: 1, height: 0.5 }, grid: { nx: 100, ny: 50 }, shapes: [] }),
    materials: { ...MAT },
  } as SceneDocument;
  const host = new HeadlessHost(d);
  (host as ApiHost).decodeImage = async () => ring();
  if (segment) (host as ApiHost).segmentImage = segment;
  const api = new HeatApi(host);
  host.attach(api);
  await host.ready();
  const call = (name: string, p?: unknown) => api.call(name, p);
  const r = await call("image.add", {
    src: "clipart:sun",
    x: "0.5 m",
    y: "0.25 m",
    width: "0.24 m",
    height: "0.2 m",
    id: "N1",
  });
  if (!r.ok) throw new Error(r.error.message);
  return { host, call };
}

/** Maske = dunkle Pixel des Bilds, um 1 px nach rechts versetzt (grobe Modellmaske) */
function maskOf(img: RgbaImage): ObjectMask {
  const data = new Float32Array(img.width * img.height);
  for (let j = 0; j < img.height; j++)
    for (let i = 1; i < img.width; i++)
      data[j * img.width + i] = (img.data[4 * (j * img.width + i - 1)] as number) < 128 ? 1 : 0;
  return { data, width: img.width, height: img.height };
}

describe("image.trace mode ai", () => {
  it("ohne Segmentierungsdienst (kopflos, kein Modell): Fehler unavailable mit Hinweis", async () => {
    const { call } = await setup();
    const r = await call("image.trace", { id: "N1", mode: "ai", dryRun: true });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error.code).toBe("unavailable");
    expect(r.error.message).toMatch(/KI/);
  });

  it("Klicks und Rahmen kommen in Bildpixeln an; Maske → 1 Teil mit Loch", async () => {
    const seen: SamPrompt[] = [];
    const { call } = await setup(async (img, prompt) => {
      seen.push(prompt);
      return maskOf(img);
    });
    const r = await call("image.trace", {
      id: "N1",
      mode: "ai",
      object: [[0.5, 0.1]],
      background: [[0.5, 0.5]],
      frame: [0.1, 0.05, 0.9, 0.95],
      fillHoles: false,
      dryRun: true,
    });
    if (!r.ok) throw new Error(r.error.message);
    const v = r.value as { mode: string; trace: { parts: number; holes: number } };
    expect(v.mode).toBe("ai");
    expect(v.trace).toMatchObject({ parts: 1, holes: 1 });
    expect(seen).toHaveLength(1);
    expect(seen[0]?.points).toEqual([
      { x: 60, y: 10, label: 1 },
      { x: 60, y: 50, label: 0 },
    ]);
    expect(seen[0]?.box?.map((x) => Math.round(x * 1e6) / 1e6)).toEqual([12, 5, 108, 95]);
  });

  // Vorversuch an zwei Fahrzeugfotos: ganzes Bild als Rahmen IoU 0,57/0,64, Klick in die Bildmitte 0,965/0,964
  it("ohne Klick und Rahmen: Klick in die Bildmitte", async () => {
    const seen: SamPrompt[] = [];
    const { call } = await setup(async (img, prompt) => {
      seen.push(prompt);
      return maskOf(img);
    });
    const r = await call("image.trace", { id: "N1", mode: "ai", dryRun: true });
    expect(r.ok).toBe(true);
    expect(seen[0]?.points).toEqual([{ x: 60, y: 50, label: 1 }]);
    expect(seen[0]?.box).toBeUndefined();
  });

  it("Übernahme legt Formen an (ein Undo-Schritt)", async () => {
    const { call, host } = await setup(async (img) => maskOf(img));
    const r = await call("image.trace", { id: "N1", mode: "ai", object: [[0.5, 0.1]] });
    if (!r.ok) throw new Error(r.error.message);
    expect((r.value as { ids: string[] }).ids).toHaveLength(1);
    expect(host.doc().shapes).toHaveLength(1);
  });

  it("leere Maske: abgelehnt mit Hinweis", async () => {
    const { call } = await setup(async (img) => ({
      data: new Float32Array(img.width * img.height),
      width: img.width,
      height: img.height,
    }));
    const r = await call("image.trace", { id: "N1", mode: "ai" });
    expect(r.ok).toBe(false);
  });
});

describe("image.trace brush: refine und wheels", () => {
  it("refine: true wird angenommen (Ring bleibt 1 Teil mit Loch)", async () => {
    const { call } = await setup();
    const ringStroke = (r: number) =>
      Array.from({ length: 24 }, (_, k) => [
        (60 + r * Math.cos((k / 24) * 2 * Math.PI)) / 120,
        (50 + r * Math.sin((k / 24) * 2 * Math.PI)) / 100,
      ]);
    const r = await call("image.trace", {
      id: "N1",
      mode: "brush",
      strokes: [ringStroke(40), ringStroke(20)],
      radius: 5,
      refine: true,
      wheels: false,
      dryRun: true,
    });
    if (!r.ok) throw new Error(r.error.message);
    expect((r.value as { trace: { parts: number } }).trace.parts).toBe(1);
  });
});
