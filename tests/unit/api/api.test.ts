// Task_18: Kommando-API. Jedes Kommando: gültige Parameter wirken wie die Bedienaktion (gleiche Kommandos
// der Historie bzw. gleiche Laufzeitaufrufe), ungültige liefern einen strukturierten Fehler.
import { describe, expect, it } from "vitest";
import { HeatApi } from "../../../src/api/api";
import { COMMANDS } from "../../../src/api/catalog";
import { assignLibraryMaterial } from "../../../src/core/materials/assign";
import { libraryMaterial } from "../../../src/core/materials/library";
import { applyCommand } from "../../../src/core/scene/commands";
import { FakeHost, fixtureScene } from "./fake-host";

const setup = () => {
  const host = new FakeHost();
  return { host, api: new HeatApi(host) };
};

describe("Katalog", () => {
  it("Namen eindeutig, jedes Kommando mit Beschreibung, Rückgabe und Beispiel", () => {
    const names = COMMANDS.map((c) => c.name);
    expect(new Set(names).size).toBe(names.length);
    for (const c of COMMANDS) {
      expect(c.name).toMatch(/^[a-z]+\.[a-zA-Z]+$/);
      expect(c.summary.length).toBeGreaterThan(10);
      expect(c.returns.length).toBeGreaterThan(2);
      expect(c.example).toBeDefined();
    }
  });

  it("jedes Kommando: Beispiel gelingt auf der Testszene, unbekannter Parameter → invalid_params", async () => {
    for (const c of COMMANDS) {
      const { api } = setup();
      const ok = await api.call(c.name, c.example);
      expect(ok, `${c.name}: ${JSON.stringify(ok)}`).toMatchObject({ ok: true });
      const bad = await api.call(c.name, { ...c.example, bogus: 1 });
      expect(bad, c.name).toMatchObject({ ok: false, error: { code: "invalid_params", path: "bogus" } });
    }
  });

  it("commands.list liefert JSON-Schemas (serialisierbar)", async () => {
    const { api } = setup();
    const r = await api.call("commands.list");
    expect(r.ok).toBe(true);
    const list = (r as { value: { name: string; params: unknown }[] }).value;
    expect(list.length).toBe(COMMANDS.length);
    expect(JSON.parse(JSON.stringify(list))).toEqual(list);
  });
});

describe("Fehler", () => {
  it("unbekanntes Kommando, fehlende Parameter, abgelehnte Änderung", async () => {
    const { api, host } = setup();
    expect(await api.call("shape.fly", {})).toMatchObject({ ok: false, error: { code: "unknown_command" } });
    expect(await api.call("shape.delete", {})).toMatchObject({
      ok: false,
      error: { code: "invalid_params", path: "id" },
    });
    const before = host.doc();
    const r = await api.call("shape.delete", { id: "gibt-es-nicht" });
    expect(r).toMatchObject({ ok: false, error: { code: "rejected" } });
    expect((r as { error: { message: string } }).error.message).toMatch(/gibt-es-nicht/);
    expect(host.doc()).toBe(before);
    // Szene danach ungültig (Material unbekannt) → abgelehnt, Dokument unverändert
    expect(await api.call("shape.update", { id: "rect-1", material: "unobtainium" })).toMatchObject({
      ok: false,
      error: { code: "rejected" },
    });
    expect(host.doc()).toBe(before);
  });
});

describe("Wirkung wie die Bedienaktion", () => {
  it("shape.add: Rechteck wie das Zeichenwerkzeug (ID, Lage, Material), ein Schritt der Historie", async () => {
    const { api, host } = setup();
    const r = await api.call("shape.add", {
      kind: "rect",
      x: "120 mm",
      y: 0.04,
      width: "30 mm",
      height: "10 mm",
      material: "copper",
      name: "Kupfer",
    });
    expect(r).toEqual({ ok: true, value: { id: "rect-2" } });
    const s = host.doc().shapes.find((x) => x.id === "rect-2");
    expect(s).toEqual({
      id: "rect-2",
      name: "Kupfer",
      geometry: { kind: "rect", width: 0.03, height: 0.01 },
      transform: { x: 0.12, y: 0.04, rotation: 0 },
      material: "copper",
      role: { kind: "none" },
    });
    expect(await api.call("edit.undo")).toEqual({ ok: true, value: true });
    expect(host.doc().shapes.length).toBe(1);
  });

  it("shape.add Polygon: Lage in der Mitte der Hülle (wie polygonFromPoints)", async () => {
    const { api, host } = setup();
    await api.call("shape.add", {
      kind: "polygon",
      points: [
        [0.1, 0.02],
        [0.16, 0.02],
        [0.13, 0.08],
      ],
    });
    const s = host.doc().shapes.at(-1);
    expect(s?.transform).toEqual({ x: 0.13, y: 0.05, rotation: 0 });
    const geo = s?.geometry as unknown as { points: [number, number][] };
    const pts = geo.points.flat();
    const want = [-0.03, -0.03, 0.03, -0.03, 0, 0.03];
    for (const [i, v] of pts.entries()) expect(v).toBeCloseTo(want[i] as number, 15);
    // Standardmaterial wie im Editor ohne Auswahl: das der zuletzt gezeichneten Form
    expect(s?.material).toBe(fixtureScene().shapes[0]?.material);
  });

  it("material.assign entspricht assignLibraryMaterial (Bibliothek → Szene)", async () => {
    const { api, host } = setup();
    const want = applyCommand(
      host.doc(),
      assignLibraryMaterial(
        host.doc(),
        { kind: "shape", id: "rect-1" },
        libraryMaterial("aluminium") as never,
        "de",
      ),
    ).doc;
    expect(await api.call("material.assign", { target: "rect-1", library: "aluminium" })).toMatchObject({
      ok: true,
    });
    expect(host.doc()).toEqual(want);
    expect(await api.call("material.assign", { target: "rect-1", library: "kein-stoff" })).toMatchObject({
      ok: false,
      error: { code: "invalid_params", path: "library" },
    });
  });

  it("Simulation steuern: wie die Knöpfe (Start/Pause/Schritt/Reset/Modus/Zeitraffer)", async () => {
    const { api, host } = setup();
    await api.call("sim.play");
    expect(host.running).toBe(true);
    await api.call("sim.pause");
    expect(host.running).toBe(false);
    await api.call("sim.step");
    expect(host.steps).toBe(1);
    await api.call("sim.reset");
    expect(host.resets).toBe(1);
    await api.call("sim.setMode", { mode: "accurate" });
    expect(host.mode()).toBe("accurate");
    await api.call("sim.setSpeed", { speed: "100" });
    expect(host.speed()).toBe(100);
    expect(await api.call("sim.setSpeed", { speed: "7" })).toMatchObject({ ok: false });
    await api.call("sim.setTimeMode", { mode: "conduction" });
    expect(host.timeMode()).toBe("conduction");
    expect(await api.call("sim.solveSteady")).toMatchObject({ ok: true, value: { converged: true } });
    host.steadyResult = null;
    expect(await api.call("sim.solveSteady")).toMatchObject({ ok: false, error: { code: "unavailable" } });
  });

  it("Abfragen: Status, Sensoren, Verlauf, Bilanz", async () => {
    const { api } = setup();
    const st = (await api.call("sim.status")) as { ok: true; value: Record<string, unknown> };
    expect(st.value).toMatchObject({ backend: "gpu", running: false, simTime: 12.5, mode: "interactive" });
    const se = (await api.call("sensors.read")) as { ok: true; value: unknown[] };
    expect(se.value).toEqual([
      { id: "T1", name: "Mitte", kind: "thermometer", value: 295.5, unit: "K", time: 12.5 },
    ]);
    const lg = (await api.call("sensors.log", { format: "json" })) as {
      ok: true;
      value: { time: number[]; series: Record<string, number[]> };
    };
    expect(lg.value.time).toEqual([0, 12.5]);
    expect(lg.value.series.T1).toEqual([293.15, 295.5]);
    const csv = (await api.call("sensors.log", { format: "csv" })) as { ok: true; value: string };
    expect(csv.value.split("\n")[0]).toMatch(/T1/);
    const b = (await api.call("balance.get")) as { ok: true; value: { relError: number } };
    expect(b.value.relError).toBeGreaterThanOrEqual(0);
  });

  it("sim.runFor: läuft bis zur simulierten Zielzeit und hält dort an", async () => {
    const { api, host } = setup();
    const p = api.call("sim.runFor", { duration: "60 s" });
    expect(host.running).toBe(true);
    expect(host.limit).toBeCloseTo(12.5 + 60, 12);
    api.onFrame(40);
    api.onFrame(72.5);
    const r = await p;
    expect(r).toEqual({ ok: true, value: { time: 72.5 } });
    expect(host.running).toBe(false);
    expect(host.limit).toBe(Number.POSITIVE_INFINITY);
  });

  it("sim.runFor direkt nach sim.reset zählt ab t = 0 (nicht ab dem veralteten Laufzeitstand)", async () => {
    const { api, host } = setup();
    api.onFrame(12.5);
    await api.call("sim.reset");
    const p = api.call("sim.runFor", { duration: 30 });
    expect(host.limit).toBe(30);
    api.onFrame(30);
    expect(await p).toEqual({ ok: true, value: { time: 30 } });
  });

  it("Zeitplan: at/every in simulierter Zeit über die API", async () => {
    const { api, host } = setup();
    const fired: number[] = [];
    api.scheduler.every(10, (t) => fired.push(t), { start: 20 });
    expect(host.limit).toBe(20);
    api.onFrame(20);
    api.onFrame(30);
    expect(fired).toEqual([20, 30]);
    api.onTimeReset(0);
    expect(host.limit).toBe(20);
  });
});
