// Projekt mit Varianten (Task_50): Typen. Format: docs/project-format.md.

import type { SceneDocument } from "../scene/types";
import type { Direction } from "./compare";
import type { CompareChoice } from "./compare-choice";
import type { CaseResult, RunSettings } from "./results";

/**
 * Eingebettetes 3D-Modell (Task_53): verschweißte Ecken und Dreiecke kompakt als Base64 (Little Endian),
 * erkannt über die Prüfsumme `meshChecksum`. Kodierung: `src/core/project/models.ts`.
 */
export interface ProjectModel {
  /** FNV-1a 64 bit (16 Hex-Zeichen) über Ecken (f64) und Indizes (u32) */
  checksum: string;
  /** Dateiname */
  name: string;
  vertices: number;
  triangles: number;
  /** Speichergenauigkeit der Ecken (f32 nur, wenn verlustfrei) */
  precision: "f32" | "f64";
  /** Ecken x, y, z je Ecke */
  positions: string;
  /** Dreiecke (3 × u32) */
  indices: string;
}

/**
 * Herkunft einer Variante (erweiterbar, z. B. Task_53: Schnitt eines 3D-Modells). Reines JSON-Objekt mit
 * nicht leerem `kind`; weitere Felder legt der jeweilige Erzeuger fest und werden unverändert durchgereicht.
 */
export interface CaseOrigin {
  kind: string;
  [key: string]: unknown;
}

/** Eine Variante (Fall) des Projekts: vollständige Szene (Format v1) mit Name, Notiz und Abstammung. */
export interface ProjectCase {
  /** stabil und im Projekt eindeutig (`C1`, `C2` …) */
  id: string;
  /** Anzeigename (nicht leer) */
  name: string;
  /** Freitext */
  note: string;
  /** ID der Ursprungsvariante (Kopie davon); fehlt bei Wurzeln (erste Variante, leer angelegt) */
  basedOn?: string;
  /** Herkunft (optional, erweiterbar) */
  origin?: CaseOrigin;
  /** vollständiges Szenendokument; Kopien behalten die IDs von Formen, Sensoren und Objekten */
  scene: SceneDocument;
  /**
   * festgehaltenes Ergebnis (Task_52, optional). Bleibt bei Bearbeitungen erhalten; ob es noch gilt, sagt der
   * Fingerabdruck (`resultStatus`). Wird beim Kopieren nicht übernommen.
   */
  result?: CaseResult;
}

/** Einstellungen der Vergleichsansicht (Task_52): Bezugsvariante und Richtung je Kennwert. */
export interface CompareSettings {
  /** ID der Bezugsvariante (fehlt oder unbekannt: die erste) */
  reference?: string;
  /** Richtung je Zeilenschlüssel der Vergleichstabelle (fehlt: neutral) */
  directions?: Record<string, Direction>;
  /** Task_85: Auswahl für Vergleichsbericht und -ansicht (Varianten, Bildgrößen, Sensoren, Kennwert-Gruppen) */
  choice?: CompareChoice;
}

/** Projekt: geordnete Liste der Varianten (mindestens eine) und die aktive Variante. */
export interface Project {
  name: string;
  cases: ProjectCase[];
  /** ID der aktiven Variante */
  active: string;
  /** Lauf-Einstellungen für „rechnen“ (Task_52, optional; fehlt: stationär, Interaktiv) */
  run?: RunSettings;
  /** Einstellungen der Vergleichsansicht (Task_52, optional) */
  compare?: CompareSettings;
  /** eingebettete 3D-Modelle für „Schnitt neu legen“ (Task_53, optional) */
  models?: ProjectModel[];
}
