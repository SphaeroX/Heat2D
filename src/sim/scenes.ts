// Testszene der App bis zum Szeneneditor (Task_06/07): Kupferstab in PVC mit einem Heizkörper
// fester Temperatur am linken Stabende, Übergangsrand (Robin) ringsum. Kein DOM.

import { type ConductionProblem, createProblem } from "./ref/problem";

/** Stoffwerte (Lehrbuchwerte bei 20 °C, Größenordnung; die Materialbibliothek folgt in Task_08). */
export const MATERIALS = {
  /** k in W/(m·K), ρ·c_p in J/(m³·K): ρ = 8960 kg/m³, c_p = 385 J/(kg·K) */
  copper: { k: 401, rhoCp: 8960 * 385 },
  /** ρ = 1380 kg/m³, c_p = 900 J/(kg·K) */
  pvc: { k: 0.17, rhoCp: 1380 * 900 },
} as const;

export const TWO_MATERIAL_SCENE = {
  /** Kantenlänge des quadratischen Gebiets, m */
  size: 0.5,
  /** Umgebung und Anfangstemperatur, K */
  ambient: 293.15,
  /** Heizkörper, K */
  heater: 343.15,
  /** Wärmeübergang an allen Rändern, W/(m²·K) */
  h: 10,
} as const;

export interface SceneSetup {
  problem: ConductionProblem;
  /** Anfangsfeld absolut, K */
  T0: Float64Array;
  /** Bezugstemperatur der Differenzform, K */
  tRef: number;
}

/** n × n Zellen; Körper nach Zellmittelpunkt (Teilzellen folgen in Task_06). */
export function twoMaterialScene(n: number): SceneSetup {
  const S = TWO_MATERIAL_SCENE;
  const L = S.size;
  const h = L / n;
  const k = new Float64Array(n * n);
  const rhoCp = new Float64Array(n * n);
  const fixed = new Uint8Array(n * n);
  const T0 = new Float64Array(n * n).fill(S.ambient);
  for (let j = 0; j < n; j++) {
    const y = (j + 0.5) / n;
    for (let i = 0; i < n; i++) {
      const x = (i + 0.5) / n;
      const p = j * n + i;
      const bar = x > 0.1 && x < 0.9 && y > 0.45 && y < 0.55;
      const m = bar ? MATERIALS.copper : MATERIALS.pvc;
      k[p] = m.k;
      rhoCp[p] = m.rhoCp;
      if (x > 0.05 && x < 0.15 && y > 0.4 && y < 0.6) {
        fixed[p] = 1;
        T0[p] = S.heater;
      }
    }
  }
  const robin = { type: "robin", h: S.h, Tinf: S.ambient } as const;
  const problem = createProblem({
    nx: n,
    ny: n,
    dx: h,
    dy: h,
    k,
    rhoCp,
    fixed,
    fixedT: S.heater,
    bc: { west: robin, east: robin, south: robin, north: robin },
  });
  return { problem, T0, tRef: S.ambient };
}
