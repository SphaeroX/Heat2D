// Task_83: view.set/view.get mit festen Farbskalen je Größe in der Szene. Orakel: `range` wirkt auf die angezeigte
// Größe (nach einem Feldwechsel im selben Aufruf), `scales` setzt mehrere Größen in einem Verlaufsschritt, Werte
// SI (Temperatur und Geschwindigkeit auch als Text mit Einheit), ungültige Angaben → invalid_params.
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
  range: "auto" | { min: number; max: number };
  scales: Record<string, { min: number; max: number }>;
};

describe("view.set / view.get: feste Skalen je Größe (Szene)", () => {
  it("ohne feste Skalen: range auto, scales leer", async () => {
    const { call } = await setup();
    const v = (await call("view.get")) as View;
    expect(v.range).toBe("auto");
    expect(v.scales).toEqual({});
  });

  it("range wirkt auf die angezeigte Größe und landet in der Szene; Undo nimmt es zurück", async () => {
    const { call, host } = await setup();
    await call("view.set", { range: { min: "20 °C", max: 350 } });
    expect(host.doc().colorScales).toEqual({ temperature: { min: 293.15, max: 350 } });
    const v = (await call("view.set", { field: "speed", range: { min: 0, max: "30 cm/s" } })) as View;
    expect(v.field).toBe("speed");
    expect(v.range).toEqual({ min: 0, max: 0.3 });
    expect(v.scales).toEqual({ temperature: { min: 293.15, max: 350 }, speed: { min: 0, max: 0.3 } });
    expect(host.doc().colorScales?.speed).toEqual({ min: 0, max: 0.3 });
    // Feldwechsel zeigt die eigene Skala der Größe
    expect(((await call("view.set", { field: "vorticity" })) as View).range).toBe("auto");
    expect(((await call("view.set", { field: "material" })) as View).range).toEqual({
      min: 293.15,
      max: 350,
    });
    await call("edit.undo");
    expect(host.doc().colorScales).toEqual({ temperature: { min: 293.15, max: 350 } });
    await call("edit.undo");
    expect(host.doc().colorScales).toBeUndefined();
  });

  it("scales: mehrere Größen in einem Schritt, auto entfernt", async () => {
    const { call, host } = await setup();
    await call("view.set", {
      scales: { temperature: { min: 280, max: 300 }, energy: { min: -1e5, max: 2e5 } },
    });
    const v = (await call("view.set", {
      scales: { temperature: "auto", vorticity: { min: -2, max: 1 }, mixingRatio: { min: 0.004, max: 0.01 } },
    })) as View;
    expect(v.scales).toEqual({
      energy: { min: -1e5, max: 2e5 },
      vorticity: { min: -2, max: 1 },
      mixingRatio: { min: 0.004, max: 0.01 },
    });
    expect(v.range).toBe("auto");
    await call("edit.undo");
    expect(host.doc().colorScales).toEqual({
      temperature: { min: 280, max: 300 },
      energy: { min: -1e5, max: 2e5 },
    });
    // alles automatisch → Feld entfällt
    await call("view.set", { scales: { temperature: "auto", energy: "auto" } });
    expect(host.doc().colorScales).toBeUndefined();
  });

  it("Schema: unbekannte Größe, leere Spanne, falsche Form werden abgelehnt", async () => {
    const { api, host } = await setup();
    for (const p of [
      { scales: [] },
      { scales: { pressure: { min: 0, max: 1 } } },
      { scales: { speed: { min: 1, max: 0 } } },
      { scales: { speed: "fix" } },
      { scales: { vorticity: { min: "a", max: 1 } } },
      { field: "speed", range: { min: 2, max: 1 } },
    ]) {
      const r = await api.call("view.set", p);
      expect(r.ok, JSON.stringify(p)).toBe(false);
      if (!r.ok) expect(r.error.code).toBe("invalid_params");
    }
    expect(host.doc().colorScales).toBeUndefined();
  });
});
