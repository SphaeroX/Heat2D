// Messszenen der Performance-Serie (Task_64): Leitung, Strömung, gekoppelt, gekoppelt mit Skalaren – direkt aus
// Problemen gebaut (ohne Szenenrasterung, damit auch 2048² schnell aufgebaut ist). Genutzt vom Bitgleich-Test
// (`profiler.test.ts`) und von der Messmatrix (`profile-matrix.bench.test.ts`).

import { GpuConvection } from "../../../src/sim/gpu/convection";
import { GpuFlowSolver } from "../../../src/sim/gpu/flow";
import { GpuHeatSolver } from "../../../src/sim/gpu/heat-solver";
import { type AccuracyMode, MODES } from "../../../src/sim/modes";
import type { FlowSideBc } from "../../../src/sim/ref/flow";
import { openFlowProblem } from "../../../src/sim/ref/flow-analysis";
import { createProblem } from "../../../src/sim/ref/problem";

export type ProfileSceneKind =
  | "leitung"
  | "implizit"
  | "stroemung"
  | "kanal"
  | "gekoppelt"
  | "skalare"
  | "zuluft";

/** Objekt mit einstellbarem Profiler (Wärme-, Strömungs- oder gekoppelter Löser). */
export interface Profilable {
  profiler: unknown;
}

export interface ProfileRig {
  kind: ProfileSceneKind;
  nx: number;
  ny: number;
  /** Löser, an dem der Profiler gesetzt wird (der, der die Pässe öffnet) */
  target: Profilable;
  /** `n` Teilschritte in den Encoder */
  encode(encoder: GPUCommandEncoder, n: number): void;
  /** Zustandsfelder als f64-Kopien (für Hashes) */
  read(): Promise<Float64Array[]>;
  destroy(): void;
}

/** Szenen der Bitgleich-Prüfung (80 × 64, 40 Teilschritte) */
export const BITGLEICH_SCENES: [ProfileSceneKind, AccuracyMode][] = [
  ["leitung", "interactive"],
  ["implizit", "interactive"],
  ["stroemung", "interactive"],
  ["kanal", "accurate"],
  ["gekoppelt", "interactive"],
  ["skalare", "accurate"],
];

const T_REF = 300;

function heatBox(nx: number, ny: number, h: number, kind: "solid" | "air") {
  const n = nx * ny;
  if (kind === "air") {
    return createProblem({
      nx,
      ny,
      dx: h,
      dy: h,
      k: 0.026,
      rhoCp: 1.2 * 1005,
      bc: { south: { type: "dirichlet", T: 310 }, north: { type: "dirichlet", T: 290 } },
    });
  }
  // zwei Stoffe (Beton links, Dämmung rechts), Dirichlet West/Ost, Robin Nord, Wärmequelle in einem Block
  const k = new Float64Array(n);
  const rhoCp = new Float64Array(n);
  const q = new Float64Array(n);
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const p = j * nx + i;
      const left = i < (nx * 2) / 3;
      k[p] = left ? 1.4 : 0.04;
      rhoCp[p] = left ? 2e6 : 5e4;
      if (Math.abs(i - nx / 3) < nx / 10 && Math.abs(j - ny / 2) < ny / 10) q[p] = 2e4;
    }
  return createProblem({
    nx,
    ny,
    dx: h,
    dy: h,
    k,
    rhoCp,
    q,
    bc: {
      west: { type: "dirichlet", T: 330 },
      east: { type: "dirichlet", T: 270 },
      north: { type: "robin", h: 10, Tinf: 290 },
    },
  });
}

/** glattes, deterministisches Anfangsfeld um T_REF (K) */
function initialT(nx: number, ny: number, amp: number): Float64Array {
  const T = new Float64Array(nx * ny);
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++)
      T[j * nx + i] =
        T_REF + amp * Math.sin((2 * Math.PI * (i + 0.5)) / nx) * Math.sin((Math.PI * (j + 0.5)) / ny);
  return T;
}

function closedBox(lid: number): Record<"west" | "east" | "south" | "north", FlowSideBc> {
  return {
    west: { type: "wall" },
    east: { type: "wall" },
    south: { type: "wall" },
    north: lid > 0 ? { type: "wall", velocity: lid } : { type: "wall" },
  };
}

/** Messszene `kind` auf nx × ny (Gebiet 1 m breit bzw. 0,5 m für Konvektion) im Modus `mode`. */
export function buildProfileRig(
  device: GPUDevice,
  kind: ProfileSceneKind,
  nx: number,
  ny: number,
  mode: AccuracyMode,
): ProfileRig {
  const cfg = MODES[mode];
  if (kind === "leitung" || kind === "implizit") {
    const hs = GpuHeatSolver.create(device, heatBox(nx, ny, 1 / nx, "solid"), { tRef: T_REF });
    hs.setTemperature(initialT(nx, ny, 5));
    if (kind === "implizit") hs.setTimeStep(1e5 * hs.dtPos, "implicit");
    else hs.setTimeStep(cfg.stepFactor * hs.dtPos, "rkl2");
    return {
      kind,
      nx,
      ny,
      target: hs as unknown as Profilable,
      encode: (enc, n) => hs.encodeSteps(enc, n),
      read: async () => [await hs.readTemperature()],
      destroy: () => hs.destroy(),
    };
  }
  if (kind === "stroemung" || kind === "kanal") {
    const h = 1 / nx;
    const bc =
      kind === "stroemung"
        ? closedBox(1)
        : {
            west: { type: "inlet", velocity: 0.5 } as FlowSideBc,
            east: { type: "outlet" } as FlowSideBc,
            south: { type: "wall" } as FlowSideBc,
            north: { type: "wall" } as FlowSideBc,
          };
    const fs = GpuFlowSolver.create(device, openFlowProblem({ nx, ny, dx: h, dy: h }, 1, 1e-3, bc));
    fs.setTimeControl({ cfl: cfg.flow.cfl });
    fs.setPressureSolver({ tol: cfg.flow.pressureTol, iterations: cfg.flow.pressureIterations });
    return {
      kind,
      nx,
      ny,
      target: fs as unknown as Profilable,
      encode: (enc, n) => fs.encodeSteps(enc, n),
      read: async () => {
        const s = await fs.readState();
        return [s.u, s.v, s.p];
      },
      destroy: () => fs.destroy(),
    };
  }
  // gekoppelt: Luftkasten 0,5 m, unten warm, oben kalt (Rayleigh-Bénard-artig), optional zwei Skalare;
  // „zuluft“ (Task_65): Einlass West (0,05 m/s, 285 K), Auslass Ost, Auftrieb – nicht singulär
  const h = 0.5 / nx;
  const zuluft = kind === "zuluft";
  const hs = GpuHeatSolver.create(device, heatBox(nx, ny, h, "air"), { tRef: T_REF });
  hs.setTemperature(initialT(nx, ny, 2));
  hs.setTimeStep(cfg.stepFactor * hs.dtPos, "rkl2");
  const flowBc: Record<"west" | "east" | "south" | "north", FlowSideBc> = zuluft
    ? {
        west: { type: "inlet", velocity: 0.05 },
        east: { type: "outlet" },
        south: { type: "wall" },
        north: { type: "wall" },
      }
    : closedBox(0);
  const fs = GpuFlowSolver.create(device, openFlowProblem({ nx, ny, dx: h, dy: h }, 1.2, 1.8e-5, flowBc));
  fs.setTimeControl({ cfl: cfg.flow.cfl });
  fs.setPressureSolver({ tol: cfg.flow.pressureTol, iterations: cfg.flow.pressureIterations });
  const conv = GpuConvection.create(device, hs, fs, {
    gBeta: 9.81 / T_REF,
    tb: T_REF,
    cf: 1.2 * 1005,
    ...(zuluft ? { tin: { west: 285, east: T_REF, south: T_REF, north: T_REF } } : {}),
  });
  if (kind === "skalare") {
    const n = nx * ny;
    const w1 = new Float64Array(n);
    const w2 = new Float64Array(n);
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        w1[j * nx + i] = i < nx / 2 ? 0.002 : 0;
        w2[j * nx + i] = 0.001 * Math.cos((Math.PI * (j + 0.5)) / ny);
      }
    conv.setScalars([
      { w: w1, D: 2.5e-5, win: 0, buoyancy: 0.6 },
      { w: w2, D: 1e-5, win: 0 },
    ]);
  }
  return {
    kind,
    nx,
    ny,
    target: conv as unknown as Profilable,
    encode: (enc, n) => conv.encodeSteps(enc, n),
    read: async () => {
      const T = await hs.readTemperature();
      const s = await fs.readState();
      const sc = conv.scalars;
      const ws = sc ? await Promise.all([sc.read(0), sc.read(1)]) : [];
      return [T, s.u, s.v, s.p, ...ws];
    },
    destroy: () => {
      conv.destroy();
      fs.destroy();
      hs.destroy();
    },
  };
}

/**
 * SHA-256 (hex) über die Bytes aller Felder. `floor` > 0: Beträge unter `floor` zählen als 0 (SwiftShader rechnet
 * Subnormale im Skalarpass je nach Ausführungspfad verschieden, Befund Task_64).
 */
export async function hashFields(fields: readonly Float64Array[], floor = 0): Promise<string> {
  const total = fields.reduce((s, f) => s + f.byteLength, 0);
  const all = new Uint8Array(total);
  let o = 0;
  for (const f of fields) {
    const g = floor > 0 ? f.map((x) => (Math.abs(x) < floor ? 0 : x)) : f;
    all.set(new Uint8Array(g.buffer, g.byteOffset, g.byteLength), o);
    o += g.byteLength;
  }
  const d = await crypto.subtle.digest("SHA-256", all);
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
