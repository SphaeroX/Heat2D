// Eingangstypen der Übernahme-Pipeline (Task_44): quellenneutrale Umrisse aus SVG (Task_44) oder
// Konturerkennung (Task_45). Schnittstelle: docs/research/Task_44-svg-import.md, Abschnitt 8.

import type { Cubic } from "../path";

/** Kontur in Quellkoordinaten aus kubischen Segmenten (Strecken mit Griffen auf den Endpunkten). */
export interface ImportContour {
  cubics: Cubic[];
  closed: boolean;
}

export type StrokeJoin = "miter" | "round" | "bevel";
export type StrokeCap = "butt" | "round" | "square";

/** Ein Element der Quelle (z. B. ein SVG-Pfad oder eine erkannte Kontur samt Löchern). */
export interface ImportOutline {
  contours: ImportContour[];
  fillRule: "nonzero" | "evenodd";
  /** gefüllte Fläche (offene Konturen werden dafür geschlossen) */
  fill: boolean;
  /** Strich (nur ausgewertet, wenn `fill` false ist): Breite in Quelleinheiten */
  stroke?: { width: number; join: StrokeJoin; cap: StrokeCap };
  /** Materialgruppe (z. B. Füllfarbe „#1a2b3c“) */
  group: string;
  /** Name aus der Quelle (id, Beschriftung) */
  name?: string;
}

/** Hinweis auf nicht übernommene Bestandteile der Quelle */
export interface IgnoredInfo {
  what: string;
  count: number;
}

/** Ergebnis eines Quell-Lesers */
export interface ImportSource {
  outlines: ImportOutline[];
  /** y-Achse der Quelle zeigt nach unten (SVG, Bilder) */
  yDown: boolean;
  /** Meter je Quelleinheit; null = keine absolute Größe bekannt */
  unit: number | null;
  ignored: IgnoredInfo[];
  /** Bildfläche der Quelle in Quellkoordinaten (SVG: Viewport), für „In Körper umwandeln“ */
  viewport?: { x: number; y: number; width: number; height: number };
  /**
   * Bezugsrahmen in Quellkoordinaten für Einpassen, Bezugsmaß und Lage (Task_53: Hülle des 3D-Modells in der
   * Schnittebene, damit alle Schnitte einer Achse dieselbe Abbildung bekommen); fehlt: Hülle der Umrisse.
   */
  frame?: { x: number; y: number; width: number; height: number };
  /** Warnung, wenn ein Strich stark ungleichmäßig skaliert wurde */
  strokeApprox?: number;
}
