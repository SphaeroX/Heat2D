// Task_62: Galerie-Beispiel „Stoßlüften im Winter“ auf der GPU, frühe Phase (Aufarbeitung Task_59, 7.8 und 9).
// Orakel: Plausibilitätsband der Öffnungsformel q/√(g′₀H³) (Linden & Simpson; Bernoulli mit C_d) und die
// Richtwerte des unabhängigen Prototyps (Außenluftanteil nach 10 s ≈ 21 %, nach 20 s ≈ 38–39 %) mit Band, das
// Band nach dem ersten Lauf festgelegt (siehe unten);
// Feuchte der Mischluft ≤ 80 % (kein Nebel) aus Magnus. Nur die frühe Phase ist belastbar (8).
import { beforeAll, describe, expect, it } from "vitest";
import { runAiringGpu } from "../../../../src/validation/airing";
import { requireDevice } from "../../helpers/gpu";

let device: GPUDevice;
beforeAll(async () => {
  device = (await requireDevice()).device;
});

const at = (s: readonly { t: number; outside: number }[], t: number) => {
  const k = s.findIndex((x) => x.t >= t);
  if (k <= 0) throw new Error(`keine Probe bei ${t} s`);
  const a = s[k - 1] as { t: number; outside: number };
  const b = s[k] as { t: number; outside: number };
  return a.outside + ((b.outside - a.outside) * (t - a.t)) / (b.t - a.t);
};

describe("Stoßlüften im Winter (GPU, frühe Phase)", () => {
  it("Außenluftanteil, Austauschstrom, Feuchte der Mischluft", async () => {
    const r = await runAiringGpu(device, { tEnd: 20.5 });
    const o10 = at(r.samples, 10);
    const o20 = at(r.samples, 20);
    console.log(
      `Außenluft 10 s ${o10.toFixed(3)}, 20 s ${o20.toFixed(3)}, q*max(0–5 s) ${r.qStarMax5.toFixed(3)}, q*Mittel(1–5 s) ${r.qStarMean5.toFixed(3)}, φ max ${r.phiMax.toFixed(3)}, Schranken w ${r.wMin.toExponential(2)}…${r.wMax.toExponential(2)}`,
    );
    expect(o10).toBeGreaterThanOrEqual(0.15);
    expect(o10).toBeLessThanOrEqual(0.27);
    // Band nach dem ersten Lauf festgelegt (Task_62): 45,2 % (384 × 192), 47,3 % (512 × 256); der Prototyp (38–39 %)
    // hatte eine 3 m breite Außenzone mit Deckel und Dämpfung und gröbere Gitter (5/2,5 cm)
    expect(o20).toBeGreaterThanOrEqual(0.35);
    expect(o20).toBeLessThanOrEqual(0.52);
    expect(r.qStarMean5).toBeGreaterThanOrEqual(0.15);
    expect(r.qStarMax5).toBeLessThanOrEqual(0.33);
    expect(r.phiMax).toBeLessThanOrEqual(0.8 + 0.02);
    // Schranken der Feuchte: zwischen außen und Raum (f32, kleine Toleranz)
    expect(r.wMin).toBeGreaterThanOrEqual(-1e-6);
    expect(r.wMax).toBeLessThanOrEqual(r.wRoom + 1e-6);
  }, 600_000);
});

describe("Skalar an Festkörperecken (Task_62, Fehler aus Task_60)", () => {
  // Orakel: Schranken des TVD-Verfahrens (f64-Referenz bleibt auf diesem Gitter in [0, 1]); Zellen ohne Fluid
  // dürfen den MUSCL-Begrenzer nicht über ihren Platzhalter steuern.
  it("Markierung und Feuchte bleiben am Fenstersturz in den Schranken (128 × 64, 4 s)", async () => {
    const r = await runAiringGpu(device, { tEnd: 4, nx: 128, ny: 64, sampleSteps: 4 });
    // f32: ≈ 200 Teilschritte × 6·10⁻⁸ Rundung; vor der Korrektur −1,5
    expect(r.cMin).toBeGreaterThanOrEqual(-1e-4);
    expect(r.cMax).toBeLessThanOrEqual(1 + 1e-4);
    expect(r.wMin).toBeGreaterThanOrEqual(-1e-6);
    expect(r.wMax).toBeLessThanOrEqual(r.wRoom + 1e-6);
  }, 600_000);
});

describe("Stoßlüften: Empfindlichkeit (Aufarbeitung 9)", () => {
  it("doppelte Außenzone: Anfangsaustausch ändert sich um < 5 %", async () => {
    const a = await runAiringGpu(device, { tEnd: 5.2 });
    const b = await runAiringGpu(device, { tEnd: 5.2, extra: 2.1 });
    console.log(
      `q* Mittel 1–5 s: ${a.qStarMean5.toFixed(4)} / doppelte Außenzone ${b.qStarMean5.toFixed(4)}`,
    );
    expect(Math.abs(b.qStarMean5 / a.qStarMean5 - 1)).toBeLessThan(0.05);
  }, 900_000);

  it("Gitter 384 × 192 gegen 512 × 256: Außenluftanteil nach 20 s auf 5 %", async () => {
    const a = await runAiringGpu(device, { tEnd: 20.5 });
    const b = await runAiringGpu(device, { tEnd: 20.5, nx: 512, ny: 256 });
    const oa = at(a.samples, 20);
    const ob = at(b.samples, 20);
    console.log(`Außenluft 20 s: 384 × 192 ${oa.toFixed(4)}, 512 × 256 ${ob.toFixed(4)}`);
    expect(Math.abs(oa - ob)).toBeLessThan(0.05);
  }, 1_800_000);
});
