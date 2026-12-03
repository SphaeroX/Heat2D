// Sonnenstand (Task_17) gegen veröffentlichte Werte (NREL SPA-Beispiel, USNO-Abfragen; geometrisch ohne
// Refraktion) und die 2D-Projektion gegen die eigene Herleitung (docs/research/Task_17-sonne-thermostat.md,
// 1.4 und 2.3). Schranke 0,05° (Task: < 0,5°).
import { describe, expect, it } from "vitest";
import { projectSun, solarPosition } from "../../../../src/sim/sun/position";

const deg = Math.PI / 180;

const CASES = [
  {
    name: "Golden (NREL SPA)",
    lat: 39.742476,
    lon: -105.1786,
    utc: "2003-10-17T19:30:30Z",
    h: 39.872046,
    A: 194.340241,
  },
  {
    name: "Berlin (USNO)",
    lat: 52.52,
    lon: 13.405,
    utc: "2026-06-21T10:00:00Z",
    h: 58.146692,
    A: 149.363263,
  },
  {
    name: "München (USNO)",
    lat: 48.137,
    lon: 11.575,
    utc: "2026-12-21T11:00:00Z",
    h: 18.377703,
    A: 177.161411,
  },
  {
    name: "40 N 105 W (USNO)",
    lat: 40.0,
    lon: -105.0,
    utc: "2026-03-20T15:00:00Z",
    h: 21.189282,
    A: 108.976928,
  },
  {
    name: "Sydney (USNO)",
    lat: -33.87,
    lon: 151.21,
    utc: "2026-09-01T03:00:00Z",
    h: 45.120589,
    A: 337.000234,
  },
];

describe("Sonnenstand", () => {
  for (const c of CASES) {
    it(`${c.name}: Elevation und Azimut < 0,05°`, () => {
      const p = solarPosition(Date.parse(c.utc), c.lat * deg, c.lon * deg);
      expect(Math.abs(p.elevation / deg - c.h)).toBeLessThan(0.05);
      expect(Math.abs(p.azimuth / deg - c.A)).toBeLessThan(0.05);
    });
  }
});

describe("Projektion in die Schnittebene", () => {
  it("h = 30°, A − ψ = 60°, DNI = 800: β = 49,1066°, G₂D = 529,150 W/m²; Flächen 400 / 346,41 / 0", () => {
    const s = projectSun(30 * deg, 100 * deg, 40 * deg, 800);
    expect(s.beta / deg).toBeCloseTo(49.1066, 3);
    expect(s.irradiance).toBeCloseTo(529.15, 2);
    // Bestrahlungsstärke einer Fläche mit Normale n = G₂D · (ŝ∥·n); Licht kommt aus Richtung (cos β, sin β)
    const flux = (nx: number, ny: number) =>
      Math.max(0, s.irradiance * (Math.cos(s.beta) * nx + Math.sin(s.beta) * ny));
    expect(flux(0, 1)).toBeCloseTo(400, 3);
    expect(flux(1, 0)).toBeCloseTo(346.41, 2);
    expect(flux(-1, 0)).toBe(0);
  });

  it("Sonne unter dem Horizont: aus; quer zur Ebene: senkrecht von oben mit DNI·sin h", () => {
    expect(projectSun(-1 * deg, 180 * deg, 0, 800).irradiance).toBe(0);
    const q = projectSun(30 * deg, 90 * deg, 0, 800);
    expect(q.beta / deg).toBeCloseTo(90, 9);
    expect(q.irradiance).toBeCloseTo(400, 9);
  });
});
