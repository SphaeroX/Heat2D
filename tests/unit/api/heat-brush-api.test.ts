// Task_35: Wärmetropfer, Thermistor und Zeitprofil über die Kommando-API. Orakel: Einheiten wie im Inspector,
// Rolle mit den neuen Feldern geprüft (Szenenformat), strukturierte Fehler.
import { describe, expect, it } from "vitest";
import { HeatApi } from "../../../src/api/api";
import { FakeHost } from "./fake-host";

const setup = () => {
  const host = new FakeHost();
  return { host, api: new HeatApi(host) };
};

describe("sim.heatBrush", () => {
  it("setzt den Tropfer in SI, negatives P kühlt, ohne x/y wieder aus", async () => {
    const { api, host } = setup();
    expect(
      await api.call("sim.heatBrush", { x: "30 mm", y: "20 mm", radius: "5 mm", power: -40 }),
    ).toMatchObject({
      ok: true,
    });
    expect(host.brush).toEqual({ x: 0.03, y: 0.02, radius: 0.005, power: -40 });
    await api.call("sim.heatBrush", { x: 0.05, y: 0.02, power: 10 });
    // ohne Radius: 5 % der kürzeren Gebietsseite
    const d = host.doc().domain;
    expect(host.brush?.radius).toBeCloseTo(0.05 * Math.min(d.width, d.height), 12);
    await api.call("sim.heatBrush", {});
    expect(host.brush).toBeNull();
  });
  it("Fehler bei halber Position oder Radius ≤ 0", async () => {
    const { api } = setup();
    expect(await api.call("sim.heatBrush", { x: 0.01, power: 5 })).toMatchObject({ ok: false });
    expect(await api.call("sim.heatBrush", { x: 0.01, y: 0.01, radius: 0, power: 5 })).toMatchObject({
      ok: false,
    });
  });
});

describe("Thermistor und Zeitprofil über shape.update", () => {
  it("übernimmt gültige Rollen, lehnt ungültige mit Pfad ab", async () => {
    const { api, host } = setup();
    const role = {
      kind: "heater",
      power: 20,
      thermistor: { alpha: -0.01, reference: 320 },
      schedule: {
        points: [
          [0, 1],
          [60, 0],
        ],
        periodic: true,
      },
    };
    expect(await api.call("shape.update", { id: "rect-1", role })).toMatchObject({ ok: true });
    expect(host.doc().shapes.find((s) => s.id === "rect-1")?.role).toEqual(role);
    const bad = await api.call("shape.update", {
      id: "rect-1",
      role: {
        kind: "heater",
        power: 20,
        schedule: {
          points: [
            [5, 1],
            [1, 0],
          ],
        },
      },
    });
    expect(bad).toMatchObject({ ok: false });
    expect(JSON.stringify(bad)).toMatch(/schedule/);
  });
});
