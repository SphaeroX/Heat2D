// Abgeschlossene Fluidtaschen im Druckoperator (Task_14, Befund „Heizkörper unter dem Fenster“): jedes
// geschlossene Teilgebiet außer dem Hauptgebiet eines auslasslosen Problems wird an einer Zelle verankert;
// die Projektion bleibt in allen Teilgebieten quellenfrei.
import { describe, expect, it } from "vitest";
import {
  anchorClosedPockets,
  buildFlowGeometry,
  createFlowState,
  NODE,
  project,
} from "../../../../src/sim/ref/flow";
import { divergenceStats, openFlowProblem } from "../../../../src/sim/ref/flow-analysis";
import { rng } from "./helpers/oracles";

/** Kanal mit einem Festkörperring (Rahmen 1 Zelle breit), der eine Fluidtasche einschließt. */
function ringChannel(outlet: boolean) {
  const nx = 24;
  const ny = 16;
  const pr = openFlowProblem({ nx, ny, dx: 0.01, dy: 0.01 }, 1.2, 1.8e-5, {
    west: outlet ? { type: "inlet", velocity: 0.1 } : { type: "wall" },
    east: outlet ? { type: "outlet" } : { type: "wall" },
    south: { type: "wall" },
    north: { type: "wall" },
  });
  const solid = (i: number, j: number) => {
    const p = j * nx + i;
    pr.fluid[p] = 0;
    pr.thetaU[j * (nx + 1) + i] = 0;
    pr.thetaU[j * (nx + 1) + i + 1] = 0;
    pr.thetaV[j * nx + i] = 0;
    pr.thetaV[(j + 1) * nx + i] = 0;
  };
  for (let i = 8; i <= 15; i++) {
    solid(i, 4);
    solid(i, 11);
  }
  for (let j = 4; j <= 11; j++) {
    solid(8, j);
    solid(15, j);
  }
  return { pr, nx, ny };
}

describe("Verankerung abgeschlossener Fluidtaschen", () => {
  it("mit Auslass: die Tasche bekommt genau einen Anker, das Problem ist nicht singulär", () => {
    const { pr, nx } = ringChannel(true);
    const geo = buildFlowGeometry(pr);
    expect(geo.singular).toBe(false);
    const inside: number[] = [];
    for (let j = 5; j <= 10; j++) for (let i = 9; i <= 14; i++) inside.push(j * nx + i);
    const anchors = inside.filter((p) => (geo.level.s0[p] as number) > 0);
    expect(anchors.length).toBe(1);
  });

  it("ohne Auslass: Hauptgebiet bleibt singulär (Mittelwert), Tasche verankert", () => {
    const { pr, nx } = ringChannel(false);
    const geo = buildFlowGeometry(pr);
    expect(geo.singular).toBe(true);
    let anchors = 0;
    for (let p = 0; p < geo.level.s0.length; p++) if ((geo.level.s0[p] as number) > 0) anchors++;
    expect(anchors).toBe(1);
    const p = geo.level.s0.findIndex((x) => x > 0);
    const i = p % nx;
    const j = Math.floor(p / nx);
    expect(i >= 9 && i <= 14 && j >= 5 && j <= 10).toBe(true);
  });

  it("Projektion bleibt in Hauptgebiet und Tasche quellenfrei", () => {
    const { pr } = ringChannel(false);
    const geo = buildFlowGeometry(pr);
    const st = createFlowState(geo);
    const r = rng(5);
    for (let k = 0; k < st.u.length; k++) if (geo.uKind[k] === NODE.free) st.u[k] = r() - 0.5;
    for (let k = 0; k < st.v.length; k++) if (geo.vKind[k] === NODE.free) st.v[k] = r() - 0.5;
    project(pr, geo, st, 1);
    const d = divergenceStats(geo, st.u, st.v);
    expect(d.maxRel).toBeLessThan(1e-9);
  });

  it("ein einzelnes geschlossenes Gebiet bleibt unverankert (Hohlraum wie bisher)", () => {
    const nx = 4;
    const ny = 3;
    const active = new Uint8Array(nx * ny).fill(1);
    const wx = new Float64Array(nx * ny).fill(1);
    const wy = new Float64Array(nx * ny).fill(1);
    const s0 = new Float64Array(nx * ny);
    expect(anchorClosedPockets(nx, ny, active, wx, wy, s0, true)).toBe(true);
    expect([...s0].every((x) => x === 0)).toBe(true);
  });
});
