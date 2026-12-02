// Genauigkeitsmodi „Interaktiv“ und „Genau“ (Task_11). Festlegung und Begründung:
// docs/research/Task_11-mehrgitter-stationaer.md, Abschnitt 7; Ampelschwellen in docs/design.md. Kein DOM.

import { ACCURACY_THRESHOLDS, type AccuracyThresholds } from "./balance";

export type AccuracyMode = "interactive" | "accurate";

export interface ModeConfig {
  mode: AccuracyMode;
  /** Länge eines Teilschritts als Vielfaches von Δt_pos (RKL2-Superschritt) */
  stepFactor: number;
  /** Toleranz des Rückwärtsfehlers für implizite Schritte und „stationär lösen“ */
  linearTol: number;
  /** Schwellen der Genauigkeitsampel */
  thresholds: AccuracyThresholds;
}

export const MODES: Record<AccuracyMode, ModeConfig> = {
  /** ≈ 5 % bei Benchmarks: RKL2 s = 10 (27·Δt_pos), η ≤ 1e-5 (Energienorm), Schwellen aus Task_09 */
  interactive: {
    mode: "interactive",
    stepFactor: 27,
    linearTol: 1e-5,
    thresholds: ACCURACY_THRESHOLDS,
  },
  /** ≈ 1 % bei Benchmarks: RKL2 s = 4 (4·Δt_pos, Zeitfehler ∝ τ² ≈ 45× kleiner), η ≤ 1e-6 (Energienorm), strengere Ampel */
  accurate: {
    mode: "accurate",
    stepFactor: 4,
    linearTol: 1e-6,
    thresholds: {
      balance: { ok: 1e-5, warn: 1e-3 },
      timeStep: { ok: 10, warn: 100 },
      resolution: { ok: 20, warn: 5 },
      implicitStep: { ok: 0.005, warn: 0.05 },
    },
  },
};

export function modeConfig(mode: AccuracyMode): ModeConfig {
  return MODES[mode];
}
