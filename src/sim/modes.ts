// Genauigkeitsmodi „Interaktiv“ und „Genau“ (Task_11). Festlegung und Begründung:
// docs/research/Task_11-mehrgitter-stationaer.md, Abschnitt 7; Ampelschwellen in docs/design.md. Kein DOM.

import { ACCURACY_THRESHOLDS, type AccuracyThresholds } from "./balance";

export type AccuracyMode = "interactive" | "accurate";

/** Strömung je Modus (Task_13, Aufarbeitung docs/research/Task_13-stroemung-projektion.md, 3.3/3.7). */
export interface FlowModeConfig {
  /** CFL-Zahl Δt·(|u|/Δx + |v|/Δy) */
  cfl: number;
  /** Toleranz des Druckzuwachses (Energienorm relativ) */
  pressureTol: number;
  /** CG-Iterationen je Teilschritt (eingefroren nach Konvergenz; gemessen 3 bzw. 4 gebraucht) */
  pressureIterations: number;
  /** höchstens so viele Strömungsteilschritte je Bild (darüber läuft die Simulation langsamer) */
  maxSubsteps: number;
}

export interface ModeConfig {
  mode: AccuracyMode;
  /** Länge eines Teilschritts als Vielfaches von Δt_pos (RKL2-Superschritt) */
  stepFactor: number;
  /** Toleranz des Rückwärtsfehlers für implizite Schritte und „stationär lösen“ */
  linearTol: number;
  /** Schwellen der Genauigkeitsampel */
  thresholds: AccuracyThresholds;
  flow: FlowModeConfig;
}

export const MODES: Record<AccuracyMode, ModeConfig> = {
  /** ≈ 5 % bei Benchmarks: RKL2 s = 10 (27·Δt_pos), η ≤ 1e-5 (Energienorm), Schwellen aus Task_09 */
  interactive: {
    mode: "interactive",
    stepFactor: 27,
    linearTol: 1e-5,
    thresholds: ACCURACY_THRESHOLDS,
    flow: { cfl: 0.5, pressureTol: 1e-4, pressureIterations: 4, maxSubsteps: 16 },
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
    flow: { cfl: 0.3, pressureTol: 1e-5, pressureIterations: 6, maxSubsteps: 16 },
  },
};

export function modeConfig(mode: AccuracyMode): ModeConfig {
  return MODES[mode];
}

/** Laufzeitwarnungen (Task_24): maschinenlesbar für Oberfläche und Kommando-API. */
export type RuntimeWarning = "convectionOff";

export interface ConvectionState {
  /** Szene hat Strömung eingeschaltet */
  flow: boolean;
  /** Strömung kann auf diesem Rechenweg nicht laufen (CPU-Modus; dort gibt es einen eigenen Hinweis) */
  unsupported?: boolean;
  timeMode: "transient" | "conduction";
}

/**
 * Leitungs-Zeitraffer mit Strömung: das Strömungsfeld ist eingefroren und transportiert keine Wärme
 * (Advektion aus, Task_15) – Konvektion wird nicht gerechnet.
 */
export function convectionOff(s: ConvectionState): boolean {
  return s.flow && !s.unsupported && s.timeMode === "conduction";
}

export function runtimeWarnings(s: ConvectionState): RuntimeWarning[] {
  return convectionOff(s) ? ["convectionOff"] : [];
}
