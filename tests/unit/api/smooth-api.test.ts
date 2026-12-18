// shape.smooth (Task_80): Kontur einer Form glätten. Orakel: gezacktes Polygon um ein Rechteck 40 × 20 mm (Zacken
// ± 0,3 mm) → Pfad aus genau 4 Strecken mit Ecken ≤ 0,5 mm neben den wahren Ecken; |ΔA| ≤ Toleranz × Umfang;
// corners: false → überall glatt (G1); Undo stellt das Original her; gesperrte Form nur mit force.
import { describe, expect, it } from "vitest";
import { HeatApi } from "../../../src/api/api";
import { HeadlessHost } from "../../../src/api/headless-host";
import type { ApiHost } from "../../../src/api/host";
import { shapeArea } from "../../../src/core/scene/geometry";
import { isLineSegment, segmentsOf } from "../../../src/core/scene/path";
import type { PathNode, SceneDocument } from "../../../src/core/scene/types";
import type { RgbaImage } from "../../../src/core/trace/trace";
import { MAT, scene } from "../sim/raster/helpers";
import { FakeHost } from "./fake-host";

const setup = () => {
  const host = new FakeHost();
  return { host, api: new HeatApi(host) };
};

/** Rechteck 40 × 20 mm um (0,1 | 0,05), Rand alle 0,5 mm abgetastet, Zacken ± 0,3 mm quer zur Kante */
function jagged(): [number, number][] {
  const pts: [number, number][] = [];
  const [x0, y0, x1, y1] = [0.08, 0.04, 0.12, 0.06];
  const edges: [number, number, number, number, number, number][] = [
    [x0, y0, x1, y0, 0, -1],
    [x1, y0, x1, y1, 1, 0],
    [x1, y1, x0, y1, 0, 1],
    [x0, y1, x0, y0, -1, 0],
  ];
  let k = 0;
  for (const [ax, ay, bx, by, nx, ny] of edges) {
    const n = Math.round(Math.hypot(bx - ax, by - ay) / 0.0005);
    for (let i = 0; i < n; i++) {
      const z = i === 0 ? 0 : (k++ % 2 === 0 ? 1 : -1) * 0.0003;
      pts.push([ax + ((bx - ax) * i) / n + nx * z, ay + ((by - ay) * i) / n + ny * z]);
    }
  }
  return pts;
}

async function addJagged(api: HeatApi): Promise<string> {
  const r = await api.call("shape.add", { kind: "polygon", points: jagged() });
  if (!r.ok) throw new Error(JSON.stringify(r));
  return (r.value as { id: string }).id;
}

describe("shape.smooth", () => {
  it("gezacktes Rechteck → genau 4 Strecken, Ecken ≤ 0,5 mm, |ΔA| ≤ Toleranz × Umfang; Undo stellt das Original her", async () => {
    const { api, host } = setup();
    const id = await addJagged(api);
    const before = host.doc().shapes.find((s) => s.id === id);
    if (!before) throw new Error("fehlt");
    const r = await api.call("shape.smooth", { id, tolerance: "1 mm" });
    expect(r).toMatchObject({ ok: true, value: { id, nodes: 4 } });
    const s = host.doc().shapes.find((x) => x.id === id);
    if (s?.geometry.kind !== "path") throw new Error("kein Pfad");
    const nodes = s.geometry.contours[0] as readonly PathNode[];
    expect(nodes).toHaveLength(4);
    for (const q of segmentsOf(nodes)) expect(isLineSegment(q)).toBe(true);
    const tx = s.transform.x;
    const ty = s.transform.y;
    for (const n of nodes) {
      const x = n[0] + tx;
      const y = n[1] + ty;
      const d = Math.min(
        ...[
          [0.08, 0.04],
          [0.12, 0.04],
          [0.12, 0.06],
          [0.08, 0.06],
        ].map(([cx, cy]) => Math.hypot(x - (cx as number), y - (cy as number))),
      );
      expect(d).toBeLessThanOrEqual(0.0005);
    }
    expect(Math.abs(shapeArea(s) - shapeArea(before))).toBeLessThanOrEqual(0.001 * 0.12);
    expect(await api.call("edit.undo")).toEqual({ ok: true, value: true });
    expect(host.doc().shapes.find((x) => x.id === id)).toEqual(before);
  });

  it("corners: false → keine Ecke, G1 an allen Knoten (≤ 1°)", async () => {
    const { api, host } = setup();
    const id = await addJagged(api);
    const r = await api.call("shape.smooth", { id, tolerance: "1 mm", corners: false });
    expect(r.ok).toBe(true);
    const s = host.doc().shapes.find((x) => x.id === id);
    if (s?.geometry.kind !== "path") throw new Error("kein Pfad");
    const segs = segmentsOf(s.geometry.contours[0] as readonly PathNode[]);
    const dir = (x: number, y: number, fx: number, fy: number): [number, number] => {
      const l = Math.hypot(x, y);
      if (l > 1e-12) return [x / l, y / l];
      const m = Math.hypot(fx, fy);
      return [fx / m, fy / m];
    };
    segs.forEach((q, i) => {
      const n = segs[(i + 1) % segs.length] as typeof q;
      const a = dir(q[6] - q[4], q[7] - q[5], q[6] - q[0], q[7] - q[1]);
      const b = dir(n[2] - n[0], n[3] - n[1], n[6] - n[0], n[7] - n[1]);
      expect((Math.acos(Math.min(1, a[0] * b[0] + a[1] * b[1])) * 180) / Math.PI).toBeLessThanOrEqual(1);
    });
  });

  it("Ablehnungen: Toleranz ≤ 0, unbekannte Form, gesperrte Form (außer force)", async () => {
    const { api } = setup();
    const id = await addJagged(api);
    expect(await api.call("shape.smooth", { id, tolerance: 0 })).toMatchObject({ ok: false });
    expect(await api.call("shape.smooth", { id: "gibt-es-nicht", tolerance: 0.001 })).toMatchObject({
      ok: false,
    });
    await api.call("shape.lock", { id, size: true });
    expect(await api.call("shape.smooth", { id, tolerance: 0.001 })).toMatchObject({
      ok: false,
      error: { code: "rejected" },
    });
    expect(await api.call("shape.smooth", { id, tolerance: 0.001, force: true })).toMatchObject({ ok: true });
  });
});

/** 100 × 100 px: schwarzer Ring R = 40, r = 20 um (50, 50), Abdeckung per 8 × 8-Überabtastung */
function ring(): RgbaImage {
  const n = 100;
  const data = new Uint8ClampedArray(n * n * 4);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      let c = 0;
      for (let a = 0; a < 8; a++)
        for (let b = 0; b < 8; b++) {
          const d = Math.hypot(i + (a + 0.5) / 8 - 50, j + (b + 0.5) / 8 - 50);
          if (d < 40 && d > 20) c++;
        }
      const g = Math.round(255 * (1 - c / 64));
      const p = 4 * (j * n + i);
      data[p] = data[p + 1] = data[p + 2] = g;
      data[p + 3] = 255;
    }
  return { width: n, height: n, data };
}

describe("image.trace mit smooth", () => {
  it("Ring: je Kreis vier Bogenstücke (8 Knoten); ohne smooth die Kurvenanpassung aus Task_45 (andere Knotenzahl)", async () => {
    const d = {
      ...scene({ domain: { width: 1, height: 0.5 }, grid: { nx: 100, ny: 50 }, shapes: [] }),
      materials: { ...MAT },
    } as SceneDocument;
    const host = new HeadlessHost(d);
    (host as ApiHost).decodeImage = async () => ring();
    const api = new HeatApi(host);
    host.attach(api);
    await host.ready();
    await api.call("image.add", {
      src: "clipart:sun",
      x: "0.5 m",
      y: "0.25 m",
      width: "0.2 m",
      height: "0.2 m",
      id: "N1",
    });
    const on = await api.call("image.trace", { id: "N1", dryRun: true, smooth: true, detail: 1.5 });
    const off = await api.call("image.trace", { id: "N1", dryRun: true, detail: 1.5 });
    if (!on.ok || !off.ok) throw new Error("image.trace");
    const nOn = (on.value as { trace: { nodes: number; holes: number } }).trace;
    const nOff = (off.value as { trace: { nodes: number } }).trace;
    expect(nOn).toMatchObject({ nodes: 8, holes: 1 });
    expect(nOff.nodes).not.toBe(8);
  });
});
