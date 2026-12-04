// Task_45: image.trace über die Kommando-API (kopflos; das Dekodieren liefert der Host, hier ein synthetisches
// Bild). Orakel: Ring → 1 Teil mit 1 Loch an der Stelle des Bild-Feldobjekts, dryRun ändert nichts, ein Undo
// entfernt alle neuen Formen, Fehler bei falscher ID, Parameterbereich und fehlendem Dekodierer.
import { describe, expect, it } from "vitest";
import { HeatApi } from "../../../src/api/api";
import { HeadlessHost } from "../../../src/api/headless-host";
import type { ApiHost } from "../../../src/api/host";
import { pathWorldBounds } from "../../../src/core/scene/path";
import type { SceneDocument } from "../../../src/core/scene/types";
import type { RgbaImage } from "../../../src/core/trace/trace";
import { MAT, scene } from "../sim/raster/helpers";

/** 100 × 100 px: schwarzer Ring R = 40, r = 20 um (50, 50), exakte Abdeckung per Überabtastung */
function ring(): RgbaImage {
  const n = 100;
  const data = new Uint8ClampedArray(n * n * 4);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      let c = 0;
      for (let a = 0; a < 8; a++)
        for (let b = 0; b < 8; b++) {
          const d = Math.hypot(i + (a + 0.5) / 8 - 50, j + (b + 0.5) / 8 - 50);
          if (d < 40 && d > 20) c++;
        }
      const g = Math.round(255 * (1 - c / 64));
      const p = 4 * (j * n + i);
      data[p] = data[p + 1] = data[p + 2] = g;
      data[p + 3] = 255;
    }
  return { width: n, height: n, data };
}

async function setup(decode = true) {
  const d = {
    ...scene({ domain: { width: 1, height: 0.5 }, grid: { nx: 100, ny: 50 }, shapes: [] }),
    materials: { ...MAT },
  } as SceneDocument;
  const host = new HeadlessHost(d);
  if (decode) (host as ApiHost).decodeImage = async () => ring();
  const api = new HeatApi(host);
  host.attach(api);
  await host.ready();
  const call = async (name: string, p?: unknown) => {
    const r = await api.call(name, p);
    if (!r.ok) throw new Error(`${name}: ${r.error.message}`);
    return r.value as never;
  };
  await call("image.add", {
    src: "clipart:sun",
    x: "0.5 m",
    y: "0.25 m",
    width: "0.2 m",
    height: "0.2 m",
    id: "N1",
  });
  return { host, api, call };
}

describe("image.trace", () => {
  it("dryRun: Teile/Löcher/Knoten und Schwelle, nichts geändert", async () => {
    const { call, host } = await setup();
    const before = host.doc();
    const r = (await call("image.trace", { id: "N1", dryRun: true })) as {
      threshold: number;
      trace: { parts: number; holes: number; nodes: number };
    };
    expect(host.doc()).toBe(before);
    expect(r.trace).toMatchObject({ parts: 1, holes: 1 });
    expect(r.trace.nodes).toBeGreaterThan(1);
    expect(r.threshold).toBeGreaterThan(0.1);
    expect(r.threshold).toBeLessThan(0.9);
  });

  it("Übernahme an der Stelle des Bilds mit Material, ein Undo entfernt alles", async () => {
    const { call, host } = await setup();
    const r = (await call("image.trace", { id: "N1", material: "copper", threshold: 0.5, blur: 0 })) as {
      ids: string[];
    };
    expect(r.ids).toHaveLength(1);
    const s = host.doc().shapes[0];
    expect(s?.material).toBe("copper");
    // Ring R = 40 px von 100 px über 0,2 m → Außendurchmesser 0,16 m um (0,5; 0,25)
    const b = pathWorldBounds(s?.geometry as never, s?.transform as never);
    expect((b.x0 + b.x1) / 2).toBeCloseTo(0.5, 3);
    expect((b.y0 + b.y1) / 2).toBeCloseTo(0.25, 3);
    // Toleranz der Anpassung 1 px = 2 mm (Schneider darf den Kreis mit wenigen Kubiken annähern)
    expect(Math.abs(b.x0 - 0.42)).toBeLessThan(0.002 * 1.1);
    expect(Math.abs(b.x1 - 0.58)).toBeLessThan(0.002 * 1.1);
    expect((s?.geometry as unknown as { contours: unknown[] } | undefined)?.contours).toHaveLength(2);
    await call("edit.undo");
    expect(host.doc().shapes).toHaveLength(0);
  });

  it("Fehler: unbekannte ID, Schwelle außerhalb 0…1, kein Dekodierer", async () => {
    const { api } = await setup();
    expect((await api.call("image.trace", { id: "N9" })).ok).toBe(false);
    expect((await api.call("image.trace", { id: "N1", threshold: 1.5 })).ok).toBe(false);
    const { api: api2 } = await setup(false);
    const r = await api2.call("image.trace", { id: "N1" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe("unavailable");
  });
});
