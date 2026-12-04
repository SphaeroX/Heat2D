import { describe, expect, it } from "vitest";
import { localToWorld } from "../../../../src/core/scene/geometry";
import {
  edgeCount,
  edgeNormalAngle,
  edgeSegment,
  ellipseNormalAngle,
  fanDirection,
  localContains,
  nearestEdge,
  normalizeAngle,
  outletLocalAngle,
  pickOutlet,
} from "../../../../src/core/scene/outlet";
import { flipShape } from "../../../../src/core/scene/rotate";
import type { FanOutlet, Geometry, Shape } from "../../../../src/core/scene/types";

// Task_30, Geometrie der Austrittsfläche (Aufarbeitung docs/research/Task_30-ausstroemrichtung.md, 2.1 und 3).
// Orakel: Kantennummerierung des Rechtecks, Probe „Kantenmitte ± ε·n außerhalb/innerhalb“, Ellipsennormale
// α = atan2(v/b², u/a²) (Zahlenbeispiel a = 2, b = 1, t = 45° → atan 2).

const deg = (a: number) => (a * 180) / Math.PI;
const rect: Geometry = { kind: "rect", width: 0.4, height: 0.2 };
const ell: Geometry = { kind: "ellipse", width: 4, height: 2 };
const ccw: Geometry = {
  kind: "polygon",
  points: [
    [0, 0],
    [2, 0],
    [2, 1],
    [1, 1],
    [1, 2],
    [0, 2],
  ],
};
const cw: Geometry = {
  kind: "polygon",
  points: [...(ccw as { points: readonly (readonly [number, number])[] }).points].reverse(),
};

function fan(geometry: Geometry, rotation = 0, outlet?: FanOutlet): Shape {
  return {
    id: "f",
    name: "F",
    geometry,
    transform: { x: 1, y: 2, rotation },
    material: "luft",
    role: outlet ? { kind: "fan", speed: 1, outlet } : { kind: "fan", speed: 1 },
  };
}

function probe(g: Geometry) {
  const n = edgeCount(g);
  for (let i = 0; i < n; i++) {
    const seg = edgeSegment(g, i);
    if (!seg) throw new Error("Kante fehlt");
    const [[ax, ay], [bx, by]] = seg;
    const a = edgeNormalAngle(g, i);
    const e = 1e-6;
    const mx = (ax + bx) / 2;
    const my = (ay + by) / 2;
    expect(localContains(g, mx + e * Math.cos(a), my + e * Math.sin(a)), `Kante ${i} außen`).toBe(false);
    expect(localContains(g, mx - e * Math.cos(a), my - e * Math.sin(a)), `Kante ${i} innen`).toBe(true);
  }
}

describe("Kanten und äußere Normalen", () => {
  it("Rechteck: 0 = +x, 1 = +y, 2 = −x, 3 = −y", () => {
    expect(edgeCount(rect)).toBe(4);
    const want = [0, 90, 180, -90];
    for (let i = 0; i < 4; i++) expect(deg(edgeNormalAngle(rect, i))).toBeCloseTo(want[i] as number, 10);
    probe(rect);
  });

  it("Polygon gegen und im Uhrzeigersinn: äußere Normalen, konkaves L", () => {
    expect(edgeCount(ccw)).toBe(6);
    probe(ccw);
    probe(cw);
    // Kante 0 von (0,0) nach (2,0) zeigt nach unten
    expect(deg(edgeNormalAngle(ccw, 0))).toBeCloseTo(-90, 10);
    // im Uhrzeigersinn: Kante 4 = (2,0) → (0,0), dieselbe Strecke, dieselbe Normale
    expect(deg(edgeNormalAngle(cw, 4))).toBeCloseTo(-90, 10);
  });

  it("Pfad: gerade Segmente sind Kanten, auch mit Loch (Normale vom Material weg)", () => {
    const ring: Geometry = {
      kind: "path",
      contours: [
        [
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1],
        ],
        [
          [-0.5, -0.5],
          [0.5, -0.5],
          [0.5, 0.5],
          [-0.5, 0.5],
        ],
      ],
    };
    expect(edgeCount(ring)).toBe(8);
    probe(ring);
    // Lochkante unten (Segment 4): Normale zeigt ins Loch, also nach oben
    expect(deg(edgeNormalAngle(ring, 4))).toBeCloseTo(90, 10);
    const curved: Geometry = {
      kind: "path",
      contours: [
        [
          [0, 0, 0, 0, 0.5, -0.5],
          [1, 0, -0.5, -0.5, 0, 0],
          [1, 1],
          [0, 1],
        ],
      ],
    };
    expect(edgeSegment(curved, 0)).toBeNull();
    expect(edgeSegment(curved, 1)).not.toBeNull();
    expect(() => edgeNormalAngle(curved, 0)).toThrow();
  });

  it("Ellipse a = 2, b = 1, Randpunkt t = 45°: α = atan 2; Kreis radial; Mittelpunkt → null", () => {
    expect(edgeCount(ell)).toBe(0);
    const t = Math.PI / 4;
    expect(deg(ellipseNormalAngle(ell, [2 * Math.cos(t), Math.sin(t)]) as number)).toBeCloseTo(63.4349488, 6);
    const circle: Geometry = { kind: "ellipse", width: 2, height: 2 };
    expect(ellipseNormalAngle(circle, [0.3, 0.4]) as number).toBeCloseTo(Math.atan2(0.4, 0.3), 12);
    expect(ellipseNormalAngle(ell, [0, 0])).toBeNull();
  });
});

describe("Blasrichtung", () => {
  it("ohne outlet = Drehung; Kante i → Drehung + i·90°; Winkel lokal", () => {
    for (const th of [0, 0.3, -2]) {
      expect(fanDirection(fan(rect, th))).toBeCloseTo(th, 12);
      for (let i = 0; i < 4; i++)
        expect(normalizeAngle(fanDirection(fan(rect, th, { edge: i })) - th - (i * Math.PI) / 2)).toBeCloseTo(
          0,
          12,
        );
      expect(fanDirection(fan(ell, th, { angle: 1 }))).toBeCloseTo(th + 1, 12);
    }
    expect(outletLocalAngle(rect, undefined)).toBe(0);
    expect(normalizeAngle(3 * Math.PI)).toBeCloseTo(Math.PI, 12);
    expect(normalizeAngle(-Math.PI)).toBeCloseTo(Math.PI, 12);
  });
});

describe("nächste Kante zum Zeiger", () => {
  const s = fan(rect, 0.4);
  const w = (u: number, v: number) => localToWorld(s.transform, [u, v]);

  it("nahe Kantenmitte, an der Ecke (Voronoi), außerhalb der Toleranz", () => {
    expect(nearestEdge(s, w(0.21, 0.01), 0.02)).toBe(0);
    expect(nearestEdge(s, w(0, 0.105), 0.02)).toBe(1);
    expect(nearestEdge(s, w(-0.2, -0.04), 0.02)).toBe(2);
    // außerhalb der Ecke (0,2 | 0,1): weiter nach rechts als nach oben → Kante 0
    expect(nearestEdge(s, w(0.215, 0.105), 0.02)).toBe(0);
    expect(nearestEdge(s, w(0.205, 0.115), 0.02)).toBe(1);
    expect(nearestEdge(s, w(0.3, 0), 0.02)).toBeNull();
  });

  it("pickOutlet: Kante bei Rechteck/Polygon, Normale bei Ellipse mit Einrasten, innen nur im Modus", () => {
    expect(pickOutlet(s, w(0.199, 0.05), 0.01)).toEqual({ edge: 0 });
    expect(pickOutlet(s, w(0.05, 0.02), 0.01)).toBeNull();
    expect(pickOutlet(s, w(0.05, 0.02), 0.01, { inside: true })).toEqual({ edge: 1 });
    const e = fan(ell, 0);
    const we = (u: number, v: number) => localToWorld(e.transform, [u, v]);
    const t = Math.PI / 4;
    const p = pickOutlet(e, we(2 * Math.cos(t), Math.sin(t)), 0.05, { snap: "none" }) as { angle: number };
    expect(deg(p.angle)).toBeCloseTo(63.4349488, 6);
    // nahe der Hauptachse (3° neben +y) rastet auf 90°
    const t2 = Math.PI / 2 - 0.02;
    const q = pickOutlet(e, we(2 * Math.cos(t2), Math.sin(t2)), 0.05) as { angle: number };
    expect(deg(q.angle)).toBeCloseTo(90, 10);
    const r = pickOutlet(e, we(2 * Math.cos(t), Math.sin(t)), 0.05, { snap: "step15" }) as { angle: number };
    expect(deg(r.angle)).toBeCloseTo(60, 10);
    expect(pickOutlet(e, we(0, 0), 0.05, { inside: true })).toBeNull();
    expect(pickOutlet(e, we(3, 0), 0.05)).toBeNull();
  });
});

describe("Spiegeln (Task_27) mit gewählter Austrittsfläche", () => {
  // Orakel: gespiegelte Blasrichtung ψ' = π − ψ (waagerecht) bzw. −ψ (senkrecht), aus Platzierung und Rolle
  const shapes: [string, Geometry, FanOutlet][] = [
    ["Rechteck Kante 1", { kind: "rect", width: 0.2, height: 0.1 }, { edge: 1 }],
    ["Rechteck Kante 0", { kind: "rect", width: 0.2, height: 0.1 }, { edge: 0 }],
    ["Rechteck Kante 3", { kind: "rect", width: 0.2, height: 0.1 }, { edge: 3 }],
    ["Polygon Kante 1", ccw, { edge: 1 }],
    ["Ellipse Winkel", { kind: "ellipse", width: 0.2, height: 0.1 }, { angle: 0.7 }],
  ];
  for (const [name, g, o] of shapes)
    for (const axis of ["h", "v"] as const)
      it(`${name}, ${axis}`, () => {
        const s = fan(g, 0.4, o);
        const pl = flipShape(s, axis, [0, 0]);
        const f: Shape = { ...s, geometry: pl.geometry, transform: pl.transform, role: pl.role ?? s.role };
        const psi = fanDirection(s);
        const want = axis === "h" ? Math.PI - psi : -psi;
        const got = fanDirection(f);
        expect(Math.cos(got)).toBeCloseTo(Math.cos(want), 12);
        expect(Math.sin(got)).toBeCloseTo(Math.sin(want), 12);
      });
});
