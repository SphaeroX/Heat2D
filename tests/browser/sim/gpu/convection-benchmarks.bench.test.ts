// Konvektions-Benchmarks (Task_14) auf der GPU gegen veröffentlichte Werte bzw. Stabilitätstheorie:
// - de Vahl Davis / Hortmann: mittlere Nusselt-Zahl im seitlich beheizten Quadrat (Pr = 0,71)
// - Rayleigh-Bénard zwischen starren Platten: Ra = 1600 klingt ab, Ra = 1800 wächst (Ra_c = 1707,76)
// - Konjugation: Wand zwischen zwei Fluidräumen, stationär gleicher Fluss links, in der Wand und rechts
// Dimensionslos über die Stoffwerte: L = 1, ΔT = 1, α = k/(ρc_p) = 1, ν = Pr, gβ = Ra·Pr.
// Aufarbeitung docs/research/Task_14-konvektion-kopplung.md, Abschnitt 4 (Orakel 6–8).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { conjugateWall, deVahlDavis, rayleighBenard } from "../../../../src/validation/convection";
import { HORTMANN } from "../../../../src/validation/references";
import { requireDevice } from "../../helpers/gpu";

// Läufe und Sollwerte gemeinsam mit der Validierungsgalerie (src/validation/, Task_21).

let device: GPUDevice;
let software = false;
beforeAll(async () => {
  const r = await requireDevice();
  device = r.device;
  software = r.adapter.info?.isFallbackAdapter === true || /swiftshader/i.test(r.adapter.info?.vendor ?? "");
});
afterAll(() => device?.destroy());

describe("de Vahl Davis – mittlere Nusselt-Zahl an der heißen Wand", () => {
  const cases: [number, number, "interactive" | "accurate", number][] = [
    [1e4, 64, "accurate", 0.01],
    [1e5, 128, "accurate", 0.01],
    [1e6, 256, "accurate", 0.01],
    [1e4, 32, "interactive", 0.05],
    [1e5, 64, "interactive", 0.05],
    [1e6, 128, "interactive", 0.05],
  ];
  for (const [ra, n, mode, tol] of cases) {
    it(`Ra = ${ra.toExponential(0)}, ${n}², ${mode}: Nu innerhalb ${tol * 100} % von Hortmann`, async (ctx) => {
      if (software && n > 64) ctx.skip();
      const t0 = performance.now();
      const r = await deVahlDavis(device, ra, n, mode);
      const ms = performance.now() - t0;
      const nu = r.nu; // L = H = 1, k = 1, ΔT = 1
      const ref = HORTMANN[ra] as number;
      console.log(
        `de Vahl Davis Ra ${ra.toExponential(0)} ${n}² ${mode}: Nu ${nu.toFixed(4)} (Hortmann ${ref}, ${(((nu - ref) / ref) * 100).toFixed(2)} %), Ost ${r.east.toFixed(4)}, t ${r.time.toFixed(4)}, ${(ms / 1000).toFixed(1)} s`,
      );
      expect(Math.abs(nu - ref) / ref).toBeLessThan(tol);
    }, 1_200_000);
  }
});

describe("Rayleigh-Bénard – Einsetzen der Konvektion (Ra_c = 1707,76)", () => {
  for (const [ra, grows] of [
    [1600, false],
    [1800, true],
  ] as const) {
    it(`Ra = ${ra} ${grows ? "wächst" : "klingt ab"}`, async () => {
      const { a1, a2 } = await rayleighBenard(device, ra);
      console.log(
        `Rayleigh-Bénard Ra ${ra}: |v| ${a1.toExponential(3)} → ${a2.toExponential(3)} (×${(a2 / a1).toFixed(3)})`,
      );
      if (grows) expect(a2).toBeGreaterThan(a1 * 1.05);
      else expect(a2).toBeLessThan(a1 * 0.95);
    }, 600_000);
  }
});

describe("Konjugation – Wand zwischen zwei Fluidräumen", () => {
  it("stationär: Fluss links = Fluss in der Wand = Fluss rechts (< 1e-4)", async () => {
    const r = await conjugateWall(device);
    console.log(
      `Konjugation: West ${r.west.toFixed(5)}, Wand ${r.wall.toFixed(5)}, Ost ${r.east.toFixed(5)}, t ${r.time.toFixed(3)}`,
    );
    expect(Math.abs(r.wall - r.west) / r.west).toBeLessThan(1e-4);
    expect(Math.abs(r.east - r.west) / r.west).toBeLessThan(1e-4);
  }, 1_200_000);
});
