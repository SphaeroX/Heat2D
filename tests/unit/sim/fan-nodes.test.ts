import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { shapeArea } from "../../../src/core/scene/geometry";
import { parseScene } from "../../../src/core/scene/serialize";
import type { FanOutlet, Geometry, SceneDocument, Shape } from "../../../src/core/scene/types";
import { sceneFans } from "../../../src/sim/flow-scene";
import { type FanSpec, fanNodes } from "../../../src/sim/gpu/convection";
import type { FanNodes } from "../../../src/sim/ref/convection";
import { uIndex, vIndex } from "../../../src/sim/ref/flow";
import { scene } from "./raster/helpers";

// Task_30, Knotengewichte der Ventilatoren (Aufarbeitung 4.1, 5.5): Rechtecke ohne outlet bitgleich zur
// dokumentierten 4×4-Regel (hier unabhängig ausgeschrieben), Ziele aus der Blasrichtung, echte Form als Maske
// (Flächenorakel Σ w·ΔxΔy gegen die analytische Fläche).

/** Die bis Task_29 gültige Regel, unabhängig nachgeschrieben (Rechteck in Rahmenlage, Ziel entlang angle) */
function legacy(grid: { nx: number; ny: number; dx: number; dy: number }, fans: FanSpec[]): FanNodes {
  const { nx, ny, dx, dy } = grid;
  const out: FanNodes = {
    uTarget: new Float64Array((nx + 1) * ny),
    uWeight: new Float64Array((nx + 1) * ny),
    vTarget: new Float64Array(nx * (ny + 1)),
    vWeight: new Float64Array(nx * (ny + 1)),
  };
  for (const f of fans) {
    const c = Math.cos(f.angle);
    const s = Math.sin(f.angle);
    const cover = (x0: number, y0: number) => {
      let hit = 0;
      for (let a = 0; a < 4; a++)
        for (let b = 0; b < 4; b++) {
          const px = x0 + ((a + 0.5) / 4 - 0.5) * dx - f.x;
          const py = y0 + ((b + 0.5) / 4 - 0.5) * dy - f.y;
          if (Math.abs(px * c + py * s) <= f.length / 2 && Math.abs(-px * s + py * c) <= f.width / 2) hit++;
        }
      return hit / 16;
    };
    for (let j = 0; j <= ny; j++)
      for (let i = 0; i <= nx; i++) {
        if (j < ny) {
          const w = cover(i * dx, (j + 0.5) * dy);
          const k = uIndex(nx, i, j);
          if (w > (out.uWeight[k] as number)) {
            out.uWeight[k] = w;
            out.uTarget[k] = f.speed * Math.cos(f.angle);
          }
        }
        if (i < nx) {
          const w = cover((i + 0.5) * dx, j * dy);
          const k = vIndex(nx, i, j);
          if (w > (out.vWeight[k] as number)) {
            out.vWeight[k] = w;
            out.vTarget[k] = f.speed * Math.sin(f.angle);
          }
        }
      }
  }
  return out;
}

const gridOf = (d: SceneDocument) => ({
  nx: d.grid.nx,
  ny: d.grid.ny,
  dx: d.domain.width / d.grid.nx,
  dy: d.domain.height / d.grid.ny,
});

function fanShape(
  geometry: Geometry,
  x: number,
  y: number,
  rotation: number,
  speed = 0.4,
  outlet?: FanOutlet,
): Shape {
  return {
    id: `f${Math.random()}`,
    name: "Ventilator",
    geometry,
    transform: { x, y, rotation },
    material: "air",
    role: outlet ? { kind: "fan", speed, outlet } : { kind: "fan", speed },
  };
}

const area = (n: FanNodes, g: { dx: number; dy: number }) => ({
  u: n.uWeight.reduce((s, w) => s + w, 0) * g.dx * g.dy,
  v: n.vWeight.reduce((s, w) => s + w, 0) * g.dx * g.dy,
});

describe("Rückwärtskompatibilität", () => {
  it("Kühlkörper-Beispiel und gedrehtes Rechteck ohne outlet: Gewichte und Ziele bitgleich", () => {
    const dir = resolve(import.meta.dirname, "../../../src/core/scene/examples");
    const ex = parseScene(readFileSync(resolve(dir, "kuehlkoerper-ventilator.json"), "utf8"));
    const g = gridOf(ex);
    expect(fanNodes(g, sceneFans(ex))).toEqual(legacy(g, sceneFans(ex)));
    const d = scene({
      grid: { nx: 40, ny: 30 },
      shapes: [fanShape({ kind: "rect", width: 0.3, height: 0.1 }, 0.5, 0.4, 0.7)],
    });
    const gd = gridOf(d);
    const fans = sceneFans(d);
    expect(fans[0]?.direction).toBeUndefined();
    expect(fans[0]?.region).toBeUndefined();
    expect(fanNodes(gd, fans)).toEqual(legacy(gd, fans));
  });
});

describe("Ziele aus der Blasrichtung", () => {
  const g0 = { nx: 40, ny: 40, dx: 0.025, dy: 0.025 };
  const rect: Geometry = { kind: "rect", width: 0.2, height: 0.1 };
  const cases: [FanOutlet, number][] = [
    [{ edge: 0 }, 0],
    [{ edge: 1 }, Math.PI / 2],
    [{ edge: 2 }, Math.PI],
    [{ edge: 3 }, -Math.PI / 2],
    [{ angle: 1 }, 1],
  ];
  for (const [o, a] of cases)
    it(`outlet ${JSON.stringify(o)}, Drehung 0,3: ψ = 0,3 + ${a.toFixed(3)}`, () => {
      const d = scene({ grid: { nx: 40, ny: 40 }, shapes: [fanShape(rect, 0.5, 0.5, 0.3, 0.4, o)] });
      const n = fanNodes(g0, sceneFans(d)) as FanNodes;
      const psi = 0.3 + a;
      let checked = 0;
      n.uWeight.forEach((w, k) => {
        if (w > 0) {
          expect(n.uTarget[k]).toBeCloseTo(0.4 * Math.cos(psi), 14);
          checked++;
        }
      });
      n.vWeight.forEach((w, k) => {
        if (w > 0) expect(n.vTarget[k]).toBeCloseTo(0.4 * Math.sin(psi), 14);
      });
      expect(checked).toBeGreaterThan(10);
    });

  it("Rechteck um 90° mit { edge: 3 } = ungedreht mit vertauschten Seiten ohne outlet", () => {
    const a = scene({
      grid: { nx: 40, ny: 40 },
      shapes: [
        fanShape({ kind: "rect", width: 0.06, height: 0.14 }, 0.5125, 0.4875, Math.PI / 2, 0.4, { edge: 3 }),
      ],
    });
    const b = scene({
      grid: { nx: 40, ny: 40 },
      shapes: [fanShape({ kind: "rect", width: 0.14, height: 0.06 }, 0.5125, 0.4875, 0)],
    });
    const na = fanNodes(g0, sceneFans(a)) as FanNodes;
    const nb = fanNodes(g0, sceneFans(b)) as FanNodes;
    expect(na.uWeight).toEqual(nb.uWeight);
    expect(na.vWeight).toEqual(nb.vWeight);
    for (let k = 0; k < na.uTarget.length; k++)
      expect(Math.abs((na.uTarget[k] as number) - (nb.uTarget[k] as number))).toBeLessThan(1e-15);
    for (let k = 0; k < na.vTarget.length; k++)
      expect(Math.abs((na.vTarget[k] as number) - (nb.vTarget[k] as number))).toBeLessThan(1e-15);
  });
});

describe("Maske = echte Form (Flächenorakel)", () => {
  it("Rechteck auf Zellgrenzen exakt", () => {
    const g = { nx: 40, ny: 40, dx: 0.01, dy: 0.01 };
    const s = fanShape({ kind: "rect", width: 0.08, height: 0.06 }, 0.2, 0.2, 0, 0.4, { edge: 1 });
    const n = fanNodes(g, sceneFans(scene({ grid: { nx: 40, ny: 40 }, shapes: [s] }))) as FanNodes;
    const A = area(n, g);
    expect(Math.abs(A.u / shapeArea(s) - 1)).toBeLessThan(1e-12);
    expect(Math.abs(A.v / shapeArea(s) - 1)).toBeLessThan(1e-12);
  });

  it("Ellipse 8 × 4 Zellen Halbachsen, 30° (Hüllrechteck läge bei +27 %) und Dreieck: 1 %", () => {
    const g = { nx: 48, ny: 48, dx: 0.01, dy: 0.01 };
    const e = fanShape({ kind: "ellipse", width: 0.16, height: 0.08 }, 0.24, 0.24, Math.PI / 6);
    const ne = fanNodes(g, sceneFans(scene({ grid: { nx: 48, ny: 48 }, shapes: [e] }))) as FanNodes;
    const Ae = area(ne, g);
    expect(Math.abs(Ae.u / shapeArea(e) - 1)).toBeLessThan(0.01);
    expect(Math.abs(Ae.v / shapeArea(e) - 1)).toBeLessThan(0.01);
    const t = fanShape(
      {
        kind: "polygon",
        points: [
          [0, 0],
          [0.15, 0.02],
          [0.03, 0.12],
        ],
      },
      0.1,
      0.1,
      0.4,
    );
    const nt = fanNodes(g, sceneFans(scene({ grid: { nx: 48, ny: 48 }, shapes: [t] }))) as FanNodes;
    const At = area(nt, g);
    expect(Math.abs(At.u / shapeArea(t) - 1)).toBeLessThan(0.01);
    expect(Math.abs(At.v / shapeArea(t) - 1)).toBeLessThan(0.01);
  });

  it("Pfad mit Loch: Fläche ohne Loch", () => {
    const g = { nx: 48, ny: 48, dx: 0.01, dy: 0.01 };
    const ring = fanShape(
      {
        kind: "path",
        contours: [
          [
            [-0.1, -0.1],
            [0.1, -0.1],
            [0.1, 0.1],
            [-0.1, 0.1],
          ],
          [
            [-0.05, -0.05],
            [0.05, -0.05],
            [0.05, 0.05],
            [-0.05, 0.05],
          ],
        ],
      },
      0.24,
      0.24,
      0.2,
    );
    const n = fanNodes(g, sceneFans(scene({ grid: { nx: 48, ny: 48 }, shapes: [ring] }))) as FanNodes;
    const A = area(n, g);
    expect(Math.abs(A.u / shapeArea(ring) - 1)).toBeLessThan(0.02);
    expect(Math.abs(A.v / shapeArea(ring) - 1)).toBeLessThan(0.02);
  });
});
