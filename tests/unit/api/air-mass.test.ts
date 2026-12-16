// Task_59: shape.addAirMass – Luftmasse aus dem strömenden Fluid, unter allen Körpern, eigene Anfangstemperatur.
import { describe, expect, it } from "vitest";
import { HeatApi } from "../../../src/api/api";
import { FakeHost, fixtureScene } from "./fake-host";

describe("shape.addAirMass", () => {
  it("legt die Luftmasse an Position 0 mit dem Fluid der Szene an, ein Undo-Schritt", async () => {
    const host = new FakeHost();
    const api = new HeatApi(host);
    const n = host.doc().shapes.length;
    const r = await api.call("shape.addAirMass", {
      kind: "rect",
      x: "50 mm",
      y: "25 mm",
      width: "40 mm",
      height: "20 mm",
      temperature: "21 °C",
      name: "Raumluft",
    });
    expect(r).toMatchObject({ ok: true });
    const id = (r as { value: { id: string } }).value.id;
    const doc = host.doc();
    expect(doc.shapes).toHaveLength(n + 1);
    const s = doc.shapes[0];
    expect(s?.id).toBe(id);
    expect(s?.material).toBe("air");
    expect(s?.name).toBe("Raumluft");
    expect(s?.initialTemperature).toBeCloseTo(294.15, 9);
    expect(s?.geometry).toEqual({ kind: "rect", width: 0.04, height: 0.02 });
  });

  it("ohne Fluid in der Szene: abgelehnt", async () => {
    const f = fixtureScene();
    const { air: _air, ...materials } = f.materials;
    const host = new FakeHost({ ...f, background: { material: "copper" }, materials, shapes: [] });
    const api = new HeatApi(host);
    const r = await api.call("shape.addAirMass", {
      kind: "rect",
      width: "1 cm",
      height: "1 cm",
      temperature: 290,
    });
    expect(r).toMatchObject({ ok: false, error: { code: "rejected" } });
  });
});

describe("shape.update marked (Task_60)", () => {
  it("markiert eine Luftmasse und hebt die Markierung wieder auf", async () => {
    const host = new FakeHost();
    const api = new HeatApi(host);
    const r = await api.call("shape.addAirMass", {
      kind: "rect",
      width: "4 cm",
      height: "2 cm",
      temperature: "21 °C",
    });
    const id = (r as { value: { id: string } }).value.id;
    expect(await api.call("shape.update", { id, marked: true })).toMatchObject({ ok: true });
    expect(host.doc().shapes[0]?.marked).toBe(true);
    expect(await api.call("shape.update", { id, marked: false })).toMatchObject({ ok: true });
    expect(host.doc().shapes[0]?.marked).toBeUndefined();
  });
});

describe("Luftfeuchte über die Kommando-API (Task_61)", () => {
  it("shape.addAirMass mit Feuchte und Markierung, shape.update setzt und entfernt die Feuchte", async () => {
    const host = new FakeHost();
    const api = new HeatApi(host);
    const r = await api.call("shape.addAirMass", {
      kind: "rect",
      width: "40 mm",
      height: "20 mm",
      temperature: "21 °C",
      humidity: "50 %",
      marked: true,
    });
    expect(r).toMatchObject({ ok: true });
    const id = (r as { value: { id: string } }).value.id;
    expect(host.doc().shapes[0]).toMatchObject({ id, initialHumidity: 0.5, marked: true });
    expect(await api.call("shape.update", { id, initialHumidity: 0.6 })).toMatchObject({ ok: true });
    expect(host.doc().shapes[0]?.initialHumidity).toBeCloseTo(0.6, 12);
    expect(await api.call("shape.update", { id, clearInitialHumidity: true })).toMatchObject({ ok: true });
    expect("initialHumidity" in (host.doc().shapes[0] as object)).toBe(false);
    expect(await api.call("shape.update", { id, initialHumidity: 1.5 })).toMatchObject({ ok: false });
  });

  it("sensor.add hygrometer mit Messgröße; sensor.update wechselt sie", async () => {
    const host = new FakeHost();
    const api = new HeatApi(host);
    const r = await api.call("sensor.add", {
      kind: "hygrometer",
      x: "50 mm",
      y: "25 mm",
      width: "10 mm",
      height: "10 mm",
      measure: "dewPoint",
    });
    expect(r).toMatchObject({ ok: true });
    const s = host.doc().sensors?.find((x) => x.kind === "hygrometer");
    expect(s).toMatchObject({ kind: "hygrometer", measure: "dewPoint", width: 0.01 });
    expect(s?.id).toMatch(/^H\d+$/);
    expect(await api.call("sensor.update", { id: s?.id, measure: "relative" })).toMatchObject({ ok: true });
    const after = host.doc().sensors?.find((x) => x.id === s?.id);
    expect(after).toBeDefined();
    expect(after && "measure" in after).toBe(false);
  });
});
