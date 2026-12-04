// Task_37: Anteile des Wärmestromsensors über die Kommando-API (kopflos, CPU-Rechenkern mit Flächenstrahlung)
// und im Sensorverlauf/CSV. Orakel der Werte: tests/unit/sim/sensors/flux-parts.test.ts; hier Durchreichung.
import { describe, expect, it } from "vitest";
import { HeatApi } from "../../../src/api/api";
import { HeadlessHost } from "../../../src/api/headless-host";
import type { SceneDocument } from "../../../src/core/scene/types";
import { MAT, scene, shape } from "../sim/raster/helpers";

function doc(): SceneDocument {
  return {
    ...scene({
      grid: { nx: 32, ny: 32 },
      shapes: [
        shape({ kind: "rect", width: 0.1, height: 0.2 }, { x: 0.25, y: 0.5 }, { initialTemperature: 500 }),
        shape({ kind: "rect", width: 0.1, height: 0.2 }, { x: 0.75, y: 0.5 }, { material: "steel" }),
      ],
    }),
    materials: {
      ...MAT,
      copper: { ...MAT.copper, emissivity: 0.9 },
      steel: { ...MAT.steel, emissivity: 0.6 },
    },
    radiation: {
      boundary: {
        west: { type: "environment", temperature: 293.15 },
        east: { type: "environment", temperature: 293.15 },
        south: { type: "reflective" },
        north: { type: "reflective" },
      },
    },
    sensors: [
      { id: "Q1", name: "Mitte", kind: "heatFlux", x: 0.5, y: 0.5, length: 1, angle: 0 },
      { id: "T1", name: "Block", kind: "thermometer", x: 0.25, y: 0.5 },
    ],
  } as SceneDocument;
}

describe("sensors.read mit Anteilen", () => {
  it("Wärmestromsensor: value = Leitung + Enthalpie + Strahlung, Strahlung > 0; Thermometer ohne parts", async () => {
    const host = new HeadlessHost(doc());
    const api = new HeatApi(host);
    host.attach(api);
    await host.ready();
    await api.call("sim.runFor", { duration: 2 });
    const r = await api.call("sensors.read");
    if (!r.ok) throw new Error(r.error.message);
    const [q, t] = r.value as {
      id: string;
      value: number;
      parts?: { conduction: number; advection: number; radiation: number } | null;
    }[];
    expect(q?.parts?.radiation).toBeGreaterThan(0);
    expect(q?.parts?.advection).toBe(0);
    const p = q?.parts as { conduction: number; advection: number; radiation: number };
    expect(q?.value).toBeCloseTo(p.conduction + p.advection + p.radiation, 9);
    expect(t).not.toHaveProperty("parts");
    // Verlauf: Zusatzspalten, CSV mit Strahlungsspalte
    const lg = await api.call("sensors.log", { format: "json" });
    if (!lg.ok) throw new Error("kein Verlauf");
    const series = (lg.value as { series: Record<string, (number | null)[]> }).series;
    expect(Object.keys(series)).toEqual(["Q1", "T1", "Q1.conduction", "Q1.advection", "Q1.radiation"]);
    const csv = await api.call("sensors.log", { format: "csv" });
    if (!csv.ok) throw new Error("kein CSV");
    const head = (csv.value as string).split("\n")[0] as string;
    expect(head).toContain("Q1.radiation");
    expect(head).toContain("Q1.conduction");
  });

  it("CSV ohne Strömung und Strahlung bleibt wie bisher (keine Anteilsspalten)", async () => {
    const d = doc();
    const { radiation: _r, ...plain } = d;
    const host = new HeadlessHost(plain as SceneDocument);
    const api = new HeatApi(host);
    host.attach(api);
    await host.ready();
    await api.call("sim.runFor", { duration: 2 });
    const csv = await api.call("sensors.log", { format: "csv" });
    if (!csv.ok) throw new Error("kein CSV");
    const head = (csv.value as string).split("\n")[0] as string;
    expect(head).not.toContain(".conduction");
    expect(head.split(",")).toHaveLength(3);
  });
});
