// Gemeinsame Schnittstelle der Laufzeiten (Task_12): `SimRuntime` (WebGPU) und `CpuRuntime` (f64-Referenzlöser
// im Web Worker, Canvas 2D). Die Oberfläche (`App.svelte`) kennt nur diese Schnittstelle.

import type { SceneDocument } from "../core/scene/types";
import type { AccuracyMode } from "../sim/modes";
import type { SensorLog } from "../sim/sensors/log";
import type { SteadyResult } from "../sim/solver";
import type { OverlayLayout } from "./sim-runtime";
import type { SpeedSetting, TimeMode } from "./time-control";
import type { Visual } from "./view-settings";

export type Backend = "gpu" | "cpu";

export interface FieldSnapshot {
  nx: number;
  ny: number;
  tRef: number;
  theta: Float32Array;
}

export interface Runtime {
  readonly backend: Backend;
  /** Sensorverlauf der Szene (simulierte Zeit) */
  readonly log: SensorLog;
  readonly visual: Visual;
  readonly isRunning: boolean;
  readonly mode: AccuracyMode;
  readonly steadyRunning: boolean;
  /** Neue Szene übernehmen (Kommando, Undo/Redo, Zwischenstand beim Ziehen); das Feld bleibt erhalten. */
  setScene(doc: SceneDocument): void;
  /** Geladene Szene: übernehmen und auf ihr Anfangsfeld zurücksetzen (t = 0). */
  loadScene(doc: SceneDocument): void;
  /** Weltposition (m) für „T unter dem Zeiger“ (null = kein Zeiger über dem Feld). */
  setPointer(p: [number, number] | null): void;
  setVisual(v: Visual): void;
  setOverlayLayout(l: OverlayLayout): void;
  setMode(mode: AccuracyMode): void;
  /** „Stationär lösen“; null, wenn gerade nicht möglich. Wirft SingularProblemError ohne Verankerung. */
  solveSteady(): Promise<SteadyResult | null>;
  cancelSteady(): void;
  setRunning(running: boolean): void;
  setStepsPerFrame(k: number): void;
  /** Zeit-Betriebsart (Task_15): transient oder Leitungs-Zeitraffer (Strömung angehalten) */
  setTimeMode(m: TimeMode): void;
  /** Ziel-Echtzeitfaktor (Task_15) */
  setSpeed(s: SpeedSetting): void;
  /**
   * Zeitgrenze des Planers (Task_18): die Simulation läuft nicht über `t` (s) hinaus, der letzte Schritt wird
   * verkürzt; ∞ = keine Grenze.
   */
  setTimeLimit(t: number): void;
  /** Temperaturfeld für den Bildexport (Task_19): θ = T − T_ref zeilenweise, j = 0 unten; null ohne Feld. */
  readField(): Promise<FieldSnapshot | null>;
  /** „Reset auf t = 0“ */
  reset(): void;
  stepOnce(): void;
  /** Nur für Tests der Ampel (GPU); false, wenn nicht unterstützt bzw. keine Bilanz vorliegt. */
  injectBalanceErrorForTest(rel: number): boolean;
  destroy(): void;
}
