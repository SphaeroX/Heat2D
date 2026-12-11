// Testhilfen für den Vergleichsbericht (Task_54): Projekt mit Varianten und von Hand gesetzten Ergebnissen, damit
// Rangfolge und Δ-Werte von Hand nachgerechnet werden können.
import { addCase, projectFromScene, setCaseResult, setRunSettings } from "../../../src/core/project/project";
import {
  type CaseResult,
  DEFAULT_RUN_SETTINGS,
  encodeField,
  sceneFingerprint,
} from "../../../src/core/project/results";
import type { Project } from "../../../src/core/project/types";
import type { Material, SceneDocument } from "../../../src/core/scene/types";
import type { CompareReportInput } from "../../../src/report/compare/model";

/** fester Zeitpunkt (wie helpers.ts; hier ohne node:fs, damit auch Browser-Tests die Hilfen nutzen) */
export const NOW = new Date("2026-12-03T10:00:00Z");

export function plate(name = "Platte"): SceneDocument {
  return {
    name,
    domain: { width: 0.1, height: 0.05 },
    grid: { nx: 20, ny: 10 },
    initialTemperature: 293.15,
    background: { material: "luft" },
    boundary: {
      west: { type: "dirichlet", T: 373.15 },
      east: { type: "dirichlet", T: 293.15 },
      south: { type: "adiabatic" },
      north: { type: "adiabatic" },
    },
    materials: {
      luft: { name: "Luft", k: 0.026, rho: 1.2, cp: 1005, phase: "fluid" },
      cu: { name: "Kupfer", k: 394, rho: 8960, cp: 385, phase: "solid" },
    },
    shapes: [
      {
        id: "s1",
        name: "Block",
        geometry: { kind: "rect", width: 0.02, height: 0.02 },
        transform: { x: 0.05, y: 0.025, rotation: 0 },
        material: "cu",
        role: { kind: "none" },
      },
    ],
    sensors: [{ id: "T1", name: "T 1", kind: "thermometer", x: 0.03, y: 0.025 }],
  };
}

/** Ergebnis mit gegebenen Kennwerten: Feld max/mean/min, Sensor T1, Bilanz, gleichförmiges 4×2-Feld (Mittel). */
export function resultOf(
  scene: SceneDocument,
  v: {
    max: number;
    mean: number;
    min: number;
    t1: number;
    supplied?: number;
    level?: "ok" | "warn" | "error";
  },
): CaseResult {
  return {
    fingerprint: sceneFingerprint(scene),
    settings: { ...DEFAULT_RUN_SETTINGS },
    time: 0,
    steady: true,
    backend: "cpu",
    grid: { nx: scene.grid.nx, ny: scene.grid.ny },
    field: { max: v.max, mean: v.mean, min: v.min },
    bodies: [{ id: "s1", name: "Block", max: v.max - 1, mean: v.mean, min: v.min + 1, cells: 16 }],
    sensors: [
      {
        id: "T1",
        name: "T 1",
        kind: "thermometer",
        unit: "K",
        value: v.t1,
        mean: v.t1,
        min: v.t1,
        max: v.t1,
        series: { t: [0, 10], v: [v.t1 - 5, v.t1] },
      },
    ],
    balance:
      v.supplied === undefined
        ? null
        : { supplied: v.supplied, removed: -v.supplied, stored: 0, error: 0, relError: 1e-6 },
    accuracy: {
      level: v.level ?? "ok",
      checks: [
        { key: "resolution", level: v.level ?? "ok", value: 20 },
        { key: "solver", level: "ok", value: 0 },
      ],
    },
    metrics: [],
    image: null,
    temperature: {
      nx: 4,
      ny: 2,
      width: scene.domain.width,
      height: scene.domain.height,
      data: encodeField([v.min, v.mean, v.mean, v.max, v.min, v.mean, v.mean, v.max]),
    },
  };
}

/**
 * Projekt A/B/C: A (Bezug) T max 350 K, B Kupferblock verschoben T max 340 K, C T max 360 K.
 * Sensor T1: 330 / 325 / 335 K. Optional C veraltet (Szene nach dem Rechnen geändert) bzw. ohne Ergebnis.
 */
export function threeCases(opts: { stale?: boolean; missing?: boolean } = {}): Project {
  const a = plate("Platte");
  let p = projectFromScene(a, { caseName: "A" });
  p = setRunSettings(p, { ...DEFAULT_RUN_SETTINGS });
  const b: SceneDocument = {
    ...a,
    shapes: a.shapes.map((s) => ({ ...s, transform: { ...s.transform, x: 0.06 } })),
  };
  const c: SceneDocument = {
    ...a,
    materials: { ...a.materials, cu: { ...(a.materials.cu as Material), k: 200 } },
  };
  let r = addCase(p, { from: "C1", name: "B", scene: b, note: "Block 10 mm nach rechts" });
  p = r.project;
  r = addCase(p, { from: "C1", name: "C", scene: c });
  p = r.project;
  p = setCaseResult(p, "C1", resultOf(a, { max: 350, mean: 320, min: 293.15, t1: 330, supplied: 12 }));
  p = setCaseResult(p, "C2", resultOf(b, { max: 340, mean: 318, min: 293.15, t1: 325, supplied: 14 }));
  if (!opts.missing) {
    const stale = opts.stale ? { ...c, initialTemperature: 300 } : c;
    p = setCaseResult(p, "C3", resultOf(c, { max: 360, mean: 322, min: 293.15, t1: 335, supplied: 10 }));
    if (opts.stale) p = { ...p, cases: p.cases.map((x) => (x.id === "C3" ? { ...x, scene: stale } : x)) };
  }
  return { ...p, active: "C1" };
}

export function compareInput(p: Project, over: Partial<CompareReportInput> = {}): CompareReportInput {
  return {
    project: p,
    ids: p.cases.map((c) => c.id),
    reference: "C1",
    target: { key: "field.max", direction: "min" },
    directions: {},
    units: { temperature: "°C", power: "W/m" },
    colormap: "inferno",
    figures: [],
    figureIndex: { field: {}, diff: {} },
    describeChanges: null,
    app: { version: "1.0.0" },
    now: NOW,
    checksum: "0123456789abcdef",
    ...over,
  };
}
