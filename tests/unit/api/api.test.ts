// Task_18: Kommando-API. Jedes Kommando: gültige Parameter wirken wie die Bedienaktion (gleiche Kommandos
// der Historie bzw. gleiche Laufzeitaufrufe), ungültige liefern einen strukturierten Fehler.
import { describe, expect, it } from "vitest";
import { HeatApi } from "../../../src/api/api";
import { COMMANDS } from "../../../src/api/catalog";
import { assignLibraryMaterial } from "../../../src/core/materials/assign";
import { libraryMaterial } from "../../../src/core/materials/library";
import { applyCommand } from "../../../src/core/scene/commands";
import { shapeArea } from "../../../src/core/scene/geometry";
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

describe("Verlauf (Task_26)", () => {
  it("history.list/seek/step: Einträge, Einrasten, Schritt, nur angehalten; Rückspulen stellt den Planer zurück", async () => {
    const { api, host } = setup();
    const list = (await api.call("history.list")) as {
      ok: true;
      value: { supported: boolean; entries: { id: number; time: number }[]; cursor: number | null };
    };
    expect(list.value.supported).toBe(true);
    expect(list.value.entries.map((e) => e.time)).toEqual([5, 10, 12.5]);
    expect(list.value.cursor).toBeNull();
    const s = (await api.call("history.seek", { time: "9 s" })) as { ok: true; value: { time: number } };
    expect(s.value.time).toBe(10);
    expect(host.stats()?.simTime).toBe(10);
    const st = (await api.call("history.step", { direction: -1 })) as {
      ok: true;
      value: { time: number };
    };
    expect(st.value.time).toBe(5);
    const edge = await api.call("history.step", { direction: -1 });
    expect(edge).toMatchObject({ ok: false, error: { code: "rejected" } });
    const big = (await api.call("history.step", { direction: 1, big: true })) as {
      ok: true;
      value: { time: number };
    };
    expect(big.value.time).toBe(12.5);
    const byId = (await api.call("history.seek", { entry: 1 })) as { ok: true; value: { time: number } };
    expect(byId.value.time).toBe(5);
    expect(await api.call("history.seek", { entry: 99 })).toMatchObject({
      ok: false,
      error: { code: "rejected" },
    });
    expect(await api.call("history.seek", {})).toMatchObject({
      ok: false,
      error: { code: "invalid_params" },
    });
    host.running = true;
    if (host.current) host.current = { ...host.current, running: true };
    expect(await api.call("history.seek", { time: 5 })).toMatchObject({
      ok: false,
      error: { code: "unavailable" },
    });

    // Rückspul-Haken: einmalige Aufgabe nach dem Rückspulpunkt feuert erneut
    const fired: number[] = [];
    api.scheduler.at(8, (t) => fired.push(t));
    api.onFrame(9);
    expect(fired).toEqual([8]);
    api.onTimeRewind(5);
    api.onFrame(9);
    expect(fired).toEqual([8, 8]);
  });

  it("ohne Verlauf im Host: unavailable", async () => {
    const { api, host } = setup();
    (host as { historyInfo?: unknown }).historyInfo = undefined;
    expect(await api.call("history.list")).toMatchObject({ ok: false, error: { code: "unavailable" } });
  });
});

describe("Pfadformen und Verbinden (Task_23)", () => {
  const square = (x0: number, y0: number, s: number) => [
    [
      [x0, y0],
      [x0 + s, y0],
      [x0 + s, y0 + s],
      [x0, y0 + s],
    ],
  ];

  it("shape.add Pfad: Konturen in Weltkoordinaten, Lage in der Hüllenmitte, Griffe relativ", async () => {
    const { api, host } = setup();
    const r = await api.call("shape.add", {
      kind: "path",
      contours: [
        [
          [0.1, 0.02, 0, 0, 0.02, 0],
          [0.16, 0.02],
          [0.13, 0.08],
        ],
      ],
    });
    expect(r).toEqual({ ok: true, value: { id: "path-2" } });
    const s = host.doc().shapes.at(-1);
    expect(s?.transform).toEqual({ x: 0.13, y: 0.05, rotation: 0 });
    const g = s?.geometry as unknown as { kind: string; contours: number[][][] };
    const n0 = g.contours[0]?.[0] ?? [];
    expect(g.kind).toBe("path");
    const want = [-0.03, -0.03, 0, 0, 0.02, 0];
    for (const [i, v] of n0.entries()) expect(v).toBeCloseTo(want[i] as number, 15);
  });

  it("shape.add Pfad mit Selbstüberschneidung → invalid_params mit Pfad zum Feld contours", async () => {
    const { api } = setup();
    const r = await api.call("shape.add", {
      kind: "path",
      contours: [
        [
          [0, 0],
          [0.1, 0.1],
          [0.1, 0],
          [0, 0.1],
        ],
      ],
    });
    expect(r).toMatchObject({ ok: false, error: { code: "invalid_params" } });
    expect((r as { error: { path: string } }).error.path).toMatch(/^contours/);
  });

  it("shape.union/subtract/intersect: Ergebnis-ID, Fläche, eine Undo-Stufe; shape.split liefert die Teile", async () => {
    const area = (s: unknown) => shapeArea(s as never);
    for (const [op, want] of [
      ["shape.union", 0.0028],
      ["shape.subtract", 0.0012],
      ["shape.intersect", 0.0004],
    ] as const) {
      const { api, host } = setup();
      const a = await api.call("shape.add", { kind: "path", contours: square(0.02, 0.02, 0.04) });
      const b = await api.call("shape.add", { kind: "path", contours: square(0.04, 0.04, 0.04) });
      const ids = [a, b].map((x) => (x as { value: { id: string } }).value.id);
      const n = host.doc().shapes.length;
      const r = await api.call(op, { ids });
      expect(r.ok, JSON.stringify(r)).toBe(true);
      const id = (r as { value: { id: string } }).value.id;
      const s = host.doc().shapes.find((x) => x.id === id);
      expect(area(s)).toBeCloseTo(want, 12);
      expect(host.doc().shapes.length).toBe(n - 1);
      await api.call("edit.undo");
      expect(host.doc().shapes.length).toBe(n);
    }
    const { api, host } = setup();
    const a = await api.call("shape.add", { kind: "path", contours: square(0.02, 0.02, 0.02) });
    const b = await api.call("shape.add", { kind: "path", contours: square(0.1, 0.05, 0.02) });
    const ids = [a, b].map((x) => (x as { value: { id: string } }).value.id);
    const u = (await api.call("shape.union", { ids })) as { value: { id: string } };
    const sp = await api.call("shape.split", { id: u.value.id });
    expect(sp.ok).toBe(true);
    const parts = (sp as { value: { ids: string[] } }).value.ids;
    expect(parts).toHaveLength(2);
    for (const p of parts) expect(area(host.doc().shapes.find((x) => x.id === p))).toBeCloseTo(0.0004, 12);
  });

  it("shape.cut (Task_48): Messer liefert die Teile, eine Undo-Stufe; Linie daneben → rejected", async () => {
    const area = (s: unknown) => shapeArea(s as never);
    const { api, host } = setup();
    const a = (await api.call("shape.add", { kind: "path", contours: square(0.02, 0.02, 0.04) })) as {
      value: { id: string };
    };
    const n = host.doc().shapes.length;
    // Quadrat 0,02…0,06; Schnitt bei x = 0,03 → 0,01 × 0,04 und 0,03 × 0,04
    const r = await api.call("shape.cut", {
      line: [
        [0.03, 0.01],
        [0.03, 0.07],
      ],
      ids: [a.value.id],
    });
    expect(r.ok, JSON.stringify(r)).toBe(true);
    const parts = (r as { value: { ids: string[]; locked: number } }).value;
    expect(parts.ids).toHaveLength(2);
    expect(parts.locked).toBe(0);
    const areas = parts.ids
      .map((id) => area(host.doc().shapes.find((x) => x.id === id)))
      .sort((x, y) => x - y);
    expect(areas[0]).toBeCloseTo(0.0004, 7);
    expect(areas[1]).toBeCloseTo(0.0012, 7);
    expect(host.doc().shapes.length).toBe(n + 1);
    await api.call("edit.undo");
    expect(host.doc().shapes.length).toBe(n);
    const miss = await api.call("shape.cut", {
      line: [
        [0.5, 0],
        [0.5, 0.01],
      ],
    });
    expect(miss).toMatchObject({ ok: false, error: { code: "rejected" } });
    const short = await api.call("shape.cut", { line: [[0.01, 0]] });
    expect(short.ok).toBe(false);
  });

  it("Schnitt ohne Überlappung → rejected; unbekannte ID → rejected", async () => {
    const { api } = setup();
    const a = await api.call("shape.add", { kind: "path", contours: square(0.02, 0.02, 0.02) });
    const b = await api.call("shape.add", { kind: "path", contours: square(0.1, 0.05, 0.02) });
    const ids = [a, b].map((x) => (x as { value: { id: string } }).value.id);
    expect(await api.call("shape.intersect", { ids })).toMatchObject({
      ok: false,
      error: { code: "rejected" },
    });
    expect(await api.call("shape.union", { ids: ["rect-1", "nix"] })).toMatchObject({
      ok: false,
      error: { code: "rejected" },
    });
  });
});

describe("Warnfeld im Laufzeitzustand (Task_24)", () => {
  const withFlow = () => {
    const doc = fixtureScene();
    const host = new FakeHost({
      ...doc,
      flow: {
        boundary: {
          west: { type: "wall" },
          east: { type: "wall" },
          south: { type: "wall" },
          north: { type: "wall" },
        },
      },
    } as typeof doc);
    return { host, api: new HeatApi(host) };
  };
  const warnings = async (api: HeatApi) =>
    ((await api.call("sim.status")) as { ok: true; value: { warnings: string[] } }).value.warnings;

  it("convectionOff genau bei Strömung im Leitungs-Zeitraffer", async () => {
    const { api } = withFlow();
    expect(await warnings(api)).toEqual([]);
    await api.call("sim.setTimeMode", { mode: "conduction" });
    expect(await warnings(api)).toEqual(["convectionOff"]);
    await api.call("sim.setTimeMode", { mode: "transient" });
    expect(await warnings(api)).toEqual([]);
  });

  it("ohne Strömung keine Warnung, auch im Leitungs-Zeitraffer", async () => {
    const { api } = setup();
    await api.call("sim.setTimeMode", { mode: "conduction" });
    expect(await warnings(api)).toEqual([]);
  });
});

describe("Materialdarstellung (Task_25)", () => {
  it("material.setAppearance: ein Undo-Schritt, Großbuchstaben, null setzt zurück; Fehler mit Pfad", async () => {
    const { api, host } = setup();
    expect(
      await api.call("material.setAppearance", { key: "copper", color: "#c87533", texture: "brick" }),
    ).toMatchObject({ ok: true });
    expect(host.doc().materials.copper).toMatchObject({ color: "#C87533", texture: "brick" });
    expect(await api.call("material.setAppearance", { key: "copper", reset: true })).toMatchObject({
      ok: true,
    });
    expect(host.doc().materials.copper).not.toHaveProperty("color");
    host.undo();
    expect(host.doc().materials.copper).toMatchObject({ color: "#C87533" });
    expect(await api.call("material.setAppearance", { key: "copper", color: "rot" })).toMatchObject({
      ok: false,
      error: { code: "invalid_params", path: "color" },
    });
    expect(await api.call("material.setAppearance", { key: "copper", texture: "marmor" })).toMatchObject({
      ok: false,
      error: { code: "invalid_params", path: "texture" },
    });
    expect(await api.call("material.setAppearance", { key: "nix", color: "#112233" })).toMatchObject({
      ok: false,
      error: { code: "invalid_params", path: "key" },
    });
  });

  it("material.list liefert Farbe und Textur der Bibliothek; material.scene die aufgelöste Darstellung", async () => {
    const { api } = setup();
    const l = (await api.call("material.list", { query: "ziegel" })) as {
      ok: true;
      value: { id: string; color: string; texture: string }[];
    };
    expect(l.value.find((m) => m.id === "clay-brick")).toMatchObject({ texture: "brick" });
    const s = (await api.call("material.scene")) as {
      ok: true;
      value: { key: string; color: string; texture: string; source: string }[];
    };
    expect(s.value.map((m) => m.key).sort()).toEqual(["air", "copper"]);
    for (const m of s.value) expect(m.color).toMatch(/^#[0-9A-F]{6}$/);
  });

  it("view.setMaterials schaltet die Darstellung (Browser-Einstellung)", async () => {
    const { api, host } = setup();
    await api.call("view.setMaterials", { visible: false });
    expect(host.materialsShown).toBe(false);
    await api.call("view.setMaterials", { visible: true });
    expect(host.materialsShown).toBe(true);
  });
});

describe("Drehen, Spiegeln, Sperren (Task_27)", () => {
  const rect = (host: FakeHost) => host.doc().shapes.find((s) => s.id === "rect-1");

  it("shape.rotate dreht um einen Punkt (ohne Punkt: um die eigene Lage), ein Undo-Schritt", async () => {
    const { api, host } = setup();
    expect(await api.call("shape.rotate", { id: "rect-1", angle: "90°" })).toMatchObject({ ok: true });
    expect(rect(host)?.transform.rotation).toBeCloseTo(Math.PI / 2, 12);
    expect(rect(host)?.transform.x).toBe(0.05);
    await api.call("edit.undo");
    expect(rect(host)?.transform.rotation).toBe(0);
    // um (0,05; 0) gedreht: Mittelpunkt (0,05; 0,05) → (0; 0)
    await api.call("shape.rotate", { id: "rect-1", angle: "90°", x: "50 mm", y: "0 mm" });
    expect(rect(host)?.transform.x).toBeCloseTo(0, 12);
    expect(rect(host)?.transform.y).toBeCloseTo(0, 12);
  });

  it("shape.flip spiegelt an der Achse durch die Lage", async () => {
    const { api, host } = setup();
    await api.call("shape.move", { id: "rect-1", rotation: "30°" });
    expect(await api.call("shape.flip", { id: "rect-1", axis: "h" })).toMatchObject({ ok: true });
    expect(rect(host)?.transform.rotation).toBeCloseTo((150 * Math.PI) / 180, 12);
    expect(await api.call("shape.flip", { id: "rect-1", axis: "x" })).toMatchObject({
      ok: false,
      error: { code: "invalid_params" },
    });
  });

  it("shape.lock setzt Sperren; gesperrte Formen weisen move/rotate/flip/boolesche Kommandos ab, außer mit force", async () => {
    const { api, host } = setup();
    expect(await api.call("shape.lock", { id: "rect-1", position: true })).toMatchObject({ ok: true });
    expect(rect(host)?.locked).toEqual({ position: true });
    const before = host.doc();
    const moved = await api.call("shape.move", { id: "rect-1", x: "60 mm" });
    expect(moved).toMatchObject({ ok: false, error: { code: "rejected" } });
    expect((moved as { error: { message: string } }).error.message).toMatch(/gesperrt/);
    expect(await api.call("shape.rotate", { id: "rect-1", angle: "10°", x: 0, y: 0 })).toMatchObject({
      ok: false,
      error: { code: "rejected" },
    });
    // Drehen um die eigene Lage verschiebt nicht → erlaubt
    expect(await api.call("shape.move", { id: "rect-1", rotation: "10°" })).toMatchObject({ ok: true });
    await api.call("edit.undo");
    expect(host.doc()).toEqual(before);
    expect(await api.call("shape.move", { id: "rect-1", x: "60 mm", force: true })).toMatchObject({
      ok: true,
    });
    expect(rect(host)?.transform.x).toBeCloseTo(0.06, 12);

    await api.call("shape.lock", { id: "rect-1", size: true, position: false });
    expect(rect(host)?.locked).toEqual({ size: true });
    expect(await api.call("shape.union", { ids: ["rect-1"] })).toMatchObject({
      ok: false,
      error: { code: "rejected" },
    });
    expect(await api.call("shape.flip", { id: "rect-1", axis: "v" })).toMatchObject({
      ok: false,
      error: { code: "rejected" },
    });
    await api.call("shape.lock", { id: "rect-1", size: false });
    expect(rect(host) && "locked" in (rect(host) as object)).toBe(false);
    expect(await api.call("shape.lock", { id: "nix" })).toMatchObject({
      ok: false,
      error: { code: "rejected" },
    });
  });
});

describe("Ventilator-Austritt (Task_30)", () => {
  it("shape.update setzt outlet; ungültige Kante oder beides → Fehler, Szene unverändert", async () => {
    const { api, host } = setup();
    const ok = await api.call("shape.update", {
      id: "rect-1",
      role: { kind: "fan", speed: 0.4, outlet: { edge: 1 } },
    });
    expect(ok).toMatchObject({ ok: true });
    expect(host.doc().shapes[0]?.role).toEqual({ kind: "fan", speed: 0.4, outlet: { edge: 1 } });
    const before = host.doc();
    for (const outlet of [{ edge: 4 }, { edge: 1, angle: 0 }, { angle: "x" }]) {
      const r = await api.call("shape.update", { id: "rect-1", role: { kind: "fan", speed: 0.4, outlet } });
      expect(r, JSON.stringify(outlet)).toMatchObject({ ok: false });
      expect((r as { error: { code: string } }).error.code).toMatch(/invalid_params|rejected/);
    }
    expect(host.doc()).toEqual(before);
    const cat = (await api.call("commands.list")) as { value: { name: string; params: unknown }[] };
    const upd = cat.value.find((c) => c.name === "shape.update");
    expect(JSON.stringify(upd)).toContain("outlet");
  });
});

describe("Behälter (Task_31)", () => {
  it("shape.setContainer, shape.add mit container, ungültige Wand abgelehnt, shape.dissolveContainer", async () => {
    const { api, host } = setup();
    const ok = await api.call("shape.setContainer", {
      id: "rect-1",
      container: { wallThickness: "2 mm", fill: { material: "air", level: 0.5 } },
    });
    expect(ok).toMatchObject({ ok: true });
    expect(host.doc().shapes[0]?.container).toEqual({
      wallThickness: 0.002,
      fill: { material: "air", level: 0.5 },
    });
    const before = host.doc();
    for (const container of [
      { wallThickness: 0.015 },
      { wallThickness: 0.002, fill: { material: "gold" } },
      { wallThickness: 0.002, lid: true },
    ]) {
      const r = await api.call("shape.setContainer", { id: "rect-1", container });
      expect(r, JSON.stringify(container)).toMatchObject({ ok: false });
    }
    expect(host.doc()).toEqual(before);
    const add = (await api.call("shape.add", {
      kind: "ellipse",
      x: "150 mm",
      y: "50 mm",
      width: "40 mm",
      height: "30 mm",
      container: { wallThickness: "3 mm" },
    })) as { ok: boolean; value: { id: string } };
    expect(add.ok).toBe(true);
    expect(host.doc().shapes[1]?.container).toEqual({ wallThickness: 0.003 });
    const dis = (await api.call("shape.dissolveContainer", { id: "rect-1" })) as {
      ok: boolean;
      value: { ids: string[] };
    };
    expect(dis.ok).toBe(true);
    expect(dis.value.ids).toHaveLength(3);
    expect(host.doc().shapes.filter((s) => s.container)).toHaveLength(1);
    // erneut: kein Behälter mehr, nichts zu tun; unbekannte Form → Fehler
    const n = host.doc().shapes.length;
    expect(await api.call("shape.dissolveContainer", { id: "rect-1" })).toMatchObject({
      ok: true,
      value: { ids: ["rect-1"] },
    });
    expect(host.doc().shapes).toHaveLength(n);
    expect(await api.call("shape.dissolveContainer", { id: "nope" })).toMatchObject({ ok: false });
    expect(await api.call("shape.setContainer", { id: add.value.id, remove: true })).toMatchObject({
      ok: true,
    });
    expect(host.doc().shapes.some((s) => s.container)).toBe(false);
  });
});

describe("Schwerkraft (Task_32)", () => {
  it("scene.setGravity: Voreinstellung, Winkel mit Einheit, radial mit Zentrum; Fehler ohne Zentrum", async () => {
    const { api, host } = setup();
    const moon = (await api.call("scene.setGravity", { preset: "moon", angle: "90 deg" })) as {
      ok: boolean;
      value: unknown;
    };
    expect(moon.ok).toBe(true);
    expect(host.doc().gravity?.kind).toBe("uniform");
    expect(host.doc().gravity?.magnitude).toBe(1.62);
    expect((host.doc().gravity as { angle: number }).angle).toBeCloseTo(Math.PI / 2, 12);
    // Betrag bleibt, wenn nur die Art wechselt
    const rad = await api.call("scene.setGravity", { kind: "radial", x: "100 mm", y: "50 mm" });
    expect(rad).toMatchObject({ ok: true });
    expect(host.doc().gravity).toEqual({ kind: "radial", magnitude: 1.62, x: 0.1, y: 0.05 });
    const before = host.doc();
    expect(await api.call("scene.setGravity", { kind: "radial", magnitude: 3 })).toMatchObject({ ok: false });
    expect(await api.call("scene.setGravity", { magnitude: -1 })).toMatchObject({ ok: false });
    expect(host.doc()).toEqual(before);
    expect(await api.call("scene.setGravity", { preset: "earth" })).toMatchObject({ ok: true });
    expect(host.doc().gravity).toEqual({ kind: "uniform", magnitude: 9.80665, angle: 0 });
    expect(await api.call("scene.update", { changes: { gravity: null } })).toMatchObject({ ok: true });
    expect(host.doc().gravity).toBeUndefined();
  });
});
