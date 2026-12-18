// Vergleichsbericht (Task_54): Eingabe, Abschnitte, Vorlagen und Optionen. Das Ergebnis ist ein gewöhnliches
// Berichtsmodell (`ReportModel`, Task_29) – dieselben Format-Schreiber (PDF, HTML, Markdown-ZIP) geben es aus.
// Werte kommen nur aus den festgehaltenen Ergebnissen der Varianten (`CaseResult`, Task_52) und der
// Vergleichstabelle (`compareTable`), nie aus der laufenden Simulation.
//
// Erweiterbar: neue Abschnitts-ID in `COMPARE_SECTION_IDS` eintragen, Eingabefeld in `CompareReportInput` ergänzen
// und in `build.ts` einen Erzeuger in `make` anlegen (so geschehen für „optimization“, Task_55).

import type { CompareRow, Direction } from "../../core/project/compare";
import type { CompareChoice } from "../../core/project/compare-choice";
import type { SceneDiff } from "../../core/project/diff";
import type { Project } from "../../core/project/types";
import type { SceneDocument } from "../../core/scene/types";
import type { TempUnit } from "../../core/units/units";
import type { Paper, ReportFigure, TemplateId } from "../model";
import type { ReportLanguage } from "../texts";
import type { CompareImageSet } from "./figures";

export const COMPARE_SECTION_IDS = [
  "head",
  "overview",
  "images",
  "cases",
  "differences",
  "sensors",
  "optimization",
  "assumptions",
  "notes",
  "appendix",
] as const;
export type CompareSectionId = (typeof COMPARE_SECTION_IDS)[number];

/** Vorlagen: Kurzbericht = nur die Übersicht (Kopf, Rangfolge, Vergleichstabelle), Vollständig = alles. */
export const COMPARE_TEMPLATES: Record<TemplateId, readonly CompareSectionId[]> = {
  short: ["head", "overview", "notes"],
  full: COMPARE_SECTION_IDS,
};

/** Zielgröße der Rangfolge: Zeilenschlüssel der Vergleichstabelle (z. B. `field.max`, `sensor.Q1`) und Richtung. */
export interface CompareTarget {
  key: string;
  direction: "min" | "max";
}

/** Eintrag der Änderungsliste als fertiger Text (App: `changeRows`, Task_51). */
export interface ChangeText {
  name: string;
  status: "added" | "removed" | "changed";
  details: string[];
}

/**
 * Textzeilen der Änderungen einer Variante gegenüber ihrem Ursprung in der Berichtssprache. Die App reicht hier
 * `changeRows` (src/ui/editor/change-list.ts) durch; ohne Funktion nennt der Bericht nur die Art der Änderung.
 */
export type DescribeChanges = (
  diff: SceneDiff,
  base: SceneDocument,
  target: SceneDocument,
  language: ReportLanguage,
) => ChangeText[];

export interface CompareReportInput {
  /** eingefrorene Kopie des Projekts (mit Ergebnissen) */
  project: Project;
  /** gezeigte Varianten in dieser Reihenfolge (mindestens zwei) */
  ids: string[];
  /** Bezugsvariante (Δ, Differenzfelder) */
  reference: string;
  /** Zielgröße der Rangfolge; null = keine Rangfolge */
  target: CompareTarget | null;
  /** Richtung je Zeilenschlüssel für „bester Wert“ (die Zielgröße kommt hinzu) */
  directions: Record<string, Direction>;
  /** Anzeigeeinheiten (Leistungen der Vergleichstabelle immer je Meter Tiefe, wie case.compare) */
  units: { temperature: TempUnit; power: "W/m" | "W" };
  /** Farbskala der Feldbilder */
  colormap: string;
  /** Bilder: Feldbilder mit gemeinsamer Skala und Differenzfelder (PNG, `compareFigures`) */
  figures: ReportFigure[];
  /** Index in `figures` je Varianten-ID */
  figureIndex: { field: Record<string, number>; diff: Record<string, number> };
  describeChanges: DescribeChanges | null;
  app: { version: string };
  /** Zeitpunkt der Erzeugung (einziger Zeitstempel) */
  now: Date;
  /** SHA-256 der Projektdatei (Hex) */
  checksum: string;
  /** Task_55: letzter abgeschlossener Lauf des Optimierers bzw. der Parameterstudie; fehlt/null = kein Abschnitt */
  optimization?: CompareOptimization | null;
  /** Task_85: Auswahl (Bildgrößen, Sensoren, Kennwert-Gruppen); fehlt = Standard (bisheriger Bericht) */
  choice?: CompareChoice;
  /** Task_85: Bildsätze je gewählter Größe (`compareImageSets`); fehlt = kein Abschnitt „Bildvergleich“ */
  images?: CompareImageSet[];
}

/** Lauf des Optimierers für den Bericht (aus `optimizeState`, Werte SI; Auswahllisten mit Anzeigenamen). */
export interface CompareOptimization {
  method: "optimize" | "study";
  /** Name der Ausgangsvariante */
  baseName: string;
  objective: { key: string; sense: "min" | "max" | "target"; target?: number };
  /** Zeile der Zielgröße (Beschriftung, Größe); null ohne Ergebnis */
  objectiveRow: Pick<CompareRow, "key" | "group" | "name" | "stat" | "quantity"> | null;
  constraints: { key: string; op: "<=" | ">="; limit: number }[];
  variables: {
    label: string;
    /** SI-Einheit (m, rad, K, W/m …) */
    unit: string;
    kind: "continuous" | "discrete";
    lo: number;
    hi: number;
    resolution: number;
    steps: number;
    /** Anzeigenamen der Auswahlliste */
    options?: string[];
  }[];
  evaluations: {
    n: number;
    x: number[];
    value: number | null;
    feasible: boolean;
    invalid: boolean;
    bestSoFar: number;
  }[];
  best: number | null;
  reason: "resolution" | "budget" | "cancelled" | "flat" | "infeasible" | null;
  diagnosis: { uncertainty: number | null; gridLimited: boolean }[];
  budget: number;
  /** Gitter der Ausgangsvariante */
  grid: { nx: number; ny: number };
}

export interface CompareReportOptions {
  language: ReportLanguage;
  paper: Paper;
  template: TemplateId;
  sections: readonly CompareSectionId[];
  title: string;
  author: string;
  notes: string;
  logo: { png: Uint8Array; width: number; height: number } | null;
}

export function defaultCompareOptions(language: ReportLanguage): CompareReportOptions {
  return {
    language,
    paper: "A4",
    template: "full",
    sections: COMPARE_TEMPLATES.full,
    title: "",
    author: "",
    notes: "",
    logo: null,
  };
}

export const isCompareSectionId = (s: unknown): s is CompareSectionId =>
  typeof s === "string" && (COMPARE_SECTION_IDS as readonly string[]).includes(s);

/** Abschnitte in fester Reihenfolge, ohne Duplikate. */
export function orderCompareSections(ids: readonly CompareSectionId[]): CompareSectionId[] {
  const set = new Set(ids);
  return COMPARE_SECTION_IDS.filter((s) => set.has(s));
}
