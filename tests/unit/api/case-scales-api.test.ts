// Task_84: case.applyColorScales – feste Farbskalen (Task_83) einer Variante auf andere übertragen; je Variante
// ein Verlaufsschritt (edit.undo in der Ziel-Variante nimmt ihn zurück).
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
const scalesOf = (host: FakeHost, id: string) =>
  host.session().project.cases.find((c) => c.id === id)?.scene.colorScales;

describe("case.applyColorScales", () => {
  it("überträgt die Skalen der aktiven Variante auf alle übrigen", async () => {
    const { api, host } = setup();
    value(await api.call("case.add", { from: "C1", select: false }));
    value(await api.call("view.set", { scales: { temperature: { min: 280, max: 320 } } }));
    const v = value<{ from: string; changed: string[] }>(await api.call("case.applyColorScales", {}));
    expect(v).toEqual({ from: "C1", changed: ["C2", "C3"] });
    expect(scalesOf(host, "C2")).toEqual({ temperature: { min: 280, max: 320 } });
    expect(scalesOf(host, "C3")).toEqual({ temperature: { min: 280, max: 320 } });
  });

  it("from/to wählen Vorlage und Ziele; Undo in der Ziel-Variante", async () => {
    const { api, host } = setup();
    value(await api.call("view.set", { scales: { speed: { min: 0, max: 0.5 } } }));
    value(await api.call("case.select", { id: "C2" }));
    const v = value<{ changed: string[] }>(
      await api.call("case.applyColorScales", { from: "C1", to: ["C2"] }),
    );
    expect(v.changed).toEqual(["C2"]);
    expect(host.doc().colorScales).toEqual({ speed: { min: 0, max: 0.5 } });
    value(await api.call("edit.undo"));
    expect(host.doc().colorScales).toBeUndefined();
  });

  it("unbekannte Variante wird abgelehnt", async () => {
    const { api } = setup();
    const r = await api.call("case.applyColorScales", { to: ["C9"] });
    expect(r).toMatchObject({ ok: false });
    const r2 = await api.call("case.applyColorScales", { from: "C9" });
    expect(r2).toMatchObject({ ok: false });
  });
});
