import { describe, expect, it } from "vitest";
import { buildCoefficients } from "../../../../src/sim/ref/coefficients";
import { solveSteady } from "../../../../src/sim/ref/implicit";
import { createProblem, type ProblemInit } from "../../../../src/sim/ref/problem";
import { order } from "./helpers/oracles";

// Methode der hergestellten Lösungen (Roache) mit variablem k (Aufarbeitung Abschnitt 7.6):
//   q = −∇·(k ∇T_e) = −(k_x T_x + k_y T_y + k (T_xx + T_yy)), stationär lösen, Fehler am Zellmittelpunkt.

interface Manufactured {
  T: (x: number, y: number) => number;
  Tx: (x: number, y: number) => number;
  Ty: (x: number, y: number) => number;
  lap: (x: number, y: number) => number;
  k: (x: number, y: number) => number;
  kx: (x: number, y: number) => number;
  ky: (x: number, y: number) => number;
}

const PI = Math.PI;

// k zwischen 0,5 und 3,5 W/(m·K), glatt
const kField = {
  k: (x: number, y: number) => 2 + 1.5 * Math.sin(PI * x) * Math.cos(2 * y),
  kx: (x: number, y: number) => 1.5 * PI * Math.cos(PI * x) * Math.cos(2 * y),
  ky: (x: number, y: number) => -3 * Math.sin(PI * x) * Math.sin(2 * y),
};

// MMS-1: Dirichlet 0 rundum
const mms1: Manufactured = {
  T: (x, y) => Math.sin(PI * x) * Math.sin(PI * y),
  Tx: (x, y) => PI * Math.cos(PI * x) * Math.sin(PI * y),
  Ty: (x, y) => PI * Math.sin(PI * x) * Math.cos(PI * y),
  lap: (x, y) => -2 * PI * PI * Math.sin(PI * x) * Math.sin(PI * y),
  ...kField,
};

// MMS-2: T = exp(x)·cos(2y) + x·y für gemischte Ränder
const mms2: Manufactured = {
  T: (x, y) => Math.exp(x) * Math.cos(2 * y) + x * y,
  Tx: (x, y) => Math.exp(x) * Math.cos(2 * y) + y,
  Ty: (x, y) => -2 * Math.exp(x) * Math.sin(2 * y) + x,
  lap: (x, y) => Math.exp(x) * Math.cos(2 * y) - 4 * Math.exp(x) * Math.cos(2 * y),
  ...kField,
};

function source(m: Manufactured, x: number, y: number): number {
  return -(m.kx(x, y) * m.Tx(x, y) + m.ky(x, y) * m.Ty(x, y) + m.k(x, y) * m.lap(x, y));
}

function errors(m: Manufactured, n: number, mixed: boolean): { max: number; l2: number } {
  const d = 1 / n;
  const k = new Float64Array(n * n);
  const q = new Float64Array(n * n);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const x = (i + 0.5) * d;
      const y = (j + 0.5) * d;
      k[j * n + i] = m.k(x, y);
      q[j * n + i] = source(m, x, y);
    }
  }
  const along = (f: (s: number) => number) => Float64Array.from({ length: n }, (_, s) => f((s + 0.5) * d));
  const H = 15; // W/(m²·K)
  const bc: ProblemInit["bc"] = mixed
    ? {
        west: { type: "dirichlet", T: along((y) => m.T(0, y)) },
        south: { type: "dirichlet", T: along((x) => m.T(x, 0)) },
        // Robin Ost: −k ∂T/∂x = h (T − T∞)  ⇒  T∞ = T + k T_x / h
        east: { type: "robin", h: H, Tinf: along((y) => m.T(1, y) + (m.k(1, y) * m.Tx(1, y)) / H) },
        // Neumann Nord: eintretender Fluss = +k ∂T/∂y
        north: { type: "neumann", qIn: along((x) => m.k(x, 1) * m.Ty(x, 1)) },
      }
    : {
        west: { type: "dirichlet", T: 0 },
        east: { type: "dirichlet", T: 0 },
        south: { type: "dirichlet", T: 0 },
        north: { type: "dirichlet", T: 0 },
      };
  const c = buildCoefficients(createProblem({ nx: n, ny: n, dx: d, dy: d, k, rhoCp: 1, q, bc }));
  const { T } = solveSteady(c, { tol: 1e-13 });
  let max = 0;
  let sq = 0;
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const e = Math.abs((T[j * n + i] ?? 0) - m.T((i + 0.5) * d, (j + 0.5) * d));
      max = Math.max(max, e);
      sq += e * e * d * d;
    }
  }
  return { max, l2: Math.sqrt(sq) };
}

describe("Hergestellte Lösungen mit variablem k", () => {
  for (const [name, m, mixed] of [
    ["MMS-1 (Dirichlet)", mms1, false],
    ["MMS-2 (Dirichlet/Robin/Neumann, flächenweise Randdaten)", mms2, true],
  ] as const) {
    it(`${name}: Konvergenzordnung 2 in Max- und L2-Norm`, () => {
      const e = [16, 32, 64, 128].map((n) => errors(m, n, mixed));
      for (let s = 0; s < e.length - 1; s++) {
        const a = e[s];
        const b = e[s + 1];
        if (!a || !b) throw new Error("unreachable");
        expect(order(a.max, b.max)).toBeGreaterThan(1.8);
        expect(order(a.l2, b.l2)).toBeGreaterThan(1.8);
      }
      expect(e[3]?.max).toBeLessThan(1e-3);
    });
  }
});
