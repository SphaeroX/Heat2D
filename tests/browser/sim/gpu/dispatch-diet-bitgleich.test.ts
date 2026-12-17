// Task_65 (Dispatch-Diät im Mehrgitter-PCG): „vorher/nachher bitgleich“. SHA-256 der Felder u, v, p, θ nach 40
// Teilschritten mit Einlass, Auslass und Auftrieb (Szene „zuluft“), dazu Hohlraum und Kanal auf Gittern, deren
// Grobebenen ≤ 16² eine volle Workgroup füllen (128²) bzw. ungerade Seiten haben (144 × 72), und ein stationärer
// Wärmelauf (Beginn, Iterationsblöcke, Abschluss, Neustart). Hashes je Adapter in
// __fixtures__/dispatch-diet-fields.json, angelegt VOR dem Umbau (Muster Golden-Image wie profile-bitgleich).
// Software-Adapter: Beträge < 10⁻¹² zählen als 0, Szene „skalare“ entfällt (Befund Task_64).
import { describe, expect, it } from "vitest";
import { commands } from "vitest/browser";
import { summarizeAdapter } from "../../../../src/sim/gpu/detect";
import { GpuHeatSolver } from "../../../../src/sim/gpu/heat-solver";
import type { AccuracyMode } from "../../../../src/sim/modes";
import { createProblem } from "../../../../src/sim/ref/problem";
import { requireDevice } from "../../helpers/gpu";
import { buildProfileRig, hashFields, type ProfileSceneKind } from "../../helpers/profile-scenes";

const FIXTURE = "tests/browser/sim/gpu/__fixtures__/dispatch-diet-fields.json";
const STEPS = 40;

const CASES: [ProfileSceneKind, AccuracyMode, number, number][] = [
  ["zuluft", "interactive", 80, 64],
  ["zuluft", "accurate", 144, 72],
  ["stroemung", "interactive", 128, 128],
  ["kanal", "interactive", 144, 72],
  ["skalare", "interactive", 128, 96],
];

type Fixture = Record<string, Record<string, string>>;

async function loadFixture(): Promise<Fixture> {
  try {
    return JSON.parse(await commands.readFile(FIXTURE)) as Fixture;
  } catch {
    return {};
  }
}

/** Zwei Stoffe, Quelle, Dirichlet/Robin: stationär lösen (Begin, Iterationen, Finish, ggf. Restart). */
async function steadyHash(device: GPUDevice, floor: number): Promise<string> {
  const nx = 96;
  const ny = 80;
  const n = nx * ny;
  const k = new Float64Array(n);
  const rhoCp = new Float64Array(n).fill(1e6);
  const q = new Float64Array(n);
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const p = j * nx + i;
      k[p] = i > nx / 3 && i < (2 * nx) / 3 && j > ny / 4 ? 200 : 0.5;
      if (Math.hypot(i - nx / 4, j - ny / 3) < 6) q[p] = 1e4;
    }
  const pr = createProblem({
    nx,
    ny,
    dx: 1e-3,
    dy: 1e-3,
    k,
    rhoCp,
    q,
    bc: { west: { type: "dirichlet", T: 290 }, north: { type: "robin", h: 15, Tinf: 280 } },
  });
  const hs = GpuHeatSolver.create(device, pr, { tRef: 290 });
  const res = await hs.solveSteady({ tol: 1e-5 });
  expect(res.converged).toBe(true);
  const h = await hashFields([await hs.readTemperature()], floor);
  hs.destroy();
  return h;
}

describe("Dispatch-Diät bitgleich (Task_65)", () => {
  it("Felder nach 40 Teilschritten und stationär bitgleich zum Stand vor dem Task", async () => {
    const { device, adapter } = await requireDevice();
    const s = summarizeAdapter(adapter);
    const key = `${s.vendor}/${s.architecture}/${s.description}`;
    const floor = s.isFallback ? 1e-12 : 0;
    const fixture = await loadFixture();
    const hashes: Record<string, string> = {};
    for (const [kind, mode, nx, ny] of CASES) {
      // SwiftShader rechnet den Skalarpass nicht reproduzierbar (Befund Task_64), bei 128 × 96 auch über 10⁻¹²
      if (s.isFallback && kind === "skalare") continue;
      const rig = buildProfileRig(device, kind, nx, ny, mode);
      for (let done = 0; done < STEPS; done += 10) {
        const enc = device.createCommandEncoder();
        rig.encode(enc, 10);
        device.queue.submit([enc.finish()]);
      }
      const fields = await rig.read();
      for (const f of fields) {
        expect(f.every(Number.isFinite), `${kind}: endlich`).toBe(true);
        expect(
          f.some((x) => x !== 0),
          `${kind}: nicht null`,
        ).toBe(true);
      }
      hashes[`${kind}-${mode}-${nx}x${ny}`] = await hashFields(fields, floor);
      rig.destroy();
    }
    hashes["stationaer-96x80"] = await steadyHash(device, floor);
    device.destroy();
    const ref = fixture[key];
    if (!ref) {
      fixture[key] = hashes;
      await commands.writeFile(FIXTURE, `${JSON.stringify(fixture, null, 2)}\n`);
      console.warn(`Bitgleich-Fixture für „${key}“ fehlte und wurde angelegt: ${FIXTURE}`);
      return;
    }
    expect(hashes).toEqual(ref);
  }, 180_000);
});
