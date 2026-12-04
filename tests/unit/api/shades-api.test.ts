// Task_41: Verschatter über die Kommando-API (kopflos). Orakel: Vorlagen und Einheiten, Ändern mit Undo,
// Geschwindigkeit entfernen (null), Löschen, Fehler bei unbekannter ID und τ außerhalb 0…1.
import { describe, expect, it } from "vitest";
import { HeatApi } from "../../../src/api/api";
import { HeadlessHost } from "../../../src/api/headless-host";
import type { SceneDocument } from "../../../src/core/scene/types";
import { MAT, scene } from "../sim/raster/helpers";

async function setup() {
  const d = {
    ...scene({ domain: { width: 1, height: 0.5 }, grid: { nx: 16, ny: 8 }, shapes: [] }),
    materials: { ...MAT },
  } as SceneDocument;
  const host = new HeadlessHost(d);
  const api = new HeatApi(host);
  host.attach(api);
  await host.ready();
  const call = async (name: string, p?: unknown) => {
    const r = await api.call(name, p);
    if (!r.ok) throw new Error(`${name}: ${r.error.message}`);
    return r.value as never;
  };
  return { host, api, call };
}

describe("shade.*", () => {
  it("shade.add: Vorlage Wolke mit eigenen Werten in Einheiten", async () => {
    const { call, host } = await setup();
    const { id } = (await call("shade.add", { kind: "cloud", x: "300 mm", vx: "2 m/s" })) as { id: string };
    expect(id).toBe("V1");
    const s = host.doc().sunShades?.[0];
    expect(s?.kind).toBe("cloud");
    expect(s?.x).toBeCloseTo(0.3, 12);
    expect(s?.velocity).toEqual({ x: 2, y: 0 });
    const t = (await call("shade.add", { kind: "tree", transmittance: 0.1 })) as { id: string };
    expect(t.id).toBe("V2");
    expect(host.doc().sunShades?.[1]?.transmittance).toBe(0.1);
    expect(host.doc().sunShades?.[1]?.velocity).toBeUndefined();
  });

  it("shade.update mit Undo, velocity null entfernt; shade.remove", async () => {
    const { call, host, api } = await setup();
    await call("shade.add", { kind: "cloud" });
    await call("shade.update", { id: "V1", transmittance: 0.6, width: "0.5 m", velocity: null });
    expect(host.doc().sunShades?.[0]?.transmittance).toBe(0.6);
    expect(host.doc().sunShades?.[0]?.width).toBe(0.5);
    expect(host.doc().sunShades?.[0]?.velocity).toBeUndefined();
    await call("edit.undo");
    expect(host.doc().sunShades?.[0]?.transmittance).toBe(0.3);
    await call("shade.remove", { id: "V1" });
    expect(host.doc().sunShades ?? []).toEqual([]);
    expect((await api.call("shade.remove", { id: "V9" })).ok).toBe(false);
    expect((await api.call("shade.add", { kind: "cloud", transmittance: 2 })).ok).toBe(false);
  });
});
