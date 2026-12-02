import { afterAll, beforeAll, describe, expect, it } from "vitest";
import implicitCode from "../../../../src/sim/gpu/implicit.wgsl?raw";
import { GpuMultigrid } from "../../../../src/sim/gpu/multigrid";
import multigridCode from "../../../../src/sim/gpu/multigrid.wgsl?raw";
import {
  applyLevel,
  coarsenLevel,
  levelDiagonal,
  type MgLevel,
  MultigridPreconditioner,
} from "../../../../src/sim/ref/multigrid";
import { requireDevice } from "../../helpers/gpu";
import { rng } from "../../helpers/scenarios";

// Generischer GPU-MGPCG (Task_11) gegen die f64-Referenz src/sim/ref/multigrid.ts (selbst gegen
// Galerkin-Orakel und analytische Lösungen geprüft, tests/unit/sim/ref/multigrid.test.ts). Der Operator
// wird hier direkt hochgeladen – so wie Task_13 ihn für den Druck füllen wird.

let device: GPUDevice;
beforeAll(async () => {
  ({ device } = await requireDevice());
});
afterAll(() => device?.destroy());

/** Zufälliger Operator mit Sprüngen über 4 Dekaden, inaktiven Zellen und Senken am linken Rand. */
function randomLevel(nx: number, ny: number, seed: number): MgLevel {
  const r = rng(seed);
  const n = nx * ny;
  const L: MgLevel = {
    nx,
    ny,
    cap: new Float64Array(n),
    s0: new Float64Array(n),
    wx: new Float64Array(n),
    wy: new Float64Array(n),
    active: new Uint8Array(n),
  };
  for (let p = 0; p < n; p++) L.active[p] = r() < 0.1 ? 0 : 1;
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const p = j * nx + i;
      if (!L.active[p]) continue;
      L.cap[p] = r();
      L.s0[p] = i === 0 ? 1 : r() < 0.02 ? r() : 0;
      if (i < nx - 1 && L.active[p + 1]) L.wx[p] = 10 ** (4 * r() - 2);
      if (j < ny - 1 && L.active[p + nx]) L.wy[p] = 10 ** (4 * r() - 2);
    }
  return L;
}

function upload(mg: GpuMultigrid, L: MgLevel, b: Float64Array): void {
  const ops = new Float32Array(4 * L.nx * L.ny);
  for (let p = 0; p < L.nx * L.ny; p++) {
    ops.set(
      L.active[p]
        ? [L.cap[p] as number, L.s0[p] as number, L.wx[p] as number, L.wy[p] as number]
        : [0, -1, 0, 0],
      4 * p,
    );
  }
  device.queue.writeBuffer(mg.opsBuffer, 0, ops);
  device.queue.writeBuffer(mg.vBuffer, mg.seg.B * 4, Float32Array.from(b));
}

async function readF32(buf: GPUBuffer, offsetFloats: number, count: number): Promise<Float32Array> {
  const st = device.createBuffer({
    size: count * 4,
    usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
  });
  const enc = device.createCommandEncoder();
  enc.copyBufferToBuffer(buf, offsetFloats * 4, st, 0, count * 4);
  device.queue.submit([enc.finish()]);
  await st.mapAsync(GPUMapMode.READ);
  const out = new Float32Array(st.getMappedRange().slice(0));
  st.destroy();
  return out;
}

function run(fn: (pass: GPUComputePassEncoder) => void): void {
  const enc = device.createCommandEncoder();
  const pass = enc.beginComputePass();
  fn(pass);
  pass.end();
  device.queue.submit([enc.finish()]);
}

const maxAbs = (a: ArrayLike<number>) => {
  let m = 0;
  for (let i = 0; i < a.length; i++) m = Math.max(m, Math.abs(a[i] as number));
  return m;
};

describe("Mehrgitter-Shader", () => {
  it.each([
    ["multigrid.wgsl", multigridCode],
    ["implicit.wgsl", implicitCode],
  ])("%s kompiliert ohne Fehler", async (_name, code) => {
    const info = await device.createShaderModule({ code }).getCompilationInfo();
    const errors = info.messages.filter((m) => m.type === "error").map((m) => `${m.lineNum}: ${m.message}`);
    expect(errors).toEqual([]);
  });
});

describe("GpuMultigrid gegen f64", () => {
  it.each([
    [37, 23],
    [64, 64],
  ])("Vergröberung aller Ebenen = coarsenLevel (%i×%i)", async (nx, ny) => {
    const L = randomLevel(nx, ny, nx + ny);
    const mg = new GpuMultigrid(device, nx, ny);
    upload(mg, L, new Float64Array(nx * ny));
    run((pass) => mg.encodeRebuild(pass));
    let f = L;
    for (let l = 1; l < mg.levels.length; l++) {
      const c = coarsenLevel(f, 0.5);
      const lv = mg.levels[l] as (typeof mg.levels)[number];
      const ops = await readF32(mg.opsBuffer, lv.op * 4, 4 * lv.nx * lv.ny);
      for (let P = 0; P < lv.nx * lv.ny; P++) {
        if (!c.active[P]) {
          expect(ops[4 * P + 1]).toBeLessThan(0);
          continue;
        }
        const ref = [c.cap[P], c.s0[P], c.wx[P], c.wy[P]] as number[];
        for (let k = 0; k < 4; k++) {
          expect(Math.abs((ops[4 * P + k] as number) - (ref[k] as number))).toBeLessThanOrEqual(
            1e-5 * Math.abs(ref[k] as number) + 1e-30,
          );
        }
      }
      f = c;
    }
    mg.destroy();
  });

  it.each([0, 3])("V-Zyklus z = B r wie der f64-Vorkonditionierer (σ = %f)", async (sigma) => {
    const nx = 45;
    const ny = 31;
    const L = randomLevel(nx, ny, 9);
    const mg = new GpuMultigrid(device, nx, ny);
    const r = Float64Array.from({ length: nx * ny }, (_, p) => (L.active[p] ? Math.sin(p * 0.37) : 0));
    upload(mg, L, r);
    mg.setParams(0, sigma, 1e-4);
    // r-Segment füllen: b steht im B-Segment, Residuum r = b − A·0 = b über cg_residual (Teil von Begin)
    run((pass) => {
      mg.encodeRebuild(pass);
      mg.encodeBegin(pass, 0);
    });
    const z = await readF32(mg.vBuffer, mg.seg.Z, nx * ny);
    const ref = new Float64Array(nx * ny);
    new MultigridPreconditioner(L, {}, sigma).apply(r, ref);
    const scale = maxAbs(ref);
    let err = 0;
    for (let p = 0; p < nx * ny; p++) err = Math.max(err, Math.abs((z[p] as number) - (ref[p] as number)));
    console.log(`V-Zyklus GPU↔f64 (σ = ${sigma}): ${(err / scale).toExponential(2)} relativ`);
    expect(err / scale).toBeLessThan(1e-4);
    mg.destroy();
  });

  it("MGPCG löst A x = b auf Toleranz – Rückwärtsfehler in f64 nachgerechnet (Sprünge 10⁴, inaktive Zellen)", async () => {
    const nx = 128;
    const ny = 96;
    const L = randomLevel(nx, ny, 3);
    const b = Float64Array.from({ length: nx * ny }, (_, p) => (L.active[p] ? Math.cos(p * 0.11) + 0.3 : 0));
    const mg = new GpuMultigrid(device, nx, ny);
    upload(mg, L, b);
    mg.setParams(1, 0, 1e-5);
    run((pass) => {
      mg.encodeRebuild(pass);
      mg.encodeBegin(pass, 1);
      mg.encodeIterations(pass, 1, 80);
      mg.encodeFinish(pass, 1);
    });
    const st = await mg.readStatus();
    console.log(
      `MGPCG 128×96: ${st.iterations} Iterationen, η rekursiv ${st.eta.toExponential(2)}, wahr ${st.etaTrue.toExponential(2)}, f32-Grenze ${st.floor.toExponential(2)}`,
    );
    expect(st.status).toBe(1);
    expect(st.eta).toBeLessThanOrEqual(1e-5);
    const x = await readF32(mg.vBuffer, mg.seg.X, nx * ny);
    // Unabhängige Nachrechnung in f64 aus der gelesenen Lösung: η = √(rᵀBr / bᵀBb) mit dem
    // f64-V-Zyklus B; zulässig max(10·tol, f32-Grenze 4ε√(Σ diag x² / bᵀBb)) (Aufarbeitung Task_11, 4.2)
    const x64 = Float64Array.from(x);
    const Ax = new Float64Array(nx * ny);
    applyLevel(L, 0, x64, Ax);
    const r = b.map((v, p) => (L.active[p] ? v - (Ax[p] as number) : 0));
    const pre = new MultigridPreconditioner(L, {}, 0);
    const z = new Float64Array(nx * ny);
    const z0 = new Float64Array(nx * ny);
    pre.apply(r, z);
    pre.apply(b, z0);
    const dot = (u: Float64Array, w: Float64Array) => u.reduce((s, v, i) => s + v * (w[i] as number), 0);
    const rz0 = dot(b, z0);
    const d = levelDiagonal(L, 0);
    const dxx = x64.reduce((s, v, p) => s + (L.active[p] ? (d[p] as number) * v * v : 0), 0);
    const eta = Math.sqrt(dot(r, z) / rz0);
    const floor = 4 * 2 ** -24 * Math.sqrt(dxx / rz0);
    console.log(`η (f64 nachgerechnet) = ${eta.toExponential(2)}, Grenze ${floor.toExponential(2)}`);
    expect(eta).toBeLessThanOrEqual(Math.max(1e-4, floor));
    mg.destroy();
  });
});
