// Berichtsmodell (Task_29): reine Daten ohne DOM, aus denen alle Formate (HTML, Markdown-ZIP, PDF) entstehen.
// Zellen tragen den Anzeigetext (aus den App-Formatierern) und daneben den SI-Wert für Tests und JSON.

import type { MeasureUnits } from "../core/format/measure";
import type { SceneDocument } from "../core/scene/types";
import type { AccuracyLevel } from "../sim/balance";
import type { AccuracyMode } from "../sim/modes";
import type { SensorLog } from "../sim/sensors/log";
import type { EnergyReport, SteadyResult, StepPlan } from "../sim/solver";
import type { CompareSectionId } from "./compare/model";
import type { ReportLanguage } from "./texts";

export const SECTION_IDS = [
  "head",
  "scene",
  "bodies",
  "materials",
  "figures",
  "sensors",
  "accuracy",
  "assumptions",
  "notes",
  "appendix",
] as const;
export type SectionId = (typeof SECTION_IDS)[number];

export type TemplateId = "short" | "full";
/** Vorlagen: Kurzbericht (1–2 Seiten) und Vollständig. */
export const TEMPLATES: Record<TemplateId, readonly SectionId[]> = {
  short: ["head", "figures", "sensors", "accuracy", "notes"],
  full: SECTION_IDS,
};

export type Paper = "A4" | "Letter";

/** Tabellen- oder Wertzelle: Anzeigetext und (falls Zahl) SI-Wert mit SI-Einheit. */
export interface Cell {
  text: string;
  si?: number;
  unit?: string;
  /** Zeilenschlüssel (Vergleichsbericht, Task_54: z. B. `field.max`) */
  key?: string;
  /** bester Wert (Task_54): Form + Text „bester“ in allen Formaten */
  mark?: "best";
  /** Stufe als Form + Text (Task_54: Ergebnisstatus, Ampel je Variante) */
  level?: AccuracyLevel;
}

export interface ListItem {
  text: string;
  url?: string;
}

export interface VerdictRow {
  key: string;
  label: string;
  value: Cell;
  threshold: string;
  level: AccuracyLevel;
  levelLabel: string;
}

export type Block =
  | { kind: "kv"; rows: { key: string; label: string; value: Cell; url?: string }[] }
  | {
      kind: "table";
      id: string;
      columns: string[];
      /** Spalten rechtsbündig (Zahlen) */
      numeric: boolean[];
      rows: Cell[][];
    }
  | { kind: "text"; text: string; tone?: "info" | "warn" | "error" }
  | { kind: "list"; items: ListItem[] }
  | { kind: "figure"; index: number; caption: string }
  /** Task_85: Bilder nebeneinander (umbrechend); `index: null` = Hinweis statt Bild (Text in `caption`) */
  | { kind: "figures"; id: string; items: { index: number | null; caption: string }[]; caption: string }
  | { kind: "svg"; id: string; svg: string; width: number; height: number; caption: string }
  | { kind: "verdict"; level: AccuracyLevel; label: string; rows: VerdictRow[] };

/** Abschnitts-ID: Einzelbericht (Task_29), Vergleichsbericht (Task_54) und je Variante `case-<ID>` */
export type ReportSectionId = SectionId | CompareSectionId | `case-${string}`;

export interface ReportSection {
  id: ReportSectionId;
  title: string;
  blocks: Block[];
}

/** Bild im Bericht (PNG); Pixelmaße für das Layout. */
export interface ReportFigure {
  png: Uint8Array;
  width: number;
  height: number;
  /** simulierte Zeit des Bilds, s */
  time: number;
  /** Farbskala (Name), Bereich in K */
  scale: string;
  lo: number;
  hi: number;
}

export interface ReportAttachment {
  name: string;
  mimeType: string;
  text: string;
}

export interface ReportModel {
  format: "heat2d-report";
  version: 1;
  /** Vergleichsbericht über mehrere Varianten (Task_54); fehlt beim Einzelbericht */
  kind?: "compare";
  language: ReportLanguage;
  paper: Paper;
  title: string;
  author: string;
  /** Datum als Anzeigetext und ISO-Zeitpunkt der Erzeugung (= input.now) */
  date: string;
  created: string;
  appVersion: string;
  sceneName: string;
  /** Pflichthinweise (nicht abwählbar, in jeder Vorlage oben) */
  warnings: string[];
  sections: ReportSection[];
  figures: ReportFigure[];
  attachments: ReportAttachment[];
  shareUrl: string | null;
  checksum: string;
  footer: string;
  logo: { png: Uint8Array; width: number; height: number } | null;
}

/** Laufzeitzustand, den der Bericht braucht (Teilmenge von ApiStats; src/report importiert src/api nicht). */
export interface ReportStats {
  backend: "gpu" | "cpu";
  simTime: number;
  stepCount: number;
  grid: { nx: number; ny: number } | null;
  plan: StepPlan | null;
  energy: EnergyReport | null;
  field: { minK: number; maxK: number } | null;
  solver: { solves: number; maxDelta: number; failed: number } | null;
  sensors: { time: number; ids: readonly string[]; values: ArrayLike<number> } | null;
  flow: { coupled: boolean; dt: number; maxSpeed: number; unsupported: boolean } | null;
}

/** Eingabe des Berichts: eine eingefrorene Momentaufnahme. */
export interface ReportInput {
  doc: SceneDocument;
  stats: ReportStats | null;
  log: SensorLog | null;
  mode: AccuracyMode;
  timeMode: "transient" | "conduction";
  units: MeasureUnits;
  /** Ergebnis von „Stationär lösen“, solange Zeit und Szene seitdem unverändert sind */
  steady: SteadyResult | null;
  app: { version: string; adapter: string | null };
  shareUrl: string | null;
  figures: ReportFigure[];
  /** Zeitpunkt der Erzeugung (einziger Zeitstempel im Modell) */
  now: Date;
  /** SHA-256 der Szenendatei (Hex), siehe sceneChecksum */
  checksum: string;
}
