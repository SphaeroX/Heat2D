// Schnittstelle der Kommando-API zur Anwendung (Task_18). Die Oberfläche (App.svelte) implementiert sie; die
// API kennt weder DOM noch GPU. Laufzeitwerte nur in der Teilmenge, die Abfragen brauchen (strukturell
// kompatibel mit `RuntimeStats` beider Laufzeiten).

import type { ProjectSession } from "../core/project/session";
import type { Project } from "../core/project/types";
import type { Command } from "../core/scene/commands";
import type { SceneDocument } from "../core/scene/types";
import type { ObjectMask } from "../core/trace/mask";
import type { SamPrompt } from "../core/trace/sam";
import type { RgbaImage } from "../core/trace/trace";
import type { TempUnit } from "../core/units/units";
import type { ViewSettings } from "../render/view-settings";
import type { DescribeChanges } from "../report/compare/model";
import type { HistoryEntryInfo, HistoryInfo } from "../sim/history/ring";
import type { AccuracyMode } from "../sim/modes";
import type { SensorLog } from "../sim/sensors/log";
import type { EnergyReport, SteadyResult, StepPlan } from "../sim/solver";
import type { HostExtraFields } from "./result-fields";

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
import type { ReportFigure, ReportModel } from "../report/model";

export interface ApiStats {
  backend: "gpu" | "cpu";
  running: boolean;
  simTime: number;
  stepCount: number;
  stepsPerSecond: number;
  realtimeFactor: number;
  /** GPU-Zeit des letzten Rechen-Batches, ms (Task_66, Entwicklerhilfe; fehlt/NaN ohne Messung bzw. im CPU-Modus) */
  gpuMs?: number;
  grid: { nx: number; ny: number } | null;
  plan: StepPlan | null;
  energy: EnergyReport | null;
  field: { minK: number; maxK: number } | null;
  solver: { solves: number; maxDelta: number; failed: number } | null;
  /** `parts`: je Sensor Leitung, Enthalpiestrom, Strahlung (W/m) der Wärmestromsensoren, sonst NaN (Task_37) */
  sensors: {
    time: number;
    ids: readonly string[];
    values: ArrayLike<number>;
    parts?: ArrayLike<number>;
  } | null;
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
  /** `electric`: elektrische Leistung der Photovoltaik, W/m (Task_40; fehlt ohne) */
  sun: { beta: number; irradiance: number; ready: boolean; electric?: number } | null;
  thermostats: readonly { shape: string; sensor: string; output: number }[];
  /** Partikel (Task_38): IDs und je Partikel x, y, vx, vy, d, Art (0 frei, 1 vorgegeben) */
  particles?: {
    ids: readonly string[];
    data: ArrayLike<number>;
    /** Temperatur je Partikel, K (NaN = ohne; Task_39) */
    T?: ArrayLike<number>;
    /** Energiestand der Kopplung, J/m (Task_39) */
    energy?: { internal: number; heat: number; mech: number; pending: number };
  } | null;
}

export interface ReportExtras {
  figures: ReportFigure[];
  shareUrl: string | null;
  steady: SteadyResult | null;
  adapter: string | null;
  /** Bild der Momentaufnahme (Statistik und Verlauf zum selben Zeitpunkt wie das Bild) */
  stats?: ApiStats | null;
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
  csvUnits(): { temperature: TempUnit; power: "W/m" | "W" };
  /** Sprache für Bibliotheksnamen */
  locale(): "de" | "en";
  /** Gittergrenze des Rechenwerks (CPU-Modus 256, sonst null) */
  gridLimit(): number | null;
  /**
   * Bild des aktuellen Felds (Task_19) mit der eingestellten Farbskala, längere Seite ≤ maxSize px; null, wenn
   * gerade kein Feld vorliegt. Fehlt die Methode, gibt es keinen Bildexport.
   */
  image?(maxSize: number): Promise<ApiImage | null>;
  /** Wärmetropfer (Task_35) für die folgenden Schritte (nur bei laufender Simulation wirksam); null = aus */
  setBrush?(b: { x: number; y: number; radius: number; power: number } | null): void;
  /** Ansichtseinstellungen (Task_42, view.get/view.set); fehlt: nicht unterstützt */
  viewSettings?(): ViewSettings;
  setViewSettings?(patch: Partial<ViewSettings>): void;
  /** Temperatureinheit der Anzeige (Task_42); fehlt: nicht änderbar */
  setTemperatureUnit?(u: TempUnit): void;
  /** Bildquelle eines Feldobjekts in Pixel dekodieren (Task_45, image.trace); fehlt: nicht unterstützt */
  decodeImage?(src: string): Promise<RgbaImage>;
  /**
   * Objektmaske per KI-Segmentierer (Task_78, image.trace mode "ai"): Klicks/Rahmen in Bildpixeln → Maske 0 … 1 in
   * Bildgröße. Lädt das Modell beim ersten Gebrauch nach. Fehlt die Methode (kopflos, MCP ohne App): nicht verfügbar.
   */
  segmentImage?(img: RgbaImage, prompt: SamPrompt): Promise<ObjectMask>;
  /** Materialdarstellung auf dem Feld (Task_25, Browser-Einstellung); fehlt: nicht unterstützt */
  setMaterialsVisible?(on: boolean): void;
  materialsVisible?(): boolean;
  /** Verlauf (Task_26); fehlt: nicht unterstützt. Spulen nur angehalten (sonst null). */
  historyInfo?(): HistoryInfo;
  historySeek?(target: { entry: number } | { time: number }): Promise<HistoryEntryInfo | null>;
  historyStep?(direction: -1 | 1, big?: boolean): Promise<HistoryEntryInfo | null>;
  /**
   * Bericht (Task_29): Teile der Momentaufnahme, die nur die App hat (Bilder, Teilen-Link, letztes
   * „Stationär lösen“, GPU-Adapter). Fehlt die Methode: ohne Bilder und Link.
   */
  reportExtras?(): Promise<ReportExtras>;
  /** PDF aus dem Berichtsmodell (lädt pdfmake und Schrift); fehlt: kein PDF in dieser Umgebung */
  reportPdf?(model: ReportModel): Promise<Uint8Array>;
  /** Datei herunterladen (App: Download-Ordner); fehlt: nicht unterstützt */
  download?(fileName: string, mimeType: string, bytes: Uint8Array): void;
  /**
   * Projekt mit Varianten (Task_50): Sitzung, deren aktive Variante `doc()`/`execute()` bedienen. Der Host
   * übernimmt bei einem Wechsel (`onSwitch`) die neue Szene in die Laufzeit (t = 0). Fehlt: `case.*` und
   * `project.*` sind nicht verfügbar.
   */
  session?(): ProjectSession;
  /** Projekt laden (App: im CPU-Modus Gitter herunterrechnen); fehlt: `session().loadProject` */
  loadProject?(p: Project): Project;
  /**
   * Temperaturfeld der Laufzeit (Task_52, Ergebnisse je Variante): T = tRef + θ, zeilenweise j·nx + i, j = 0
   * unten; null ohne Feld. Fehlt: `case.run` ist nicht verfügbar.
   */
  readField?(): Promise<{ nx: number; ny: number; tRef: number; theta: ArrayLike<number> } | null>;
  /**
   * Rohfelder weiterer Größen für die Ergebnisse je Variante (Task_84; gleiches Gitter wie `readField`):
   * MAC-Geschwindigkeiten, ρc_p, Markierung, Feuchte – soweit vorhanden. Fehlt: nur das Temperaturfeld.
   */
  readResultFields?(): Promise<HostExtraFields | null>;
  /**
   * Wartet, bis die aktuelle Szene in der Laufzeit liegt und `stats()`/`log()` den letzten Stand zeigen
   * (Task_52; App: Szene übernommen und Sensorwerte zurückgelesen). Fehlt: sofort.
   */
  settle?(): Promise<void>;
  /**
   * Änderungen einer Variante gegenüber ihrer Ursprungsvariante als Textzeilen in der Berichtssprache
   * (Vergleichsbericht, Task_54; App: dieselben Zeilen wie „Änderungen“). Fehlt: Kurzform des Berichts.
   */
  describeChanges?: DescribeChanges;
}
