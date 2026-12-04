// Task_34: Kommando-API für Beschriftungen und Bilder. Orakel: gleiche Kommandos der Historie (ein Schritt,
// Undo), Einheiten wie im Inspector, strukturierte Fehler.
import { describe, expect, it } from "vitest";
import { HeatApi } from "../../../src/api/api";
import { sceneAnnotations } from "../../../src/core/scene/annotations";
import { FakeHost } from "./fake-host";

const setup = () => {
  const host = new FakeHost();
  return { host, api: new HeatApi(host) };
};
const value = (r: unknown) => (r as { value: unknown }).value;

describe("label.*", () => {
  it("Text anlegen (mm), ändern, löschen; Beschriftung an einer Form; Liste", async () => {
    const { api, host } = setup();
    const r = await api.call("label.add", {
      text: "Kupfer",
      x: "30 mm",
      y: "40 mm",
      size: "5 mm",
      align: "middle",
    });
    expect(r).toMatchObject({ ok: true });
    const id = (value(r) as { id: string }).id;
    expect(sceneAnnotations(host.doc()).find((a) => a.id === id)).toEqual({
      id,
      kind: "text",
      text: "Kupfer",
      x: 0.03,
      y: 0.04,
      size: 0.005,
      align: "middle",
    });
    const l = await api.call("label.add", { text: "{name}: {T}", shape: "rect-1" });
    const lid = (value(l) as { id: string }).id;
    expect(sceneAnnotations(host.doc()).find((a) => a.id === lid)).toMatchObject({
      kind: "label",
      shape: "rect-1",
      template: "{name}: {T}",
    });
    expect(await api.call("label.update", { id, text: "Messing", x: "50 mm" })).toMatchObject({ ok: true });
    expect(sceneAnnotations(host.doc()).find((a) => a.id === id)).toMatchObject({ text: "Messing", x: 0.05 });
    expect(await api.call("label.update", { id: lid, dx: "2 mm" })).toMatchObject({ ok: true });
    expect(sceneAnnotations(host.doc()).find((a) => a.id === lid)).toMatchObject({ dx: 0.002 });
    const list = value(await api.call("label.list", {})) as { id: string }[];
    expect(list.map((a) => a.id)).toEqual(["N1", id, lid]);
    expect(await api.call("label.delete", { id })).toMatchObject({ ok: true });
    expect(sceneAnnotations(host.doc()).some((a) => a.id === id)).toBe(false);
    await api.call("edit.undo", {});
    expect(sceneAnnotations(host.doc()).some((a) => a.id === id)).toBe(true);
  });

  it("Fehler: Form unbekannt, leerer Text, Bild per label.update", async () => {
    const { api } = setup();
    expect(await api.call("label.add", { text: "x", shape: "weg" })).toMatchObject({
      ok: false,
      error: { code: "rejected" },
    });
    expect(await api.call("label.add", { text: "" })).toMatchObject({ ok: false });
    expect(await api.call("label.update", { id: "N2", text: "x" })).toMatchObject({
      ok: false,
      error: { code: "rejected" },
    });
  });
});

describe("image.*", () => {
  it("Clipart und eigenes Bild (Daten-URL), Hintergrund, Graph; Fehler bei Web-Adresse", async () => {
    const { api, host } = setup();
    const c = await api.call("image.add", { src: "clipart:tree", x: "100 mm", y: "50 mm", width: "20 mm" });
    const cid = (value(c) as { id: string }).id;
    expect(sceneAnnotations(host.doc()).find((a) => a.id === cid)).toMatchObject({
      kind: "image",
      src: "clipart:tree",
      width: 0.02,
      height: 0.02,
    });
    const png = "data:image/png;base64,iVBORw0KGgo=";
    const b = await api.call("image.add", { src: png, background: true, opacity: 0.5 });
    const bid = (value(b) as { id: string }).id;
    expect(sceneAnnotations(host.doc()).find((a) => a.id === bid)).toMatchObject({
      x: 0.1,
      y: 0.05,
      width: 0.2,
      height: 0.1,
      layer: "back",
      opacity: 0.5,
    });
    const g = await api.call("image.graph", { sensors: ["T1"] });
    const gid = (value(g) as { id: string }).id;
    expect(sceneAnnotations(host.doc()).find((a) => a.id === gid)).toMatchObject({
      kind: "graph",
      sensors: ["T1"],
    });
    expect(await api.call("image.update", { id: cid, opacity: 0.3, layer: "back" })).toMatchObject({
      ok: true,
    });
    expect(sceneAnnotations(host.doc()).find((a) => a.id === cid)).toMatchObject({
      opacity: 0.3,
      layer: "back",
    });
    expect(await api.call("image.add", { src: "https://example.org/a.png" })).toMatchObject({
      ok: false,
      error: { code: "rejected" },
    });
    expect(await api.call("image.graph", { sensors: ["X9"] })).toMatchObject({
      ok: false,
      error: { code: "rejected" },
    });
    const list = value(await api.call("image.list", {})) as { id: string; src?: string }[];
    expect(list.map((a) => a.id)).toEqual(["N2", cid, bid, gid]);
    // eigene Bilder in der Liste gekürzt (keine Megabytes in Antworten)
    expect(list.find((a) => a.id === bid)?.src).toBe("data:image/png;base64,…");
    expect(await api.call("image.delete", { id: gid })).toMatchObject({ ok: true });
  });
});
