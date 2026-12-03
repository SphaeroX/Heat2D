// Dokumentmodell einer Szene (Kern, ohne DOM/GPU). Alle Größen in SI-Einheiten; Dateiformat und
// Einheiten: docs/scene-format.md. Dokumente sind unveränderlich: Änderungen laufen über Kommandos
// (`commands.ts`), die ein neues Dokument mit struktureller Teilung liefern.

export type Side = "west" | "east" | "south" | "north";
export const SIDES: readonly Side[] = ["west", "east", "south", "north"];

/** Stoffwerte, konstant (keine Temperaturabhängigkeit in v1). */
export interface Material {
  name: string;
  /** Wärmeleitfähigkeit, W/(m·K), > 0 */
  k: number;
  /** Dichte, kg/m³, > 0 */
  rho: number;
  /** spezifische Wärmekapazität, J/(kg·K), > 0 */
  cp: number;
  /** Fluid-Zellen sind für die Strömung (ab Task_13) offen; für die Leitung ohne Bedeutung. */
  phase: "solid" | "fluid";
  /** dynamische Viskosität, Pa·s, > 0 (optional, seit Task_13; nur für Fluide in Strömungsszenen) */
  mu?: number;
  /** Wärmeausdehnungskoeffizient β, 1/K, > 0 (optional, seit Task_14; Auftrieb im Fluid, fehlt: kein Auftrieb) */
  beta?: number;
  /**
   * Emissionsgrad ε der Oberfläche, 0…1 (optional, seit Task_16; grau, diffus). Nur Festkörper strahlen,
   * Fluide sind durchsichtig. Fehlt der Wert, gilt `DEFAULT_EMISSIVITY`.
   */
  emissivity?: number;
  /** solarer (kurzwelliger) Absorptionsgrad α_s, 0…1 (optional, seit Task_17; fehlt: Bibliothek bzw. 0,6) */
  solarAbsorptance?: number;
  /** solarer Transmissionsgrad τ_s je Körperdurchquerung, 0…1, α_s + τ_s ≤ 1 (optional, seit Task_17; fehlt: 0) */
  solarTransmittance?: number;
}

/** solarer Absorptionsgrad, wenn ein Festkörper keinen angibt (Beton, Ziegel, Holz ≈ 0,6; Task_17). */
export const DEFAULT_SOLAR_ABSORPTANCE = 0.6;

/**
 * Sonne (Task_17): Parallelbündel. „angle“: Licht aus Richtung (cos β, sin β) der Szene mit der effektiven
 * Bestrahlungsstärke G₂D; „location“: Sonnenstand aus Zeit und Ort, projiziert in den vertikalen Schnitt,
 * dessen +x-Achse in Richtung `planeAzimuth` zeigt (Azimut von Nord im Uhrzeigersinn).
 */
export type SunSettings =
  | {
      kind: "angle";
      /** Profilwinkel β, rad, 0 < β < π */
      angle: number;
      /** W/m², ≥ 0 */
      irradiance: number;
    }
  | {
      kind: "location";
      /** Zeitpunkt bei t = 0, ISO 8601 in UTC (z. B. „2026-06-21T10:00:00Z“) */
      start: string;
      /** Breite und Länge, rad (Nord bzw. Ost positiv) */
      latitude: number;
      longitude: number;
      /** Azimut der +x-Achse der Szene, rad */
      planeAzimuth: number;
      /** Direktnormalstrahlung, W/m², ≥ 0 */
      dni: number;
      /** Sonne läuft mit der simulierten Zeit */
      dayCourse: boolean;
    };

/** Thermostat einer Wärmequelle (Task_17): regelt die Leistung anhand eines Temperatursensors. */
export type Thermostat =
  | {
      /** ID eines Temperatursensors (Thermometer oder Bereichsmittel) */
      sensor: string;
      mode: "onOff";
      /** Sollwert, K */
      setpoint: number;
      /** Schaltdifferenz, K (> 0): ein bei Soll − Δ/2, aus bei Soll + Δ/2 */
      hysteresis: number;
    }
  | {
      sensor: string;
      mode: "pi";
      setpoint: number;
      /** Verstärkung K_p, 1/K (> 0) */
      kp: number;
      /** Nachstellzeit T_i, s (> 0) */
      ti: number;
    };

/** Emissionsgrad, wenn ein Festkörper keinen angibt (typisch nichtmetallische Oberflächen, Task_16). */
export const DEFAULT_EMISSIVITY = 0.9;

/**
 * Strahlungsrand einer Gebietsseite (Task_16): „Umgebung“ = schwarze Umgebung fester Temperatur
 * (fehlt `temperature`: Anfangstemperatur der Szene), „reflektierend“ = diffus reflektierende Wand (ε = 0).
 */
export type RadiationBoundary = { type: "environment"; temperature?: number } | { type: "reflective" };

/** Flächenstrahlung der Szene (Task_16): fehlt das Feld, gibt es keine Strahlung. */
export interface RadiationSettings {
  boundary: Record<Side, RadiationBoundary>;
}

/**
 * Strömungsrand einer Gebietsseite (Task_13). Tangentialgeschwindigkeiten zeigen bei Süd/Nord in +x,
 * bei West/Ost in +y; Einlassgeschwindigkeiten sind mittlere Geschwindigkeiten in das Gebiet hinein.
 */
export type FlowBoundary =
  /** Haftwand; `velocity` = Tangentialgeschwindigkeit einer bewegten Wand, m/s (fehlt: 0) */
  | { type: "wall"; velocity?: number }
  /** Gleitwand (keine Reibung) */
  | { type: "slip" }
  /** Geschwindigkeitseinlass: mittlere Geschwindigkeit in m/s (> 0), Profil gleichförmig (Standard) oder parabolisch */
  | { type: "inlet"; velocity: number; profile?: "uniform" | "parabolic" }
  /** offener Auslass (Druck 0, Rückströmung zugelassen) */
  | { type: "outlet" };

/** Strömung der Szene (Task_13): fehlt das Feld, ruht das Fluid (nur Wärmeleitung). */
export interface FlowSettings {
  boundary: Record<Side, FlowBoundary>;
}

/** Geometrie in lokalen Koordinaten (Ursprung = Position der Form, vor der Drehung), m. */
export type Geometry =
  | { kind: "rect"; width: number; height: number }
  | { kind: "ellipse"; width: number; height: number }
  /** einfaches Polygon (ohne Selbstüberschneidung), ≥ 3 Punkte, Umlaufsinn beliebig */
  | { kind: "polygon"; points: readonly (readonly [number, number])[] };

/** Lage der Form: Position (m) im Gebiet und Drehung gegen den Uhrzeigersinn (rad). */
export interface Transform {
  x: number;
  y: number;
  rotation: number;
}

/** Thermische Rolle einer Form. */
export type Role =
  | { kind: "none" }
  /** Wärmequelle: Gesamtleistung je Meter Tiefe, W/m (gleichmäßig über die sichtbare Fläche verteilt) */
  | { kind: "heater"; power: number; thermostat?: Thermostat }
  /** Körper fester Temperatur (Dirichlet-Zellen), K */
  | { kind: "fixed"; temperature: number }
  /**
   * Ventilator (Task_14): weiche Geschwindigkeitsvorgabe im Gebiet der Form, m/s entlang der lokalen +x-Achse
   * (Drehung der Form = Blasrichtung). Die Form sollte aus dem Fluid der Szene bestehen; für die Leitung
   * wirkt sie wie eine Form ohne Rolle. Ellipsen und Polygone wirken über ihr umschreibendes Rechteck.
   */
  | { kind: "fan"; speed: number };

export interface Shape {
  /** stabile, eindeutige ID (bleibt über alle Kommandos und Speichern/Laden erhalten) */
  id: string;
  name: string;
  geometry: Geometry;
  transform: Transform;
  /** Schlüssel in `SceneDocument.materials` */
  material: string;
  role: Role;
  /** Anfangstemperatur der Form, K; fehlt sie, gilt die der Szene */
  initialTemperature?: number;
}

export type BoundarySpec =
  | { type: "adiabatic" }
  /** Wandtemperatur, K */
  | { type: "dirichlet"; T: number }
  /** eintretender Wärmestrom, W/m² (positiv = Heizen) */
  | { type: "neumann"; qIn: number }
  /** Wärmeübergang h in W/(m²·K), Umgebungstemperatur in K */
  | { type: "robin"; h: number; Tinf: number };

/** Sensortypen (Task_09); Anemometer folgt mit der Strömung (Task_15). */
export type SensorKind = "thermometer" | "heatFlux" | "areaMean" | "anemometer";

/**
 * Messfühler in der Szene. Sensoren beeinflussen die Rechnung nicht. Lage in m (Gebietskoordinaten).
 * - Thermometer: Temperatur am Punkt (x, y), bilinear aus den Zellmittelpunkten interpoliert.
 * - Wärmestrom: Leistung je Meter Tiefe durch die Linie der Länge `length` um (x, y), W/m; positiv in
 *   Richtung der Normalen `(cos angle, sin angle)` (angle = 0: Linie senkrecht, Fluss nach +x).
 * - Bereichsmittel: flächengewichtetes Mittel der Temperatur über das achsparallele Rechteck
 *   `width × height` um (x, y).
 */
export type Sensor =
  | { id: string; name: string; kind: "thermometer"; x: number; y: number }
  | { id: string; name: string; kind: "heatFlux"; x: number; y: number; length: number; angle: number }
  | { id: string; name: string; kind: "areaMean"; x: number; y: number; width: number; height: number }
  /** Anemometer (Task_15): Geschwindigkeitsbetrag (m/s) und Richtung am Punkt (x, y), bilinear aus dem MAC-Feld */
  | { id: string; name: string; kind: "anemometer"; x: number; y: number };

type WithoutIdName<T> = T extends unknown ? Omit<T, "id" | "name"> : never;
/** Sensor-Geometrie ohne ID und Namen (je Typ). */
export type SensorGeometry = WithoutIdName<Sensor>;

export interface SceneDocument {
  name: string;
  /** Rechengebiet [0, width] × [0, height], m; y nach oben */
  domain: { width: number; height: number };
  /** Zellen in x und y */
  grid: { nx: number; ny: number };
  /**
   * Tiefe des 2D-Schnitts senkrecht zur Ebene, m (> 0, optional; fehlt sie, gilt 1 m). Rechnung und
   * Datei bleiben je Meter Tiefe (W/m); die Tiefe rechnet nur Anzeigen in W bzw. J um.
   */
  depth?: number;
  /** Anfangstemperatur der Szene (Hintergrund und Formen ohne eigene), zugleich Bezugstemperatur, K */
  initialTemperature: number;
  /** Material, das alle nicht von Formen bedeckten Teile füllt */
  background: { material: string };
  boundary: Record<Side, BoundarySpec>;
  materials: Record<string, Material>;
  /** Zeichenreihenfolge: spätere Formen liegen oben und verdecken frühere */
  shapes: Shape[];
  /** Sensoren in Listenreihenfolge (optional, seit Task_09; fehlt das Feld, gibt es keine) */
  sensors?: Sensor[];
  /** inkompressible Strömung im Fluid (optional, seit Task_13; fehlt das Feld, ruht das Fluid) */
  flow?: FlowSettings;
  /** graue, diffuse Flächenstrahlung (optional, seit Task_16; fehlt das Feld, keine Strahlung) */
  radiation?: RadiationSettings;
  /** Sonne als Parallelbündel (optional, seit Task_17) */
  sun?: SunSettings;
}

/** Standardtiefe des 2D-Schnitts, m. */
export const DEFAULT_DEPTH = 1;

/** Tiefe der Szene in m (Standard 1 m). */
export function sceneDepth(doc: Pick<SceneDocument, "depth">): number {
  return doc.depth ?? DEFAULT_DEPTH;
}
