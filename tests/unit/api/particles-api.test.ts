// Task_38: Partikel über die Kommando-API (kopflos, CPU-Rechenkern). Orakel: Wurfparabel ohne Fluid (fester
// Hintergrund, keine Körper), Quellenzahl floor(rate·t), Undo, Sensor am Partikel misst an dessen Ort.
import { describe, expect, it } from "vitest";
import { HeatApi } from "../../../src/api/api";
import { HeadlessHost } from "../../../src/api/headless-host";
import type { SceneDocument } from "../../../src/core/scene/types";
import { MAT, scene } from "../sim/raster/helpers";

const G = 9.80665;

function doc(): SceneDocument {
  return {
    ...scene({ grid: { nx: 16, ny: 16 }, shapes: [] }),
    background: { material: "copper" },
    materials: { ...MAT },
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

describe("Partikel über die API", () => {
  it("particle.add → sim.runFor → particles.read folgt der Wurfparabel", async () => {
    const { call } = await setup();
    const { id } = (await call("particle.add", { x: 0.1, y: 0.5, vx: "0.5 m/s", vy: 1 })) as { id: string };
    expect(id).toBe("P1");
    await call("sim.runFor", { duration: 0.1 });
    const r = (await call("particles.read")) as {
      time: number;
      particles: { id: string; x: number; y: number; diameter: number; driven: boolean }[];
    };
    const t = r.time;
    expect(t).toBeGreaterThan(0.09);
    const p = r.particles[0];
    // Darstellung als f32: relative Genauigkeit ~1e-7
    expect(p?.x).toBeCloseTo(0.1 + 0.5 * t, 6);
    expect(p?.y).toBeCloseTo(0.5 + t - 0.5 * G * t * t, 6);
    expect(p?.diameter).toBeCloseTo(0.002, 9);
    expect(p?.driven).toBe(false);
  });

  it("feeder.add: Anzahl floor(rate·t); Undo entfernt die Quelle", async () => {
    const { call, host } = await setup();
    await call("feeder.add", { x: 0.5, y: 0.9, rate: 20, width: 0.2 });
    await call("sim.runFor", { duration: 0.5 });
    const r = (await call("particles.read")) as { time: number; particles: { id: string }[] };
    expect(r.particles.length).toBe(Math.floor(20 * r.time + 1e-9));
    expect(r.particles[0]?.id).toBe("F1#1");
    await call("edit.undo");
    expect(host.doc().particleFeeders ?? []).toEqual([]);
  });

  it("sensor.attach: Thermometer am Partikel auf Kreisbahn; particle.setCollisions schaltet Stöße", async () => {
    const { call, host } = await setup();
    await call("particle.add", {
      x: 0.7,
      y: 0.5,
      motion: { kind: "rotation", cx: 0.5, cy: 0.5, omega: 1 },
    });
    await call("sensor.add", { kind: "thermometer", x: 0, y: 0 });
    await call("sensor.attach", { id: "T1", particle: "P1" });
    expect(host.doc().sensors?.[0]).toMatchObject({ particle: "P1" });
    await call("particle.setCollisions", { on: false });
    expect(host.doc().particleCollisions).toBe(false);
    await call("particle.setCollisions", { on: true });
    expect(host.doc()).not.toHaveProperty("particleCollisions");
    await call("sensor.attach", { id: "T1" });
    expect(host.doc().sensors?.[0]).not.toHaveProperty("particle");
    await call("edit.undo");
    expect(host.doc().sensors?.[0]).toMatchObject({ particle: "P1" });
  });

  it("particle.update und particle.delete; ungültige Werte werden abgelehnt", async () => {
    const { call, api, host } = await setup();
    await call("particle.add", { x: 0.5, y: 0.5, motion: { kind: "linear", vx: 1, vy: 0 } });
    await call("particle.update", { id: "P1", motion: null, density: 2500 });
    expect(host.doc().particles?.[0]).not.toHaveProperty("motion");
    expect(host.doc().particles?.[0]?.density).toBe(2500);
    const bad = await api.call("particle.update", { id: "P1", diameter: -1 });
    expect(bad.ok).toBe(false);
    await call("particle.delete", { id: "P1" });
    expect(host.doc().particles).toEqual([]);
  });
});

describe("Wärme und Kopplung über die API (Task_39)", () => {
  it("Temperatur setzen, Kopplung schalten; particles.read liefert T und Energiestand", async () => {
    const air = { name: "Luft", k: 0.0262, rho: 1.184, cp: 1007, phase: "fluid" as const, mu: 1.849e-5 };
    const d = { ...doc(), background: { material: "air" }, materials: { ...MAT, air } } as SceneDocument;
    const { call, host } = await setup(d);
    await call("particle.add", { x: 0.05, y: 0.05, diameter: "3 mm", density: 2500, temperature: 400 });
    await call("particle.setCoupling", { on: true });
    expect(host.doc().particleCoupling).toBe(true);
    await call("sim.runFor", { duration: 0.05 });
    const r = (await call("particles.read")) as {
      particles: { temperature?: number }[];
      energy?: { internal: number; heat: number };
    };
    const T = r.particles[0]?.temperature as number;
    expect(T).toBeLessThan(400);
    expect(T).toBeGreaterThan(300);
    expect(r.energy?.heat).toBeGreaterThan(0);
    await call("particle.setCoupling", { on: false });
    expect(host.doc()).not.toHaveProperty("particleCoupling");
  });
});
