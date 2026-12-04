// Task_44, Physik-Orakel: aus SVG importierte Körper rechnen wie gezeichnete. (1) Platte aus <rect> zwischen
// zwei festen Temperaturen: eindimensionale Leitung, Q′ = λ·ΔT·h/d_eff mit d_eff = d + Δx (feste Zellen tragen T
// in der Zellmitte). (2) Kreisring aus einem evenodd-Pfad: Zylinderwand Q′ = 2πλΔT/ln(r₂/r₁) (Incropera/DeWitt,
// Kap. 3.3) innerhalb derselben Toleranz wie das Pfad-Orakel aus Task_23, und gleich dem Ring aus pathFromEllipse.
import { describe, expect, it } from "vitest";
import { applyCommand } from "../../../src/core/scene/commands";
import { importCommand, planImport } from "../../../src/core/scene/import/outlines";
import { readSvg } from "../../../src/core/scene/import/svg";
import { pathFromEllipse, segmentsOf } from "../../../src/core/scene/path";
import type { PathNode, SceneDocument } from "../../../src/core/scene/types";
import { assembleProblem } from "../../../src/sim/raster/assemble";
import { rasterizeScene } from "../../../src/sim/raster/raster-cpu";
import { buildCoefficients } from "../../../src/sim/ref/coefficients";
import { solveSteady } from "../../../src/sim/ref/implicit";
import { scene, shape } from "./raster/helpers";

const K = 50;
const T1 = 353.15;
const T2 = 293.15;

/** Wärmestrom aus den Zellen fester Temperatur T₁ in freie Nachbarn (W/m) */
function heatFlow(doc: SceneDocument): number {
  const a = assembleProblem(doc, rasterizeScene(doc));
  const c = buildCoefficients(a.problem);
  const T = solveSteady(c, { tol: 1e-11, multigrid: {}, initial: a.T0 }).T;
  const { nx, ny } = c.grid;
  const hot = (p: number) => c.fixed[p] === 1 && Math.abs((c.fixedT[p] as number) - T1) < 1e-9;
  const free = (p: number) => c.fixed[p] !== 1;
  let Q = 0;
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const p = j * nx + i;
      if (i + 1 < nx) {
        const g = c.gx[j * (nx - 1) + i] as number;
        if (hot(p) && free(p + 1)) Q += g * ((T[p] as number) - (T[p + 1] as number));
        if (hot(p + 1) && free(p)) Q += g * ((T[p + 1] as number) - (T[p] as number));
      }
      if (j + 1 < ny) {
        const g = c.gy[p] as number;
        if (hot(p) && free(p + nx)) Q += g * ((T[p] as number) - (T[p + nx] as number));
        if (hot(p + nx) && free(p)) Q += g * ((T[p + nx] as number) - (T[p] as number));
      }
    }
  return Q;
}

function withImport(base: SceneDocument, svgText: string, index: number): SceneDocument {
  const plan = planImport(base, readSvg(svgText), {
    placement: { mode: "trueSize" },
    simplify: 0,
    groups: { "#000000": { material: "steel" } },
  });
  const { command } = importCommand(base, plan);
  const doc = applyCommand(base, command).doc;
  // importierte Form an die gewünschte Stelle der Zeichenreihenfolge
  const imported = doc.shapes.slice(base.shapes.length);
  const shapes = [...base.shapes];
  shapes.splice(index, 0, ...imported);
  return { ...doc, shapes };
}

describe("Importierte Platte zwischen zwei festen Temperaturen", () => {
  it("Q′ = λ·ΔT·h/(d + Δx) (10⁻⁶) und analytisch λ·ΔT·h/d innerhalb 2 %", () => {
    const W = 0.1;
    const H = 0.05;
    const nx = 100;
    const dx = W / nx;
    const base = scene({
      domain: { width: W, height: H },
      grid: { nx, ny: 50 },
      shapes: [
        shape(
          { kind: "rect", width: 0.02, height: H },
          { x: 0.01, y: H / 2 },
          { material: "steel", role: { kind: "fixed", temperature: T1 } },
        ),
        shape(
          { kind: "rect", width: 0.02, height: H },
          { x: 0.09, y: H / 2 },
          { material: "steel", role: { kind: "fixed", temperature: T2 } },
        ),
      ],
    });
    // Platte 60 mm × 50 mm, Datei 100 mm × 50 mm → mittig = x 20…80 mm
    const svgText = `<svg xmlns="http://www.w3.org/2000/svg" width="60mm" height="50mm" viewBox="0 0 60 50"><rect width="60" height="50"/></svg>`;
    const doc = withImport(base, svgText, 0);
    const Q = heatFlow(doc);
    const d = 0.06;
    expect(Math.abs(Q / ((K * (T1 - T2) * H) / (d + dx)) - 1)).toBeLessThan(1e-6);
    expect(Math.abs(Q / ((K * (T1 - T2) * H) / d) - 1)).toBeLessThan(0.02);
  });
});

describe("Importierter Kreisring (evenodd)", () => {
  const L = 0.12;
  const C = 0.06;
  const R1 = 0.02;
  const R2 = 0.05;
  const Q_EXACT = (2 * Math.PI * K * (T1 - T2)) / Math.log(R2 / R1);
  const ringBase = (ring: boolean) =>
    scene({
      domain: { width: L, height: L },
      grid: { nx: 256, ny: 256 },
      shapes: [
        shape(
          { kind: "rect", width: L, height: L },
          { x: C, y: C },
          { material: "steel", role: { kind: "fixed", temperature: T2 } },
        ),
        ...(ring
          ? [
              shape(
                {
                  kind: "path",
                  contours: [
                    ...pathFromEllipse(2 * R2, 2 * R2).contours,
                    ...pathFromEllipse(2 * R1, 2 * R1).contours,
                  ],
                },
                { x: C, y: C },
                { material: "steel" },
              ),
            ]
          : []),
        shape(
          pathFromEllipse(2 * R1, 2 * R1),
          { x: C, y: C },
          { material: "steel", role: { kind: "fixed", temperature: T1 } },
        ),
      ],
    });
  /** dieselben Bézier-Konturen als SVG-Pfad in mm (y gespiegelt, Mitte 60/60) */
  const d = [
    ...pathFromEllipse(2 * R2 * 1000, 2 * R2 * 1000).contours,
    ...pathFromEllipse(2 * R1 * 1000, 2 * R1 * 1000).contours,
  ]
    .map((c: readonly PathNode[]) => {
      const s = segmentsOf(c);
      const P = (x: number, y: number) => `${x + 60} ${60 - y}`;
      return `M${P(s[0]?.[0] as number, s[0]?.[1] as number)} ${s.map((k) => `C${P(k[2], k[3])} ${P(k[4], k[5])} ${P(k[6], k[7])}`).join(" ")} Z`;
    })
    .join(" ");
  const svgText = `<svg xmlns="http://www.w3.org/2000/svg" width="120mm" height="120mm" viewBox="0 0 120 120"><path fill-rule="evenodd" d="${d}"/></svg>`;

  it("Q′ innerhalb 2 % des Orakels und gleich dem gezeichneten Pfad-Ring (10⁻⁶)", () => {
    // Datei ist nur so groß wie der Ring (100 mm) → bei wahrer Größe mittig im 120-mm-Gebiet
    const tight = svgText.replace(
      'width="120mm" height="120mm" viewBox="0 0 120 120"',
      'width="100mm" height="100mm" viewBox="10 10 100 100"',
    );
    const imported = heatFlow(withImport(ringBase(false), tight, 1));
    const drawn = heatFlow(ringBase(true));
    expect(Math.abs(imported / Q_EXACT - 1)).toBeLessThan(0.02);
    expect(Math.abs(imported / drawn - 1)).toBeLessThan(1e-6);
  });
});
