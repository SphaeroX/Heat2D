// Optimierer (Task_55): Typen des Kerns. Ohne DOM und ohne Laufzeit – die Zielfunktion kommt als asynchrone
// Funktion herein. Verfahren und Begriffe: docs/research/Task_55-optimierer.md.

/** stetige Stellgröße mit Grenzen; gerechnet wird auf dem ganzzahligen Auflösungsraster (Abschnitt 3.1) */
export interface ContinuousSpec {
  kind: "continuous";
  lo: number;
  hi: number;
  /** Auflösung r (Standard je Bindung, Abschnitt 8.1); das Raster teilt [lo, hi] in N = round((hi − lo)/r) Schritte */
  resolution: number;
  /** Schrittweite des Nutzers (ersetzt die Auflösung): N = floor((hi − lo)/s), obere Grenze lo + N·s */
  step?: number;
  /** Startwert (Standard: Mitte des Bereichs) */
  start?: number;
}

/** diskrete Stellgröße: Auswahlliste mit `count` Einträgen; Wert = Index */
export interface DiscreteSpec {
  kind: "discrete";
  count: number;
}

export type VariableSpec = ContinuousSpec | DiscreteSpec;

/** min, max oder „Sollwert treffen“ (|Wert − Soll|, intern (Wert − Soll)²) */
export type Sense = "min" | "max" | "target";

export interface ObjectiveSpec {
  sense: Sense;
  /** Sollwert (nur bei `target`) */
  target?: number;
}

/** Nebenbedingung Kennwert ≤ bzw. ≥ Grenze; skalierter Abstand g = (Wert − Grenze)/s bzw. (Grenze − Wert)/s */
export interface ConstraintSpec {
  op: "<=" | ">=";
  limit: number;
  /** Skala s > 0 (Abschnitt 7: 1 K für Temperaturen, sonst max(|Grenze|, 10⁻¹²)) */
  scale: number;
}

/** Genauigkeitsampel eines Laufs (wie `ResultLevel`) */
export type Level = "ok" | "warn" | "red";

/** Ergebnis einer Auswertung: ungültig (nicht baubar, Lauf fehlgeschlagen) oder Zielwert und Kennwerte der Nebenbedingungen */
export type Outcome =
  | { invalid: true; reason?: string; level?: Level }
  | { invalid?: false; value: number; constraints?: readonly number[]; level?: Level };

/** Zielfunktion: x in SI (diskrete Größen als Index), k = Rasterindizes. Wirft `OptimizeCancelled` beim Abbruch. */
export type Objective = (x: readonly number[], k: readonly number[]) => Promise<Outcome>;

export type Phase = "scan" | "brent" | "accept" | "start" | "search" | "poll" | "restart" | "study";

/** Eintrag im Protokoll: eine Auswertung (verschiedener Punkt, kostet Budget) */
export interface Evaluation {
  /** laufende Nummer ab 1 */
  n: number;
  /** Stellgrößen (SI; diskrete als Index) */
  x: number[];
  /** Rasterindizes (diskrete: Index) */
  k: number[];
  /** Zielwert (SI) bzw. null ohne Wert */
  value: number | null;
  /** minimierter Wert: min → Wert, max → −Wert, Sollwert → (Wert − Soll)²; null, wenn ungültig */
  f: number | null;
  /** Kennwerte der Nebenbedingungen (SI) */
  constraints: number[];
  /** skalierte Abstände je Nebenbedingung (≤ 0 = erfüllt) */
  g: number[];
  /** Σ max(0, g); +∞ bei ungültig */
  viol: number;
  feasible: boolean;
  /** nicht gewertet (ungültig, Lauf fehlgeschlagen, rote Ampel ohne countRed) */
  invalid: boolean;
  reason?: string;
  level: Level | null;
  phase: Phase;
  /** Lauf (0 = erster, Neustarts zählen weiter) */
  run: number;
  /** Kombination der diskreten Größen (nur bei gemischten Aufgaben) */
  combo?: number;
  /** Nummer des besten Punkts nach dieser Auswertung */
  bestSoFar: number;
}

export type StopReason = "resolution" | "budget" | "cancelled" | "flat" | "infeasible";

/** Unsicherheit je stetiger Stellgröße (Abschnitt 8.3) */
export interface Diagnosis {
  /** Auflösung r (SI); null bei diskreten Größen */
  resolution: number | null;
  /** Gewinn eines Rasterschritts min(f₊, f₋) − f₀; null ohne Nachbarn */
  deltaF: number | null;
  /** Krümmung (f₊ − 2f₀ + f₋)/r²; null ohne beide Nachbarn */
  curvature: number | null;
  /** Unsicherheit u (SI); null = nicht bestimmbar */
  uncertainty: number | null;
  /** Gitter begrenzt die Feinheit (δf ≤ ε) */
  gridLimited: boolean;
}

export interface RunInfo {
  /** Nummer der Startauswertung (bzw. des Startpunkts im Speicher: 0) */
  start: string;
  /** Rasterpunkt am Ende des Laufs (Schlüssel) */
  end: string;
}

export interface ComboInfo {
  index: number;
  /** Indizes der diskreten Größen */
  values: number[];
  evaluations: number;
  best: number | null;
}

export interface OptimizeResult {
  method: "brent" | "pattern" | "study" | "discrete";
  best: Evaluation | null;
  /** neue Auswertungen dieses Laufs (Treffer im Speicher fehlen) */
  evaluations: Evaluation[];
  reason: StopReason;
  runs: RunInfo[];
  diagnosis: Diagnosis[];
  /** Störschwelle ε = 10⁻³ · Spanne der zulässigen Zielwerte */
  epsilon: number;
  combos?: ComboInfo[];
}

/** Zwischenspeicher: Schlüssel = Rasterindizes (bei diskreten Größen deren Index) */
export type Cache = Map<string, Evaluation>;
export const createCache = (): Cache => new Map();
export const keyOf = (k: readonly number[]): string => k.join(",");

export class OptimizeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "OptimizeError";
  }
}

/** Abbruch während einer Auswertung (die Auswertung zählt nicht) */
export class OptimizeCancelled extends Error {
  constructor(message = "abgebrochen") {
    super(message);
    this.name = "OptimizeCancelled";
  }
}
