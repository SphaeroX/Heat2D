// Kennzahlen und Regime-Anzeige (Task_14), Festlegung docs/research/Task_14-konvektion-kopplung.md, Abschnitt 5.
// Orakel: Überschlag der Recherche (10-cm-Luftspalt ΔT 10 K → Ra ≈ 9·10⁵ laminar; 2,5-m-Raum → ≈ 1,4·10¹⁰
// turbulent) und die Definitionen Pr = μc_p/k, Ra = gβΔT L³/(να), Re = UL/ν.
import { describe, expect, it } from "vitest";
import { libraryMaterial } from "../../../src/core/materials/library";
import { classifyRegime, nusselt } from "../../../src/sim/regime";

const airLib = libraryMaterial("air-dry");
if (!airLib?.mu || !airLib.beta) throw new Error("Luft ohne μ/β");
const air = { rho: airLib.rho, mu: airLib.mu, cp: airLib.cp, k: airLib.k, beta: airLib.beta };

describe("Kennzahlen und Regime", () => {
  it("berechnet Pr, Ra, Re nach Definition", () => {
    const r = classifyRegime({ fluid: air, L: 0.1, dT: 10, U: 0.05, h: 0.1 / 256 });
    const nu = air.mu / air.rho;
    const alpha = air.k / (air.rho * air.cp);
    expect(r.pr).toBeCloseTo((air.mu * air.cp) / air.k, 12);
    expect(r.ra).toBeCloseTo((9.80665 * air.beta * 10 * 0.1 ** 3) / (nu * alpha), 3);
    expect(r.re).toBeCloseTo((0.05 * 0.1) / nu, 9);
  });

  it("10-cm-Luftspalt, ΔT = 10 K: Ra ≈ 9·10⁵, laminar aufgelöst", () => {
    const r = classifyRegime({ fluid: air, L: 0.1, dT: 10, U: 0.05, h: 0.1 / 256 });
    expect(r.ra).toBeGreaterThan(7e5);
    expect(r.ra).toBeLessThan(1.1e6);
    expect(r.regime).toBe("laminar");
    expect(r.boussinesqWarning).toBe(false);
  });

  it("2,5-m-Raum, ΔT = 10 K: Ra ≈ 1,4·10¹⁰ → turbulent (2D nicht repräsentativ)", () => {
    const r = classifyRegime({ fluid: air, L: 2.5, dT: 10, U: 0.3, h: 2.5 / 512 });
    expect(r.ra).toBeGreaterThan(1e10);
    expect(r.ra).toBeLessThan(2e10);
    expect(r.regime).toBe("turbulent");
  });

  it("zu grobes Gitter: Grenzschicht < 3 Zellen → unteraufgelöst", () => {
    // Ra ≈ 9·10⁵ → δ ≈ L·Ra^(−1/4) ≈ 3,2 mm; 16 Zellen auf 10 cm (h = 6,25 mm) lösen das nicht auf
    const r = classifyRegime({ fluid: air, L: 0.1, dT: 10, U: 0.05, h: 0.1 / 16 });
    expect(r.regime).toBe("underresolved");
  });

  it("erzwungene Strömung Re > 2000 → turbulent; β·ΔT > 0,1 → Boussinesq-Warnung", () => {
    const fast = classifyRegime({ fluid: air, L: 0.5, dT: 1, U: 2, h: 0.001 });
    expect(fast.re).toBeGreaterThan(2000);
    expect(fast.regime).toBe("turbulent");
    const hot = classifyRegime({ fluid: air, L: 0.05, dT: 40, U: 0, h: 1e-4 });
    expect(hot.boussinesqWarning).toBe(true);
  });

  it("ruhendes Fluid ohne Temperaturunterschied: laminar, Ra = Re = 0", () => {
    const r = classifyRegime({ fluid: air, L: 1, dT: 0, U: 0, h: 0.01 });
    expect(r.ra).toBe(0);
    expect(r.re).toBe(0);
    expect(r.regime).toBe("laminar");
  });

  it("Nusselt an einer Messlinie: Nu = (Q/ℓ)·L/(k ΔT)", () => {
    expect(nusselt({ q: 20, length: 0.5, L: 0.5, k: 0.025, dT: 10 })).toBeCloseTo(
      ((20 / 0.5) * 0.5) / (0.025 * 10),
      12,
    );
    expect(nusselt({ q: 20, length: 0.5, L: 0.5, k: 0.025, dT: 0 })).toBeNaN();
  });
});
