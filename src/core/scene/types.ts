// Dokumentmodell einer Szene (Kern, ohne DOM/GPU). Alle Größen in SI-Einheiten; Dateiformat und
// Einheiten: docs/scene-format.md. Dokumente sind unveränderlich: Änderungen laufen über Kommandos
// (`commands.ts`), die ein neues Dokument mit struktureller Teilung liefern.

import type { ColorScales } from "./color-scales";

export type { ColorScales } from "./color-scales";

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
  /**
   * spiegelnder Anteil der solaren Reflexion ρ_s = 1 − α_s − τ_s, 0…1 (optional, seit Task_40; nur undurchsichtige
   * Oberflächen; fehlt: 0 = rein diffus)
   */
  solarSpecular?: number;
  /**
   * Darstellungsfarbe `#RRGGBB` (optional, seit Task_25; reine Darstellung ohne physikalische Bedeutung).
   * Fehlt: Bibliothek bzw. automatische Farbe (`materialAppearance`).
   */
  color?: string;
  /** Darstellungsmuster (optional, seit Task_25; fehlt: Bibliothek bzw. Kategorie-Standard) */
  texture?: TextureId;
  /** Stoßzahl e für Partikel, 0…1 (optional, seit Task_38; fehlt: `DEFAULT_RESTITUTION` = 0,8) */
  restitution?: number;
}

/** Muster der Materialdarstellung (Task_25), selbst gestaltet und prozedural. */
export const TEXTURES = [
  "none",
  "plain",
  "brushed",
  "hatch",
  "grain",
  "brick",
  "stipple",
  "fiber",
  "glass",
  "dots",
] as const;
export type TextureId = (typeof TEXTURES)[number];
export const isTextureId = (v: unknown): v is TextureId => (TEXTURES as readonly unknown[]).includes(v);
/** Darstellungsfarbe im Format (Groß- oder Kleinbuchstaben) */
export const COLOR_RE = /^#[0-9A-Fa-f]{6}$/;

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

/**
 * Temperaturabhängige Heizleistung (Task_35): P(T) = P₀ · max(0, 1 + α (T − T₀)) je Zelle.
 * α < 0: Leistung sinkt mit der Temperatur (selbstregelnde PTC-Heizung), α > 0: steigt (NTC, kann durchgehen).
 */
export interface Thermistor {
  /** Temperaturkoeffizient α, 1/K */
  alpha: number;
  /** Bezugstemperatur T₀, K (> 0) */
  reference: number;
}

/**
 * Zeitprofil (Task_35): Stützstellen [t in s, Wert], t streng steigend ab 0, linear interpoliert, davor erster,
 * danach letzter Wert. Periodisch: Periode = letzter Zeitpunkt (> 0), braucht ≥ 2 Stützstellen.
 * Wert: Heizung = Faktor auf die Leistung (1 = 100 %), feste Temperatur = Temperatur in K.
 */
export interface Schedule {
  points: [number, number][];
  periodic?: boolean;
}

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
  | ({ type: "inlet"; velocity: number; profile?: "uniform" | "parabolic" } & InflowState)
  /** offener Auslass (Druck 0, Rückströmung zugelassen) */
  | ({ type: "outlet" } & InflowState);

/**
 * Zustand einströmender Luft an einem offenen Rand (Task_63), optional: Temperatur in K (fehlt: Anfangstemperatur
 * der Szene T_b) und relative Feuchte 0…1 bei dieser Temperatur (fehlt: Umgebungsfeuchte q_b, also dieselbe
 * absolute Feuchte). Markierung strömt immer mit 0 ein.
 */
export interface InflowState {
  temperature?: number;
  humidity?: number;
}

/** Strömung der Szene (Task_13): fehlt das Feld, ruht das Fluid (nur Wärmeleitung). */
export interface FlowSettings {
  boundary: Record<Side, FlowBoundary>;
  /**
   * strömendes Fluid (Materialschlüssel, optional seit Task_31); fehlt es: Hintergrund, falls Fluid, sonst das
   * erste Fluid der Formliste. Andere Fluide ruhen (nur Leitung).
   */
  fluid?: string;
  /**
   * Markierung (Task_60, optional): passiver Skalar, der die markierten Formen (`Shape.marked`) mit dem Fluid
   * verfolgt; Diffusivität in m²/s (Standard 2·10⁻⁵, Selbstdiffusion von Luft).
   */
  tracer?: { diffusivity?: number };
  /**
   * Luftfeuchte (Task_61, optional; schaltet den Feuchtetransport ein): relative Feuchte der Umgebung 0…1 bei
   * `initialTemperature` (Außenluft, Einströmzustand), Gesamtdruck in Pa (Standard 101 325), Diffusivität des
   * Wasserdampfs in m²/s (Standard 2,4·10⁻⁵), Feuchteanteil im Auftrieb (Standard an)
   */
  humidity?: { ambient: number; pressure?: number; diffusivity?: number; buoyancy?: boolean };
}

/** Geometrie in lokalen Koordinaten (Ursprung = Position der Form, vor der Drehung), m. */
export type Geometry =
  | { kind: "rect"; width: number; height: number }
  | { kind: "ellipse"; width: number; height: number }
  /** einfaches Polygon (ohne Selbstüberschneidung), ≥ 3 Punkte, Umlaufsinn beliebig */
  | { kind: "polygon"; points: readonly (readonly [number, number])[] }
  /**
   * Freiform (Task_23): geschlossene Konturen aus Strecken und kubischen Bézierkurven, Füllregel
   * gerade-ungerade (Löcher, mehrere Teile). Segment i → i+1: P₀ = p_i, P₁ = p_i + out_i,
   * P₂ = p_{i+1} + in_{i+1}, P₃ = p_{i+1}; Griffe null → Strecke. Geometrie: src/core/scene/path.ts.
   */
  | { kind: "path"; contours: readonly (readonly PathNode[])[] };

/** Knoten eines Pfads: [x, y] (Ecke ohne Griffe) oder [x, y, ix, iy, ox, oy] (Griffe relativ zum Knoten), m. */
export type PathNode = readonly [number, number] | readonly [number, number, number, number, number, number];

/** Lage der Form: Position (m) im Gebiet und Drehung gegen den Uhrzeigersinn (rad). */
export interface Transform {
  x: number;
  y: number;
  rotation: number;
}

/** Thermische Rolle einer Form. */
export type Role =
  | { kind: "none" }
  /**
   * Wärmequelle: Gesamtleistung je Meter Tiefe, W/m (gleichmäßig über die sichtbare Fläche verteilt).
   * Optional (Task_35): Thermistor (Leistung hängt von der Zelltemperatur ab) und Zeitprofil (Faktor auf `power`).
   */
  | { kind: "heater"; power: number; thermostat?: Thermostat; thermistor?: Thermistor; schedule?: Schedule }
  /** Körper fester Temperatur (Dirichlet-Zellen), K; optional mit Zeitprofil der Temperatur in K (Task_35) */
  | { kind: "fixed"; temperature: number; schedule?: Schedule }
  /**
   * Ventilator (Task_14): weiche Geschwindigkeitsvorgabe auf der Fläche der Form, m/s (negativ = Ansaugen).
   * Blasrichtung ohne `outlet` = lokale +x-Achse, sonst nach `outlet` (Task_30); sie dreht mit der Form.
   * Die Form sollte aus dem Fluid der Szene bestehen; für die Leitung wirkt sie wie eine Form ohne Rolle.
   * Seit Task_30 wirken alle Formarten auf ihrer echten Fläche (vorher Ellipsen/Polygone als Hüllrechteck).
   */
  | { kind: "fan"; speed: number; outlet?: FanOutlet };

/**
 * Austrittsrichtung eines Ventilators (Task_30), im lokalen System der Form (dreht mit):
 * `edge` = Kante der Kontur, Richtung = äußere Normale (Rechteck 0 = +x, 1 = +y, 2 = −x, 3 = −y; Polygon
 * Kante i von Punkt i nach i + 1; Pfad: gerades Segment i, über alle Konturen durchgezählt);
 * `angle` = Winkel gegen die lokale +x-Achse, rad. Geometrie: src/core/scene/outlet.ts.
 */
export type FanOutlet = { edge: number } | { angle: number };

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
  /** markiert (Task_60, optional): das Fluid der Form startet mit Markierung 1 (Luftaustausch verfolgen) */
  marked?: boolean;
  /**
   * relative Feuchte 0…1 bei der Anfangstemperatur der Form (Task_61, optional, nur mit `flow.humidity`); fehlt sie,
   * gilt die spezifische Feuchte der Umgebung
   */
  initialHumidity?: number;
  /** Sperre (optional, seit Task_27): gesperrte Eigenschaften ändern Editor und API nicht versehentlich */
  locked?: ShapeLock;
  /**
   * Behälter (optional, seit Task_31): Die Form ist die Außenkontur aus Wandmaterial (`material`, `role`,
   * `initialTemperature` gelten für die Wand); Hohlraum und Füllung beschreibt dieses Feld.
   */
  container?: Container;
  /**
   * Heliostat (optional, seit Task_40): Zielpunkt in m; die spiegelnde Normale der Oberfläche folgt der
   * Winkelhalbierenden von Sonne und Ziel (optische Nachführung, die Form selbst dreht nicht)
   */
  heliostat?: { x: number; y: number };
  /** Photovoltaik (optional, seit Task_40): Anteil η des absorbierten Sonnenlichts als elektrische Leistung */
  photovoltaic?: { efficiency: number };
}

/** Hülle mit Füllung (Task_31). Füllstand im lokalen System der Form (dreht mit). */
export interface Container {
  /** Wanddicke, m (> 0): einheitlich oder je Seite im lokalen System (nur Rechteck) */
  wallThickness: number | { left: number; right: number; bottom: number; top: number };
  /** Oberseite (lokal +v) offen, nur Rechteck; fehlt: geschlossen */
  open?: boolean;
  /** Inhalt; fehlt er, ist der Hohlraum leer */
  fill?: ContainerFill;
  /** Material des leeren Hohlraumteils geschlossener Behälter; fehlt: Hintergrundmaterial */
  emptyMaterial?: string;
}

export interface ContainerFill {
  /** Schlüssel in `SceneDocument.materials` */
  material: string;
  /** Füllstand 0…1 als Anteil der Hohlraumhöhe längs lokal +v; fehlt: 1 */
  level?: number;
  /** nur none | heater | fixed */
  role?: Role;
  /** K */
  initialTemperature?: number;
}

/** Sperrstufen einer Form (Task_27); nur `true`-Felder werden gespeichert, alle drei = „alles“. */
export interface ShapeLock {
  /** Größe und Umriss (Skalieren, Knoten, Boolesche Operationen, Spiegeln) */
  size?: boolean;
  /** Position */
  position?: boolean;
  /** Drehung */
  rotation?: boolean;
}

/** Wärmeverlust in die Tiefe (Task_36) */
export interface DepthLoss {
  /** W/(m²·K), ≥ 0 (0 = aus) */
  h: number;
  /** K */
  Tinf: number;
}

export type BoundarySpec =
  | { type: "adiabatic" }
  /**
   * Wandtemperatur, K; `profile` (Task_36, optional): Stützstellen [s in m entlang der Seite, T in K] –
   * West/Ost: s = y, Süd/Nord: s = x –, linear dazwischen, ersetzt dann `T` (bleibt als Anzeigewert)
   */
  | { type: "dirichlet"; T: number; profile?: [number, number][] }
  /** eintretender Wärmestrom, W/m² (positiv = Heizen) */
  | { type: "neumann"; qIn: number }
  /** Wärmeübergang h in W/(m²·K), Umgebungstemperatur in K */
  | { type: "robin"; h: number; Tinf: number };

/** Sensortypen (Task_09); Anemometer folgt mit der Strömung (Task_15). */
export type SensorKind =
  | "thermometer"
  | "heatFlux"
  | "areaMean"
  | "anemometer"
  | "volumeFlow"
  | "markerMean"
  | "hygrometer";

/** Messgröße des Hygrometers (Task_61): relative Feuchte (Standard), Wasserbeladung oder Taupunkt */
export type HygrometerMeasure = "relative" | "mixingRatio" | "dewPoint";

/**
 * Messfühler in der Szene. Sensoren beeinflussen die Rechnung nicht. Lage in m (Gebietskoordinaten).
 * - Thermometer: Temperatur am Punkt (x, y), bilinear aus den Zellmittelpunkten interpoliert.
 * - Wärmestrom: Leistung je Meter Tiefe durch die Linie der Länge `length` um (x, y), W/m; positiv in
 *   Richtung der Normalen `(cos angle, sin angle)` (angle = 0: Linie senkrecht, Fluss nach +x).
 * - Bereichsmittel: flächengewichtetes Mittel der Temperatur über das achsparallele Rechteck
 *   `width × height` um (x, y).
 */
export type Sensor =
  /** `particle` (Task_38): ID eines Partikels; der Sensor misst dann an dessen Ort, x/y sind ohne Bedeutung */
  | { id: string; name: string; kind: "thermometer"; x: number; y: number; particle?: string }
  | { id: string; name: string; kind: "heatFlux"; x: number; y: number; length: number; angle: number }
  | { id: string; name: string; kind: "areaMean"; x: number; y: number; width: number; height: number }
  /** Anemometer (Task_15): Geschwindigkeitsbetrag (m/s) und Richtung am Punkt (x, y), bilinear aus dem MAC-Feld */
  | { id: string; name: string; kind: "anemometer"; x: number; y: number; particle?: string }
  /**
   * Volumenstrom (Task_59): Q = ∫ u·n ds durch die Linie (Lage wie Wärmestrom) in m²/s je Meter Tiefe, positiv in
   * Richtung der Normalen; Zusatzwert Q⁺ = ∫ max(u·n, 0) ds (Austauschstrom an einer Öffnung)
   */
  | { id: string; name: string; kind: "volumeFlow"; x: number; y: number; length: number; angle: number }
  /**
   * Markierungs-Mittel (Task_60): flächengewichteter Mittelwert des Markierungsanteils c ∈ [0, 1] über das
   * Rechteck (Lage wie Bereichsmittel), nur über Zellen mit Fluid; ohne markierte Luftmasse kein Wert
   */
  | { id: string; name: string; kind: "markerMean"; x: number; y: number; width: number; height: number }
  /**
   * Hygrometer (Task_61): über das Rechteck gemittelte Temperatur (alle Zellen) und Feuchte (nur Zellen mit Fluid),
   * daraus rel. Feuchte (0…1), Wasserbeladung (kg/kg trockene Luft) oder Taupunkt (K); ohne Feuchte kein Wert
   */
  | {
      id: string;
      name: string;
      kind: "hygrometer";
      x: number;
      y: number;
      width: number;
      height: number;
      measure?: HygrometerMeasure;
    };

/** Vorgegebene Bewegung eines Partikels (Task_38): gleichförmig oder Kreis um (cx, cy) mit ω (rad/s). */
export type ParticleMotion =
  | { kind: "linear"; vx: number; vy: number }
  | { kind: "rotation"; cx: number; cy: number; omega: number };

/**
 * Partikel (Task_38): Kugel mit Durchmesser (m) und Dichte (kg/m³) am Ort (x, y), Anfangsgeschwindigkeit
 * (m/s, Standard 0), Stoßzahl (Standard 0,8). Mit `motion` folgt es einer vorgegebenen Bahn.
 */
export interface Particle {
  id: string;
  name: string;
  x: number;
  y: number;
  vx?: number;
  vy?: number;
  diameter: number;
  density: number;
  restitution?: number;
  motion?: ParticleMotion;
  /** Anfangstemperatur, K (Task_39); fehlt: ohne Wärmeaustausch */
  temperature?: number;
  /** spezifische Wärmekapazität, J/(kg·K) (Task_39; Standard 800) */
  specificHeat?: number;
  /** Wärmeleitfähigkeit, W/(m·K) (Task_39); fehlt: keine Thermophorese */
  conductivity?: number;
}

/**
 * Partikelquelle (Task_38): Strecke der Breite `width` (m) um (x, y), Ausströmrichtung `angle` (rad, 0 = +x),
 * `rate` Partikel je s mit `speed` (m/s); Partikel mit Durchmesser, Dichte, Stoßzahl; höchstens `max` (Standard 500).
 */
/**
 * Verschatter (Task_41): schwächt nur das direkte Sonnenlicht ab (Durchlässigkeit τ), nimmt nicht an Leitung,
 * Strömung oder Flächenstrahlung teil. Wolke und Baum als Ellipse, `custom` als Rechteck; ohne Drehung.
 */
export interface SunShade {
  id: string;
  name: string;
  kind: "cloud" | "tree" | "custom";
  /** Mitte zur Zeit 0, m */
  x: number;
  y: number;
  /** Breite und Höhe, m (> 0) */
  width: number;
  height: number;
  /** Durchlässigkeit für Sonnenlicht, 0 (undurchsichtig) … 1 */
  transmittance: number;
  /** gleichförmige Bewegung, m/s, mit Wiedereintritt am Gebietsrand; fehlt: ruhend */
  velocity?: { x: number; y: number };
}

export interface ParticleFeeder {
  id: string;
  name: string;
  x: number;
  y: number;
  width: number;
  angle: number;
  rate: number;
  speed: number;
  diameter: number;
  density: number;
  restitution?: number;
  max?: number;
  /** Temperatur der erzeugten Partikel, K (Task_39) */
  temperature?: number;
  specificHeat?: number;
  conductivity?: number;
}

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
  /**
   * Wärmeverlust in die Tiefe (optional, seit Task_36): Wärmeübergang h in W/(m²·K) je Seite (Vorder- und
   * Rückseite) an die Umgebung T∞ in K; Quelle −2h(T − T∞)/Tiefe in jeder freien Zelle. Fehlt es: aus.
   */
  depthLoss?: DepthLoss;
  /** Schwerkraft für den Auftrieb (optional, seit Task_32; fehlt das Feld: Erde, nach −y) */
  gravity?: Gravity;
  /** Beschriftungen, Bilder und Feldgraphen (optional, seit Task_34); ohne Einfluss auf die Rechnung */
  annotations?: Annotation[];
  /** Partikel (Task_38, optional) */
  particles?: Particle[];
  /** Partikelquellen (Task_38, optional) */
  particleFeeders?: ParticleFeeder[];
  /** Stöße der Partikel untereinander (Task_38, optional; Standard an) */
  particleCollisions?: boolean;
  /**
   * Rückwirkung der Partikel (Task_39, optional; Standard aus): Wärme, Stoßwärme und Widerstandskraft gehen ins
   * Feld bzw. in die Strömung
   */
  particleCoupling?: boolean;
  /** Verschatter der Sonne (Task_41, optional) */
  sunShades?: SunShade[];
  /**
   * Feste Farbskalen je Anzeigegröße (Task_83, optional; reines Darstellungsfeld): Grenzen in SI der Größe,
   * fehlender Eintrag = automatisch. Ohne Einfluss auf Rechnung und Fingerabdruck.
   */
  colorScales?: ColorScales;
}

/**
 * Feldobjekte zur Erklärung der Szene (Task_34), Lage und Größen in m (Gebietskoordinaten):
 * - Text: Schrifthöhe `size`, Bezugspunkt (x, y) links, mittig oder rechts (`align`, Standard „start“),
 *   senkrecht mittig.
 * - Beschriftung einer Form: Vorlage mit Platzhaltern `{name}`, `{T}` (Mitteltemperatur), `{P}` (Leistung),
 *   Bezugspunkt = Lage der Form + (dx, dy); zeigt nichts, wenn die Form fehlt.
 * - Bild: `src` = eingebettetes PNG/JPEG/SVG (`data:image/…;base64,…`) oder mitgelieferte Clipart
 *   (`clipart:<name>`), Mitte (x, y), Breite × Höhe, Deckkraft 0…1 (Standard 1), Ebene „front“ (über allem,
 *   Standard) oder „back“ (direkt über dem Feld, unter Isothermen und Konturen).
 * - Graph: Sensorgraph als Feldobjekt, Mitte (x, y), Breite × Höhe; `sensors` = gezeigte Sensoren (Standard alle).
 */
export type Annotation =
  | {
      id: string;
      kind: "text";
      text: string;
      x: number;
      y: number;
      size: number;
      align?: "start" | "middle" | "end";
    }
  | { id: string; kind: "label"; shape: string; template: string; size: number; dx?: number; dy?: number }
  | {
      id: string;
      kind: "image";
      src: string;
      x: number;
      y: number;
      width: number;
      height: number;
      opacity?: number;
      layer?: "front" | "back";
      /** Als Vorlage gesperrt (Task_76): im Feld nicht anklickbar und nicht verschiebbar; fehlt = frei */
      locked?: boolean;
    }
  | { id: string; kind: "graph"; x: number; y: number; width: number; height: number; sensors?: string[] };
export type AnnotationKind = Annotation["kind"];

/**
 * Schwerkraft (Task_32): gleichförmig mit Betrag (m/s², ≥ 0; 0 = aus) und Winkel (rad, 0 = nach −y, gegen den
 * Uhrzeigersinn positiv) oder radial zu einem Punkt (x, y in m) mit konstantem Betrag.
 */
export type Gravity =
  | { kind: "uniform"; magnitude: number; angle: number }
  | { kind: "radial"; magnitude: number; x: number; y: number };

/** Standardtiefe des 2D-Schnitts, m. */
export const DEFAULT_DEPTH = 1;

/** Tiefe der Szene in m (Standard 1 m). */
export function sceneDepth(doc: Pick<SceneDocument, "depth">): number {
  return doc.depth ?? DEFAULT_DEPTH;
}
