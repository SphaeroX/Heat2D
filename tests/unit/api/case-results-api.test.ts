// Task_52: Ergebnisse je Variante über die API am kopflosen f64-Rechenkern (Orakel: analytische Lösung der
// ebenen Wand, nie die eigene GPU-Ausgabe) – case.run (eine/alle), case.results, case.compare, Lauf-Einstellungen,
// Rundreise über die Projektdatei, Fehlerfälle.
import { describe, expect, it } from "vitest";
import { HeatApi } from "../../../src/api/api";
import { HeadlessHost } from "../../../src/api/headless-host";
import { decodeField } from "../../../src/core/project/results";
import { parseProject, serializeProject } from "../../../src/core/project/serialize";
import type { SceneDocument } from "../../../src/core/scene/types";

const W = 0.1;
const H = 0.02;
const TW = 373.15;
const TE = 293.15;

/** ebene Wand: links/rechts Dirichlet, oben/unten adiabat; rechte Hälfte aus Material b (Schicht) */
function wall(k1: number, k2: number): SceneDocument {
  return {
    name: "Wand",
    domain: { width: W, height: H },
    grid: { nx: 40, ny: 4 },
    initialTemperature: 293.15,
    background: { material: "a" },
    boundary: {
      west: { type: "dirichlet", T: TW },
      east: { type: "dirichlet", T: TE },
      south: { type: "adiabatic" },
      north: { type: "adiabatic" },
    },
    materials: {
      a: { name: "A", k: k1, rho: 1000, cp: 1000, phase: "solid" },
      b: { name: "B", k: k2, rho: 1000, cp: 1000, phase: "solid" },
    },
    shapes: [
      {
        id: "layer",
        name: "Schicht",
        geometry: { kind: "rect", width: W / 2, height: 2 * H },
        transform: { x: (3 * W) / 4, y: H / 2, rotation: 0 },
        material: "b",
        role: { kind: "none" },
      },
    ],
    sensors: [
      { id: "Q1", name: "Q 1", kind: "heatFlux", x: W / 4, y: H / 2, length: H, angle: 0 },
      { id: "T1", name: "T 1", kind: "thermometer", x: W / 4, y: H / 2 },
    ],
  };
}

/** analytische Lösung: Reihenschaltung zweier Schichten der Dicke W/2 */
function analytic(k1: number, k2: number) {
  const q = (TW - TE) / (W / 2 / k1 + W / 2 / k2); // W/m²
  const Ti = TW - (q * W) / 2 / k1;
  const T = (x: number) => (x < W / 2 ? TW - (q * x) / k1 : Ti - (q * (x - W / 2)) / k2);
  return { q, flux: q * H, T };
}

const mat = (key: string, k: number) => ({ name: key.toUpperCase(), k, rho: 1000, cp: 1000, phase: "solid" });

async function setup(k1 = 1, k2 = 1) {
  const host = new HeadlessHost(wall(k1, k2));
  const api = new HeatApi(host);
  host.attach(api);
  await host.ready();
  return { host, api };
}

function value<T>(r: Awaited<ReturnType<HeatApi["call"]>>): T {
  if (!r.ok) throw new Error(`${r.error.code}: ${r.error.message}`);
  return r.value as T;
}

interface ResultsValue {
  run: { kind: string; mode: string; duration?: number };
  cases: {
    id: string;
    name: string;
    status: string;
    result: null | {
      steady: boolean;
      grid: { nx: number; ny: number };
      field: { min: number; max: number; mean: number };
      bodies: { id: string; mean: number }[];
      sensors: { id: string; value: number; series?: unknown }[];
      image: null | { png?: string; width: number; height: number };
      temperature: null | { nx: number; ny: number; data?: string };
    };
  }[];
}

/** Variante B mit doppelter Leitfähigkeit der Schicht anlegen */
async function addVariant(api: HeatApi, k2: number) {
  value(await api.call("case.add", { from: "C1", name: "B", select: true }));
  value(await api.call("material.set", { key: "b", material: mat("b", k2) }));
}

describe("case.run stationär – ebene Wand gegen die analytische Lösung", () => {
  it("einheitliche Wand k gegen 2k: Wärmestrom verdoppelt sich", async () => {
    const { api } = await setup(1, 1);
    value(await api.call("case.add", { from: "C1", name: "B" }));
    value(await api.call("material.set", { key: "a", material: mat("a", 2) }));
    value(await api.call("material.set", { key: "b", material: mat("b", 2) }));
    const run = value<{ cases: { id: string; status: string }[]; active: string }>(
      await api.call("case.run", { all: true }),
    );
    expect(run.cases.map((c) => c.status)).toEqual(["computed", "computed"]);
    expect(run.active).toBe("C2"); // vorher aktive Variante wieder aktiv
    const res = value<ResultsValue>(await api.call("case.results", {}));
    const q = res.cases.map((c) => c.result?.sensors.find((s) => s.id === "Q1")?.value as number);
    const exact = analytic(1, 1).flux;
    expect(q[0]).toBeCloseTo(exact, 3);
    expect((q[1] as number) / (q[0] as number)).toBeCloseTo(2, 4);
    expect(res.cases[0]?.result?.steady).toBe(true);
  });

  it("zweischichtige Wand: Differenzfeld = analytische Differenz der Profile", async () => {
    const { api } = await setup(1, 1);
    await addVariant(api, 2);
    value(await api.call("case.run", { all: true }));
    const res = value<ResultsValue>(await api.call("case.results", { full: true }));
    const fields = res.cases.map((c) => {
      const t = c.result?.temperature;
      if (!t?.data) throw new Error("Feld fehlt");
      return { nx: t.nx, ny: t.ny, data: decodeField(t.data, t.nx * t.ny) };
    });
    const a = analytic(1, 1);
    const b = analytic(1, 2);
    const f0 = fields[0] as { nx: number; ny: number; data: Float64Array };
    const f1 = fields[1] as { nx: number; ny: number; data: Float64Array };
    expect([f0.nx, f0.ny]).toEqual([40, 4]);
    let worst = 0;
    for (let j = 0; j < f0.ny; j++)
      for (let i = 0; i < f0.nx; i++) {
        const x = ((i + 0.5) * W) / f0.nx;
        const k = j * f0.nx + i;
        const d = (f1.data[k] as number) - (f0.data[k] as number);
        worst = Math.max(worst, Math.abs(d - (b.T(x) - a.T(x))));
      }
    expect(worst).toBeLessThan(2e-3);
    // Kennwerte der Schicht und Feldbild vorhanden
    expect(res.cases[1]?.result?.bodies[0]?.id).toBe("layer");
    expect(res.cases[1]?.result?.image?.png?.length).toBeGreaterThan(20);
    // Vergleich: Differenzfeld über die API
    const cmp = value<{
      rows: { key: string; cells: { id: string; value: number; delta: number }[] }[];
      difference: { ok: boolean; maxAbs?: number } | null;
    }>(await api.call("case.compare", { difference: "C2" }));
    expect(cmp.difference?.ok).toBe(true);
    const qRow = cmp.rows.find((r) => r.key === "sensor.Q1");
    expect(qRow?.cells[1]?.delta).toBeCloseTo(b.flux - a.flux, 3);
  });

  it("alle rechnen = einzeln rechnen (je Variante gleiches Ergebnis)", async () => {
    const { api } = await setup(1, 1);
    await addVariant(api, 3);
    value(await api.call("case.run", { all: true }));
    const all = value<ResultsValue>(await api.call("case.results", { full: true }));
    value(await api.call("case.run", { ids: ["C2"], force: true }));
    const single = value<ResultsValue>(await api.call("case.results", { full: true, ids: ["C2"] }));
    expect(single.cases[0]?.result?.temperature?.data).toBe(all.cases[1]?.result?.temperature?.data);
    expect(single.cases[0]?.result?.sensors).toEqual(all.cases[1]?.result?.sensors);
  });
});

describe("Status, Überspringen, veraltet", () => {
  it("aktuelle Ergebnisse werden übersprungen; nach Änderung veraltet", async () => {
    const { api } = await setup(1, 1);
    await addVariant(api, 2);
    value(await api.call("case.run", { all: true }));
    const again = value<{ cases: { status: string }[] }>(await api.call("case.run", { all: true }));
    expect(again.cases.map((c) => c.status)).toEqual(["skipped", "skipped"]);
    value(await api.call("material.set", { key: "b", material: mat("b", 4) }));
    const res = value<ResultsValue>(await api.call("case.results", {}));
    expect(res.cases.map((c) => c.status)).toEqual(["current", "stale"]);
    // ohne full: keine großen Daten
    expect(res.cases[0]?.result?.image?.png).toBeUndefined();
    expect(res.cases[0]?.result?.temperature?.data).toBeUndefined();
    // Name ändern: bleibt aktuell
    value(await api.call("case.select", { id: "C1" }));
    value(await api.call("shape.update", { id: "layer", name: "neu" }));
    expect(value<ResultsValue>(await api.call("case.results", { ids: ["C1"] })).cases[0]?.status).toBe(
      "current",
    );
  });

  it("Lauf-Einstellungen ändern macht Ergebnisse veraltet; Dauer-Lauf rechnet bis t", async () => {
    const { api } = await setup(1, 1);
    value(await api.call("case.run", {}));
    value(await api.call("case.setRunSettings", { kind: "duration", duration: 5, mode: "interactive" }));
    let res = value<ResultsValue>(await api.call("case.results", {}));
    expect(res.run).toEqual({ kind: "duration", duration: 5, mode: "interactive" });
    expect(res.cases[0]?.status).toBe("stale");
    value(await api.call("case.run", {}));
    res = value<ResultsValue>(await api.call("case.results", { full: true }));
    const r = res.cases[0]?.result as unknown as {
      time: number;
      steady: boolean;
      sensors: { series: { t: number[] } }[];
    };
    expect(r.time).toBeCloseTo(5, 6);
    expect(r.steady).toBe(false);
    // Zeitreihe aus dem Sensorverlauf: letzter Punkt am Ende des Laufs
    const t = r.sensors[0]?.series.t ?? [];
    expect(t.length).toBeGreaterThan(0);
    expect(t[t.length - 1]).toBeCloseTo(5, 6);
  });
});

describe("Rundreise über die Projektdatei", () => {
  it("speichern/laden: gleiche Tabelle, Budget je Variante, veraltet nach Bearbeitung", async () => {
    const { api } = await setup(1, 1);
    await addVariant(api, 2);
    value(await api.call("case.run", { all: true }));
    const before = value(await api.call("case.compare", {}));
    const file = value<object>(await api.call("project.get", {}));
    const text = JSON.stringify(file);
    const p = parseProject(text);
    for (const c of p.cases) {
      expect(c.result).toBeDefined();
      expect(new TextEncoder().encode(JSON.stringify(c.result)).length).toBeLessThan(512 * 1024);
    }
    expect(serializeProject(p)).toBe(serializeProject(parseProject(serializeProject(p))));
    const second = await setup(5, 5);
    value(await second.api.call("project.load", { project: file }));
    expect(value(await second.api.call("case.compare", {}))).toEqual(before);
    value(await second.api.call("material.set", { key: "a", material: mat("a", 7) }));
    const st = value<ResultsValue>(await second.api.call("case.results", {}));
    expect(st.cases.find((c) => c.id === st.cases[1]?.id)?.status).toBe("stale");
  });
});

describe("Fehler", () => {
  it("unbekannte Variante, case.run während eines Laufs, Abbrechen", async () => {
    const { api } = await setup(1, 1);
    const bad = await api.call("case.run", { ids: ["C9"] });
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.error.code).toBe("rejected");
    value(await api.call("case.setRunSettings", { kind: "duration", duration: 1e6, mode: "interactive" }));
    const running = api.call("case.run", {});
    await new Promise((r) => setTimeout(r, 20));
    const second = await api.call("case.run", {});
    expect(second.ok).toBe(false);
    if (!second.ok) expect(second.error.code).toBe("rejected");
    expect(value<{ cancelled: boolean }>(await api.call("case.cancel", {})).cancelled).toBe(true);
    const r = value<{ cases: { status: string }[] }>(await running);
    expect(r.cases[0]?.status).toBe("cancelled");
    expect(value<{ cancelled: boolean }>(await api.call("case.cancel", {})).cancelled).toBe(false);
    expect((await api.call("case.compare", { reference: "C9" })).ok).toBe(false);
    expect((await api.call("case.setRunSettings", { kind: "duration", mode: "interactive" })).ok).toBe(false);
  });
});
