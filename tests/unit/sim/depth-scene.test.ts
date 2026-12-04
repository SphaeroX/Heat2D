// Task_36 auf Szenenebene: Feld `depthLoss` (h_z, T_∞,z) → h_V = 2 h_z / Tiefe im Problem, Randprofil
// `profile` einer festen Randtemperatur (linear zwischen Stützstellen, an den Flächenmitten), Prüfung,
// Biot-Zahl in der Tiefe, CPU-Rechenkern gegen die exponentielle Abkühlung eines Blechs.
import { describe, expect, it } from "vitest";
import { applyCommand } from "../../../src/core/scene/commands";
import { depthBiot, profileValue } from "../../../src/core/scene/depth-loss";
import { sceneSensors } from "../../../src/core/scene/sensors";
import type { SceneDocument } from "../../../src/core/scene/types";
import { decodeScene, SceneValidationError } from "../../../src/core/scene/validate";
import { summarizeBalance } from "../../../src/sim/balance";
import { CpuEngine } from "../../../src/sim/cpu/engine";
import { CpuRasterBackend, SceneCompiler } from "../../../src/sim/raster/compiler";
import { MAT, scene } from "./raster/helpers";

const H = 12;
const TINF = 283.15;
const D = 0.002;

function plate(): SceneDocument {
  return {
    ...scene({
      domain: { width: 0.1, height: 0.1 },
      grid: { nx: 10, ny: 10 },
      background: { material: "copper" },
      initialTemperature: 353.15,
      shapes: [],
    }),
    depth: D,
    depthLoss: { h: H, Tinf: TINF },
    sensors: [{ id: "T1", name: "Mitte", kind: "thermometer", x: 0.05, y: 0.05 }],
  };
}

describe("Szenenfeld depthLoss und Randprofil", () => {
  it("Prüfung: gültig übernommen, ungültige Werte mit Pfad abgelehnt", () => {
    const d = plate();
    const ok = decodeScene(JSON.parse(JSON.stringify(d)));
    expect(ok.depthLoss).toEqual({ h: H, Tinf: TINF });
    expect(() => decodeScene({ ...d, depthLoss: { h: -1, Tinf: 300 } })).toThrow(/depthLoss\.h/);
    expect(() => decodeScene({ ...d, depthLoss: { h: 1 } })).toThrow(SceneValidationError);
    const prof = (profile: unknown) =>
      decodeScene({ ...d, boundary: { ...d.boundary, west: { type: "dirichlet", T: 300, profile } } });
    expect(
      prof([
        [0, 300],
        [0.1, 350],
      ]).boundary.west,
    ).toEqual({
      type: "dirichlet",
      T: 300,
      profile: [
        [0, 300],
        [0.1, 350],
      ],
    });
    expect(() => prof([])).toThrow(/west\.profile/);
    expect(() =>
      prof([
        [0.1, 300],
        [0.05, 310],
      ]),
    ).toThrow(/west\.profile/);
    expect(() => prof([[0, -5]])).toThrow(/west\.profile/);
    expect(() => prof([[-0.01, 300]])).toThrow(/west\.profile/);
  });

  it("Profilwert linear, außerhalb konstant", () => {
    const p: [number, number][] = [
      [0.02, 300],
      [0.06, 340],
    ];
    expect(profileValue(p, 0)).toBe(300);
    expect(profileValue(p, 0.04)).toBeCloseTo(320, 12);
    expect(profileValue(p, 0.1)).toBe(340);
  });

  it("Zusammenbau: h_V = 2 h/Tiefe, Profil an den Flächenmitten, Änderung → vollständig", async () => {
    const c = new SceneCompiler(new CpuRasterBackend());
    let d = plate();
    d = {
      ...d,
      boundary: {
        ...d.boundary,
        south: {
          type: "dirichlet",
          T: 300,
          profile: [
            [0, 300],
            [0.1, 400],
          ],
        },
      },
    };
    const r = await c.compile(d);
    expect(r.problem.depthLoss?.hv).toBeCloseTo((2 * H) / D, 9);
    expect(r.problem.depthLoss?.Tinf).toBe(TINF);
    const s = r.problem.bc.south;
    if (s.type !== "dirichlet" || typeof s.T === "number") throw new Error("Profil fehlt");
    for (let i = 0; i < 10; i++) expect(s.T[i]).toBeCloseTo(300 + 100 * ((i + 0.5) / 10), 9);
    const d2 = applyCommand(d, { type: "updateScene", changes: { depthLoss: { h: 2 * H, Tinf: TINF } } }).doc;
    const r2 = await c.compile(d2);
    expect(r2.update.kind).toBe("full");
    expect(r2.problem.depthLoss?.hv).toBeCloseTo((4 * H) / D, 9);
    const d3 = applyCommand(d2, { type: "updateScene", changes: { depthLoss: null } }).doc;
    expect(d3.depthLoss).toBeUndefined();
    const r3 = await c.compile(d3);
    expect(r3.problem.depthLoss).toBeUndefined();
    // h = 0 schaltet aus
    const r4 = await new SceneCompiler(new CpuRasterBackend()).compile({
      ...d,
      depthLoss: { h: 0, Tinf: TINF },
    });
    expect(r4.problem.depthLoss).toBeUndefined();
  });

  it("Biot-Zahl in der Tiefe: h d / (2 k) über die verwendeten Stoffe, null ohne Tiefenverlust", () => {
    const d = plate();
    expect(depthBiot(d)?.value).toBeCloseTo((H * D) / (2 * (MAT.copper.k as number)), 12);
    expect(depthBiot({ ...d, depthLoss: undefined })).toBeNull();
    const pvc = { ...d, background: { material: "pvc" }, depth: 0.05 };
    const b = depthBiot(pvc);
    expect(b?.material).toBe("pvc");
    expect(b?.value).toBeCloseTo((H * 0.05) / (2 * 0.17), 12);
  });
});

describe("Tiefenverlust im CPU-Rechenkern", () => {
  it("Blech kühlt exponentiell ab, Bilanzposten `depth`, Bilanz < 1e-6", async () => {
    const d = plate();
    const e = new CpuEngine();
    await e.setScene(d, true);
    e.setProbe(sceneSensors(d).map((s) => s as never));
    const rc = (MAT.copper.rho as number) * (MAT.copper.cp as number);
    const rate = (2 * H) / (D * rc);
    let worst = 0;
    let t = 0;
    let last: Awaited<ReturnType<CpuEngine["frame"]>> = null;
    while (t < 600) {
      last = await e.frame({ steps: 200, arrows: null });
      if (!last) throw new Error("keine Szene");
      t = last.time;
      const exact = TINF + (353.15 - TINF) * Math.exp(-rate * t);
      worst = Math.max(worst, Math.abs((last.sensors[0] as number) - exact));
    }
    expect(worst).toBeLessThan(0.01 * 70);
    const en = last?.energy;
    if (!en) throw new Error("keine Bilanz");
    expect(en.supplied.depth).toBeLessThan(0);
    const b = summarizeBalance(en);
    expect(b.relError).toBeLessThan(1e-6);
    expect(b.depth).toBeCloseTo(en.supplied.depth as number, 9);
    expect(b.removed).toBeGreaterThanOrEqual(-(en.supplied.depth as number) * (1 - 1e-12));
  }, 60_000);
});
