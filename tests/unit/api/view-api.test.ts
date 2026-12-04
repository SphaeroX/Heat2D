// Task_42: Ansicht per API (view.get/view.set, wie die Ansichtsbefehle der Energy2D-Skripte) und
// scene.transformAll. Orakel: Schema (Aufzählungen, Bereich min < max, bekannte Overlays), Rundreise
// set → get, Einheiten als Text; Verschieben/Skalieren mit einem Undo.
import { describe, expect, it } from "vitest";
import { HeatApi } from "../../../src/api/api";
import { HeadlessHost } from "../../../src/api/headless-host";
import type { SceneDocument } from "../../../src/core/scene/types";
import { MAT, scene, shape } from "../sim/raster/helpers";

async function setup() {
  const d = {
    ...scene({
      domain: { width: 1, height: 1 },
      grid: { nx: 16, ny: 16 },
      shapes: [{ ...shape({ kind: "rect", width: 0.2, height: 0.2 }, { x: 0.3, y: 0.3 }), id: "A" }],
    }),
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

type View = {
  field: string;
  colormap: string;
  range: "auto" | { min: number; max: number };
  isotherms: boolean;
  isoStep: "auto" | number;
  arrows: boolean;
  overlays: Record<string, boolean>;
  unit: string;
};

describe("view.get / view.set", () => {
  it("Standardansicht", async () => {
    const { call } = await setup();
    const v = (await call("view.get")) as View;
    expect(v.field).toBe("temperature");
    expect(v.colormap).toBe("inferno");
    expect(v.range).toBe("auto");
    expect(v.overlays.materials).toBe(true);
    expect(v.overlays.grid).toBe(false);
  });

  it("setzt Feld, Farbskala, festen Bereich (Einheiten als Text), Overlays; get liefert dasselbe", async () => {
    const { call, host } = await setup();
    const v = (await call("view.set", {
      colormap: "graustufen",
      range: { min: "20 °C", max: 350 },
      isotherms: false,
      isoStep: 2,
      overlays: { grid: true, rulers: true },
      unit: "°F",
    })) as View;
    expect(v.colormap).toBe("graustufen");
    expect(v.range).toEqual({ min: 293.15, max: 350 });
    expect(v.isotherms).toBe(false);
    expect(v.isoStep).toBe(2);
    expect(v.overlays.grid).toBe(true);
    expect(v.overlays.rulers).toBe(true);
    expect(v.unit).toBe("°F");
    expect((await call("view.get")) as View).toEqual(v);
    expect(host.csvUnits().temperature).toBe("°F");
    const auto = (await call("view.set", { range: "auto", field: "material" })) as View;
    expect(auto.range).toBe("auto");
    expect(auto.field).toBe("material");
  });

  it("Schema: unbekannte Werte und leerer Bereich werden abgelehnt", async () => {
    const { api } = await setup();
    for (const p of [
      { colormap: "jet" },
      { field: "pressure" },
      { range: { min: 300, max: 290 } },
      { range: "fix" },
      { overlays: { sparkles: true } },
      { overlays: { grid: "ja" } },
      { isoStep: 3 },
      { unit: "°R" },
    ]) {
      const r = await api.call("view.set", p);
      expect(r.ok, JSON.stringify(p)).toBe(false);
      if (!r.ok) expect(r.error.code).toBe("invalid_params");
    }
  });
});

describe("scene.transformAll", () => {
  it("verschiebt und skaliert mit einem Undo", async () => {
    const { call, host } = await setup();
    await call("scene.transformAll", { scale: 2, dx: "10 mm", origin: { x: 0, y: 0 } });
    const t = host.doc().shapes[0]?.transform;
    expect(t?.x).toBeCloseTo(0.61, 12);
    expect(t?.y).toBeCloseTo(0.6, 12);
    expect(host.doc().shapes[0]?.geometry).toEqual({ kind: "rect", width: 0.4, height: 0.4 });
    await call("edit.undo");
    expect(host.doc().shapes[0]?.transform).toEqual({ x: 0.3, y: 0.3, rotation: 0 });
  });

  it("lehnt scale ≤ 0 ab", async () => {
    const { api } = await setup();
    const r = await api.call("scene.transformAll", { scale: 0 });
    expect(r.ok).toBe(false);
  });
});
