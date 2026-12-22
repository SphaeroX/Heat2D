import { describe, expect, it } from "vitest";
import { HeatApi } from "../../../../src/api/api";
import { HeadlessHost } from "../../../../src/api/headless-host";
import type { SceneDocument } from "../../../../src/core/scene/types";
import { CpuEngine } from "../../../../src/sim/cpu/engine";
import { createCpuHost } from "../../../../src/sim/cpu/host";
import type { FromWorker } from "../../../../src/sim/cpu/protocol";

// „Stationär lösen“ im CPU-Modus kennt nur reine Leitung. Mit Strahlung, Sonne oder Thermostat muss es wie auf
// der GPU ablehnen (vorher: converged: true, Feld bis −118 K). Reste dynamischer Quellen des letzten Bilds dürfen
// eine reine Leitungsaufgabe nicht verfälschen. Orakel: analytische 1D-Wand (T linear, q = kΔT/L·H).

const W = 0.1;
const H = 0.05;
const base = (): SceneDocument => ({
  name: "Wand",
  domain: { width: W, height: H },
  grid: { nx: 20, ny: 10 },
  initialTemperature: 290,
  background: { material: "m" },
  boundary: {
    west: { type: "dirichlet", T: 300 },
    east: { type: "dirichlet", T: 280 },
    south: { type: "adiabatic" },
    north: { type: "adiabatic" },
  },
  materials: { m: { name: "M", k: 2, rho: 1000, cp: 1000, phase: "solid" } },
  shapes: [],
  sensors: [
    { id: "T1", name: "", kind: "thermometer", x: 0.03, y: 0.02 },
    { id: "Q1", name: "", kind: "heatFlux", x: 0.05, y: 0.025, length: H, angle: 0 },
  ],
});
const env = { type: "environment", temperature: 293.15 } as const;
const variants: Record<string, SceneDocument> = {
  Strahlung: { ...base(), radiation: { boundary: { west: env, east: env, south: env, north: env } } },
  Sonne: { ...base(), sun: { kind: "angle", angle: 1, irradiance: 800 } },
  Thermostat: {
    ...base(),
    shapes: [
      {
        id: "h",
        name: "h",
        geometry: { kind: "rect", width: 0.02, height: 0.02 },
        transform: { x: 0.05, y: 0.025, rotation: 0 },
        material: "m",
        role: {
          kind: "heater",
          power: 100,
          thermostat: { sensor: "T1", mode: "onOff", setpoint: 310, hysteresis: 2 },
        },
      },
    ],
  },
};

async function expectWall(eng: CpuEngine) {
  const f = await eng.frame({ steps: 0, arrows: null });
  if (!f) throw new Error("kein Bild");
  for (let i = 0; i < f.nx; i++)
    expect((f.theta[5 * f.nx + i] as number) + f.tRef).toBeCloseTo(300 - (20 * (i + 0.5)) / f.nx, 3);
}

describe("Stationär lösen im CPU-Modus: nur reine Leitung", () => {
  for (const [name, doc] of Object.entries(variants)) {
    it(`${name}: Rechenkern lehnt ab, Feld bleibt unverändert`, async () => {
      const eng = new CpuEngine();
      await eng.setScene(doc, true);
      await eng.frame({ steps: 20, arrows: null });
      const before = (await eng.frame({ steps: 0, arrows: null }))?.theta;
      expect(eng.steadyBlocked).toBe(true);
      await expect(eng.solveSteady({})).rejects.toThrow(/Stationär lösen/);
      expect((await eng.frame({ steps: 0, arrows: null }))?.theta).toEqual(before);
    });

    it(`${name}: Worker meldet einen Fehler statt eines Ergebnisses`, async () => {
      const out: FromWorker[] = [];
      const send = createCpuHost((m) => out.push(m));
      send({ type: "scene", id: 1, doc, reset: true });
      send({ type: "steady", id: 2 });
      const answer = () => out.find((m) => "id" in m && m.id === 2 && m.type !== "progress");
      for (let i = 0; i < 200 && !answer(); i++) await new Promise((r) => setTimeout(r, 10));
      expect(answer()).toMatchObject({ type: "error", id: 2 });
    });

    it(`${name}: sim.solveSteady → unavailable, case.run (steady) → failed`, async () => {
      const h = new HeadlessHost(doc);
      const a = new HeatApi(h);
      h.attach(a);
      await h.ready();
      expect(await a.call("sim.solveSteady")).toMatchObject({ ok: false, error: { code: "unavailable" } });
      await a.call("case.setRunSettings", { kind: "steady", mode: "interactive" });
      expect(await a.call("case.run", { all: true })).toMatchObject({
        ok: true,
        value: { cases: [{ status: "failed" }] },
      });
    });
  }

  it("Strahlung wieder ausgeschaltet: analytische Wand", async () => {
    const eng = new CpuEngine();
    await eng.setScene(variants.Strahlung as SceneDocument, true);
    await eng.frame({ steps: 20, arrows: null });
    await eng.setScene(base(), false);
    expect(eng.steadyBlocked).toBe(false);
    expect((await eng.solveSteady({ tol: 1e-10 })).converged).toBe(true);
    await expectWall(eng);
  });

  it("nach dem Wärmetropfer: dessen Quelle bleibt nicht im stationären Feld", async () => {
    const eng = new CpuEngine();
    await eng.setScene(base(), true);
    await eng.frame({ steps: 5, arrows: null, brush: { x: 0.05, y: 0.025, radius: 0.01, power: 500 } });
    expect((await eng.solveSteady({ tol: 1e-10 })).converged).toBe(true);
    await expectWall(eng);
  });
});
