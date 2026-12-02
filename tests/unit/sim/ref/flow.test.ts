// f64-Referenz der Strömung (Task_13) gegen Orakel: Projektion (Divergenz, kein Durchfluss, Energie),
// Poiseuille (diskrete Parabel exakt), Taylor-Green (Ordnung), Energieabnahme in der geschlossenen Box.
// Orakel: docs/research/Task_13-stroemung-projektion.md, Abschnitt 4.
import { describe, expect, it } from "vitest";
import { rasterizeScene } from "../../../../src/sim/raster/raster-cpu";
import {
  buildFlowGeometry,
  createFlowState,
  type FlowProblem,
  type FlowSideBc,
  flowTimeStep,
  NODE,
  project,
  stepFlow,
  uIndex,
  vIndex,
} from "../../../../src/sim/ref/flow";
import {
  divergenceStats,
  flowProblemFromFields,
  kineticEnergy,
  openFlowProblem,
} from "../../../../src/sim/ref/flow-analysis";
import type { Side } from "../../../../src/sim/ref/problem";
import { scene, shape } from "../raster/helpers";
import { order, rng } from "./helpers/oracles";

const walls = (top: FlowSideBc = { type: "wall" }): Record<Side, FlowSideBc> => ({
  west: { type: "wall" },
  east: { type: "wall" },
  south: { type: "wall" },
  north: top,
});

/** Kanal 2 × 0,5 mit Kreis, Einlass West, Auslass Ost, Haftwände. */
function cylinderChannel(nx = 64, ny = 16): FlowProblem {
  const doc = scene({
    domain: { width: 2, height: 0.5 },
    grid: { nx, ny },
    shapes: [shape({ kind: "ellipse", width: 0.2, height: 0.2 }, { x: 0.5, y: 0.23 })],
  });
  return flowProblemFromFields(rasterizeScene(doc), 1, 0.01, {
    west: { type: "inlet", velocity: 1, profile: "parabolic" },
    east: { type: "outlet" },
    south: { type: "wall" },
    north: { type: "wall" },
  });
}

describe("Projektion mit Flächenanteilen", () => {
  it("macht ein Zufallsfeld quellenfrei und schließt Festkörperflächen", () => {
    const pr = cylinderChannel();
    const geo = buildFlowGeometry(pr);
    expect(geo.singular).toBe(false);
    // Kreis erzeugt Teilflächen und geschlossene Flächen
    const partial = [...geo.tu].filter((t) => t > 0 && t < 1).length;
    const closed = [...geo.uKind].filter((k) => k === NODE.solid).length;
    expect(partial).toBeGreaterThan(4);
    expect(closed).toBeGreaterThan(4);
    const st = createFlowState(geo);
    const r = rng(7);
    for (let k = 0; k < st.u.length; k++) if (geo.uKind[k] === NODE.free) st.u[k] = r() - 0.3;
    for (let k = 0; k < st.v.length; k++) if (geo.vKind[k] === NODE.free) st.v[k] = r() - 0.5;
    expect(divergenceStats(geo, st.u, st.v).maxRel).toBeGreaterThan(0.1);
    project(pr, geo, st, 0.01);
    const d = divergenceStats(geo, st.u, st.v);
    expect(d.maxRel).toBeLessThan(1e-10);
    for (let k = 0; k < st.u.length; k++) if (geo.tu[k] === 0) expect(st.u[k]).toBe(0);
    for (let k = 0; k < st.v.length; k++) if (geo.tv[k] === 0) expect(st.v[k]).toBe(0);
  });

  it("geschlossene Box (singulär): quellenfrei, Druck mittelwertfrei", () => {
    const pr = openFlowProblem({ nx: 32, ny: 24, dx: 1 / 32, dy: 1 / 24 }, 1, 0.01, walls());
    const geo = buildFlowGeometry(pr);
    expect(geo.singular).toBe(true);
    const st = createFlowState(geo);
    const r = rng(3);
    for (let k = 0; k < st.u.length; k++) if (geo.uKind[k] === NODE.free) st.u[k] = r() - 0.5;
    for (let k = 0; k < st.v.length; k++) if (geo.vKind[k] === NODE.free) st.v[k] = r() - 0.5;
    const e0 = kineticEnergy(pr, geo, st.u, st.v);
    project(pr, geo, st, 0.01);
    expect(divergenceStats(geo, st.u, st.v).maxRel).toBeLessThan(1e-10);
    // homogene Ränder: Projektion orthogonal in der θ-Norm → Energie sinkt (Aufarbeitung 3.3)
    expect(kineticEnergy(pr, geo, st.u, st.v)).toBeLessThan(e0);
    const mean = st.p.reduce((a, b) => a + b, 0) / st.p.length;
    expect(Math.abs(mean)).toBeLessThan(1e-9 * Math.max(...st.p.map(Math.abs)));
  });

  it("bleibt über Zeitschritte mit Hindernis quellenfrei", () => {
    const pr = cylinderChannel();
    const geo = buildFlowGeometry(pr);
    const st = createFlowState(geo);
    for (let n = 0; n < 20; n++) {
      stepFlow(pr, geo, st, flowTimeStep(pr, geo, st, 0.5, 0.01));
      expect(divergenceStats(geo, st.u, st.v).maxRel).toBeLessThan(1e-9);
    }
    // Volumenstrom am Auslass = Einlass
    const { nx, ny, dy } = geo;
    let qin = 0;
    let qout = 0;
    for (let j = 0; j < ny; j++) {
      qin += (geo.tu[uIndex(nx, 0, j)] as number) * (st.u[uIndex(nx, 0, j)] as number) * dy;
      qout += (geo.tu[uIndex(nx, nx, j)] as number) * (st.u[uIndex(nx, nx, j)] as number) * dy;
    }
    expect(qin).toBeCloseTo(0.5, 12);
    expect(Math.abs(qout - qin)).toBeLessThan(1e-10);
  });
});

describe("Poiseuille-Kanal", () => {
  it("erreicht die diskrete Parabel und das Druckgefälle exakt", () => {
    const nx = 48;
    const ny = 12;
    const H = 1;
    const h = H / ny;
    const mu = 0.2;
    const Um = 0.5;
    const pr = openFlowProblem({ nx, ny, dx: h, dy: h }, 1, mu, {
      west: { type: "inlet", velocity: Um, profile: "parabolic" },
      east: { type: "outlet" },
      south: { type: "wall" },
      north: { type: "wall" },
    });
    const geo = buildFlowGeometry(pr);
    const st = createFlowState(geo);
    const dt = flowTimeStep(pr, geo, st, 0.5);
    for (let n = 0; n < 3000; n++) stepFlow(pr, geo, st, dt);
    // diskrete stationäre Lösung (Aufgabe des Laplace mit Geist 2·0 − u): q = A(y(H − y) + h²/4)
    let s = 0;
    for (let j = 0; j < ny; j++) {
      const y = (j + 0.5) * h;
      s += (y * (H - y) + (h * h) / 4) * h;
    }
    const A = (Um * H) / s;
    let err = 0;
    for (const i of [(2 * nx) / 3, (3 * nx) / 4]) {
      for (let j = 0; j < ny; j++) {
        const y = (j + 0.5) * h;
        const q = A * (y * (H - y) + (h * h) / 4);
        err = Math.max(err, Math.abs((st.u[uIndex(nx, i, j)] as number) - q));
        expect(Math.abs(st.v[vIndex(nx, i, j)] as number)).toBeLessThan(1e-8);
      }
    }
    expect(err / (1.5 * Um)).toBeLessThan(1e-6);
    const j = ny / 2;
    const dpdx = ((st.p[j * nx + 33] as number) - (st.p[j * nx + 32] as number)) / h;
    expect(Math.abs(dpdx + 2 * A * mu) / (2 * A * mu)).toBeLessThan(1e-6);
    // kontinuierlicher Wert −12 μ U_m / H² bis auf O(h²)
    expect(Math.abs(dpdx + (12 * mu * Um) / (H * H)) / ((12 * mu * Um) / (H * H))).toBeLessThan(
      3 * (h / H) ** 2,
    );
  });
});

describe("Taylor-Green-Wirbel (Gleitwände)", () => {
  const exact = (x: number, y: number, t: number, nu: number) => {
    const e = Math.exp(-2 * nu * t);
    return [Math.sin(x) * Math.cos(y) * e, -Math.cos(x) * Math.sin(y) * e] as const;
  };
  function tgError(n: number, nu: number, T: number): number {
    const h = Math.PI / n;
    const slip: FlowSideBc = { type: "slip" };
    const pr = openFlowProblem({ nx: n, ny: n, dx: h, dy: h }, 1, nu, {
      west: slip,
      east: slip,
      south: slip,
      north: slip,
    });
    const geo = buildFlowGeometry(pr);
    const st = createFlowState(geo);
    for (let j = 0; j < n; j++)
      for (let i = 0; i <= n; i++) st.u[uIndex(n, i, j)] = exact(i * h, (j + 0.5) * h, 0, nu)[0];
    for (let j = 0; j <= n; j++)
      for (let i = 0; i < n; i++) st.v[vIndex(n, i, j)] = exact((i + 0.5) * h, j * h, 0, nu)[1];
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++)
        st.p[j * n + i] = 0.25 * (Math.cos(2 * (i + 0.5) * h) + Math.cos(2 * (j + 0.5) * h));
    const steps = Math.round(T / (0.25 * h));
    const dt = T / steps;
    for (let k = 0; k < steps; k++) stepFlow(pr, geo, st, dt);
    let e2 = 0;
    let c = 0;
    for (let j = 0; j < n; j++)
      for (let i = 1; i < n; i++) {
        e2 += ((st.u[uIndex(n, i, j)] as number) - exact(i * h, (j + 0.5) * h, T, nu)[0]) ** 2;
        c++;
      }
    for (let j = 1; j < n; j++)
      for (let i = 0; i < n; i++) {
        e2 += ((st.v[vIndex(n, i, j)] as number) - exact((i + 0.5) * h, j * h, T, nu)[1]) ** 2;
        c++;
      }
    return Math.sqrt(e2 / c);
  }

  it("konvergiert mit Ordnung ≥ 1,8 (L2, feste CFL)", () => {
    const errs = [16, 32, 64].map((n) => tgError(n, 0.01, 1));
    const o1 = order(errs[0] as number, errs[1] as number);
    const o2 = order(errs[1] as number, errs[2] as number);
    expect(errs[2]).toBeLessThan(5e-3);
    expect(o1).toBeGreaterThan(1.8);
    expect(o2).toBeGreaterThan(1.8);
  });
});

describe("Energie in der geschlossenen Box", () => {
  it("nimmt ohne Antrieb in jedem Schritt ab (mit Hindernis)", () => {
    const doc = scene({
      domain: { width: 1, height: 1 },
      grid: { nx: 32, ny: 32 },
      shapes: [shape({ kind: "rect", width: 0.2, height: 0.3 }, { x: 0.6, y: 0.45, rotation: 0.4 })],
    });
    const pr = flowProblemFromFields(rasterizeScene(doc), 1.2, 1e-3, walls());
    const geo = buildFlowGeometry(pr);
    const st = createFlowState(geo);
    const n = 32;
    const h = 1 / n;
    // Wirbel: u = sin(πx)cos(πy)…, auf das Fluid projiziert
    for (let j = 0; j < n; j++)
      for (let i = 0; i <= n; i++)
        if (geo.uKind[uIndex(n, i, j)] === NODE.free)
          st.u[uIndex(n, i, j)] = Math.sin(Math.PI * i * h) * Math.cos(Math.PI * (j + 0.5) * h);
    for (let j = 0; j <= n; j++)
      for (let i = 0; i < n; i++)
        if (geo.vKind[vIndex(n, i, j)] === NODE.free)
          st.v[vIndex(n, i, j)] = -Math.cos(Math.PI * (i + 0.5) * h) * Math.sin(Math.PI * j * h);
    project(pr, geo, st, 1);
    let e = kineticEnergy(pr, geo, st.u, st.v);
    for (let k = 0; k < 150; k++) {
      stepFlow(pr, geo, st, flowTimeStep(pr, geo, st, 0.5));
      const e1 = kineticEnergy(pr, geo, st.u, st.v);
      expect(e1).toBeLessThan(e);
      e = e1;
    }
  });
});
