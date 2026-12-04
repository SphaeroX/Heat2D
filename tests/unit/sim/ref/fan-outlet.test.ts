import { describe, expect, it } from "vitest";
import type { FanOutlet, Geometry, Shape } from "../../../../src/core/scene/types";
import { sceneFans } from "../../../../src/sim/flow-scene";
import { fanNodes } from "../../../../src/sim/gpu/convection";
import { addFanForce } from "../../../../src/sim/ref/convection";
import {
  buildFlowGeometry,
  createFlowState,
  type FlowSideBc,
  type FlowState,
  NODE,
  stepFlow,
  uIndex,
  vIndex,
} from "../../../../src/sim/ref/flow";
import { divergenceStats, openFlowProblem } from "../../../../src/sim/ref/flow-analysis";
import type { Side } from "../../../../src/sim/ref/problem";
import { scene } from "../raster/helpers";

// Task_30, Physik der wählbaren Blasrichtung im f64-Löser (Aufarbeitung docs/research/Task_30-ausstroemrichtung.md,
// Abschnitt 5). Orakel: geschlossene Formel des Kanals mit Ventilator über den ganzen Querschnitt
// c = √((κL_f)² + 2κL_f·U) − κL_f, κ = 1/(2Δt); Transpositions-Symmetrie; Massenerhaltung.

const RHO = 1.2;
const MU = 1.8e-5;
const D = 0.01;

function fan(
  geometry: Geometry,
  x: number,
  y: number,
  speed: number,
  outlet?: FanOutlet,
  rotation = 0,
): Shape {
  return {
    id: "fan",
    name: "Ventilator",
    geometry,
    transform: { x, y, rotation },
    material: "air",
    role: outlet ? { kind: "fan", speed, outlet } : { kind: "fan", speed },
  };
}

function run(nx: number, ny: number, bc: Record<Side, FlowSideBc>, s: Shape, dt: number, steps: number) {
  const pr = openFlowProblem({ nx, ny, dx: D, dy: D }, RHO, MU, bc);
  const geo = buildFlowGeometry(pr);
  const st = createFlowState(geo);
  const doc = scene({ domain: { width: nx * D, height: ny * D }, grid: { nx, ny }, shapes: [s] });
  const fans = fanNodes({ nx, ny, dx: D, dy: D }, sceneFans(doc));
  if (!fans) throw new Error("kein Ventilator");
  const first: number[] = [];
  for (let k = 0; k < steps; k++) {
    const fu = new Float64Array(st.u.length);
    const fv = new Float64Array(st.v.length);
    addFanForce(geo.uKind, st.u, fans.uTarget, fans.uWeight, dt, fu);
    addFanForce(geo.vKind, st.v, fans.vTarget, fans.vWeight, dt, fv);
    stepFlow(pr, geo, st, dt, { tol: 1e-13, force: { u: fu, v: fv } });
    if (k === 0) first.push(...st.v);
  }
  return { pr, geo, st, first };
}

const c = (dt: number, L: number, U: number) => {
  const k = 1 / (2 * dt);
  return Math.sqrt((k * L) ** 2 + 2 * k * L * Math.abs(U)) - k * L;
};

const channel: Record<Side, FlowSideBc> = {
  west: { type: "slip" },
  east: { type: "slip" },
  south: { type: "outlet" },
  north: { type: "outlet" },
};

function freeV(st: FlowState, kind: Uint8Array): number[] {
  return [...st.v].filter((_, k) => kind[k] === NODE.free);
}

describe("analytischer Kanal hochkant 4 × 64, Ventilator über den ganzen Querschnitt", () => {
  // c hängt nicht von der Kanalbreite ab (gleichförmige Strömung) – 4 Zellen genügen und halten den Test kurz
  const rect = (L: number): Geometry => ({ kind: "rect", width: 0.04, height: L });
  const cases: [number, number, number, number, number][] = [
    [0.01, 0.1, 0.3, 3000, 0.291502622129181],
    [0.005, 0.2, 0.3, 3000, 0.297783130184438],
    [0.01, 0.05, 0.5, 4000, 0.458039891549808],
  ];
  for (const [dt, L, U, steps, want] of cases)
    it(`Δt = ${dt}, L_f = ${L}, U = ${U}: v ≡ ${want}`, () => {
      expect(c(dt, L, U)).toBeCloseTo(want, 14);
      const r = run(4, 64, channel, fan(rect(L), 0.02, 0.32, U, { edge: 1 }), dt, steps);
      for (const v of freeV(r.st, r.geo.vKind)) expect(Math.abs(v / want - 1)).toBeLessThan(1e-9);
      // Volumenstrom je Querschnitt = c·H
      for (const j of [0, 10, 32, 64]) {
        let q = 0;
        for (let i = 0; i < 4; i++) q += (r.st.v[vIndex(4, i, j)] as number) * D;
        expect(Math.abs(q / (want * 0.04) - 1)).toBeLessThan(1e-12);
      }
      expect(divergenceStats(r.geo, r.st.u, r.st.v).maxAbs).toBeLessThan(1e-12);
    }, 60_000);

  it("erster Schritt v¹ = U·L_f/(2L); Kante 3 und U < 0 blasen nach unten; { angle: π/2 } = { edge: 1 }", () => {
    const one = run(4, 64, channel, fan(rect(0.1), 0.02, 0.32, 0.3, { edge: 1 }), 0.01, 1);
    for (const v of freeV(one.st, one.geo.vKind)) expect(Math.abs(v - 0.0234375)).toBeLessThan(1e-9);
    const want = -0.291502622129181;
    for (const s of [
      fan(rect(0.1), 0.02, 0.32, 0.3, { edge: 3 }),
      fan(rect(0.1), 0.02, 0.32, -0.3, { edge: 1 }),
    ]) {
      const r = run(4, 64, channel, s, 0.01, 3000);
      for (const v of freeV(r.st, r.geo.vKind)) expect(Math.abs(v / want - 1)).toBeLessThan(1e-9);
    }
    const a = run(4, 64, channel, fan(rect(0.1), 0.02, 0.32, 0.3, { angle: Math.PI / 2 }), 0.01, 200);
    const e = run(4, 64, channel, fan(rect(0.1), 0.02, 0.32, 0.3, { edge: 1 }), 0.01, 200);
    for (let k = 0; k < a.st.v.length; k++)
      expect(Math.abs((a.st.v[k] as number) - (e.st.v[k] as number))).toBeLessThan(1e-15);
  }, 60_000);
});

const box: Record<Side, FlowSideBc> = {
  west: { type: "wall" },
  east: { type: "wall" },
  south: { type: "wall" },
  north: { type: "wall" },
};

describe("gedrehter Referenzfall (Transposition)", () => {
  it("Kasten 48 × 32 ohne outlet = transponierter Kasten 32 × 48 mit { edge: 1 }, 300 Schritte", () => {
    const U = 0.3;
    const A = run(48, 32, box, fan({ kind: "rect", width: 0.1, height: 0.06 }, 0.2, 0.15, U), 0.01, 300);
    const B = run(
      32,
      48,
      box,
      fan({ kind: "rect", width: 0.06, height: 0.1 }, 0.15, 0.2, U, { edge: 1 }),
      0.01,
      300,
    );
    let m = 0;
    for (let j = 0; j < 32; j++)
      for (let i = 0; i <= 48; i++)
        m = Math.max(
          m,
          Math.abs((A.st.u[uIndex(48, i, j)] as number) - (B.st.v[vIndex(32, j, i)] as number)),
        );
    expect(m).toBeLessThan(1e-12 * U);
    for (const r of [A, B]) expect(divergenceStats(r.geo, r.st.u, r.st.v).maxAbs).toBeLessThan(1e-12);
    // geschlossener Kasten: kein Netto-Volumenstrom durch eine senkrechte Schnittlinie
    for (const i of [10, 24, 40]) {
      let q = 0;
      for (let j = 0; j < 32; j++) q += (A.st.u[uIndex(48, i, j)] as number) * D;
      expect(Math.abs(q)).toBeLessThan(1e-14);
    }
  });

  it("45° im Quadrat: u(i, j) = v(j, i)", () => {
    const r = run(
      32,
      32,
      box,
      fan({ kind: "rect", width: 0.08, height: 0.08 }, 0.12, 0.12, 0.3, { angle: Math.PI / 4 }),
      0.01,
      200,
    );
    let m = 0;
    for (let j = 0; j < 32; j++)
      for (let i = 0; i <= 32; i++)
        m = Math.max(
          m,
          Math.abs((r.st.u[uIndex(32, i, j)] as number) - (r.st.v[vIndex(32, j, i)] as number)),
        );
    expect(m).toBeLessThan(1e-12);
    expect(Math.max(...r.st.u.map(Math.abs))).toBeGreaterThan(0.01);
  });
});

describe("echte Form und schräge Richtung", () => {
  for (const dir of [Math.PI / 6, (2 * Math.PI) / 3, 1])
    it(`Ellipse 30° gedreht, Richtung ${dir.toFixed(3)} rad: endlich, beschränkt, quellenfrei`, () => {
      const U = 0.3;
      const s = fan(
        { kind: "ellipse", width: 0.16, height: 0.08 },
        0.24,
        0.24,
        U,
        { angle: dir - Math.PI / 6 },
        Math.PI / 6,
      );
      const r = run(48, 48, box, s, 0.01, 1500);
      const all = [...r.st.u, ...r.st.v];
      expect(all.every(Number.isFinite)).toBe(true);
      expect(Math.max(...all.map(Math.abs))).toBeLessThan(1.5 * U);
      expect(divergenceStats(r.geo, r.st.u, r.st.v).maxAbs).toBeLessThan(1e-12);
    }, 60_000);
});
