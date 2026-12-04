// Task_32: Schwerkraft der Szene → Löserparameter (Betrag, Richtung/Zentrum) und Kennzahlen (Ra mit |g| und der
// Länge in Schwerkraftrichtung). Orakel: Definitionen der Aufarbeitung docs/research/Task_32-schwerkraft.md, 1, 3.
import { describe, expect, it } from "vitest";
import heizkoerper from "../../../src/core/scene/examples/heizkoerper-fenster.json?raw";
import { parseScene } from "../../../src/core/scene/serialize";
import type { SceneDocument } from "../../../src/core/scene/types";
import { buoyancyOf } from "../../../src/sim/gravity";
import { flowNumbers } from "../../../src/sim/metrics";
import { classifyRegime } from "../../../src/sim/regime";

const base = parseScene(heizkoerper);
const stats = { flow: { coupled: true, maxSpeed: 0.05 }, field: { minK: 290, maxK: 300 } };
const ra = (doc: SceneDocument) => flowNumbers(doc, stats, () => undefined)?.regime.ra as number;

describe("Schwerkraft → Löser und Kennzahlen", () => {
  it("Standard: Erde, keine Richtung (bisheriger Pfad)", () => {
    expect(buoyancyOf(base)).toEqual({ g: 9.80665, gravity: undefined });
    expect(buoyancyOf({ ...base, gravity: { kind: "uniform", magnitude: 1.62, angle: 0 } })).toEqual({
      g: 1.62,
      gravity: undefined,
    });
  });

  it("gleichförmig 90° → Einheitsvektor (1, 0); radial → Zentrum", () => {
    const u = buoyancyOf({ ...base, gravity: { kind: "uniform", magnitude: 3.71, angle: Math.PI / 2 } });
    expect(u.g).toBe(3.71);
    expect(u.gravity?.kind).toBe("uniform");
    expect(u.gravity?.x).toBeCloseTo(1, 15);
    expect(u.gravity?.y).toBeCloseTo(0, 15);
    expect(buoyancyOf({ ...base, gravity: { kind: "radial", magnitude: 2, x: 0.1, y: 0.2 } })).toEqual({
      g: 2,
      gravity: { kind: "radial", x: 0.1, y: 0.2 },
    });
  });

  it("Ra skaliert mit |g| und L in Schwerkraftrichtung; Standard unverändert", () => {
    const { width: W, height: H } = base.domain;
    const r0 = ra(base);
    const air = { rho: 1.2, mu: 1.8e-5, cp: 1000, k: 0.026, beta: 1 / 300 };
    expect(classifyRegime({ fluid: air, L: 0.1, dT: 10, U: 0, h: 0.001, g: 1.62 }).ra).toBeCloseTo(
      (classifyRegime({ fluid: air, L: 0.1, dT: 10, U: 0, h: 0.001 }).ra * 1.62) / 9.80665,
      6,
    );
    expect(ra({ ...base, gravity: { kind: "uniform", magnitude: 9.80665, angle: 0 } })).toBe(r0);
    expect(ra({ ...base, gravity: { kind: "uniform", magnitude: 1.62, angle: 0 } })).toBeCloseTo(
      (r0 * 1.62) / 9.80665,
      6,
    );
    expect(ra({ ...base, gravity: { kind: "uniform", magnitude: 9.80665, angle: Math.PI / 2 } })).toBeCloseTo(
      r0 * (W / H) ** 3,
      6,
    );
    expect(ra({ ...base, gravity: { kind: "radial", magnitude: 9.80665, x: 0, y: 0 } })).toBeCloseTo(
      r0 * (Math.min(W, H) / 2 / H) ** 3,
      6,
    );
    expect(ra({ ...base, gravity: { kind: "uniform", magnitude: 0, angle: 0 } })).toBe(0);
  });
});
