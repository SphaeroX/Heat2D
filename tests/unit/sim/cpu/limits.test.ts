import { describe, expect, it } from "vitest";
import {
  CPU_GRID_OPTIONS,
  CPU_LOAD_GRID,
  CPU_MAX_GRID,
  cpuGridAllowed,
  fitGridForCpu,
} from "../../../../src/sim/cpu/limits";

// Task_12: Auflösungsbegrenzung im CPU-Modus.

describe("Auflösung im CPU-Modus", () => {
  it("Grenzen: geladen höchstens 128, wählbar höchstens 256 Zellen je Seite", () => {
    expect(CPU_LOAD_GRID).toBe(128);
    expect(CPU_MAX_GRID).toBe(256);
    expect(CPU_GRID_OPTIONS.every((n) => n <= CPU_MAX_GRID)).toBe(true);
    expect(CPU_GRID_OPTIONS).toContain(CPU_LOAD_GRID);
  });

  it("Szenen bis 128 Zellen je Seite bleiben unverändert", () => {
    expect(fitGridForCpu({ nx: 128, ny: 128 })).toBeNull();
    expect(fitGridForCpu({ nx: 64, ny: 100 })).toBeNull();
  });

  it("größere Szenen werden mit gleichem Seitenverhältnis auf 128 Zellen (längere Seite) heruntergerechnet", () => {
    expect(fitGridForCpu({ nx: 256, ny: 256 })).toEqual({ nx: 128, ny: 128 });
    expect(fitGridForCpu({ nx: 512, ny: 256 })).toEqual({ nx: 128, ny: 64 });
    expect(fitGridForCpu({ nx: 300, ny: 1000 })).toEqual({ nx: 38, ny: 128 });
    expect(fitGridForCpu({ nx: 4000, ny: 10 })).toEqual({ nx: 128, ny: 1 });
  });

  it("erlaubt sind Gitter bis 256 Zellen je Seite", () => {
    expect(cpuGridAllowed({ nx: 256, ny: 256 })).toBe(true);
    expect(cpuGridAllowed({ nx: 257, ny: 10 })).toBe(false);
    expect(cpuGridAllowed({ nx: 10, ny: 512 })).toBe(false);
  });
});
