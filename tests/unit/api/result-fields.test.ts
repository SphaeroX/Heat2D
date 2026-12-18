// Task_84: Ergebnisfelder weiterer Größen aus der Laufzeit (|u|, ω, Energie, Markierung, Feuchte). Orakel:
// analytische Felder (Starrkörperdrehung: |u| = Ω·r, ω = 2Ω; Scherströmung: ω = −γ) auf dem versetzten Gitter
// (u an senkrechten Flächen (nx+1)·ny, v an waagerechten nx·(ny+1)), Energie ρc_p·(T − T₀). Budget je Ergebnis.
import { describe, expect, it } from "vitest";
import { collectCaseResult } from "../../../src/api/case-results";
import type { ApiStats } from "../../../src/api/host";
import { cellResultFields, energyField, speedField, vorticityField } from "../../../src/api/result-fields";
import {
  DEFAULT_RUN_SETTINGS,
  RESULT_BUDGET_BYTES,
  resultBytes,
  resultGrid,
} from "../../../src/core/project/results";
import type { SceneDocument } from "../../../src/core/scene/types";
import { dewPoint, mixingRatio, relativeHumidity } from "../../../src/sim/humidity";
import { FakeHost, fixtureScene } from "./fake-host";

/** MAC-Geschwindigkeiten aus u(x, y), v(x, y) */
function mac(
  nx: number,
  ny: number,
  dx: number,
  dy: number,
  uf: (x: number, y: number) => number,
  vf: typeof uf,
) {
  const u = new Float64Array((nx + 1) * ny);
  const v = new Float64Array(nx * (ny + 1));
  for (let j = 0; j < ny; j++) for (let i = 0; i <= nx; i++) u[j * (nx + 1) + i] = uf(i * dx, (j + 0.5) * dy);
  for (let j = 0; j <= ny; j++) for (let i = 0; i < nx; i++) v[j * nx + i] = vf((i + 0.5) * dx, j * dy);
  return { u, v };
}

describe("abgeleitete Zellfelder", () => {
  const nx = 12;
  const ny = 8;
  const dx = 0.01;
  const dy = 0.02;
  const xc = 0.05;
  const yc = 0.07;
  const om = 3;

  it("Starrkörperdrehung: |u| = Ω·r in den Zellmitten, ω = 2Ω überall (auch am Rand)", () => {
    const { u, v } = mac(
      nx,
      ny,
      dx,
      dy,
      (_x, y) => -om * (y - yc),
      (x) => om * (x - xc),
    );
    const s = speedField(u, v, nx, ny);
    const w = vorticityField(u, v, nx, ny, dx, dy);
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const r = Math.hypot((i + 0.5) * dx - xc, (j + 0.5) * dy - yc);
        expect(s[j * nx + i]).toBeCloseTo(om * r, 12);
        expect(w[j * nx + i]).toBeCloseTo(2 * om, 10);
      }
  });

  it("Scherströmung u = γ·y: ω = −γ, |u| = γ·y", () => {
    const g = 0.5;
    const { u, v } = mac(
      nx,
      ny,
      dx,
      dy,
      (_x, y) => g * y,
      () => 0,
    );
    const w = vorticityField(u, v, nx, ny, dx, dy);
    const s = speedField(u, v, nx, ny);
    for (let k = 0; k < nx * ny; k++) expect(w[k]).toBeCloseTo(-g, 10);
    expect(s[3 * nx + 2]).toBeCloseTo(g * 3.5 * dy, 12);
  });

  it("Energie ρc_p·(T − T₀) in J/m³", () => {
    const e = energyField(Float64Array.of(2e6, 1e3), Float64Array.of(296.15, 300.15), 293.15);
    expect(e[0]).toBeCloseTo(6e6, 3);
    expect(e[1]).toBeCloseTo(7e3, 6);
  });

  it("Markierung und Feuchte: Zellen ohne Fluid → NaN, sonst Werte der Feuchte-Funktionen", () => {
    const T = Float64Array.of(293.15, 300, 280);
    const qb = 0.008;
    const p = 101325;
    const w = Float64Array.of(0.001, -1e30, -0.002);
    const f = cellResultFields({ nx: 3, ny: 1, width: 0.3, height: 0.1, initialTemperature: 293.15 }, T, {
      marker: Float64Array.of(0.25, -1e30, 1),
      humidity: { w, qb, pressure: p },
    });
    expect(Array.from(f.marker ?? []).map((x) => (Number.isNaN(x) ? "nan" : x))).toEqual([0.25, "nan", 1]);
    expect(f.humidity?.[0]).toBeCloseTo(relativeHumidity(293.15, qb + 0.001, p), 12);
    expect(f.mixingRatio?.[2]).toBeCloseTo(mixingRatio(qb - 0.002), 12);
    expect(f.dewPoint?.[0]).toBeCloseTo(dewPoint(qb + 0.001, p), 10);
    expect(Number.isNaN(f.humidity?.[1] ?? 0)).toBe(true);
    expect(f.speed).toBeUndefined();
    expect(f.energy).toBeUndefined();
  });
});

function scene(nx: number, ny: number): SceneDocument {
  const d = fixtureScene();
  return { ...d, grid: { nx, ny }, domain: { width: 0.4, height: 0.3 } };
}

function input(doc: SceneDocument, rnd: () => number) {
  const { nx, ny } = doc.grid;
  const n = nx * ny;
  const theta = Float32Array.from({ length: n }, () => 20 * rnd());
  return {
    doc,
    settings: { ...DEFAULT_RUN_SETTINGS },
    steady: true,
    stats: new FakeHost(doc).stats() as ApiStats,
    log: null,
    field: { nx, ny, tRef: 293.15, theta },
    mode: "interactive" as const,
  };
}

/** deterministischer Zufall (LCG) */
function lcg(seed = 1) {
  let s = seed;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

describe("collectCaseResult mit weiteren Feldern", () => {
  it("ohne Zusatzfelder: kein fields (Format wie bisher)", async () => {
    const r = await collectCaseResult(input(scene(16, 12), lcg()));
    expect("fields" in r).toBe(false);
  });

  it("mit Strömung und Energie: Felder in SI, reduziert wie die Temperatur", async () => {
    const doc = scene(20, 15);
    const { nx, ny } = doc.grid;
    const dx = doc.domain.width / nx;
    const dy = doc.domain.height / ny;
    const flow = mac(
      nx,
      ny,
      dx,
      dy,
      (_x, y) => -2 * (y - 0.15),
      (x) => 2 * (x - 0.2),
    );
    const inp = input(doc, lcg(3));
    const r = await collectCaseResult({
      ...inp,
      extra: { flow, rhoCp: new Float64Array(nx * ny).fill(1e6) },
    });
    expect(Object.keys(r.fields ?? {})).toEqual(["energy", "speed", "vorticity"]);
    const w = resultGrid(r, "vorticity");
    expect(w?.nx).toBe(nx);
    for (const v of w?.data ?? []) expect(v).toBeCloseTo(4, 4); // Float32
    const e = resultGrid(r, "energy");
    expect(e?.data[0]).toBeCloseTo(1e6 * (inp.field.theta[0] as number), -1);
  });

  it("Budget: großes Gitter mit allen Feldern und verrauschten Werten bleibt unter 512 KiB", async () => {
    const doc = scene(640, 480);
    const { nx, ny } = doc.grid;
    const n = nx * ny;
    const rnd = lcg(7);
    const noise = (len: number) => Float64Array.from({ length: len }, () => rnd());
    const r = await collectCaseResult({
      ...input(doc, rnd),
      extra: {
        flow: { u: noise((nx + 1) * ny), v: noise(nx * (ny + 1)) },
        rhoCp: noise(n),
        marker: noise(n),
        humidity: { w: noise(n).map((x) => 0.004 * x), qb: 0.008, pressure: 101325 },
      },
    });
    expect(Object.keys(r.fields ?? {})).toHaveLength(7);
    expect(resultBytes(r)).toBeLessThanOrEqual(RESULT_BUDGET_BYTES);
    // Temperatur bleibt in voller reduzierter Auflösung
    expect(r.temperature?.nx).toBe(128);
  });
});

describe("case.run am kopflosen Rechenkern: Energiefeld", () => {
  it("ebene Wand stationär: Energie = ρc_p·(T(x) − T₀) mit linearem T(x)", async () => {
    const W = 0.1;
    const H = 0.02;
    const doc: SceneDocument = {
      name: "Wand",
      domain: { width: W, height: H },
      grid: { nx: 40, ny: 4 },
      initialTemperature: 293.15,
      background: { material: "a" },
      boundary: {
        west: { type: "dirichlet", T: 373.15 },
        east: { type: "dirichlet", T: 293.15 },
        south: { type: "adiabatic" },
        north: { type: "adiabatic" },
      },
      materials: { a: { name: "A", k: 1, rho: 1000, cp: 1000, phase: "solid" } },
      shapes: [],
    };
    const { HeadlessHost } = await import("../../../src/api/headless-host");
    const { HeatApi } = await import("../../../src/api/api");
    const host = new HeadlessHost(doc);
    const api = new HeatApi(host);
    host.attach(api);
    await host.ready();
    const r = await api.call("case.run", {});
    expect(r).toMatchObject({ ok: true });
    const res = host.session().project.cases[0]?.result;
    const e = res ? resultGrid(res, "energy") : null;
    expect(e?.nx).toBe(40);
    for (let i = 0; i < 40; i++) {
      const x = (i + 0.5) * (W / 40);
      const T = 373.15 - (80 * x) / W;
      expect((e?.data[i] ?? 0) / 1e6).toBeCloseTo(T - 293.15, 3);
    }
    expect(res?.fields?.speed).toBeUndefined();
    // case.results nennt die Felder ohne Daten
    const list = await api.call("case.results", {});
    expect(list).toMatchObject({
      ok: true,
      value: { cases: [{ result: { fields: { energy: { nx: 40, ny: 4, width: W, height: H } } } }] },
    });
    const ok = list as { value: { cases: { result: { fields: { energy: object } } }[] } };
    expect("data" in (ok.value.cases[0]?.result.fields.energy ?? {})).toBe(false);
  });
});
