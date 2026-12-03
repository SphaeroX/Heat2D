// Dynamische Zellquellen (Task_17): Sonnenstand aus der simulierten Zeit, Strahlungsmodell auch nur für die
// Sonne, Reglerbank (Zustand bleibt bei unveränderter Konfiguration), Zusammensetzen der Quellen (Strahlung +
// Sonne + Regelkorrektur (u − 1)·q·V).
import { describe, expect, it } from "vitest";
import type { SceneDocument } from "../../../src/core/scene/types";
import {
  combineSources,
  needsRadiationModel,
  radiationModelDoc,
  sunNow,
  ThermostatBank,
} from "../../../src/sim/dynamics";
import { solarPosition } from "../../../src/sim/sun/position";
import { scene, shape } from "./raster/helpers";

const deg = Math.PI / 180;

function withThermostat(mode: "onOff" | "pi" = "onOff"): SceneDocument {
  const th =
    mode === "onOff"
      ? { sensor: "T1", mode, setpoint: 293.15, hysteresis: 1 }
      : { sensor: "T1", mode, setpoint: 293.15, kp: 0.5, ti: 600 };
  return {
    ...scene({
      shapes: [
        shape({ kind: "rect", width: 0.1, height: 0.1 }, {}, { role: { kind: "heater", power: 10 } }),
        shape(
          { kind: "rect", width: 0.1, height: 0.1 },
          { x: 0.2 },
          { role: { kind: "heater", power: 50, thermostat: th } as never },
        ),
      ],
    }),
    sensors: [{ id: "T1", name: "T1", kind: "thermometer", x: 0.8, y: 0.8 }],
  };
}

describe("Sonne aus der Szene", () => {
  it("Winkelangabe direkt; Ortsangabe mit Tagesgang folgt der simulierten Zeit; Nacht → 0", () => {
    const d = scene({ shapes: [] });
    expect(sunNow({ ...d, sun: { kind: "angle", angle: 1, irradiance: 700 } }, 1e5)).toEqual({
      beta: 1,
      irradiance: 700,
    });
    const loc: SceneDocument = {
      ...d,
      sun: {
        kind: "location",
        start: "2026-06-21T10:00:00Z",
        latitude: 52.52 * deg,
        longitude: 13.405 * deg,
        planeAzimuth: 180 * deg,
        dni: 800,
        dayCourse: true,
      },
    };
    const s0 = sunNow(loc, 0);
    const p0 = solarPosition(Date.parse("2026-06-21T10:00:00Z"), 52.52 * deg, 13.405 * deg);
    expect(s0?.irradiance).toBeGreaterThan(0);
    const sx = Math.cos(p0.elevation) * Math.cos(p0.azimuth - Math.PI);
    expect(s0?.beta).toBeCloseTo(Math.atan2(Math.sin(p0.elevation), sx), 12);
    // 12 h später (22:00 UTC): Nacht
    expect(sunNow(loc, 12 * 3600)?.irradiance).toBe(0);
    // ohne Tagesgang bleibt die Sonne stehen
    expect(sunNow({ ...loc, sun: { ...loc.sun, dayCourse: false } as never }, 12 * 3600)).toEqual(s0);
    expect(sunNow(d, 0)).toBeNull();
  });

  it("Strahlungsmodell wird auch nur für die Sonne gebaut (Ränder: Umgebung)", () => {
    const d = scene({ shapes: [] });
    expect(needsRadiationModel(d)).toBe(false);
    const s = { ...d, sun: { kind: "angle" as const, angle: 1, irradiance: 700 } };
    expect(needsRadiationModel(s)).toBe(true);
    expect(radiationModelDoc(s).radiation?.boundary.west).toEqual({ type: "environment" });
  });
});

describe("Reglerbank", () => {
  it("ungeregelte Quellen u = 1; Zweipunkt nach Sensorwert; Zustand bleibt bei gleicher Konfiguration", () => {
    const doc = withThermostat("pi");
    const bank = new ThermostatBank();
    bank.sync(doc);
    expect(bank.active).toBe(true);
    let u = bank.update((id) => (id === "T1" ? 283.15 : undefined), 10);
    expect(u[0]).toBe(1);
    expect(u[1]).toBe(1); // e = 10 K, K_p = 0,5 → gesättigt
    for (let k = 0; k < 50; k++) u = bank.update(() => 293.0, 10);
    const before = bank.outputs[1] as number;
    bank.sync({ ...doc, name: "anders" }); // gleiche Thermostate: Zustand bleibt
    expect(bank.outputs[1]).toBe(before);
    bank.sync({ ...doc, shapes: doc.shapes.slice(0, 1) });
    expect(bank.active).toBe(false);
    expect(bank.outputs).toHaveLength(1);
  });

  it("fehlender Sensorwert: Stellgröße bleibt", () => {
    const bank = new ThermostatBank();
    bank.sync(withThermostat());
    const u0 = bank.update(() => 280, 1)[1];
    expect(bank.update(() => undefined, 1)[1]).toBe(u0);
  });
});

describe("Zusammensetzen der Zellquellen", () => {
  it("B = B_Strahlung + G·S + (u − 1)·q·V; A aus der Strahlung", () => {
    const n = 4;
    const out = combineSources(n, {
      radiation: {
        A: Float64Array.of(1, 0, 0, 0),
        Tlin: Float64Array.of(300, 301, 302, 303),
        B: Float64Array.of(-2, 0, 0, 0),
      },
      sun: { S: Float64Array.of(0, 0.5, 0, 0), irradiance: 800 },
      heaters: {
        cells: Int32Array.of(-1, -1, 0, 1),
        qV: Float64Array.of(0, 0, 10, 20),
        u: Float64Array.of(0.25, 1),
      },
      T: Float64Array.of(300, 301, 302, 303),
    });
    expect(Array.from(out.A)).toEqual([1, 0, 0, 0]);
    expect(Array.from(out.B)).toEqual([-2, 400, -7.5, 0]);
    expect(Array.from(out.Tb)).toEqual([300, 301, 302, 303]);
  });
});
