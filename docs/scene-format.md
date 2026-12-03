# Szenen-Dateiformat (JSON, Version 1)

> Wann lesen: bevor du das Dokumentmodell, Laden/Speichern, die Kommando-API (Task_18), Teilen per Link (Task_20) oder die Beispielgalerie (Task_21) änderst. Umsetzung: `src/core/scene/` (`types.ts`, `validate.ts`, `serialize.ts`); Beispiele: `src/core/scene/examples/kupferstab.json`, ISO-10211-Referenzfälle `iso10211-fall1.json` und `iso10211-fall2.json` (Task_11, Definition: `docs/research/Task_11-mehrgitter-stationaer.md`, Abschnitt 6).

## Grundsätze

- Eine Datei ist ein JSON-Objekt mit Formatkennung, Version, **expliziten SI-Einheiten** und der Szene. Endung `.heat2d.json`, MIME `application/json`, UTF-8.
- Alle Zahlen in SI: Länge m, Winkel rad, Temperatur **K (absolut)**, Leistung W/m (je Meter Tiefe, 2D-Schnitt), Leitfähigkeit W/(m·K), Dichte kg/m³, spezifische Wärmekapazität J/(kg·K), Wärmeübergang W/(m²·K), Wärmestrom W/m². Die Oberfläche darf in °C/mm/° anzeigen, gespeichert wird SI.
- Strikte Prüfung beim Laden: unbekannte Felder, fehlende Felder, falsche Typen, nicht endliche Zahlen und physikalisch unmögliche Werte werden abgelehnt. Jede Fehlermeldung nennt den Pfad (`scene.shapes[2].geometry.width: muss eine Zahl > 0 sein (ist -1)`).
- Rundreise: `parseScene(serializeScene(doc))` ergibt dasselbe Dokument; `serializeScene` ist deterministisch (2 Leerzeichen Einrückung, Zeilenende `\n`).

## Aufbau

```json
{
  "format": "heat2d-scene",
  "version": 1,
  "units": {
    "length": "m", "angle": "rad", "temperature": "K", "power": "W/m",
    "conductivity": "W/(m·K)", "density": "kg/m³", "specificHeat": "J/(kg·K)",
    "heatTransferCoefficient": "W/(m²·K)", "heatFlux": "W/m²",
    "viscosity": "Pa·s", "velocity": "m/s"
  },
  "scene": { … }
}
```

| Feld | Typ | Regel |
|---|---|---|
| `format` | string | genau `"heat2d-scene"` |
| `version` | ganze Zahl | `1`; kleinere Versionen werden migriert, größere abgelehnt („neuer als die unterstützte Version“) |
| `units` | Objekt | genau die Einträge oben mit genau diesen Werten (Version 1 kennt keine anderen Einheiten); `viscosity` und `velocity` (seit Task_13) dürfen in älteren Dateien fehlen, werden aber immer geschrieben |
| `scene` | Objekt | siehe unten |

### `scene`

| Feld | Typ | Einheit | Regel |
|---|---|---|---|
| `name` | string | – | beliebig (Dokumentname in der Kopfleiste, Dateiname beim Speichern) |
| `domain.width`, `domain.height` | Zahl | m | > 0; Rechengebiet `[0, width] × [0, height]`, Ursprung unten links, y nach oben |
| `grid.nx`, `grid.ny` | ganze Zahl | – | 1 … 8192; Zellweite `dx = width/nx`, `dy = height/ny` |
| `depth` | Zahl, optional | m | > 0; Tiefe des 2D-Schnitts (seit Task_08). Fehlt sie, gilt 1 m. Rechnung und Datei bleiben je Meter Tiefe; die Tiefe rechnet nur Anzeigen in W bzw. J um (`sceneDepth(doc)`). Optionales Feld ohne Versionssprung: Dateien ohne `depth` behalten ihre Bedeutung. |
| `initialTemperature` | Zahl | K | > 0; Anfangstemperatur von Hintergrund und Formen ohne eigene; zugleich Bezugstemperatur `T_ref` der Differenzform |
| `background.material` | string | – | Schlüssel in `materials`; füllt alles, was keine Form bedeckt |
| `boundary.west/east/south/north` | Objekt | – | alle vier Seiten Pflicht, siehe Randbedingungen |
| `materials` | Objekt | – | Schlüssel (nicht leer) → Material |
| `shapes` | Liste | – | Formen in Zeichenreihenfolge (spätere liegen oben) |
| `sensors` | Liste, optional | – | Sensoren in Listenreihenfolge (seit Task_09, ohne Versionssprung; fehlt das Feld, gibt es keine). Siehe „Sensor“ |
| `flow` | Objekt, optional | – | inkompressible Strömung im Fluid (seit Task_13, ohne Versionssprung; fehlt das Feld, ruht das Fluid und es gibt nur Wärmeleitung). `flow.boundary.west/east/south/north`: Strömungsrand je Seite, siehe „Strömungsränder“ |
| `sun` | Objekt, optional | – | Sonne als Parallelbündel (seit Task_17, ohne Versionssprung), siehe „Sonne“ |
| `radiation` | Objekt, optional | – | graue, diffuse Flächenstrahlung (seit Task_16, ohne Versionssprung; fehlt das Feld, keine Strahlung). `radiation.boundary.west/east/south/north`: Strahlungsrand je Seite, siehe „Strahlungsränder“ |

### Material

| Feld | Einheit | Regel |
|---|---|---|
| `name` | – | Anzeigename |
| `k` | W/(m·K) | > 0 |
| `rho` | kg/m³ | > 0 |
| `cp` | J/(kg·K) | > 0 (die Rasterung nutzt `ρ·c_p`) |
| `phase` | – | `"solid"` oder `"fluid"` (offene Flächen für die Strömung ab Task_13) |
| `mu` | Pa·s | optional, > 0: dynamische Viskosität (seit Task_13; nur für Fluide in Strömungsszenen). Fehlt sie und ist das Material ein unverändertes Bibliotheksmaterial, gilt μ der Bibliothek |
| `emissivity` | – | optional, 0…1: Emissionsgrad ε der Oberfläche (seit Task_16; grau, diffus). Nur Festkörper strahlen, Fluide sind durchsichtig. Fehlt er und ist das Material ein unverändertes Bibliotheksmaterial, gilt ε der Bibliothek (Quelle je Wert, `materialEmissivity`), sonst 0,9 (`DEFAULT_EMISSIVITY`) |
| `solarAbsorptance`, `solarTransmittance` | – | optional, 0…1, α_s + τ_s ≤ 1: solarer Absorptions- bzw. Transmissionsgrad (seit Task_17; τ_s je Körperdurchquerung, ρ_s = 1 − α_s − τ_s). Fehlen sie: Wert eines unveränderten Bibliotheksmaterials, sonst α_s = 0,6, τ_s = 0; Fluide sind durchsichtig |
| `beta` | 1/K | optional, > 0: Wärmeausdehnungskoeffizient (seit Task_14; Auftrieb g β (T − T_b) im Fluid). Fehlt er, gilt β der Bibliothek bei unverändertem Bibliotheksmaterial, sonst 0 (kein Auftrieb) |

Fluid der Strömung: das Material des Hintergrunds, wenn es ein Fluid ist, sonst das erste Fluid unter den Formen (ein Fluid je Szene, `src/sim/flow-scene.ts`). Fehlt μ (weder in der Datei noch über die Bibliothek), meldet die App den Fehler in der Statusleiste und rechnet ohne Strömung.

Materialien liegen **in der Datei** (selbstständig, unabhängig von einer Bibliothek). Die Materialbibliothek (Task_08, `src/core/materials/`, Liste mit Quellen: [`materials.md`](materials.md)) füllt diese Einträge unter ihrer Bibliotheks-ID als Schlüssel; Quellenangaben bleiben in der Bibliothek. Ein Szenenmaterial gilt als Bibliotheksmaterial, wenn Schlüssel = ID und k, ρ, c_p, Phase unverändert sind (`matchLibrary`); sonst ist es ein eigenes Material (Schlüssel `eigen-…`).

### Randbedingungen (je Seite)

| `type` | weitere Felder | Bedeutung |
|---|---|---|
| `"adiabatic"` | – | kein Wärmestrom |
| `"dirichlet"` | `T` (K, > 0) | Wandtemperatur an der Randfläche |
| `"neumann"` | `qIn` (W/m², endlich) | eintretender Wärmestrom, positiv = Heizen |
| `"robin"` | `h` (W/(m²·K), ≥ 0), `Tinf` (K, > 0) | Wärmeübergang an die Umgebung |

### Strömungsränder (`flow.boundary.*`, seit Task_13)

| `type` | weitere Felder | Bedeutung |
|---|---|---|
| `"wall"` | `velocity` (m/s, optional, endlich) | Haftwand; `velocity` = Tangentialgeschwindigkeit einer bewegten Wand (Süd/Nord in +x, West/Ost in +y) |
| `"slip"` | – | Gleitwand (keine Reibung, kein Durchfluss) |
| `"inlet"` | `velocity` (m/s, > 0), `profile` (optional `"uniform"` \| `"parabolic"`) | Geschwindigkeitseinlass: mittlere Geschwindigkeit in das Gebiet; parabolisch = Spitze 1,5 × Mittel |
| `"outlet"` | – | offener Auslass: Druck 0, Rückströmung zugelassen (Gesamtdruck-Bedingung) |

Schema und Randformeln: [`research/Task_13-stroemung-projektion.md`](research/Task_13-stroemung-projektion.md), Abschnitt 3.6. Die Einheiten `viscosity` („Pa·s“) und `velocity` („m/s“) stehen seit Task_13 im Kopf `units`, `expansion` („1/K“) seit Task_14; ältere Dateien ohne sie bleiben gültig.

Kopplung (seit Task_14): Mit `flow` sind Strömung und Temperatur gekoppelt – Auftrieb mit β des Fluids, Bezugstemperatur und Temperatur einströmenden Fluids = `scene.initialTemperature`; Advektion der Temperatur mit dem Fluid. Aufarbeitung: [`research/Task_14-konvektion-kopplung.md`](research/Task_14-konvektion-kopplung.md).

### Sonne (`sun`, seit Task_17)

| `kind` | Felder | Bedeutung |
|---|---|---|
| `"angle"` | `angle` (rad, 0 < β < π), `irradiance` (W/m², ≥ 0) | Licht kommt aus Richtung (cos β, sin β) der Szene (β = 0 von rechts, π/2 von oben); Bestrahlungsstärke senkrecht zum Bündel |
| `"location"` | `start` (ISO-Zeit in UTC, z. B. `2026-06-21T10:00:00Z`), `latitude`, `longitude` (rad, Nord/Ost positiv), `planeAzimuth` (rad, Himmelsrichtung der +x-Achse, π = Süden), `dni` (W/m²), `dayCourse` (bool) | Sonnenstand aus Zeit und Ort (NOAA/Meeus), projiziert in den senkrechten Schnitt; mit `dayCourse` läuft die Zeit `start` + simulierte Zeit |

Modell, Grenzen und Orakel: [`research/Task_17-sonne-thermostat.md`](research/Task_17-sonne-thermostat.md).

### Strahlungsränder (`radiation.boundary.*`, seit Task_16)

| `type` | weitere Felder | Bedeutung |
|---|---|---|
| `"environment"` | `temperature` (K, optional, > 0) | schwarze Umgebung fester Temperatur (fehlt sie: `scene.initialTemperature`). Strahlung, die das Gebiet dort verlässt, geht verloren; undurchsichtige Randzellen strahlen direkt mit q = ε σ (T⁴ − T_sur⁴) ab |
| `"reflective"` | – | diffus reflektierende Wand (ε = 0): keine Abstrahlung nach außen |

Modell und Grenzen: [`research/Task_16-flaechenstrahlung.md`](research/Task_16-flaechenstrahlung.md). Strahlungsflächen entstehen aus den Formkonturen an Grenzen undurchsichtig ↔ durchsichtig (`phase`), nicht aus dem Zellraster.

### Form (`shapes[i]`)

| Feld | Typ | Regel |
|---|---|---|
| `id` | string | nicht leer, eindeutig, **stabil** (bleibt über Kommandos, Speichern und Laden erhalten) |
| `name` | string | Anzeigename |
| `geometry` | Objekt | `{ "kind": "rect", "width", "height" }` bzw. `{ "kind": "ellipse", "width", "height" }` (volle Achsen, m, > 0) oder `{ "kind": "polygon", "points": [[x, y], …] }` (≥ 3 Punkte, lokal in m, einfaches Polygon ohne Selbstüberschneidung, Umlaufsinn beliebig; keine Bézier-Kanten in v1) |
| `transform` | Objekt | `x`, `y` (m): Position = Mittelpunkt bei Rechteck/Ellipse, Ursprung der Punkte beim Polygon; `rotation` (rad, gegen den Uhrzeigersinn) |
| `material` | string | Schlüssel in `materials` |
| `role` | Objekt | `{ "kind": "none" }`, `{ "kind": "heater", "power": P }` (W/m, endlich; negativ = Senke; gleichmäßig über die sichtbare Fläche verteilt, eingespeist wird genau P) oder `{ "kind": "fixed", "temperature": T }` (K, > 0; Körper fester Temperatur, Zellen mit Anteil ≥ ½ werden Dirichlet-Zellen) oder `{ "kind": "fan", "speed": U }` (m/s, endlich; seit Task_14: Ventilator, weiche Geschwindigkeitsvorgabe entlang der lokalen +x-Achse der Form, d. h. Blasrichtung = Drehung; Ellipsen/Polygone wirken über ihr umschreibendes Rechteck; die Form sollte aus dem Fluid bestehen, für die Leitung wirkt sie wie ohne Rolle) |
| `initialTemperature` | Zahl, optional | K, > 0; fehlt es, gilt `scene.initialTemperature` |

Wie Formen auf das Gitter kommen (Teilzellen-Anteile, Mischungsregel): `docs/research/Task_06-szenenmodell-rasterung.md`.

### Sensor (`sensors[i]`, seit Task_09)

Sensoren messen nur, sie verändern die Rechnung nicht (Ändern eines Sensors rastert nicht neu und setzt die Energiebilanz nicht zurück).

| Feld | Typ | Regel |
|---|---|---|
| `id` | string | nicht leer, eindeutig **gemeinsam mit den Form-IDs**, stabil; die App vergibt `T1…` (Thermometer), `Q1…` (Wärmestrom), `M1…` (Bereichsmittel) |
| `name` | string | Anzeigename |
| `kind` | string | `"thermometer"`, `"heatFlux"`, `"areaMean"` oder `"anemometer"` (Task_15: Geschwindigkeitsbetrag in m/s am Punkt, Richtung als Zusatzwert; ID-Präfix U; ohne Strömung 0) |
| `x`, `y` | Zahl | m; Punkt (Thermometer) bzw. Mittelpunkt (Linie, Rechteck); darf außerhalb des Gebiets liegen |
| `length`, `angle` | Zahl | nur `heatFlux`: Linienlänge m (> 0) und Richtung der Normalen in rad (endlich). Gemessen wird die Leistung je Meter Tiefe (W/m) durch die Linie, positiv in Richtung `(cos angle, sin angle)`; `angle = 0` = senkrechte Linie, Fluss nach +x |
| `width`, `height` | Zahl | nur `areaMean`: achsparalleles Rechteck um (x, y), m (> 0); gemessen wird das flächengewichtete Mittel der Temperatur |

Auswertung (Formeln, Genauigkeit): `src/sim/sensors/program.ts` (f64) und `src/sim/gpu/sensors.wgsl` (GPU), siehe `docs/architecture.md`, „Sensoren und Energiebilanz“.

## Versionierung und Migration

- `SCENE_VERSION` (`src/core/scene/serialize.ts`) ist die aktuelle Version. Eine Änderung, die alte Dateien nicht mehr gültig liest oder Bedeutungen ändert, erhöht die Version.
- `MIGRATIONS[v]` überführt eine Rohdatei von Version `v` nach `v + 1` (Rohdaten → Rohdaten, vor der Prüfung); `parseScene` wendet sie der Reihe nach an und setzt `version` selbst. Fehlt eine Migration, lautet der Fehler `version: keine Migration von Version v auf v + 1 vorhanden`.
- Neue Version anlegen: Typen und `decodeScene` anpassen, `SCENE_VERSION` erhöhen, Migration `MIGRATIONS[alt]` ergänzen, Test „ältere Datei lädt“ mit einer echten Datei der alten Version hinzufügen, diese Datei aktualisieren.
- Nicht Teil des Formats: Simulationszustand (Temperaturfeld, Zeit), Sensorverläufe (Export als CSV), Ansichtseinstellungen, Undo-Historie.

## Teilen per Link (seit Task_20)

- Fragment `#s=<base64url(deflate-raw(Szenendatei))>` – die Szenendatei wie oben (`format`, `version`, `units`, `scene`), ohne Leerraum. Das Fragment geht nicht an einen Server. Umsetzung: `src/core/scene/share.ts` (`encodeShareFragment`, `decodeShareFragment`, `shareUrl`); beim Laden gilt dieselbe strenge Prüfung und Migration wie für Dateien.
- Grenze `MAX_SHARE_CHARS` = 32 000 Zeichen (Messenger und Lernplattformen kürzen längere Links); darüber Meldung „zu groß … als Datei speichern“.
- Einbettung über Suchparameter: `?embed=1&controls=0|1&sensors=0|1` (Zeitsteuerung, Messwerte). Anzeigeeinstellungen, Einheiten und Sensorverlauf gehören nicht zum Link.

## Laden und Speichern in der App

`src/ui/scene-file.ts`: Speichern über die File System Access API (`showSaveFilePicker`), sonst Download; Laden über `showOpenFilePicker`, sonst `<input type="file">`. Abbruch im Dialog ist kein Fehler. Ungültige Dateien zeigen eine Meldung mit Pfad und Grund (Toast); das aktuelle Dokument bleibt dann unverändert. Laden ersetzt das Dokument und leert die Undo-Historie.
