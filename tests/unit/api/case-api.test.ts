// Task_50: Varianten über die Kommando-API (case.*, project.*). Bestehende Kommandos wirken nur auf die aktive
// Variante; Wechsel setzen Feld und Zeit auf t = 0.
import { describe, expect, it } from "vitest";
import { HeatApi } from "../../../src/api/api";
import { HeadlessHost } from "../../../src/api/headless-host";
import { addCase, projectFromScene } from "../../../src/core/project/project";
import { serializeProject } from "../../../src/core/project/serialize";
import { serializeScene } from "../../../src/core/scene/serialize";
import type { SceneDocument } from "../../../src/core/scene/types";
import { FakeHost, fixtureScene } from "./fake-host";

const setup = () => {
  const host = new FakeHost();
  return { host, api: new HeatApi(host) };
};
const value = <T>(r: unknown): T => {
  expect(r).toMatchObject({ ok: true });
  return (r as { value: T }).value;
};

describe("case.* und project.*", () => {
  it("case.list nennt Varianten, aktive und basedOn", async () => {
    const { api } = setup();
    const v = value<{ active: string; cases: { id: string; name: string; basedOn: string | null }[] }>(
      await api.call("case.list"),
    );
    expect(v.active).toBe("C1");
    expect(v.cases.map((c) => [c.id, c.name, c.basedOn])).toEqual([
      ["C1", "A", null],
      ["C2", "B", "C1"],
    ]);
  });

  it("case.add (Kopie, Standard: wechseln) – bestehende Kommandos wirken nur auf die aktive Variante", async () => {
    const { api, host } = setup();
    const added = value<{ id: string; name: string }>(await api.call("case.add", { from: "C1" }));
    expect(added).toEqual({ id: "C3", name: "C" });
    expect(host.session().activeId).toBe("C3");
    value(await api.call("shape.delete", { id: "rect-1" }));
    expect(host.doc().shapes).toHaveLength(0);
    const p = host.session().project;
    expect(p.cases.find((c) => c.id === "C1")?.scene.shapes).toHaveLength(1);
    // zurück: A unverändert, Undo der Variante C wirkt nicht auf A
    value(await api.call("case.select", { id: "C1" }));
    expect(host.doc().shapes.map((s) => s.id)).toEqual(["rect-1"]);
    value(await api.call("edit.undo"));
    expect(host.doc().shapes).toHaveLength(1);
    expect(host.session().project.cases.find((c) => c.id === "C3")?.scene.shapes).toHaveLength(0);
  });

  it("case.add leer, ohne Wechsel; Name und Notiz", async () => {
    const { api, host } = setup();
    const added = value<{ id: string }>(
      await api.call("case.add", { empty: true, name: "leer", note: "ohne Körper", select: false }),
    );
    expect(host.session().activeId).toBe("C1");
    const c = host.session().project.cases.find((x) => x.id === added.id);
    expect(c).toMatchObject({ name: "leer", note: "ohne Körper" });
    expect(c?.basedOn).toBeUndefined();
    expect(c?.scene.shapes).toEqual([]);
  });

  it("case.select setzt den Planer auf t = 0 zurück (Zeitsprung)", async () => {
    const { api } = setup();
    let fired = 0;
    api.scheduler.at(5, () => {
      fired++;
    });
    api.onFrame(3);
    value(await api.call("case.select", { id: "C2" }));
    api.onFrame(4);
    expect(fired).toBe(0);
    api.onFrame(5);
    expect(fired).toBe(1);
  });

  it("case.rename, case.setNote, case.move, case.delete", async () => {
    const { api, host } = setup();
    value(await api.call("case.rename", { id: "C2", name: "dicker" }));
    value(await api.call("case.setNote", { id: "C2", note: "2 cm" }));
    value(await api.call("case.move", { id: "C2", index: 0 }));
    expect(host.session().project.cases.map((c) => [c.id, c.name, c.note])).toEqual([
      ["C2", "dicker", "2 cm"],
      ["C1", "A", ""],
    ]);
    value(await api.call("case.select", { id: "C2" }));
    const r = value<{ active: string }>(await api.call("case.delete", { id: "C2" }));
    expect(r.active).toBe("C1");
    expect(await api.call("case.delete", { id: "C1" })).toMatchObject({
      ok: false,
      error: { code: "rejected", message: expect.stringMatching(/letzte/) },
    });
  });

  it("Fehler: unbekannte Variante, leerer Name, falsche Typen", async () => {
    const { api } = setup();
    expect(await api.call("case.select", { id: "C9" })).toMatchObject({
      ok: false,
      error: { code: "rejected", message: expect.stringMatching(/C9/) },
    });
    expect(await api.call("case.rename", { id: "C1", name: " " })).toMatchObject({
      ok: false,
      error: { code: "rejected" },
    });
    expect(await api.call("case.add", { from: 3 })).toMatchObject({
      ok: false,
      error: { code: "invalid_params", path: "from" },
    });
    expect(await api.call("case.move", { id: "C1" })).toMatchObject({
      ok: false,
      error: { code: "invalid_params", path: "index" },
    });
  });

  it("project.get liefert die Projektdatei; project.load lädt Projekt- und Szenendateien", async () => {
    const { api, host } = setup();
    const file = value<Record<string, unknown>>(await api.call("project.get"));
    expect(file).toEqual(JSON.parse(serializeProject(host.session().project)));
    let p = projectFromScene({ ...fixtureScene(), name: "Neu" });
    p = addCase(p, { from: "C1" }).project;
    p = { ...p, active: "C2" };
    const r = value<{ name: string; cases: number; active: string }>(
      await api.call("project.load", { project: JSON.parse(serializeProject(p)) }),
    );
    expect(r).toEqual({ name: "Neu", cases: 2, active: "C2" });
    expect(host.session().project).toEqual(p);
    value(await api.call("project.load", { project: JSON.parse(serializeScene(fixtureScene())) }));
    expect(host.session().project.cases).toHaveLength(1);
    const bad = JSON.parse(serializeProject(p));
    bad.cases[1].scene.grid.nx = 0;
    expect(await api.call("project.load", { project: bad })).toMatchObject({
      ok: false,
      error: {
        code: "invalid_params",
        path: "project",
        message: expect.stringMatching(/cases\[1\]\.scene\.grid\.nx/),
      },
    });
  });
});

describe("Kopflose App: Wechsel der Variante", () => {
  /** Szene mit Heizung (damit sich das Feld ändert) */
  const heated = (): SceneDocument => ({
    ...fixtureScene(),
    shapes: fixtureScene().shapes.map((s) => ({
      ...s,
      material: "copper",
      role: { kind: "heater", power: 50 },
    })),
  });

  async function runSteps(host: HeadlessHost, n: number) {
    for (let i = 0; i < n; i++) host.step();
    await host.ready();
  }

  it("B beginnt bei t = 0; A nach Wechsel und Rückwechsel bitgleich zum Lauf ohne Wechsel (f64)", async () => {
    // Orakel: Einzelszene A im f64-Rechenkern ohne Varianten
    const single = new HeadlessHost(heated());
    await single.ready();
    await runSteps(single, 3);
    const want = single.stats();

    const host = new HeadlessHost(heated());
    const api = new HeatApi(host);
    host.attach(api);
    await host.ready();
    value(await api.call("case.add", { from: "C1" })); // wechselt auf die Kopie B
    value(await api.call("shape.delete", { id: "rect-1" }));
    await runSteps(host, 2);
    expect(host.stats()?.simTime).toBeGreaterThan(0);
    value(await api.call("case.select", { id: "C1" }));
    await host.ready();
    expect(host.stats()?.simTime).toBe(0);
    await runSteps(host, 3);
    const got = host.stats();
    expect(got?.simTime).toBe(want?.simTime);
    expect(Array.from(got?.sensors?.values ?? [])).toEqual(Array.from(want?.sensors?.values ?? []));
    expect(got?.field).toEqual(want?.field);
    expect(got?.energy).toEqual(want?.energy);
    // B ist danach wieder B (ohne Block) und beginnt erneut bei t = 0
    value(await api.call("case.select", { id: "C2" }));
    await host.ready();
    expect(host.doc().shapes).toHaveLength(0);
    expect(host.stats()?.simTime).toBe(0);
  });
});
