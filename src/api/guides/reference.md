# Heat2D nachschlagen

Formen, Einheiten, Vorzeichen, Antwortgrößen und Fehlermeldungen. Lies nur den Abschnitt, den du gerade brauchst, zum Beispiel `guide_read { "topic": "reference", "section": "5. Fehlermeldungen" }`. Den Arbeitsablauf beschreibt `guide_read { "topic": "simulate" }`.

Eine Regel gilt überall: **Im JSON von Szene, Rolle und Material stehen nackte SI-Zahlen, Temperaturen in Kelvin.** Text mit Einheit (`"20 °C"`) gehört in die einzeln benannten Zahlenparameter der Werkzeuge; im JSON führt er fast immer zum Fehler.

## 1. Szenendokument

<!-- read when: vor dem ersten scene_load, scene_update oder scene_apply -->

`scene_load` nimmt das bloße Dokument oder eine Szenendatei. Nimm das bloße Dokument; die Datei verlangt zusätzlich `format`, `version` und den Einheitenkopf `units`. Laden ersetzt die Szene der aktiven Variante, leert die Historie (kein Rückgängig) und setzt die Zeit auf 0.

### Vollständiges Beispiel

```calls
scene_load {"scene": {
"name": "Musterszene",
"domain": {"width": 0.12, "height": 0.06},
"grid": {"nx": 60, "ny": 30},
"initialTemperature": 293.15,
"background": {"material": "air-dry"},
"boundary": {
"west": {"type": "dirichlet", "T": 293.15},
"east": {"type": "robin", "h": 10, "Tinf": 293.15},
"south": {"type": "adiabatic"},
"north": {"type": "adiabatic"}
},
"materials": {
"air-dry": {"name": "Luft", "k": 0.02587, "rho": 1.204, "cp": 1006, "phase": "fluid", "mu": 1.813e-5, "beta": 0.00341122},
"aluminium": {"name": "Aluminium", "k": 237, "rho": 2700, "cp": 897, "phase": "solid"},
"copper": {"name": "Kupfer", "k": 394, "rho": 8940, "cp": 394, "phase": "solid"},
"water": {"name": "Wasser", "k": 0.6, "rho": 998, "cp": 4180, "phase": "fluid"}
},
"shapes": [
{"id": "platte", "name": "Platte", "material": "aluminium", "role": {"kind": "none"},
"geometry": {"kind": "path", "contours": [
[[-0.06, -0.01], [0.06, -0.01], [0.06, 0.01], [-0.06, 0.01]],
[[0.03, -0.004], [0.04, -0.004], [0.04, 0.004], [0.03, 0.004]]]},
"transform": {"x": 0.06, "y": 0.01, "rotation": 0}},
{"id": "heizer", "name": "Heizer", "material": "copper", "role": {"kind": "heater", "power": 40},
"geometry": {"kind": "rect", "width": 0.02, "height": 0.01},
"transform": {"x": 0.05, "y": 0.025, "rotation": 0}},
{"id": "bolzen", "name": "Bolzen", "material": "copper", "role": {"kind": "none"}, "initialTemperature": 313.15,
"geometry": {"kind": "ellipse", "width": 0.012, "height": 0.012},
"transform": {"x": 0.03, "y": 0.01, "rotation": 0}},
{"id": "keil", "name": "Keil", "material": "aluminium", "role": {"kind": "none"},
"geometry": {"kind": "polygon", "points": [[-0.01, -0.005], [0.01, -0.005], [-0.01, 0.005]]},
"transform": {"x": 0.07, "y": 0.025, "rotation": 0}},
{"id": "becher", "name": "Becher", "material": "aluminium", "role": {"kind": "none"},
"geometry": {"kind": "rect", "width": 0.024, "height": 0.03},
"transform": {"x": 0.1, "y": 0.035, "rotation": 0},
"container": {"wallThickness": 0.004, "open": true, "fill": {"material": "water", "level": 0.7}}}
],
"sensors": [
{"id": "T1", "name": "Heizer", "kind": "thermometer", "x": 0.05, "y": 0.025},
{"id": "Q1", "name": "Platte nach links", "kind": "heatFlux", "x": 0.02, "y": 0.03, "length": 0.06, "angle": 3.14159265}
]
}}
sim_solveSteady
sensors_read
```

Q1 zeigt hier rund 39,9 der 40 W/m: Fast alles geht nach links ab, der Rest über den Übergang rechts.

### Felder

- **Pflicht:** `name`, `domain`, `grid`, `initialTemperature`, `background`, `boundary` (alle vier Seiten), `materials`, `shapes` (darf leer sein). Alles andere ist optional. Unbekannte Felder lehnt `scene_load` ab.
- **Koordinaten:** Ursprung unten links, y nach oben, Meter. Winkel in rad gegen den Uhrzeigersinn.
- **`grid`:** 1 bis 8192 Zellen je Richtung, `width/nx` und `height/ny` etwa gleich.
- **`initialTemperature`:** Start für alles ohne eigene Temperatur, zugleich Bezug des Auftriebs und Vorgabe für einströmendes Fluid.
- **`depth`:** Meter, ohne Angabe 1. Rechnung und Antworten bleiben je Meter Tiefe: W/m mal Tiefe ergibt Watt. Nur mit `depthLoss` ändert die Tiefe die Rechnung.
- **`shapes`:** Spätere Formen verdecken frühere; im verdeckten Teil gilt das obere Material.
- **IDs** sind über Formen, Sensoren, Beschriftungen, Bilder, Partikel, Quellen und Verschatter hinweg eindeutig.

### Material

Pflicht: `name`, `k` (W/(m·K)), `rho` (kg/m³), `cp` (J/(kg·K)), `phase` (`"solid"` oder `"fluid"`). Optional:

| Feld | Bedeutung | fehlt es |
|---|---|---|
| `mu` | Viskosität, Pa·s | Fluid kann nicht strömen |
| `beta` | Ausdehnung, 1/K | kein Auftrieb |
| `emissivity` | Emissionsgrad 0…1, nur Festkörper | 0,9 |
| `solarAbsorptance` | solare Absorption 0…1 | 0,6 |
| `solarTransmittance` | solare Durchlässigkeit 0…1, Summe mit der Absorption höchstens 1 | 0 |
| `solarSpecular` | spiegelnder Anteil der Reflexion 0…1 | 0 |
| `color`, `texture`, `restitution` | nur Anzeige bzw. Partikelstoß | automatisch, 0,8 |

Ist der Schlüssel die ID eines Bibliotheksmaterials und sind k, rho, cp und Phase unverändert, gelten statt der letzten Spalte die Bibliothekswerte. Am sichersten kommen Stoffe daher aus `material_assign { "target": "background", "library": "air-dry" }`.

### Geometrie

- `rect`, `ellipse`: `width` und `height` sind volle Maße, `transform` ist die Mitte.
- `polygon`: `points` lokal zu `transform`, mindestens 3, keine Selbstüberschneidung, Umlaufsinn beliebig.
- `path`: bis 64 geschlossene Konturen mit zusammen bis 2048 Knoten, lokal zu `transform`. Innere Konturen sind Löcher. Knoten `[x, y]` oder `[x, y, ix, iy, ox, oy]` mit Bézier-Griffen relativ zum Knoten.
- **Falle:** `shape_add` nimmt Punkte und Konturen in Weltkoordinaten, das Szenendokument lokal. Mehr zum Zeichnen: `guide_read { "topic": "drawing" }`.

### Behälter

`container` macht die Form zur Wand; Material, Rolle und Starttemperatur der Form gelten für die Wand:

- `wallThickness`: eine Zahl, beim Rechteck auch `{ "left", "right", "bottom", "top" }`.
- `open: true`: Oberseite offen, nur beim Rechteck und ohne `emptyMaterial`.
- `fill`: `material`, `level` (0…1 der Hohlraumhöhe, ohne Angabe 1), `role` (nicht fan), `initialTemperature`. Der Füllstand dreht mit der Form.
- `emptyMaterial`: Stoff im leeren Teil, sonst der Hintergrund.
- Bei Strömung ruht die Füllung, außer ihr Material ist `flow.fluid`.

### Optionale Physik

```calls
scene_update { "changes": { "background": { "material": "air" }, "depth": 0.2,
  "flow": { "boundary": {
      "west": { "type": "inlet", "velocity": 0.1, "profile": "parabolic", "temperature": 291.15, "humidity": 0.4 },
      "east": { "type": "outlet" }, "south": { "type": "wall" }, "north": { "type": "slip" } },
    "fluid": "air", "tracer": { "diffusivity": 2e-5 },
    "humidity": { "ambient": 0.5, "pressure": 101325, "buoyancy": true } },
  "radiation": { "boundary": {
      "west": { "type": "environment", "temperature": 293.15 }, "east": { "type": "environment" },
      "south": { "type": "reflective" }, "north": { "type": "reflective" } } },
  "sun": { "kind": "angle", "angle": 1.0472, "irradiance": 800 },
  "gravity": { "kind": "uniform", "magnitude": 9.80665, "angle": 0 },
  "depthLoss": { "h": 5, "Tinf": 293.15 } } }
scene_update { "changes": { "sun": { "kind": "location", "start": "2026-06-21T10:00:00Z", "latitude": 0.89, "longitude": 0.15, "planeAzimuth": 3.1416, "dni": 850, "dayCourse": true } } }
// null schaltet aus
scene_update { "changes": { "flow": null, "radiation": null, "sun": null, "gravity": null, "depthLoss": null } }
```

- **`flow`** fehlt: Das Fluid ruht, es gibt nur Leitung. Es strömt genau ein Fluid: `fluid`, sonst der Hintergrund, sonst das erste Fluid der Formen.
- **`flow.humidity.ambient`**: relative Feuchte 0…1 bei `initialTemperature`. Je Form setzt `initialHumidity` die Startfeuchte, `marked: true` markiert ihre Luft.
- **`radiation`**: `environment` ist eine schwarze Umgebung (ohne `temperature`: Anfangstemperatur der Szene), `reflective` strahlt nichts nach außen.
- **`sun`** `angle`: 0 = Licht von rechts, π/2 = von oben, erlaubt ist 0 < Winkel < π. `location`: Breite und Länge in rad, `start` in UTC mit Z, `planeAzimuth` ist die Himmelsrichtung der +x-Achse (von Nord im Uhrzeigersinn, π = Süden).
- **`gravity`** fehlt: Erde nach unten. Winkel 0 = nach −y, π/2 = nach +x. Alternative: `{ "kind": "radial", "magnitude": 9.81, "x": 0.05, "y": 0.05 }`. Wirkt nur mit `flow`.
- **`depthLoss`**: Wärmeabgabe von Vorder- und Rückseite, `h` je Seite. Gilt nur für dünne Teile: Bi = h·Tiefe/(2k) höchstens etwa 0,1.

### Teilweise ändern

- **`scene_update` ersetzt je Feld das ganze Objekt**, nur `boundary` wird seitenweise gemischt. Schicke `flow` also immer vollständig, samt allen vier Rändern.
- **Es übergeht unbekannte Felder still.** `materials`, `shapes`, `sensors` oder ein Tippfehler im Namen liefern true und ändern nichts. Materialien setzt `material_set`, Formen die Formwerkzeuge.
- **`scene_apply`** führt ein Kommando des Dokuments aus. Nützlich ist `batch`: mehrere Änderungen als ein Schritt der Historie, ganz oder gar nicht. Es prüft keine Sperren; sieh vorher `locked` der Form an und frage bei gesperrten Formen den Nutzer.

Kommandotypen: `addShape` {shape, index?}, `updateShape` {id, changes}, `transformShape` {id, transform}, `reorderShape` {id, index}, `deleteShape` {id}, `updateScene` {changes}, `setMaterial` {id, material oder null}, `addSensor` {sensor}, `updateSensor` {id, changes}, `deleteSensor` {id}, `batch` {commands}.

## 2. Rollen und Ränder

<!-- read when: beim Setzen einer Wärmequelle, eines Ventilators, eines Thermostats oder einer Randbedingung -->

### Rollen

`shape_update` ersetzt die Rolle ganz.

| Rolle | Wirkung |
|---|---|
| `{ "kind": "none" }` | gewöhnlicher Körper |
| `{ "kind": "heater", "power": 40 }` | Gesamtleistung in W je Meter Tiefe, gleichmäßig über die sichtbare Fläche; negativ kühlt |
| `{ "kind": "fixed", "temperature": 353.15 }` | hält die Temperatur, liefert oder schluckt beliebig viel Wärme |
| `{ "kind": "fan", "speed": 0.5 }` | treibt das Fluid mit dieser Geschwindigkeit in m/s an; negativ saugt |

- **Watt in W/m:** durch die wirkliche Tiefe teilen; 5 W bei 50 mm Tiefe sind 100 W/m.
- **Kelvin beachten:** `"temperature": 80` wird angenommen und bedeutet 80 K. 80 °C sind 353.15.
- **Ventilator:** Die Form besteht aus dem strömenden Fluid und braucht `flow`. Ohne `outlet` bläst er entlang der lokalen +x-Achse. `"outlet": { "edge": 1 }` nimmt die Normale einer geraden Kante (Rechteck: 0 rechts, 1 oben, 2 links, 3 unten), `"outlet": { "angle": 1.5708 }` einen Winkel relativ zur Form. Genau eines von beiden; Ellipsen kennen nur `angle`.

### Regelung und Zeitverlauf

- **Thermostat** (nur heater): Der Sensor muss vorher existieren und Thermometer oder Bereichsmittel sein. `onOff` schaltet ein bei Sollwert − hysteresis/2 und aus bei Sollwert + hysteresis/2. `pi` rechnet mit `kp` (1/K) und `ti` (s) einen Anteil 0…1 der Leistung. `power` ist also die Höchstleistung, negativ als Kühlung.
- **Thermistor** (nur heater): Leistung × max(0, 1 + alpha·(T − reference)) je Zelle. alpha < 0 regelt sich selbst ab, alpha > 0 kann durchgehen.
- **Zeitprofil** `schedule`: Punkte `[Zeit in s, Wert]`, Zeiten streng steigend, dazwischen linear, außerhalb der Randwert. Der Wert ist bei heater ein Faktor auf `power`, bei fixed die Temperatur in K. `periodic: true` wiederholt mit dem letzten Zeitpunkt als Periode (mindestens 2 Punkte).

```calls
shape_add { "kind": "rect", "id": "block", "x": "30 mm", "y": "25 mm", "width": "20 mm", "height": "20 mm" }
material_assign { "target": "block", "library": "aluminium" }
sensor_add { "kind": "thermometer", "id": "T1", "x": "30 mm", "y": "25 mm" }
// 60 °C halten, höchstens 200 W/m
shape_update { "id": "block", "role": { "kind": "heater", "power": 200, "thermostat": { "sensor": "T1", "mode": "onOff", "setpoint": 333.15, "hysteresis": 2 } } }
shape_update { "id": "block", "role": { "kind": "heater", "power": 200, "thermostat": { "sensor": "T1", "mode": "pi", "setpoint": 333.15, "kp": 0.2, "ti": 60 } } }
// 60 s an, linear aus bis 70 s, alle 120 s wieder
shape_add { "kind": "rect", "id": "puls", "x": "70 mm", "y": "25 mm", "width": "10 mm", "height": "10 mm", "material": "aluminium", "role": { "kind": "heater", "power": 20, "schedule": { "points": [[0, 1], [60, 1], [70, 0], [120, 0]], "periodic": true } } }
// selbstbegrenzend: bei 20 °C volle Leistung, 100 K darüber keine
shape_add { "kind": "rect", "id": "ptc", "x": "85 mm", "y": "10 mm", "width": "8 mm", "height": "8 mm", "material": "aluminium", "role": { "kind": "heater", "power": 10, "thermistor": { "alpha": -0.01, "reference": 293.15 } } }
shape_add { "kind": "ellipse", "id": "rohr", "x": "85 mm", "y": "40 mm", "width": "8 mm", "height": "8 mm", "material": "aluminium", "role": { "kind": "fixed", "temperature": 293.15, "schedule": { "points": [[0, 293.15], [600, 313.15]] } } }
scene_setBoundary { "side": "west", "type": "dirichlet", "T": "20 °C", "profile": [[0, 293.15], [0.05, 303.15]] }
scene_setBoundary { "side": "east", "type": "robin", "h": 10, "Tinf": "20 °C" }
scene_setBoundary { "side": "south", "type": "neumann", "qIn": 50 }
scene_setBoundary { "side": "north", "type": "adiabatic" }
sim_runFor { "duration": "20 s" }
sim_status
```

`sim_status` nennt unter `thermostats` die Stellgröße `output` von 0 bis 1.

### Thermische Ränder

| Typ | Felder | Bedeutung |
|---|---|---|
| `adiabatic` | – | kein Wärmestrom; auch Symmetrieebene |
| `dirichlet` | `T`, `profile?` | feste Wandtemperatur; `profile` als `[s, T]` in m und K ersetzt `T`. s läuft links und rechts von unten, unten und oben von links |
| `neumann` | `qIn` | Wärmestrom in W/m². **Positiv = in das Gebiet hinein** (Heizen) |
| `robin` | `h`, `Tinf` | Übergang an eine Umgebung |

- `h` für Luft als Abschätzung: frei etwa 5, mit Strahlung matter Flächen zusammen etwa 10, angeblasen 20–100 W/(m²·K). Rechnet die Szene Luft oder Strahlung selbst mit, gehört dieser Teil nicht noch einmal in `h`.
- Der Rand wirkt auf die ganze Gebietsseite. Ein Körper spürt ihn direkt nur, wenn er bis an die Seite reicht.
- Für `sim_solveSteady` braucht es einen Halt der Temperatur: dirichlet, robin mit h > 0, einen Körper mit fester Temperatur oder `depthLoss`.

### Strömungsränder

Sie stehen getrennt von den thermischen in `flow.boundary`, immer alle vier Seiten:

| Typ | Felder | Bedeutung |
|---|---|---|
| `wall` | `velocity?` | Haftwand; bewegte Wand unten und oben positiv nach +x, links und rechts nach +y |
| `slip` | – | reibungsfreie Wand, kein Durchfluss |
| `inlet` | `velocity`, `profile?`, `temperature?`, `humidity?` | mittlere Geschwindigkeit, immer > 0 und in das Gebiet hinein; `parabolic` hat die Spitze beim 1,5-Fachen, sonst `uniform` |
| `outlet` | `temperature?`, `humidity?` | offen, Druck 0; Rückströmung möglich, dann gelten Temperatur und Feuchte |

Ohne `temperature` strömt Luft mit der Anfangstemperatur der Szene ein. Mehr dazu: `guide_read { "topic": "flow" }`.

## 3. Sensoren und Messwerte

<!-- read when: vor dem Deuten von sensors_read, balance_get oder metrics_get -->

### Sensorarten

| Art | Lage | Wert |
|---|---|---|
| `thermometer` | Punkt | Temperatur, K |
| `areaMean` | Rechteck um x, y | flächengemittelte Temperatur, K |
| `heatFlux` | Linie `length`, Normale `angle` | Wärmeleistung durch die Linie, W/m (je Meter Tiefe, **nicht** W/m²) |
| `volumeFlow` | wie heatFlux | Volumenstrom, m²/s (je Meter Tiefe) |
| `anemometer` | Punkt | Betrag der Geschwindigkeit, m/s, ohne Richtung |
| `markerMean` | Rechteck | Anteil markierter Luft, 0…1 |
| `hygrometer` | Rechteck | `measure`: relative 0…1, mixingRatio in kg/kg, dewPoint in K |

- **Normale:** Das Vorzeichen ist positiv in Richtung (cos angle, sin angle). Winkel 0 = senkrechte Linie, positiv nach rechts; π/2 = waagrechte Linie, positiv nach oben; π = positiv nach links. Die Linie steht quer zur Normalen und ist um x, y zentriert.
- **Mittlere Wärmestromdichte** in W/m²: Wert durch `length` teilen, sofern die Linie ganz im Gebiet liegt.
- **Gesamtleistung:** Linie über die volle Gebietshöhe oder -breite legen; ohne `length` ist sie nur ein Fünftel der kürzeren Gebietsseite.
- **`parts`** beim heatFlux: `conduction` + `advection` + `radiation` = Wert. Die Advektion zählt den Enthalpiestrom gegenüber der Anfangstemperatur der Szene.
- **Hygrometer mit `mixingRatio`:** `sensors_read` nennt als Einheit m/s; gemeint ist kg/kg.

### Kein Wert, falscher Wert

- `value: null`: Linie oder Rechteck liegt ganz außerhalb; `hygrometer` ohne `flow.humidity`; `markerMean` ohne markierte Luft oder ohne Fluid im Rechteck; noch keine Auswertung.
- **0 statt null:** `anemometer` und `volumeFlow` zeigen ohne Strömung 0, auch wenn das Rechenwerk keine Strömung kann. Prüfe `flow` in `sim_status`: null oder `unsupported: true` heißt, es strömt nichts.
- **Thermometer außerhalb des Gebiets** liefern den Wert des nächsten Rands, keinen Fehler. Lage prüfen.

### Verlauf

`sensors_log` liefert `time` und je Sensor eine Reihe, beim heatFlux zusätzlich `Q1.conduction`, `Q1.advection`, `Q1.radiation`. Höchstens 4096 Zeilen: Danach fällt jede zweite weg, der ganze Zeitraum bleibt. Ein später gesetzter Sensor beginnt mit null. `sim_reset` und `scene_load` leeren den Verlauf. JSON ist SI, CSV hat die Anzeigeeinheiten.

### Energiebilanz

`balance_get` zählt seit dem letzten Zurücksetzen, seit einer Änderung der Rechnung oder seit `sim_solveSteady`. Ohne gerechnete Zeit seitdem fehlen die Summen, und die Prüfung `balance` steht auf `none`.

- Energien in J/m, Felder mit `Power` sind Mittelwerte über `window` in W/m, nicht der Augenblick.
- `supplied` und `removed` sind beide positiv: Summe der zuführenden und der abführenden Posten. `storedChange` > 0 heißt, die Szene wird wärmer.
- `energy.supplied` nennt die Posten `west`, `east`, `south`, `north`, `source` (Heizer), `fixed` (feste Körper), je nach Szene `radiation`, `depth`, `brush`, `particles`, `mechanical`. **Positiv = in das Gebiet hinein**, negativ = hinaus. Das Netto steht in `total`.
- **Falle bei Thermostat, Thermistor und Zeitprofil:** `source` zählt die volle `power`, die Kürzung steht als negativer Betrag in `radiation`. Die wirkliche Heizenergie ist die Summe beider Posten (ohne echte Strahlung und Sonne); `supplied`, `removed` und `suppliedPower` sind dann zu groß, das Netto stimmt.
- `imbalance` = `storedChange` − `total`, ideal 0. `relError` ist sein Betrag bezogen auf den Umsatz, `floor` die Messgrenze. Bei winzigem Umsatz sind beide groß und bedeutungslos.
- **Stationär:** `storedPower` klein gegen `suppliedPower`. Beide mitteln über das ganze Fenster; zwei Sensorstände nacheinander zeigen es schneller.

### Ampel

`accuracy.level` ist die schlechteste Einzelprüfung; fehlt die Bilanz (t = 0, direkt nach `sim_solveSteady`) und warnt sonst nichts, steht dort `none`, also nicht bewertet. Grenzen für ok / warn, darüber error (bei `resolution` darunter):

| Prüfung | interactive | accurate | Abhilfe |
|---|---|---|---|
| `balance` (relativer Fehler ohne Messgrenze) | < 10⁻⁴ / < 10⁻² | < 10⁻⁵ / < 10⁻³ | Modus accurate, feineres Gitter |
| `timeStep` (Schritt / stabiler Schritt) | ≤ 100 / ≤ 2500 | ≤ 10 / ≤ 100 | Modus accurate |
| `implicitStep` (Änderung je Schritt / Feldspanne) | ≤ 0,02 / ≤ 0,2 | ≤ 0,005 / ≤ 0,05 | langsamer rechnen |
| `resolution` (Zellen über den dünnsten Körper) | ≥ 10 / ≥ 2 | ≥ 20 / ≥ 5 | feineres Gitter |
| `solver` | nur bei Fehlschlag, immer error | ebenso | Szene und Gitter prüfen |

Grün heißt sauber gerechnet, nicht richtig modelliert. Bei Behältern zählt die Wanddicke für `resolution`.

### Kennzahlen der Strömung

`metrics_get` ist null, solange keine gekoppelte Strömung läuft. `regime` enthält `pr`, `ra`, `re`, `gr`, `layerCells` und das Urteil:

- `turbulent`: Ra > 10⁹ oder Re > 2000. Die Rechnung hat kein Turbulenzmodell; Werte nur als Tendenz nennen.
- `underresolved`: weniger als 3 Zellen in der Grenzschicht. Gitter verfeinern.
- `boussinesqWarning: true`: β·ΔT über 0,1, der Auftriebsansatz wird ungenau.

Bezugslänge ist die Ausdehnung des **Gebiets** in Schwerkraftrichtung, ΔT die Spanne des ganzen Felds. Bei einem kleinen Körper im großen Gebiet sind Ra und Re damit viel zu groß; rechne sie selbst mit der Körperlänge. `nu` je Wärmestromsensor nutzt dieselbe Bezugslänge.

## 4. Antwortgrößen

<!-- read when: vor dem ersten großen Lesezugriff (ganzes Projekt, Verlauf, Bericht, volle Ergebnisse) -->

Gemessen an Beispielszenen mit bis zu 9 Formen und Gittern bis 128 Zellen, in Zeichen (rund 3 bis 4 je Token):

| Werkzeug | rund | klein halten |
|---|---|---|
| `commands_list` | 150 000 | nie nötig, du hast die Schemas schon |
| `project_get` ohne Ergebnisse | 2 400–8 300 je Szene | nur zum Sichern des Projekts |
| `project_get` nach `case_run` | 77 000–200 000 je gerechneter Variante | meiden; `case_list` und `case_results` genügen |
| `case_results` mit `full: true` | 70 000–195 000 je Variante | `full` weglassen, sonst `ids` mit einer Variante |
| `case_results` | 2 500–4 300 je Variante | `ids` |
| `case_compare` | 4 000–9 000 | `groups` und `sensors` |
| `sensors_log` | 27 je Zahl; voll mit 4096 Zeilen und 2 Reihen 330 000 | siehe unten |
| `report_create` json, full | 25 000–40 000 | `template: "short"` (8 000–14 000) oder `sections` |
| `report_create` markdown | 6 000–9 500, short 1 000–1 300 | short; dazu die ZIP-Datei als Anhang |
| `material_list` | 14 500 | `query`, dann rund 200 je Treffer |
| `scene_get` | 1 400–5 800 | einmal lesen, Änderungen selbst merken |
| `balance_get`, `sim_status`; je Sensor in `sensors_read` | 550–1 250; 150–300 | – |

- **Verlauf:** Meist reicht `sim_runFor` in 3 bis 6 Etappen mit je einem `sensors_read`. Ein heatFlux belegt im Verlauf vier Reihen. CSV ist etwa halb so groß wie JSON.
- **Bild:** `view_image` kommt als Bild mit kurzem Text (Farbskala, Temperaturbereich), ein Pixel je Zelle, längste Seite höchstens 512. Für einen Überblick genügt `view_image { "maxSize": 256 }`; Zahlen liefern Sensoren, nicht Farben.
- **Eingebettete Bilder** trägt `scene_get` als Base64 mit, bis 8 Millionen Zeichen je Bild. Bei Szenen mit Bildvorlage vorher `image_list` lesen, das die Quelle kürzt.
- **Bericht für den Nutzer:** `download: true` legt die Datei in seinen Download-Ordner; pdf und html kommen als Anhang.

## 5. Fehlermeldungen

<!-- read when: sobald ein Werkzeug einen Fehler meldet oder die Verbindung abbricht -->

Ein Fehler kommt als `code: Meldung (Parameter pfad)`. Ein abgelehntes Kommando hat an der Szene nichts geändert.

- `invalid_params`: Parameter fehlt, falscher Typ oder Bereich. Aufruf nach der Meldung berichtigen.
- `unknown_command`: Das Werkzeug gibt es nicht. Name in der Werkzeugliste prüfen.
- `rejected`: Aufruf formal richtig, aber das Ziel fehlt oder die Szene würde ungültig.
- `unavailable`: geht im jetzigen Zustand oder in dieser Umgebung nicht. Zustand ändern oder anderen Weg nehmen.
- `internal`: unerwarteter Fehler. Nicht unverändert wiederholen; bleibt er, dem Nutzer melden.

Bei „Ungültiges Ergebnis – scene.shapes[2]…“ zählt der Index ab 0 in der Formliste; bei einer neuen Form ist es meist die letzte.

### Häufige Meldungen

| Meldung | Ursache und Abhilfe |
|---|---|
| `muss eine endliche Zahl sein`, `absolute Temperatur in K, ist 20 °C` | Text mit Einheit im JSON. SI-Zahl schicken, hier 293.15 |
| `Material „copper“ ist nicht definiert` | `material` erwartet einen Schlüssel der Szene. Form ohne Material anlegen, dann `material_assign` mit `library` |
| `library: „kupfer“ gibt es nicht` | IDs sind englisch (`copper`). Mit `material_list { "query": "kupfer" }` suchen |
| `Material „…“ wird noch verwendet` | erst der Form oder dem Hintergrund ein anderes geben |
| `Form „…“ gibt es nicht`, ebenso Sensor, Variante | ID statt Anzeigename verwenden; der Nutzer kann inzwischen gelöscht haben: `scene_get` oder `case_list` |
| `ID „…“ ist bereits vergeben`, `… ist doppelt vergeben` | IDs gelten über Formen und Sensoren hinweg; `id` weglassen |
| `flow.boundary.east: fehlt` | `scene_update` ersetzt `flow` ganz; alle vier Seiten schicken |
| `unbekanntes Feld`, `unbekannter Parameter (erlaubt: …)` | Tippfehler oder falsche Ebene; Pfad und erlaubte Namen stehen dabei |
| `Form „…“ ist gesperrt` | Der Nutzer hat sie gesperrt. Fragen, bevor du `force: true` setzt |
| `Stationäres Problem ist singulär` | keine feste Temperatur und kein Übergang; Rand dirichlet oder robin setzen |
| `„Stationär lösen“ ist gerade nicht möglich` | Strömung, Strahlung, Sonne oder Thermostat aktiv, auf der GPU auch Thermistor oder Leistungsprofil: `sim_runFor` nehmen. Sonst übernimmt die App noch eine Änderung: einmal wiederholen |
| `Spulen nur angehalten` | erst `sim_pause` |
| `Es läuft bereits eine Rechnung der Varianten` | abwarten oder `case_cancel` |
| `kein Feld vorhanden (Laufzeit startet noch?)` | kurz warten, erneut |
| `Cannot read properties of undefined` bei `scene_apply` | unbekannter Kommandotyp in `type` |

**Fehler ohne Meldung:** Im CPU-Modus (`backend` „cpu“ in `sim_status`) lehnt `sim_solveSteady` Strömung nicht ab, sondern löst still die reine Leitung: Strömung gibt es dort gar nicht.

### Verbindung

Diese Meldungen kommen vom Server selbst und tragen keinen Code:

- **„Heat2D ist nicht verbunden…“**: keine App gekoppelt oder der Tab wurde während des Aufrufs geschlossen. `heat2d_open`, der Nutzer bestätigt mit „Erlauben“; bleibt es dabei, `howToConnect` weitergeben und `heat2d_wait`. Danach `scene_get`, der Stand kann ein anderer sein.
- **„Heat2D antwortet nicht (600 s)“**: Der Aufruf brauchte länger als 10 Minuten. Der Server wartet nicht mehr, **die App rechnet weiter**. Nicht erneut starten, sondern `sim_status` lesen: `simTime` wächst, bis `running` false ist. `heat2d_wait` erkennt das nicht. Künftig in kürzeren Etappen oder mit gröberem Gitter rechnen.
- **Kopplungslink abgelaufen:** Er gilt 10 Minuten. `heat2d_open` oder `heat2d_status` gibt einen neuen.
- `opened: false` mit `openError`: Der Browser ließ sich nicht öffnen; gib dem Nutzer den `link`.
