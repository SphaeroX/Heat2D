// Schnittstelle der Kommando-API zur Anwendung (Task_18). Die Oberfläche (App.svelte) implementiert sie; die
// API kennt weder DOM noch GPU. Laufzeitwerte nur in der Teilmenge, die Abfragen brauchen (strukturell
// kompatibel mit `RuntimeStats` beider Laufzeiten).

import type { Command } from "../core/scene/commands";
import type { SceneDocument } from "../core/scene/types";
import type { AccuracyMode } from "../sim/modes";
import type { SensorLog } from "../sim/sensors/log";
import type { EnergyReport, SteadyResult, StepPlan } from "../sim/solver";

export interface ApiImage {
  mimeType: "image/png";
  /** Base64 */
  data: string;
  width: number;
  height: number;
  /** Farbskala und Bereich der Abbildung, K */
  colormap: string;
  range: { minK: number; maxK: number };
}

export type ApiSpeed = 1 | 10 | 100 | 1000 | "max";
export type ApiTimeMode = "transient" | "conduction";

/** Laufzeitzustand (Teilmenge von `RuntimeStats`). */
export interface ApiStats {
  backend: "gpu" | "cpu";
  running: boolean;
  simTime: number;
  stepCount: number;
  stepsPerSecond: number;
  realtimeFactor: number;
  grid: { nx: number; ny: number } | null;
  plan: StepPlan | null;
  energy: EnergyReport | null;
  field: { minK: number; maxK: number } | null;
  solver: { solves: number; maxDelta: number; failed: number } | null;
  sensors: { time: number; ids: readonly string[]; values: ArrayLike<number> } | null;
  flow: {
    coupled: boolean;
    dt: number;
    maxSpeed: number;
    failed: boolean;
    error: string | null;
    unsupported: boolean;
    frozen: boolean;
  } | null;
  radiation: { active: boolean; computing: boolean; patches: number; error: string | null } | null;
  sun: { beta: number; irradiance: number; ready: boolean } | null;
  thermostats: readonly { shape: string; sensor: string; output: number }[];
}

export interface ApiHost {
  /** aktuelles Szenendokument */
  doc(): SceneDocument;
  /** Kommando ausführen (ein Schritt der Historie); wirft CommandError */
  execute(cmd: Command): SceneDocument;
  undo(): boolean;
  redo(): boolean;
  /** Szene laden (Historie leer, Feld und Zeit auf t = 0; im CPU-Modus ggf. heruntergerechnet) */
  load(doc: SceneDocument): SceneDocument;
  setRunning(on: boolean): void;
  /** ein Bild weiterrechnen (nur angehalten) */
  step(): void;
  /** „Reset auf t = 0“ */
  reset(): void;
  setMode(m: AccuracyMode): void;
  mode(): AccuracyMode;
  setSpeed(s: ApiSpeed): void;
  speed(): ApiSpeed;
  setTimeMode(m: ApiTimeMode): void;
  timeMode(): ApiTimeMode;
  /** „Stationär lösen“; null, wenn gerade nicht möglich (Laufzeit fehlt, Strahlung, Strömung …) */
  solveSteady(): Promise<SteadyResult | null>;
  /** Zeitgrenze des Planers an die Laufzeit (∞ = keine) */
  setTimeLimit(t: number): void;
  /** letzter Laufzeitzustand (null ohne Laufzeit) */
  stats(): ApiStats | null;
  /** Sensorverlauf (null ohne Laufzeit) */
  log(): SensorLog | null;
  /** Anzeigeeinheiten für CSV */
  csvUnits(): { temperature: "°C" | "K"; power: "W/m" | "W" };
  /** Sprache für Bibliotheksnamen */
  locale(): "de" | "en";
  /** Gittergrenze des Rechenwerks (CPU-Modus 256, sonst null) */
  gridLimit(): number | null;
  /**
   * Bild des aktuellen Felds (Task_19) mit der eingestellten Farbskala, längere Seite ≤ maxSize px; null, wenn
   * gerade kein Feld vorliegt. Fehlt die Methode, gibt es keinen Bildexport.
   */
  image?(maxSize: number): Promise<ApiImage | null>;
}
