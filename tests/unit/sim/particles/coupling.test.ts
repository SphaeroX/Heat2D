// Task_39: Verteilung der Rückwirkung aufs Gitter (Aufarbeitung docs/research/Task_39-partikel-kopplung.md, 3).
// Orakel: Erhaltung (Summe der Gewichte 1, auch am Rand), lineares Feld wird exakt gelesen, verzögerte
// Einspeisung (P·Δt = E), Kraft × Masse × Δt = Impuls; Impulssatz Partikel + f64-Strömung.
import { describe, expect, it } from "vitest";
import { cellSampler, ParticleCoupling } from "../../../../src/sim/particles/coupling";

const grid = { nx: 8, ny: 5, dx: 0.01, dy: 0.02 };
const sum = (a: Float64Array) => a.reduce((s, v) => s + v, 0);
const spots: [number, number][] = [
  [0.033, 0.047],
  [0.0, 0.0],
  [0.08, 0.1],
  [0.004, 0.095],
  [0.079, 0.001],
];

describe("Verteilung", () => {
  it.each(spots)("Wärme und Stoßwärme bleiben erhalten bei (%s, %s)", (x, y) => {
    const c = new ParticleCoupling(grid);
    c.heat(x, y, 2e-3, 1e-3);
    c.impact(x, y, 0, -1, 3e-3, 2e-3);
    expect(sum(c.heatE)).toBeCloseTo(2, 12);
    expect(sum(c.mechE)).toBeCloseTo(1.5, 12);
    expect(c.pending()).toBeCloseTo(3.5, 12);
  });

  it.each(spots)("Impuls bleibt erhalten bei (%s, %s)", (x, y) => {
    const c = new ParticleCoupling(grid);
    c.momentum(x, y, 4e-6, -2e-6, 1e-3);
    expect(sum(c.ju)).toBeCloseTo(4e-3, 15);
    expect(sum(c.jv)).toBeCloseTo(-2e-3, 15);
    const rho = 1.2;
    const dt = 0.05;
    const f = c.force(rho, dt);
    expect(f).not.toBeNull();
    const m = rho * grid.dx * grid.dy;
    expect(sum(f?.u as Float64Array) * m * dt).toBeCloseTo(4e-3, 15);
    expect(sum(f?.v as Float64Array) * m * dt).toBeCloseTo(-2e-3, 15);
    expect(sum(c.ju)).toBe(0);
  });

  it("Stoßwärme landet hinter der Oberfläche (Richtung in den Körper)", () => {
    const c = new ParticleCoupling(grid);
    // Oberfläche bei y = 0,04 (Zellgrenze), Körper darunter
    c.impact(0.035, 0.04, 0, -1, 1, 1);
    expect(c.mechE[1 * grid.nx + 3]).toBe(1);
  });

  it("Leser: lineares Feld exakt, Gradient der Interpolierenden", () => {
    const { nx, ny, dx, dy } = grid;
    const f = new Float64Array(nx * ny);
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) f[j * nx + i] = 3 + 50 * (i + 0.5) * dx - 20 * (j + 0.5) * dy;
    const T = cellSampler(grid, f, 290);
    const g: [number, number] = [0, 0];
    const v = T(0.037, 0.061, g);
    expect(v).toBeCloseTo(293 + 50 * 0.037 - 20 * 0.061, 12);
    expect(g[0]).toBeCloseTo(50, 10);
    expect(g[1]).toBeCloseTo(-20, 10);
  });
});

describe("verzögerte Einspeisung", () => {
  it("P = E/Δt; nach settle(Δt) ist nichts mehr offen, nach settle(Δt/2) die Hälfte", () => {
    const c = new ParticleCoupling(grid);
    c.heat(0.03, 0.05, 1e-3, 1e-3);
    c.impact(0.03, 0.05, 0, 0, 2e-3, 1e-3);
    const p = c.power(0.1);
    expect(p?.heat).toBeCloseTo(10, 12);
    expect(p?.mech).toBeCloseTo(20, 12);
    expect(sum(p?.cells as Float64Array)).toBeCloseTo(30, 12);
    c.settle(0.05);
    expect(c.pending()).toBeCloseTo(1.5, 12);
    c.power(0.05);
    c.settle(0.05);
    expect(Math.abs(c.pending())).toBeLessThan(1e-15);
    expect(c.power(0.1)).toBeNull();
  });
});
