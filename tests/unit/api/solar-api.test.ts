// Task_40: Heliostat und Photovoltaik über Kommandos und API (kopflos, CPU-Rechenkern). Orakel: Feld im
// Dokument und Undo; Photovoltaik-Platte (α = 1, η = 0,2, Sonne senkrecht) meldet elektrisch η·w·G (W/m).
import { describe, expect, it } from "vitest";
import { HeatApi } from "../../../src/api/api";
import { HeadlessHost } from "../../../src/api/headless-host";
import { applyCommand } from "../../../src/core/scene/commands";
import type { Material, SceneDocument } from "../../../src/core/scene/types";
import { MAT, scene, shape } from "../sim/raster/helpers";

const black: Material = { name: "Schwarz", k: 1, rho: 1000, cp: 1000, phase: "solid", solarAbsorptance: 1 };

function doc(): SceneDocument {
  const plate = shape({ kind: "rect", width: 0.4, height: 0.02 }, { x: 0.5, y: 0.3 }, { material: "black" });
  return {
    ...scene({ domain: { width: 1, height: 1 }, grid: { nx: 32, ny: 32 }, shapes: [{ ...plate, id: "pv" }] }),
    materials: { ...(MAT as Record<string, Material>), black },
    sun: { kind: "angle", angle: Math.PI / 2, irradiance: 1000 },
  } as SceneDocument;
}

async function setup(d = doc()) {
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

describe("Kommando updateShape (Task_40)", () => {
  it("setzt und entfernt heliostat und photovoltaic; Umkehrung stellt her", () => {
    const d = doc();
    const r = applyCommand(d, {
      type: "updateShape",
      id: "pv",
      changes: { heliostat: { x: 0.1, y: 0.9 }, photovoltaic: { efficiency: 0.18 } },
    });
    expect(r.doc.shapes[0]?.heliostat).toEqual({ x: 0.1, y: 0.9 });
    expect(r.doc.shapes[0]?.photovoltaic).toEqual({ efficiency: 0.18 });
    const back = applyCommand(r.doc, r.inverse);
    expect(back.doc.shapes[0]?.heliostat).toBeUndefined();
    expect(back.doc.shapes[0]?.photovoltaic).toBeUndefined();
    const off = applyCommand(r.doc, { type: "updateShape", id: "pv", changes: { heliostat: null } });
    expect(off.doc.shapes[0]?.heliostat).toBeUndefined();
    expect(off.doc.shapes[0]?.photovoltaic).toEqual({ efficiency: 0.18 });
  });
});

describe("shape.setSolar", () => {
  it("setzt Ziel und Wirkungsgrad (Einheiten als Text), null entfernt, Undo", async () => {
    const { call, host } = await setup();
    await call("shape.setSolar", { id: "pv", heliostat: { x: "100 mm", y: 0.9 }, photovoltaic: 0.2 });
    expect(host.doc().shapes[0]?.heliostat).toEqual({ x: 0.1, y: 0.9 });
    expect(host.doc().shapes[0]?.photovoltaic).toEqual({ efficiency: 0.2 });
    await call("shape.setSolar", { id: "pv", heliostat: null });
    expect(host.doc().shapes[0]?.heliostat).toBeUndefined();
    await call("edit.undo");
    expect(host.doc().shapes[0]?.heliostat).toEqual({ x: 0.1, y: 0.9 });
  });

  it("lehnt Wirkungsgrad außerhalb 0…1 ab", async () => {
    const { api } = await setup();
    const r = await api.call("shape.setSolar", { id: "pv", photovoltaic: 1.5 });
    expect(r.ok).toBe(false);
  });

  it("sim.status meldet die elektrische Leistung der Photovoltaik η·w·G", async () => {
    const { call } = await setup();
    await call("shape.setSolar", { id: "pv", photovoltaic: 0.2 });
    await call("sim.runFor", { duration: 1 });
    const s = (await call("sim.status")) as { sun: { electric?: number; ready: boolean } | null };
    expect(s.sun?.ready).toBe(true);
    expect(s.sun?.electric).toBeCloseTo(0.2 * 0.4 * 1000, 6);
  });

  it("Ändern von Photovoltaik rechnet die Sonnenablage neu (ohne neuen Sonnenstand)", async () => {
    const { call } = await setup();
    await call("shape.setSolar", { id: "pv", photovoltaic: 0.2 });
    await call("sim.runFor", { duration: 0.5 });
    await call("shape.setSolar", { id: "pv", photovoltaic: 0.1 });
    await call("sim.runFor", { duration: 0.5 });
    let s = (await call("sim.status")) as { sun: { electric?: number } | null };
    expect(s.sun?.electric).toBeCloseTo(0.1 * 0.4 * 1000, 6);
    await call("shape.setSolar", { id: "pv", photovoltaic: null });
    await call("sim.runFor", { duration: 0.5 });
    s = (await call("sim.status")) as { sun: { electric?: number } | null };
    expect(s.sun?.electric).toBeUndefined();
  });
});
