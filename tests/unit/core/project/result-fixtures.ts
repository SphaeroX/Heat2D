// Task_52: Testergebnis einer Variante (gemeinsam für results/compare/serialize-Tests).
import {
  type CaseResult,
  DEFAULT_RUN_SETTINGS,
  encodeField,
  sceneFingerprint,
} from "../../../../src/core/project/results";
import type { SceneDocument } from "../../../../src/core/scene/types";

export function sampleResult(scene: SceneDocument, over: Partial<CaseResult> = {}): CaseResult {
  return {
    fingerprint: sceneFingerprint(scene),
    settings: { ...DEFAULT_RUN_SETTINGS },
    time: 0,
    steady: true,
    backend: "cpu",
    grid: { nx: 4, ny: 2 },
    field: { min: 293.15, max: 300, mean: 296 },
    bodies: [{ id: "b", name: "Block", min: 294, max: 299, mean: 297, cells: 3 }],
    sensors: [
      {
        id: "T1",
        name: "T 1",
        kind: "thermometer",
        unit: "K",
        value: 295,
        mean: 294,
        min: 293.15,
        max: 295,
        series: { t: [0, 1], v: [293.15, 295] },
      },
    ],
    balance: { supplied: 10, removed: 9.5, stored: 0.5, error: 0, relError: 1e-7 },
    accuracy: { level: "ok", checks: [{ key: "balance", level: "ok", value: 1e-7 }] },
    metrics: [],
    image: null,
    temperature: {
      nx: 4,
      ny: 2,
      width: 0.4,
      height: 0.2,
      data: encodeField(Float64Array.of(1, 2, 3, 4, 5, 6, 7, 8)),
    },
    ...over,
  };
}
