import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { summarizeAdapter } from "../../../../src/sim/gpu/detect";
import { dfgCylinder, liddrivenCavity } from "../../../../src/validation/flow";
import {
  BOTELLA_CENTER,
  BOTELLA_PSI,
  DFG_CD_MAX,
  DFG_ST,
  GHIA_RE100_PSI,
} from "../../../../src/validation/references";
import { requireDevice } from "../../helpers/gpu";

// Strömungs-Benchmarks (Task_13) im Modus „Genau“ gegen veröffentlichte Werte
// (docs/research/Task_13-stroemung-projektion.md, Abschnitt 4):
// - Deckelgetriebener Hohlraum Re = 1000: |ψ|min = 0,1189366 (Botella & Peyret 1998, über Erturk et al.), 1 %.
// - DFG 2D-2 (Re = 100): St = 0,30188 (2 %), C_D,max = 3,2200 (3 %) (FEATFLOW-Feinstlösung);
//   offizielle Intervalle Schäfer & Turek 1996: St ∈ [0,295; 0,305], C_D,max ∈ [3,22; 3,24], C_L,max ∈ [0,99; 1,01].
// Laufzeit auf der Entwicklungs-GPU je Fall ≈ 1–3 min. Software-Adapter: nur Hohlraum Re = 100 grob
// (Ghia 0,1034, 3 %), weil die vollen Fälle dort Stunden dauern würden.

// Läufe und Sollwerte gemeinsam mit der Validierungsgalerie (src/validation/, Task_21).

let device: GPUDevice;
let software = false;
beforeAll(async () => {
  const r = await requireDevice();
  device = r.device;
  software = summarizeAdapter(r.adapter).isFallback;
});
afterAll(() => device?.destroy());

async function cavity(n: number, Re: number, tEnd: number) {
  const r = await liddrivenCavity(device, n, Re, tEnd);
  console.log(
    `[flow-bench] Hohlraum ${n}² Re ${Re}: t = ${r.time.toFixed(1)}, ${r.steps} Teilschritte, |ψ|min = ${r.psi.toFixed(6)} bei (${r.x.toFixed(4)}; ${r.y.toFixed(4)}), ${r.msPerStep.toFixed(2)} ms/Teilschritt, Druck η_max ${r.pressureEta.toExponential(2)}, verfehlt ${r.pressureFailed}`,
  );
  return r;
}

describe("Strömungs-Benchmarks (Modus Genau)", () => {
  it("deckelgetriebener Hohlraum Re = 1000: |ψ|min innerhalb 1 % von Botella & Peyret", async () => {
    if (software) {
      const r = await cavity(48, 100, 12);
      expect(Math.abs(r.psi - GHIA_RE100_PSI) / GHIA_RE100_PSI).toBeLessThan(0.03);
      console.log("[flow-bench] Software-Adapter: nur Re = 100 auf 48² geprüft");
      return;
    }
    const r = await cavity(256, 1000, 40);
    const err = Math.abs(r.psi - BOTELLA_PSI) / BOTELLA_PSI;
    console.log(`[flow-bench] Abweichung gegen Botella & Peyret: ${(100 * err).toFixed(2)} %`);
    expect(err).toBeLessThan(0.01);
    // Lage des Hauptwirbels (Botella & Peyret: 0,5308; 0,5652) auf ±2 Zellen
    expect(Math.abs(r.x - BOTELLA_CENTER.x)).toBeLessThan(2 / 256);
    expect(Math.abs(r.y - BOTELLA_CENTER.y)).toBeLessThan(2 / 256);
  }, 900_000);

  it("DFG-Zylinder 2D-2 (Re = 100): St innerhalb 2 %, C_D,max innerhalb 3 %", async () => {
    if (software) {
      console.log(
        "[flow-bench] Software-Adapter: DFG 2D-2 übersprungen (Laufzeit), nur auf Hardware geprüft",
      );
      return;
    }
    const { st: St, cdMax, clMax, cdA, cdB, steps, msPerStep } = await dfgCylinder(device);
    console.log(
      `[flow-bench] DFG 2D-2 (880×164, D/h = 40): St = ${St.toFixed(5)} (${((100 * (St - DFG_ST)) / DFG_ST).toFixed(2)} %), C_D,max = ${cdMax.toFixed(4)} (${((100 * (cdMax - DFG_CD_MAX)) / DFG_CD_MAX).toFixed(2)} %), C_L,max = ${clMax.toFixed(4)}, ${steps} Teilschritte, ${msPerStep.toFixed(2)} ms/Teilschritt inkl. Auswertung`,
    );
    expect(Math.abs(cdA - cdB) / cdB).toBeLessThan(0.005);
    expect(Math.abs(St - DFG_ST) / DFG_ST).toBeLessThan(0.02);
    expect(Math.abs(cdMax - DFG_CD_MAX) / DFG_CD_MAX).toBeLessThan(0.03);
  }, 1_200_000);
});
