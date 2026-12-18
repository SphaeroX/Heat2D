# Szenen-Dateiformat (JSON, Version 1)

> Wann lesen: bevor du das Dokumentmodell, Laden/Speichern, die Kommando-API (Task_18), Teilen per Link (Task_20) oder die Beispielgalerie (Task_21) änderst. Umsetzung: `src/core/scene/` (`types.ts`, `validate.ts`, `serialize.ts`); Beispiele: `src/core/scene/examples/kupferstab.json`, ISO-10211-Referenzfälle `iso10211-fall1.json` und `iso10211-fall2.json` (Task_11, Definition: `docs/research/Task_11-mehrgitter-stationaer.md`, Abschnitt 6).
>
> Mehrere Varianten einer Szene speichert die **Projektdatei** (`.heat2d-project.json`, Task_50): [project-format.md](project-format.md). Sie bettet je Variante eine Szene in diesem Format ein (gleiche Prüfung und Migrationen, `migrateScene`, `checkSceneUnits`); Szenendateien laden als Projekt mit einer Variante.

## Grundsätze

- Eine Datei ist ein JSON-Objekt mit Formatkennung, Version, **expliziten SI-Einheiten** und der Szene. Endung `.heat2d.json`, MIME `application/json`, UTF-8.
- Alle Zahlen in SI: Länge m, Winkel rad, Temperatur **K (absolut)**, Leistung W/m (je Meter Tiefe, 2D-Schnitt), Leitfähigkeit W/(m·K), Dichte kg/m³, spezifische Wärmekapazität J/(kg·K), Wärmeübergang W/(m²·K), Wärmestrom W/m². Die Oberfläche darf in °C/°F/mm/° anzeigen (°F seit Task_42), gespeichert wird SI.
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
| `annotations` | Liste, optional | – | Texte, Beschriftungen, Bilder, Feldgraphen in Zeichenreihenfolge (seit Task_34, ohne Versionssprung; fehlt das Feld, gibt es keine). Siehe „Feldobjekt“ |
| `flow` | Objekt, optional | – | inkompressible Strömung im Fluid (seit Task_13, ohne Versionssprung; fehlt das Feld, ruht das Fluid und es gibt nur Wärmeleitung). `flow.boundary.west/east/south/north`: Strömungsrand je Seite, siehe „Strömungsränder“; optional `flow.fluid`, `flow.tracer` (Markierung) und `flow.humidity` (Luftfeuchte), siehe unten |
| `sun` | Objekt, optional | – | Sonne als Parallelbündel (seit Task_17, ohne Versionssprung), siehe „Sonne“ |
| `gravity` | Objekt, optional | – | Schwerkraft für den Auftrieb (seit Task_32, ohne Versionssprung; fehlt das Feld: Erde 9,80665 m/s² nach −y), siehe „Schwerkraft“ |
| `depthLoss` | Objekt, optional | – | Wärmeverlust in die Tiefe (seit Task_36, ohne Versionssprung): `{ "h": h, "Tinf": T∞ }` mit h in W/(m²·K) ≥ 0 je Seite (Vorder- und Rückseite) und T∞ in K. Jede freie Zelle verliert 2h(T − T∞)/`depth` je Volumen; `depth` wirkt damit physikalisch. h = 0 oder fehlendes Feld: aus (bitgleich). Gültig für Bi = h·`depth`/(2k) ≪ 1 |
| `particles` | Liste, optional | – | Partikel (seit Task_38, ohne Versionssprung), siehe „Partikel“ |
| `particleFeeders` | Liste, optional | – | Partikelquellen (seit Task_38, ohne Versionssprung), siehe „Partikel“ |
| `particleCollisions` | boolesch, optional | – | Stöße der Partikel untereinander (seit Task_38); fehlt: an |
| `particleCoupling` | boolesch, optional | – | Rückwirkung der Partikel (seit Task_39): Wärme, Stoßwärme und Widerstand gehen ins Feld bzw. die Strömung; fehlt: aus (Partikel ändern die Rechnung nicht) |
| `sunShades` | Liste, optional | – | Verschatter der Sonne (seit Task_41, kein Versionssprung), siehe unten; fehlt: keine |
| `colorScales` | Objekt, optional | SI der Größe | Feste Farbskalen je Anzeigegröße (seit Task_83, ohne Versionssprung), siehe „Feste Farbskalen“; fehlt bzw. fehlende Größe: automatisch |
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
| `solarSpecular` | – | optional, 0…1 (seit Task_40, kein Versionssprung): spiegelnder Anteil der solaren Reflexion ρ_s (Einfallswinkel = Ausfallswinkel); 1 − s bleibt diffus. Nur bei undurchsichtigen Materialien (τ_s = 0) wirksam. Fehlt: 0 (diffus wie bisher) |
| `color` | – | optional, `#RRGGBB`: Darstellungsfarbe (seit Task_25, reine Darstellung, ändert die Physik nicht). Fehlt sie: Farbe eines unveränderten Bibliotheksmaterials, sonst eine stabile Palettenfarbe (`materialAppearance`) |
| `texture` | – | optional: Muster der Materialdarstellung (seit Task_25), eines von `none`, `plain`, `brushed`, `hatch`, `grain`, `brick`, `stipple`, `fiber`, `glass`, `dots`. Fehlt es: Muster der Bibliothek bzw. ihrer Kategorie, sonst `none` (Fluid) bzw. `plain` |
| `restitution` | – | optional, 0…1: Stoßzahl für Partikel (seit Task_38, ändert die Wärmerechnung nicht). Fehlt sie: 0,8 (`DEFAULT_RESTITUTION`). Beim Aufprall gilt der Mittelwert aus Partikel- und Wandstoßzahl; Gebietsränder haben 1 |
| `beta` | 1/K | optional, > 0: Wärmeausdehnungskoeffizient (seit Task_14; Auftrieb g β (T − T_b) im Fluid). Fehlt er, gilt β der Bibliothek bei unverändertem Bibliotheksmaterial, sonst 0 (kein Auftrieb) |

Fluid der Strömung: das Material des Hintergrunds, wenn es ein Fluid ist, sonst das erste Fluid unter den Formen (ein Fluid je Szene, `src/sim/flow-scene.ts`). Fehlt μ (weder in der Datei noch über die Bibliothek), meldet die App den Fehler in der Statusleiste und rechnet ohne Strömung.

Materialien liegen **in der Datei** (selbstständig, unabhängig von einer Bibliothek). Die Materialbibliothek (Task_08, `src/core/materials/`, Liste mit Quellen: [`materials.md`](materials.md)) füllt diese Einträge unter ihrer Bibliotheks-ID als Schlüssel; Quellenangaben bleiben in der Bibliothek. Ein Szenenmaterial gilt als Bibliotheksmaterial, wenn Schlüssel = ID und k, ρ, c_p, Phase unverändert sind (`matchLibrary`); sonst ist es ein eigenes Material (Schlüssel `eigen-…`).

### Randbedingungen (je Seite)

| `type` | weitere Felder | Bedeutung |
|---|---|---|
| `"adiabatic"` | – | kein Wärmestrom |
| `"dirichlet"` | `T` (K, > 0), `profile` optional | Wandtemperatur an der Randfläche; seit Task_36 optional `profile`: Liste `[s, T]` (s in m entlang der Seite – West/Ost ab unten (y), Süd/Nord ab links (x) –, ≥ 0, streng steigend; T in K > 0), linear dazwischen, davor/danach konstant, ausgewertet an den Flächenmitten; ersetzt dann `T` (bleibt als Anzeigewert) |
| `"neumann"` | `qIn` (W/m², endlich) | eintretender Wärmestrom, positiv = Heizen |
| `"robin"` | `h` (W/(m²·K), ≥ 0), `Tinf` (K, > 0) | Wärmeübergang an die Umgebung |

### Strömungsränder (`flow.boundary.*`, seit Task_13)

| `type` | weitere Felder | Bedeutung |
|---|---|---|
| `"wall"` | `velocity` (m/s, optional, endlich) | Haftwand; `velocity` = Tangentialgeschwindigkeit einer bewegten Wand (Süd/Nord in +x, West/Ost in +y) |
| `"slip"` | – | Gleitwand (keine Reibung, kein Durchfluss) |
| `"inlet"` | `velocity` (m/s, > 0), `profile` (optional `"uniform"` \| `"parabolic"`), `temperature`, `humidity` (optional, s. u.) | Geschwindigkeitseinlass: mittlere Geschwindigkeit in das Gebiet; parabolisch = Spitze 1,5 × Mittel |
| `"outlet"` | `temperature`, `humidity` (optional, s. u.) | offener Auslass: Druck 0, Rückströmung zugelassen (Gesamtdruck-Bedingung) |

**Einströmzustand je Seite** (seit Task_63, optional, kein Versionssprung): `inlet` und `outlet` können den Zustand der Luft tragen, die an dieser Seite einströmt (am Auslass nur bei Rückströmung): `temperature` in K (> 0; fehlt: `initialTemperature` der Szene) und `humidity` als relative Feuchte 0…1 **bei dieser Temperatur** (fehlt: Umgebungsfeuchte, d. h. dieselbe absolute Feuchte q_b wie die Umgebung; wirkt nur mit `flow.humidity`). Ohne beide Felder strömt wie bisher der Umgebungszustand ein (bitgleich). Die Markierung strömt immer mit 0 ein. Der Auftriebsbezug bleibt `initialTemperature`. Beispiel Zuluft 18 °C/40 %: `{ "type": "inlet", "velocity": 0.2, "temperature": 291.15, "humidity": 0.4 }`.

Schema und Randformeln: [`research/Task_13-stroemung-projektion.md`](research/Task_13-stroemung-projektion.md), Abschnitt 3.6. Die Einheiten `viscosity` („Pa·s“) und `velocity` („m/s“) stehen seit Task_13 im Kopf `units`, `expansion` („1/K“) seit Task_14; ältere Dateien ohne sie bleiben gültig.

Strömendes Fluid (`flow.fluid`, optional, seit Task_31 ohne Versionssprung): Schlüssel eines Fluids der Szene. Fehlt es, strömt der Hintergrund, falls er ein Fluid ist, sonst das erste Fluid der Formliste (Behälterfüllungen mitgezählt). **Alle anderen Fluide ruhen** (nur Leitung, Rasterfeld `fluid` = 0); ohne `flow` bleibt die Rasterung bitgleich wie zuvor. Kein Fluid → Fehler mit Pfad `scene.flow.fluid`.

Kopplung (seit Task_14): Mit `flow` sind Strömung und Temperatur gekoppelt – Auftrieb mit β des Fluids, Bezugstemperatur und Temperatur einströmenden Fluids = `scene.initialTemperature`; Advektion der Temperatur mit dem Fluid. Aufarbeitung: [`research/Task_14-konvektion-kopplung.md`](research/Task_14-konvektion-kopplung.md).

Luftmassen (seit Task_59, Format unverändert): Eine Luftmasse ist eine gewöhnliche Form aus dem strömenden Fluid (`flow.fluid`, sonst Hintergrund bzw. erstes Fluid der Formliste) mit eigener `initialTemperature`, Rolle `none`, an Position 0 der Formliste (unter allen Körpern). Fluid-Formen aus einem anderen Fluid ruhen bei Strömung wie Festkörper (Regel aus Task_31). Außenluft ist die Umgebung (`scene.initialTemperature` = Auftriebsbezug und Einströmtemperatur). Kommando `shape.addAirMass`; Aufarbeitung: [`research/Task_59-luftaustausch-feuchte.md`](research/Task_59-luftaustausch-feuchte.md).

Markierung (seit Task_60, ohne Versionssprung): `shape.marked: true` (optional, nur `true` wird gespeichert) markiert eine Luftmasse; mit `flow` transportiert die Strömung dann den Anteil c ∈ [0, 1] der markierten Luft (Anfangswert = markierter Fluidanteil je Zelle, einströmende Luft c = 0). `flow.tracer.diffusivity` (optional, m²/s, ≥ 0; Standard 2·10⁻⁵) ist die Diffusivität des Anteils. Die Markierung wirkt nicht auf Temperatur oder Strömung zurück. Ansicht „Markierung“, Sensor `markerMean`; Kommandos `shape.update` (`marked`) und `scene.update` (`flow.tracer`).

Luftfeuchte (seit Task_61, ohne Versionssprung): `flow.humidity` (optional) schaltet den Feuchtetransport ein. Felder: `ambient` (Pflicht, relative Feuchte 0…1 der Umgebung bei `scene.initialTemperature`; Außenluft und Zustand einströmender Luft), `pressure` (optional, Pa, > 0; Standard 101 325), `diffusivity` (optional, m²/s, ≥ 0; Standard 2,4·10⁻⁵, Wasserdampf in Luft), `buoyancy` (optional, `true`/`false`; Standard `true` = feuchte Luft ist leichter). `shape.initialHumidity` (optional, 0…1) ist die relative Anfangsfeuchte einer Fluid-Form bei **ihrer** Anfangstemperatur; fehlt sie, trägt die Form die spezifische Feuchte der Umgebung. Transportiert wird die spezifische Feuchte q als w = q − q_b (q_b aus `ambient`; Sättigungsdruck nach Magnus mit den Koeffizienten von Alduchov & Eskridge 1996: 17,625 / 243,04 °C / 610,94 Pa, ε = 0,62198), fluidvolumengewichtet wie die Markierung; einströmende Luft hat den Umgebungszustand (keine Feuchte oder Temperatur je Einlass). Auftrieb mit der virtuellen Temperatur T + (β_q/β)·w, β_q = 1/ε − 1. Keine Kondensation, keine latente Wärme, keine Feuchtequellen. Ansichten rel. Feuchte, Wasserbeladung, Taupunkt; Sensor `hygrometer`; Kommandos `scene.update` (`flow.humidity`), `shape.addAirMass` (`humidity`, `marked`), `shape.update` (`initialHumidity`, `clearInitialHumidity`). Aufarbeitung: [`research/Task_59-luftaustausch-feuchte.md`](research/Task_59-luftaustausch-feuchte.md), Abschnitte 3, 4 und 8.

### Sonne (`sun`, seit Task_17)

| `kind` | Felder | Bedeutung |
|---|---|---|
| `"angle"` | `angle` (rad, 0 < β < π), `irradiance` (W/m², ≥ 0) | Licht kommt aus Richtung (cos β, sin β) der Szene (β = 0 von rechts, π/2 von oben); Bestrahlungsstärke senkrecht zum Bündel |
| `"location"` | `start` (ISO-Zeit in UTC, z. B. `2026-06-21T10:00:00Z`), `latitude`, `longitude` (rad, Nord/Ost positiv), `planeAzimuth` (rad, Himmelsrichtung der +x-Achse, π = Süden), `dni` (W/m²), `dayCourse` (bool) | Sonnenstand aus Zeit und Ort (NOAA/Meeus), projiziert in den senkrechten Schnitt; mit `dayCourse` läuft die Zeit `start` + simulierte Zeit |

Modell, Grenzen und Orakel: [`research/Task_17-sonne-thermostat.md`](research/Task_17-sonne-thermostat.md).

### Schwerkraft (`gravity`, seit Task_32)

| `kind` | Felder | Bedeutung |
|---|---|---|
| `"uniform"` | `magnitude` (m/s², ≥ 0), `angle` (rad) | g = magnitude · (sin θ, −cos θ): θ = 0 nach −y (Standard), gegen den Uhrzeigersinn positiv (θ = π/2 nach +x) |
| `"radial"` | `magnitude` (m/s², ≥ 0), `x`, `y` (m, Szenenkoordinaten) | konstanter Betrag zum Zentrum (x, y) hin (Modell, kein 1/r²); Zentrum auch außerhalb des Gebiets erlaubt |

`magnitude` = 0 schaltet den Auftrieb aus. Wirkt nur mit `flow` (Auftrieb der gekoppelten Strömung) und auf die Kennzahlen (Ra mit |g| und der Ausdehnung in Schwerkraftrichtung). Änderungen sind physikalisch wirksam (Verlaufsgrenze). Modell und Orakel: [`research/Task_32-schwerkraft.md`](research/Task_32-schwerkraft.md).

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
| `geometry` | Objekt | `{ "kind": "rect", "width", "height" }` bzw. `{ "kind": "ellipse", "width", "height" }` (volle Achsen, m, > 0) oder `{ "kind": "polygon", "points": [[x, y], …] }` (≥ 3 Punkte, lokal in m, einfaches Polygon ohne Selbstüberschneidung, Umlaufsinn beliebig) oder seit Task_23 `{ "kind": "path", "contours": [[knoten, …], …] }` (Pfadform, siehe unten) |
| `transform` | Objekt | `x`, `y` (m): Position = Mittelpunkt bei Rechteck/Ellipse, Ursprung der Punkte beim Polygon bzw. der Knoten bei der Pfadform; `rotation` (rad, gegen den Uhrzeigersinn) |
| `material` | string | Schlüssel in `materials` |
| `role` | Objekt | `{ "kind": "none" }`, `{ "kind": "heater", "power": P }` (W/m, endlich; negativ = Senke; gleichmäßig über die sichtbare Fläche verteilt, eingespeist wird genau P; seit Task_35 optional `"thermistor": { "alpha": α, "reference": T₀ }` (1/K bzw. K: Leistung P·max(0, 1 + α(T − T₀)) je Zelle, α < 0 = PTC/selbstbegrenzend, α > 0 = NTC) und `"schedule"` (Zeitprofil, s. u.) als Faktor auf P) oder `{ "kind": "fixed", "temperature": T }` (K, > 0; Körper fester Temperatur, Zellen mit Anteil ≥ ½ werden Dirichlet-Zellen; seit Task_35 optional `"schedule"` in K, das dann `temperature` über die Zeit ersetzt) oder `{ "kind": "fan", "speed": U, "outlet"?: … }` (m/s, endlich, negativ = Ansaugen; seit Task_14: Ventilator, weiche Geschwindigkeitsvorgabe auf der ganzen Fläche der Form; seit Task_30 wirkt er in der **tatsächlichen Form** (4×4-Abtastung je Knotenzelle, bei Pfaden ohne Löcher), Rechtecke ohne `outlet` bitgleich wie bisher. Blasrichtung ψ = Drehung + α: ohne `outlet` α = 0 (lokal +x), `{ "edge": i }` = äußere Normale der geraden Kante i (Rechteck 0 = +x, 1 = +y, 2 = −x, 3 = −y; Polygon Kante i von Punkt i nach i+1; Pfad: Segmente über alle Konturen gezählt, nur gerade Segmente, nicht bei Ellipsen), `{ "angle": α }` (rad, relativ zur Form). Genau eines der beiden Felder; ungültige Kanten werden mit Pfad abgelehnt. Wird die Geometrie so geändert, dass die Kante entfällt, wird `outlet` zu `{ "angle": α_alt }`. Kein Versionssprung. Die Form sollte aus dem Fluid bestehen, für die Leitung wirkt sie wie ohne Rolle) |
| `initialTemperature` | Zahl, optional | K, > 0; fehlt es, gilt `scene.initialTemperature` |
| `marked` | bool, optional | seit Task_60: Luftmasse markieren (gespeichert wird nur `true`), siehe „Markierung“ |
| `initialHumidity` | Zahl, optional | seit Task_61: 0…1, relative Anfangsfeuchte bei der Anfangstemperatur der Form; wirkt nur mit `flow.humidity` und nur bei Fluid-Formen, siehe „Luftfeuchte“ |
| `heliostat` | Objekt, optional | seit Task_40 (kein Versionssprung): `{ "x", "y" }` Zielpunkt in m. Die spiegelnde Normale der Form wird optisch nachgeführt (Winkelhalbierende von Sonne und Richtung Formmitte → Ziel); Lage und Rasterung der Form bleiben fest. Wirkt nur mit `solarSpecular` im Material |
| `photovoltaic` | Objekt, optional | seit Task_40: `{ "efficiency": η }`, 0…1: Anteil η des absorbierten Sonnenlichts wird als elektrische Leistung entnommen und nicht als Wärme abgelegt |
| `locked` | Objekt, optional | seit Task_27 (ohne Versionssprung): Sperren `{ "size"?: true, "position"?: true, "rotation"?: true }` – Werte nur `true`/`false`, andere Schlüssel sind Fehler (`shapes[0].locked.scale: unbekanntes Feld`); gespeichert werden nur gesetzte Sperren, ohne Sperre fehlt das Feld. Wirkt nur auf die Bearbeitung (Editor, Inspector, Kommando-API ohne `force`), nicht auf die Physik. Teilen-Links übernehmen es. |

**Zeitprofil `schedule` (Task_35, optional, kein Versionssprung):** `{ "points": [[t, v], …], "periodic"?: true }` – Stützstellen mit t in s (≥ 0, streng steigend, mindestens eine), dazwischen linear, davor/danach der erste/letzte Wert; `periodic` wiederholt mit Periode t_letzt (dann ≥ 2 Punkte, t_letzt > 0). Bei Wärmequellen ist v ein Faktor auf die Leistung, bei festen Temperaturen eine Temperatur in K. Angewandt wird je Bild (höchstens 10 s simulierte Zeit), also als Treppe; „Stationär lösen“ nimmt den Wert zur aktuellen Zeit.

**Pfadform (`kind: "path"`, seit Task_23, ohne Versionssprung):** `contours` ist eine Liste geschlossener Konturen (1 … 64, zusammen ≤ 2048 Knoten). Ein Knoten ist `[x, y]` (Ecke ohne Griffe) oder `[x, y, ix, iy, ox, oy]` mit Einlauf- und Auslaufgriff **relativ zum Knoten** (lokal, m). Die Kante vom Knoten i zum Knoten i+1 (die letzte zurück zum ersten) ist die kubische Bézierkurve p_i, p_i + out_i, p_{i+1} + in_{i+1}, p_{i+1}; sind beide Griffe null, ist sie eine Strecke. Füllregel **gerade-ungerade**: innere Konturen sind Löcher, getrennte Konturen weitere Teile desselben Körpers; der Umlaufsinn ist beliebig. Gültig ist eine Pfadform nur ohne Selbstüberschneidung und ohne sich kreuzende oder überdeckende Konturen (Berühren in einem Punkt ist erlaubt); jede Kontur braucht mindestens 3 Knoten oder 2 Knoten mit einer gekrümmten Kante, Kanten der Länge null sind verboten. Fehlermeldungen nennen den Pfad bis zum Knoten, z. B. `shapes[2].geometry.contours[0]: überschneidet sich selbst`. Beispiel (Quadrat 4 cm mit rundem Loch ⌀ 2 cm aus vier Bögen, k = 0,5519…):

```json
{ "kind": "path", "contours": [
  [[-0.02, -0.02], [0.02, -0.02], [0.02, 0.02], [-0.02, 0.02]],
  [[0.01, 0, 0, -0.005519, 0, 0.005519], [0, 0.01, 0.005519, 0, -0.005519, 0],
   [-0.01, 0, 0, 0.005519, 0, -0.005519], [0, -0.01, -0.005519, 0, 0.005519, 0]]
] }
```

Importierte Umrisse (SVG-Import und Konturerkennung, seit Task_44) erzeugen gewöhnliche Pfadformen nach diesen Regeln – es gibt kein eigenes Feld und keinen Verweis auf die Quelldatei.

Auch Splines durch Passpunkte (Werkzeug B, seit Task_57) sind gewöhnliche Pfadformen: Passpunkte sind die Knoten, ihre Tangenten die Griffe. Ob ein Knoten „automatisch“ ist (Griffe folgen beim Bearbeiten den Nachbarpunkten) oder eine vom Nutzer gesetzte Tangente hat, wird **nicht gespeichert**, sondern beim Bearbeiten aus den Griffen erkannt (`classifyContour`, `docs/research/Task_57-passpunkt-spline.md`, Abschnitt 6). Das Format bleibt unverändert.

Gerastert wird eine Pfadform über eine **flächentreue** Zerlegung der Kurven in Strecken (Toleranz min(Δx, Δy)/32, die Fläche jeder Kurve bleibt bis auf Rundung exakt); Strahlung und Treffertest verwenden dieselbe Zerlegung. Herleitung: `docs/research/Task_23-freiform-splines.md`.

**Behälter (`container`, optional, seit Task_31 ohne Versionssprung):** Eine Form mit `container` ist eine Wand (Material der Form) um einen Hohlraum, der teilweise mit einem zweiten Material gefüllt ist.

| Feld | Typ | Regel |
|---|---|---|
| `wallThickness` | Zahl oder Objekt | m, > 0. Beim Rechteck auch `{ "left", "right", "bottom", "top" }` (lokale Seiten). Rechteck: links + rechts < Breite, unten + oben < Höhe (offen: unten < Höhe); Ellipse: t < b²/a (Scheitelkrümmung); Polygon/Pfad: der nach innen versetzte Hohlraum darf nicht verschwinden |
| `open` | `true`, optional | nur Rechteck: Oberseite (lokal +y) offen, die Wand ist ein U; nicht mit `emptyMaterial` |
| `fill` | Objekt, optional | `{ "material", "level"?, "role"?, "initialTemperature"? }`: Material der Füllung; `level` 0 … 1 (Standard 1) als Höhe im **Koordinatensystem der Form** (dreht mit, kein Schwerkraftbezug); `role` wie bei Formen ohne Ventilator; `initialTemperature` K |
| `emptyMaterial` | string, optional | Material des ungefüllten Hohlraums; Standard der Hintergrund |

Ventilatoren können keine Behälter sein. Gerechnet wird mit der **Zerlegung** in gewöhnliche, gestapelte Formen: Wand = Außenkontur (ID der Form), darüber Leerraum (`id#empty`), darüber Füllung (`id#fill`); beim offenen Rechteck liegt die Füllung als Rechteck bis zur Wandmitte *unter* der U-Wand. Die abgeleiteten IDs sind reserviert (Kollision mit Formen oder Sensoren → Fehler mit Pfad). Hohlraum der Ellipse = flächentreues Polygon der inneren Parallelkurve (A − tL + πt², 64 … 512 Ecken; voller Kreis ohne Teilfüllung bleibt ein Kreis); Polygon/Pfad: Konturversatz um −t. „Auflösen“ (`shape.dissolveContainer`) ersetzt den Behälter durch genau diese Teile als eigene Formen – die Rasterung ist bitgleich. Aufarbeitung: [`research/Task_31-behaelter-fuellung.md`](research/Task_31-behaelter-fuellung.md).

```json
{ "id": "topf", "name": "Topf", "geometry": { "kind": "rect", "width": 0.1, "height": 0.07 },
  "transform": { "x": 0.08, "y": 0.045, "rotation": 0 }, "material": "brass-cuzn37", "role": { "kind": "none" },
  "container": { "wallThickness": 0.005, "open": true, "fill": { "material": "water", "level": 0.8 } } }
```

Wie Formen auf das Gitter kommen (Teilzellen-Anteile, Mischungsregel): `docs/research/Task_06-szenenmodell-rasterung.md`.

### Sensor (`sensors[i]`, seit Task_09)

Sensoren messen nur, sie verändern die Rechnung nicht (Ändern eines Sensors rastert nicht neu und setzt die Energiebilanz nicht zurück).

| Feld | Typ | Regel |
|---|---|---|
| `id` | string | nicht leer, eindeutig **im gemeinsamen ID-Raum** (Formen, Sensoren, Feldobjekte, Partikel, Partikelquellen, Verschatter), stabil; die App vergibt `T1…` (Thermometer), `Q1…` (Wärmestrom), `M1…` (Bereichsmittel), `U1…` (Anemometer), `V1…` (Volumenstrom), `A1…` (Markierungsanteil), `H1…` (Hygrometer) – seit Task_61 frei gegen alle IDs dieses Raums, nicht nur gegen Formen und Sensoren |
| `name` | string | Anzeigename |
| `kind` | string | `"thermometer"`, `"heatFlux"`, `"areaMean"`, `"anemometer"`, `"volumeFlow"`, `"markerMean"` oder `"hygrometer"` (Task_61: Luftfeuchte über das Rechteck `width`/`height` wie `areaMean` – Mittel der Temperatur über alle Zellen, Mittel von w nur über Zellen mit Fluid, daraus je `measure` die relative Feuchte 0…1 (`"relative"`, Standard, wird nicht gespeichert), die Wasserbeladung in kg/kg trockene Luft (`"mixingRatio"`, Anzeige g/kg) oder den Taupunkt in K (`"dewPoint"`); ID-Präfix H; ohne `flow.humidity` kein Wert) (Task_60: Anteil markierter Luft 0…1, flächengewichtet über das Rechteck wie `areaMean` mit `width`/`height`, nur über Zellen mit Fluid, ID-Präfix A; ohne Markierung kein Wert) (Task_59: Volumenstrom Σ u·n·ds durch die Linie in m²/s je Meter Tiefe, Geometrie wie `heatFlux` mit `length`/`angle`, ID-Präfix V, Zusatzwert Q⁺ = Σ max(u·n, 0)·ds; ohne Strömung 0, Format sonst unverändert) (Task_15: Geschwindigkeitsbetrag in m/s am Punkt, Richtung als Zusatzwert; ID-Präfix U; ohne Strömung 0). `"heatFlux"` misst seit Task_37 Leitung + Enthalpiestrom + Strahlung durch die Linie (W/m, positiv in Richtung der Normale `angle`); das Format ist unverändert |
| `x`, `y` | Zahl | m; Punkt (Thermometer) bzw. Mittelpunkt (Linie, Rechteck); darf außerhalb des Gebiets liegen |
| `length`, `angle` | Zahl | nur `heatFlux`: Linienlänge m (> 0) und Richtung der Normalen in rad (endlich). Gemessen wird die Leistung je Meter Tiefe (W/m) durch die Linie, positiv in Richtung `(cos angle, sin angle)`; `angle = 0` = senkrechte Linie, Fluss nach +x |
| `width`, `height` | Zahl | nur `areaMean`, `markerMean`, `hygrometer`: achsparalleles Rechteck um (x, y), m (> 0); `areaMean` misst das flächengewichtete Mittel der Temperatur |
| `measure` | string | nur `hygrometer`, optional (Task_61): `"relative"` (Standard), `"mixingRatio"` oder `"dewPoint"`; andere Werte sind Fehler mit Pfad |
| `particle` | string | nur `thermometer`, `anemometer`, optional (seit Task_38): ID eines Partikels; der Sensor misst an dessen aktuellem Ort, `x`/`y` gelten dann nicht. Das Partikel muss existieren |

Auswertung (Formeln, Genauigkeit): `src/sim/sensors/program.ts` (f64) und `src/sim/gpu/sensors.wgsl` (GPU), siehe `docs/architecture.md`, „Sensoren und Energiebilanz“.

### Feldobjekt (`annotations[i]`, seit Task_34)

Texte, Beschriftungen, Bilder und Feldgraphen erklären die Szene; sie verändern die Rechnung nicht (`physicsUnchanged` ignoriert sie, Rasterung und Löser bleiben bitgleich). Fehlt `annotations`, gibt es keine. Umsetzung: `src/core/scene/annotations.ts`, Prüfung in `decodeScene`, Kommandos `addAnnotation`, `updateAnnotation`, `deleteAnnotation` (je mit Inversem; `undefined` in `updateAnnotation` entfernt ein optionales Feld).

| Feld | Typ | Regel |
|---|---|---|
| `id` | string | nicht leer, eindeutig **gemeinsam mit Form- und Sensor-IDs**; die App vergibt `N1…` |
| `kind` | string | `"text"`, `"label"`, `"image"` oder `"graph"` |
| `text` | string | nur `text`: nicht leer; einzeilig angezeigt, nicht automatisch übersetzt |
| `x`, `y` | Zahl | m; `text`: Bezugspunkt (Ausrichtung waagrecht nach `align`, senkrecht mittig); `image`, `graph`: Mittelpunkt |
| `size` | Zahl | nur `text`, `label`: Texthöhe in m (> 0) |
| `align` | string | nur `text`, optional: `"start"` (Standard, Text beginnt bei x), `"middle"`, `"end"` |
| `shape` | string | nur `label`: ID der Form; fehlt die Form (gelöscht), bleibt die Datei gültig und die Beschriftung wird nicht gezeichnet |
| `template` | string | nur `label`: nicht leer; Platzhalter `{name}` (Name der Form), `{T}` (Mitteltemperatur über die Zellen in der Form), `{P}` (Heizleistung W/m, mit Thermostat × Stellgröße); fehlender Wert „–“, unbekannte Platzhalter bleiben stehen |
| `dx`, `dy` | Zahl | nur `label`, optional: Versatz in m zur Lage der Form (Standard 0); die Beschriftung folgt der Form |
| `src` | string | nur `image`: `clipart:<Name>` (mitgeliefert: `sun`, `cloud`, `house`, `tree`, `person`, `flame`, `snowflake`, `cup`; eigene SVG-Umrisse, `src/core/scene/clipart.ts`) oder Daten-URL `data:image/(png\|jpeg\|svg+xml);base64,…`, höchstens 8 000 000 Zeichen. Web-Adressen sind nicht erlaubt |
| `width`, `height` | Zahl | nur `image`, `graph`: Größe in m (> 0) |
| `opacity` | Zahl | nur `image`, optional: Deckkraft 0…1 (Standard 1) |
| `layer` | string | nur `image`, optional: `"front"` (Standard, über dem Feld) oder `"back"` (hinter dem Feld; die Anzeige zeigt das Feld dann mit Deckkraft 0,6) |
| `locked` | boolean | nur `image`, optional (seit Task_76): `true` = als Vorlage gesperrt – im Feld nicht anklickbar und nicht verschiebbar, Klicks gehen an die Werkzeuge (Nachzeichnen); fehlt = frei. Rechnung unberührt. Liegt ein gesperrtes Bild hinten, zeigt die Anzeige Feld und Materialebene durchscheinend (0,45 bzw. 0,5) |
| `sensors` | string[] | nur `graph`, optional: IDs der gezeigten Sensoren (Standard alle) |

Teilen-Link: eigene Bilder (Daten-URLs) stehen nur in der Datei; `shareableScene` lässt sie im Link weg und der Teilen-Dialog nennt ihre Zahl (Entscheidung F8). Clipart bleibt im Link.

### Partikel (`particles[i]`, `particleFeeders[i]`, seit Task_38)

Partikel sind Kugeln, die sich unter Schwerkraft (`gravity`), Auftrieb und Widerstand im Fluid der Szene bewegen. Ohne `particleCoupling` wirken sie nicht auf Temperatur und Strömung zurück (`physicsUnchanged` ignoriert sie); mit `particleCoupling: true` gehören sie zur Rechnung (Task_39, `docs/research/Task_39-partikel-kopplung.md`). Umsetzung: `src/core/scene/particles.ts`, Kommandos `addParticle`, `updateParticle`, `deleteParticle`, `addFeeder`, `updateFeeder`, `deleteFeeder` (je mit Inversem; `undefined` entfernt ein optionales Feld). IDs gehören zum gemeinsamen ID-Raum; die App vergibt `P1…` bzw. `F1…`, Partikel aus Quellen heißen zur Laufzeit `F1#1`, `F1#2`, … (nicht in der Datei). Physik: `docs/research/Task_38-partikel-bewegung.md`.

| Feld | Typ | Regel |
|---|---|---|
| `id`, `name` | string | wie bei Sensoren |
| `x`, `y` | Zahl | m; Anfangsort (Partikel) bzw. Mitte der Quellstrecke |
| `vx`, `vy` | Zahl | nur Partikel, optional: Anfangsgeschwindigkeit m/s (Standard 0) |
| `diameter` | Zahl | m, > 0 |
| `density` | Zahl | kg/m³, > 0; kleiner als die Fluiddichte: das Partikel steigt |
| `restitution` | Zahl | optional, 0…1 (Standard 0,8) |
| `motion` | Objekt | nur Partikel, optional: `{ "kind": "linear", "vx", "vy" }` (m/s) oder `{ "kind": "rotation", "cx", "cy", "omega" }` (Kreis um (cx, cy) in m, ω in rad/s, gegen den Uhrzeigersinn). Vorgegebene Partikel haben unendliche Masse, spüren keine Kräfte und schieben freie Partikel weg |
| `width` | Zahl | nur Quelle: Länge der Strecke m (≥ 0) quer zur Richtung |
| `angle` | Zahl | nur Quelle: Ausströmrichtung rad (0 = +x, −π/2 = nach unten) |
| `rate` | Zahl | nur Quelle: Partikel je s (≥ 0); bis zur Zeit t entstehen floor(rate·t) |
| `speed` | Zahl | nur Quelle: Austrittsgeschwindigkeit m/s (≥ 0) |
| `max` | ganze Zahl | nur Quelle, optional: 0…5000 (Standard 500); insgesamt höchstens 5000 Partikel |
| `temperature` | Zahl | optional, K > 0 (seit Task_39): Anfangstemperatur bzw. Temperatur neuer Partikel; fehlt: kein Wärmeaustausch |
| `specificHeat` | Zahl | optional, J/(kg·K) > 0 (seit Task_39; Standard 800) |
| `conductivity` | Zahl | optional, W/(m·K) > 0 (seit Task_39): Wärmeleitfähigkeit für die Thermophorese; fehlt: keine |

Hindernisse sind die Formen aus festem Material (ein fester Hintergrund ist keines); ohne Fluid bzw. ohne Viskosität fliegen Partikel ballistisch. Einlass- und Auslassränder der Strömung lassen Partikel hinaus, alle anderen Ränder werfen sie zurück.

### Verschatter (`sunShades[i]`, seit Task_41)

Verschatter schwächen nur das **direkte Sonnenlicht** ab; sie nehmen nicht an Leitung, Strömung, Flächenstrahlung oder Partikelstößen teil und dürfen außerhalb des Gebiets liegen (die Prüfung verlängert jeden Sonnenstrahl bis zur Sonne). IDs teilen den Raum mit Formen, Sensoren, Feldobjekten und Partikeln (Vorlage `V1`, `V2`, …).

| Feld | Typ | Bedeutung |
| --- | --- | --- |
| `id`, `name` | string | eindeutige ID, Anzeigename |
| `kind` | `"cloud"` \| `"tree"` \| `"custom"` | Wolke und Baum: Ellipse (Umriss mit 64 Ecken), `custom`: Rechteck; ohne Drehung |
| `x`, `y` | Zahl | Mitte zur Zeit 0, m |
| `width`, `height` | Zahl | > 0, m |
| `transmittance` | Zahl | 0…1: Durchlässigkeit τ für Sonnenlicht (0 undurchsichtig); jeder Verschatter zählt je gerader Strahlstrecke einmal |
| `velocity` | Objekt, optional | `{ "x", "y" }` in m/s: gleichförmige Bewegung mit Wiedereintritt am Rand (Periode Gebietsbreite + Breite bzw. -höhe + Höhe); fehlt: ruhend |

### Feste Farbskalen (`colorScales`, seit Task_83)

Reines **Darstellungsfeld**: wirkt weder auf Rechnung noch auf Löser (`physicsUnchanged`), Fingerabdruck der Ergebnisse (`sceneFingerprint`, `docs/project-format.md`) oder die Unterschiede zweier Varianten (`diffScenes`). Schlüssel = Größe, Wert `{ "min": a, "max": b }` mit endlichen Zahlen, `max > min`, in **SI der Größe**; unbekannte Größen, zusätzliche Felder oder eine leere Spanne werden mit Pfad abgelehnt (z. B. `scene.colorScales.speed: max muss größer als min sein`). Werte werden unverändert gespeichert (keine Rundung).

| Größe | Einheit | Ansicht |
| --- | --- | --- |
| `temperature` | K | Temperatur (auch unter der Ansicht „Material“) |
| `energy` | J/m³ | Wärmeenergie (Task_33) |
| `speed` | m/s | Geschwindigkeitsbetrag |
| `vorticity` | 1/s | Wirbelstärke (Grenzen frei, nicht erzwungen symmetrisch) |
| `marker` | 0…1 | Markierungsanteil (Task_60) |
| `humidity` | 0…1 | relative Feuchte (Task_61) |
| `mixingRatio` | kg/kg | Wasserbeladung (Anzeige g/kg) |
| `dewPoint` | K | Taupunkt |

Geändert wird das Feld nur als Ganzes über `updateScene { colorScales }` (`null` entfernt es; ein Schritt der Historie); Hilfen in `src/core/scene/color-scales.ts` (`withColorScale`, `colorScaleOf`, `normalizeColorScales`). Projektvarianten erben es über die Szenenkopie, Teilen-Links tragen es mit (ganze Szenendatei).

## Versionierung und Migration

- `SCENE_VERSION` (`src/core/scene/serialize.ts`) ist die aktuelle Version. Eine Änderung, die alte Dateien nicht mehr gültig liest oder Bedeutungen ändert, erhöht die Version.
- `MIGRATIONS[v]` überführt eine Rohdatei von Version `v` nach `v + 1` (Rohdaten → Rohdaten, vor der Prüfung); `parseScene` wendet sie der Reihe nach an und setzt `version` selbst. Fehlt eine Migration, lautet der Fehler `version: keine Migration von Version v auf v + 1 vorhanden`.
- Neue Version anlegen: Typen und `decodeScene` anpassen, `SCENE_VERSION` erhöhen, Migration `MIGRATIONS[alt]` ergänzen, Test „ältere Datei lädt“ mit einer echten Datei der alten Version hinzufügen, diese Datei aktualisieren.
- Nicht Teil des Formats: Simulationszustand (Temperaturfeld, Zeit), Sensorverläufe (Export als CSV), Ansichtseinstellungen (Browser-Einstellung `heat2d.view`; per API `view.get`/`view.set`, Task_42) außer den festen Farbskalen (`colorScales`, Task_83), Anzeigeeinheiten, Undo-Historie.
- Lektionen (Task_42) sind kein Szenenformat: Sie liegen im Code (`src/gallery/lessons.ts`) und verweisen auf Galerieszenen; Adresse `?lesson=<id>&step=<n>` (n ab 1), mit `embed=1` auch eingebettet. Ein optionales Ansichtsfeld in der Szene wäre ohne Versionssprung ergänzbar, ist aber nicht umgesetzt.
- „Alles verschieben/skalieren“ (Task_42, `scene.transformAll`) ändert nur vorhandene Felder (Lagen, Längen), keine neuen.

## Teilen per Link (seit Task_20)

- Fragment `#s=<base64url(deflate-raw(Szenendatei))>` – die Szenendatei wie oben (`format`, `version`, `units`, `scene`), ohne Leerraum. Das Fragment geht nicht an einen Server. Umsetzung: `src/core/scene/share.ts` (`encodeShareFragment`, `decodeShareFragment`, `shareUrl`); beim Laden gilt dieselbe strenge Prüfung und Migration wie für Dateien.
- Grenze `MAX_SHARE_CHARS` = 32 000 Zeichen (Messenger und Lernplattformen kürzen längere Links); darüber Meldung „zu groß … als Datei speichern“.
- Einbettung über Suchparameter: `?embed=1&controls=0|1&sensors=0|1&materials=0|1` (Zeitsteuerung, Messwerte, Materialdarstellung; `materials` seit Task_25, Standard an). Anzeigeeinstellungen (außer den festen Farbskalen der Szene), Einheiten und Sensorverlauf gehören nicht zum Link.

## Laden und Speichern in der App

`src/ui/scene-file.ts`: Speichern über die File System Access API (`showSaveFilePicker`), sonst Download; Laden über `showOpenFilePicker`, sonst `<input type="file">`. Abbruch im Dialog ist kein Fehler. Ungültige Dateien zeigen eine Meldung mit Pfad und Grund (Toast); das aktuelle Dokument bleibt dann unverändert. Laden ersetzt das Dokument und leert die Undo-Historie.
