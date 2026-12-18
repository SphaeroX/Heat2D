// Gemeinsame Schnittstelle der Laufzeiten (Task_12): `SimRuntime` (WebGPU) und `CpuRuntime` (f64-Referenzlöser
// im Web Worker, Canvas 2D). Die Oberfläche (`App.svelte`) kennt nur diese Schnittstelle.

import type { HostExtraFields } from "../api/result-fields";
import type { SceneDocument } from "../core/scene/types";
import type { HeatBrush } from "../sim/dynamics";
import type { HistoryThumb } from "../sim/history/journal";
import type { HistoryEntryInfo } from "../sim/history/ring";
import type { AccuracyMode } from "../sim/modes";
import type { PatchGeom, ViewFactorMatrix } from "../sim/radiation/view-factors";
import type { SensorLog } from "../sim/sensors/log";
import type { SteadyResult } from "../sim/solver";
import type { HistoryTarget } from "./history-control";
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

/**
 * Daten der Zusatzansichten (Task_33): Temperatur wie `FieldSnapshot`, dazu – wo das Backend sie liefert –
 * ρc_p je Zelle (Wärmeenergie), Wärmestrom an beliebigen Punkten in Zellkoordinaten (Wärmestromlinien) und
 * die MAC-Geschwindigkeiten (Geschwindigkeitspfeile).
 */
export interface ViewData extends FieldSnapshot {
  dx: number;
  dy: number;
  rhoCp: ArrayLike<number> | null;
  flux: { qxAt: (fx: number, fy: number) => number; qyAt: (fx: number, fy: number) => number } | null;
  flow: { u: ArrayLike<number>; v: ArrayLike<number> } | null;
}

/** Strahlungsgeometrie für Sichtfaktorlinien und Sonnenstrahlen (Task_33). */
export interface RadiationGeometry {
  patches: readonly PatchGeom[];
  vf: ViewFactorMatrix;
  domain: { width: number; height: number };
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
  /** Wärmetropfer (Task_35) für die folgenden Schritte; null = loslassen. Nicht in der Undo-Historie. */
  setBrush(b: HeatBrush | null): void;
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
  /**
   * Task_52: die zuletzt übergebene Szene liegt im Löser (auch ein ausstehender Reset nach `loadScene` ist
   * erledigt). Grundlage für „Variante rechnen“: erst dann gelten Feld, Sensoren und `solveSteady`.
   */
  readonly settled: boolean;
  /** Temperaturfeld für den Bildexport (Task_19): θ = T − T_ref zeilenweise, j = 0 unten; null ohne Feld. */
  readField(): Promise<FieldSnapshot | null>;
  /**
   * Rohfelder weiterer Ergebnisgrößen für „Variante rechnen“ (Task_84: Strömung, ρc_p, Skalare); fehlt im
   * CPU-Modus (dort nur das Temperaturfeld).
   */
  readResultFields?(): Promise<HostExtraFields | null>;
  /** Zusatzansichten (Task_33): Feld und je nach Wunsch Wärmestrom/Geschwindigkeit; null ohne Feld. */
  readViewData(o: { flux: boolean; flow: boolean }): Promise<ViewData | null>;
  /** Strahlungsmodell der Szene (Task_33); null ohne Strahlung bzw. solange es rechnet oder im CPU-Modus. */
  radiationGeometry(): RadiationGeometry | null;
  /** „Reset auf t = 0“ */
  reset(): void;
  stepOnce(): void;
  /**
   * Verlauf (Task_26): nur angehalten auf einen Eintrag spulen (`time` rastet auf den nächstgelegenen ein);
   * Feld, Sensoren und Bilanz zeigen danach diesen Zeitpunkt. null ohne passenden Eintrag bzw. im Lauf.
   */
  historySeek(target: HistoryTarget): Promise<HistoryEntryInfo | null>;
  /** Einen Eintrag zurück/vor (groß: zehn); null am Rand bzw. im Lauf */
  historyStep(direction: -1 | 1, big?: boolean): Promise<HistoryEntryInfo | null>;
  /** Speicherbudget des Verlaufs in Byte (0 = aus); leert den Verlauf */
  setHistoryBudget(bytes: number): void;
  /** Rückspulpunkt beim Weiterrechnen neben der Gegenwart (Planer zurückstellen, Task_26) */
  onHistoryRewind: ((time: number) => void) | null;
  /** Vorschaubild eines Verlaufseintrags (Task_43): Blockmittel der Temperatur, längere Seite ≤ max */
  historyThumb(entry: number, max?: number): Promise<HistoryThumb | null>;
  /**
   * Szenenstand (Task_43, Variante B): Spulen hat einen Eintrag eines anderen Szenenstands eingesetzt; die
   * Laufzeit rechnet bereits mit `doc`, der Editor soll ihn übernehmen (setScene mit genau diesem Objekt).
   */
  onSceneState: ((doc: SceneDocument) => void) | null;
  /** Nur für Tests der Ampel (GPU); false, wenn nicht unterstützt bzw. keine Bilanz vorliegt. */
  injectBalanceErrorForTest(rel: number): boolean;
  destroy(): void;
}
