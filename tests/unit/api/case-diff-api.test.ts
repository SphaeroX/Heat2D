// Task_51: case.diff (Unterschied zweier Varianten als Daten) und case.revert (Körper der aktiven Variante auf
// die Ursprungsvariante zurücksetzen bzw. wiederherstellen; ein Undo-Schritt, Sperren nur mit force).
import { describe, expect, it } from "vitest";
import { HeatApi } from "../../../src/api/api";
import { FakeHost } from "./fake-host";

const setup = () => {
  const host = new FakeHost();
  return { host, api: new HeatApi(host) };
};
const value = <T>(r: unknown): T => {
  expect(r).toMatchObject({ ok: true });
  return (r as { value: T }).value;
};

type Diff = {
  from: { id: string; name: string };
  to: { id: string; name: string };
  count: number;
  shapes: {
    id: string;
    status: string;
    changes: { kind: string; dx?: number; from?: unknown; to?: unknown }[];
  }[];
  sensors: unknown[];
  scene: { field: string; from: unknown; to: unknown }[];
  objects: unknown[];
};

/** C2 (Kopie von C1) aktiv, rect-1 dort um 0,01 m nach rechts verschoben */
async function movedVariant() {
  const s = setup();
  value(await s.api.call("case.select", { id: "C2" }));
  const x = s.host.doc().shapes[0]?.transform.x as number;
  s.host.execute({ type: "transformShape", id: "rect-1", transform: { x: x + 0.01 } });
  return { ...s, x };
}

describe("case.diff", () => {
  it("identische Kopie → leer; Standard: aktive gegen ihren Ursprung", async () => {
    const { api } = setup();
    const d = value<Diff>(await api.call("case.diff", { from: "C1", to: "C2" }));
    expect(d).toMatchObject({ from: { id: "C1", name: "A" }, to: { id: "C2", name: "B" }, count: 0 });
    expect(d.shapes).toEqual([]);
  });

  it("verschoben → Eintrag mit Δx; ohne Parameter die aktive gegen basedOn", async () => {
    const { api, x } = await movedVariant();
    const d = value<Diff>(await api.call("case.diff"));
    expect(d.from.id).toBe("C1");
    expect(d.to.id).toBe("C2");
    expect(d.count).toBe(1);
    expect(d.shapes[0]).toMatchObject({ id: "rect-1", status: "changed" });
    expect(d.shapes[0]?.changes[0]).toMatchObject({ kind: "moved", dx: x + 0.01 - x });
    // Daten sind JSON (nicht gesetzte Werte als null)
    expect(JSON.parse(JSON.stringify(d))).toEqual(d);
  });

  it("nicht gesetzte Werte erscheinen als null", async () => {
    const { api, host } = setup();
    value(await api.call("case.select", { id: "C2" }));
    host.execute({ type: "updateShape", id: "rect-1", changes: { initialTemperature: 330 } });
    const d = value<Diff>(await api.call("case.diff"));
    expect(d.shapes[0]?.changes[0]).toEqual({
      kind: "property",
      field: "initialTemperature",
      from: null,
      to: 330,
    });
  });

  it("Fehler: Variante ohne Ursprung, unbekannte ID", async () => {
    const { api } = setup();
    expect(await api.call("case.diff")).toMatchObject({ ok: false, error: { code: "rejected" } });
    expect(await api.call("case.diff", { from: "C9" })).toMatchObject({
      ok: false,
      error: { code: "rejected" },
    });
  });
});

describe("case.revert", () => {
  it("setzt den verschobenen Körper exakt zurück; ein Undo-Schritt; Diff danach leer", async () => {
    const { api, host, x } = await movedVariant();
    const r = value<{ reverted: string[] }>(await api.call("case.revert", { ids: ["rect-1"] }));
    expect(r.reverted).toEqual(["rect-1"]);
    expect(host.doc().shapes[0]?.transform.x).toBe(x);
    expect(value<Diff>(await api.call("case.diff")).count).toBe(0);
    value(await api.call("edit.undo"));
    expect(host.doc().shapes[0]?.transform.x).toBe(x + 0.01);
  });

  it("gelöschten Körper aus dem Ursprung wiederherstellen", async () => {
    const { api, host } = setup();
    value(await api.call("case.select", { id: "C2" }));
    value(await api.call("shape.delete", { id: "rect-1" }));
    const r = value<{ restored: string[] }>(await api.call("case.revert", { ids: ["rect-1"] }));
    expect(r.restored).toEqual(["rect-1"]);
    expect(host.doc().shapes.map((s) => s.id)).toEqual(["rect-1"]);
  });

  it("gesperrt → abgelehnt, mit force zurückgesetzt", async () => {
    const { api, host, x } = await movedVariant();
    value(await api.call("shape.lock", { id: "rect-1", position: true }));
    expect(await api.call("case.revert", { ids: ["rect-1"] })).toMatchObject({
      ok: false,
      error: { code: "rejected" },
    });
    value(await api.call("case.revert", { ids: ["rect-1"], force: true }));
    expect(host.doc().shapes[0]?.transform.x).toBe(x);
  });

  it("Umfang all setzt auch Material und Rolle zurück", async () => {
    const { api, host } = setup();
    value(await api.call("case.select", { id: "C2" }));
    const before = structuredClone(host.doc().shapes[0]);
    host.execute({ type: "updateShape", id: "rect-1", changes: { role: { kind: "heater", power: 7 } } });
    value(await api.call("case.revert", { ids: ["rect-1"] }));
    expect(host.doc().shapes[0]?.role).toEqual({ kind: "heater", power: 7 });
    value(await api.call("case.revert", { ids: ["rect-1"], scope: "all" }));
    expect(host.doc().shapes[0]).toEqual(before);
  });
});
