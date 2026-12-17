// shape.fillet (Task_74): Ecken einer Form verrunden bzw. fasen. Orakel: Rechteck b × h mit Radius r an allen
// Ecken → Fläche b·h − (4 − π) r² (Bézier-Näherung nur außen, Schranke 2,9·10⁻⁴·π r², Task_73); Fase d →
// b·h − 2 d² exakt; Rechteck wird Pfad, Undo stellt das Rechteck wieder her.
import { describe, expect, it } from "vitest";
import { HeatApi } from "../../../src/api/api";
import { pathArea } from "../../../src/core/scene/path";
import { FakeHost } from "./fake-host";

const setup = () => {
  const host = new FakeHost();
  return { host, api: new HeatApi(host) };
};

async function addRect(api: HeatApi): Promise<string> {
  const r = await api.call("shape.add", { kind: "rect", x: 0.1, y: 0.05, width: "40 mm", height: "20 mm" });
  if (!r.ok) throw new Error(JSON.stringify(r));
  return (r.value as { id: string }).id;
}

describe("shape.fillet", () => {
  it("Rechteck, alle Ecken: Pfad mit Fläche b·h − (4 − π) r²; Undo stellt das Rechteck wieder her", async () => {
    const { api, host } = setup();
    const id = await addRect(api);
    const before = host.doc().shapes.find((s) => s.id === id);
    const r = await api.call("shape.fillet", { id, radius: "5 mm" });
    expect(r).toEqual({ ok: true, value: { id, applied: [0, 1, 2, 3], skipped: [], limited: [] } });
    const s = host.doc().shapes.find((x) => x.id === id);
    if (s?.geometry.kind !== "path") throw new Error("kein Pfad");
    expect(s.transform).toEqual(before?.transform);
    const exact = 0.04 * 0.02 - (4 - Math.PI) * 0.005 ** 2;
    const a = pathArea(s.geometry);
    expect(a).toBeGreaterThanOrEqual(exact * (1 - 1e-12));
    expect(a - exact).toBeLessThanOrEqual(2.9e-4 * Math.PI * 0.005 ** 2);
    expect(await api.call("edit.undo")).toEqual({ ok: true, value: true });
    expect(host.doc().shapes.find((x) => x.id === id)).toEqual(before);
  });

  it("Fase an gewählten Knoten, zu großer Abstand wird begrenzt und gemeldet", async () => {
    const { api, host } = setup();
    const id = await addRect(api);
    const r = await api.call("shape.fillet", { id, radius: "15 mm", nodes: [0, 1], mode: "chamfer" });
    expect(r.ok).toBe(true);
    const v = (r as { value: { applied: number[]; limited: { node: number; radius: number }[] } }).value;
    expect(v.applied).toEqual([0, 1]);
    expect(v.limited.map((l) => l.node)).toEqual([0, 1]);
    for (const l of v.limited) expect(l.radius).toBeCloseTo(0.01, 12);
    const s = host.doc().shapes.find((x) => x.id === id);
    if (s?.geometry.kind !== "path") throw new Error("kein Pfad");
    // zwei Ecken, je Dreieck d²/2 mit d = 10 mm
    expect(pathArea(s.geometry)).toBeCloseTo(0.04 * 0.02 - 0.01 ** 2, 14);
  });

  it("Ablehnungen: Ellipse, unbekannter Knoten, keine passende Ecke, gesperrte Form (außer force)", async () => {
    const { api } = setup();
    const e = await api.call("shape.add", { kind: "ellipse", x: 0.1, y: 0.05, width: 0.02, height: 0.01 });
    const eid = (e as { value: { id: string } }).value.id;
    expect(await api.call("shape.fillet", { id: eid, radius: 0.001 })).toMatchObject({
      ok: false,
      error: { code: "rejected" },
    });
    const id = await addRect(api);
    expect(await api.call("shape.fillet", { id, radius: 0.001, nodes: [7] })).toMatchObject({
      ok: false,
      error: { code: "rejected" },
    });
    expect(await api.call("shape.fillet", { id, radius: 0 })).toMatchObject({ ok: false });
    await api.call("shape.lock", { id, size: true });
    expect(await api.call("shape.fillet", { id, radius: 0.001 })).toMatchObject({
      ok: false,
      error: { code: "rejected" },
    });
    expect(await api.call("shape.fillet", { id, radius: 0.001, force: true })).toMatchObject({ ok: true });
    // Pfad ohne gerade Ecken (verrundetes Rechteck mit Radius = halbe Höhe hat keine Ecke mehr)
    const id2 = await addRect(api);
    await api.call("shape.fillet", { id: id2, radius: 0.01 });
    expect(await api.call("shape.fillet", { id: id2, radius: 0.001 })).toMatchObject({
      ok: false,
      error: { code: "rejected" },
    });
  });
});
