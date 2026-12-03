# Kommando-API

> Wann lesen: bevor du Kommandos, Skripte oder die MCP-Anbindung (Task_19) nutzt oder änderst. **Generiert** aus `src/api/catalog.ts` – nicht von Hand bearbeiten; aktualisieren mit `HEAT2D_WRITE_DOCS=1 npx vitest run tests/unit/api/api-doc.test.ts`.

Alle Editor- und Simulationsaktionen sind Kommandos mit benannten Parametern. Die Oberfläche, die Skriptkonsole und (ab Task_19) der MCP-Server nutzen denselben Katalog (`HeatApi` in `src/api/api.ts`).

- **Ergebnis:** `{ ok: true, value }` oder `{ ok: false, error: { code, message, path? } }`; Codes: `invalid_params` (Parameter, mit Pfad), `unknown_command`, `rejected` (z. B. Form fehlt, Szene danach ungültig – das Dokument bleibt unverändert), `unavailable` (im aktuellen Zustand nicht möglich), `internal`.
- **Einheiten:** intern SI. Parameter mit Größe nehmen eine Zahl in SI oder einen Text mit Einheit an (`"20 °C"`, `"5 mm"`, `"0,04 W/(m·K)"`, `"2 h"`); Dezimalkomma wird erkannt. JSON-Parameter (Szene, Rolle, Material, Änderungen) sind SI wie im Szenenformat (`docs/scene-format.md`).
- **Historie:** Kommandos mit „Bearbeitung: ja“ sind je ein Schritt von Undo/Redo; Simulationssteuerung und Abfragen nicht.

## Skriptkonsole

Skripte sind JavaScript (Rumpf einer `async`-Funktion, `await` erlaubt, `return` liefert das Ergebnis) und laufen in einem Web Worker ohne DOM- und Netzwerkzugriff. Sichtbar sind nur `heat` und `console`:

- `await heat.<gruppe>.<name>(params)` bzw. `await heat.call("gruppe.name", params)` – Fehler werden als `HeatError` (Felder `code`, `path`) geworfen.
- `heat.at(t, fn)` – einmalig bei simulierter Zeit `t` (s oder Text, z. B. `"1 h"`); `heat.every(periode, fn, { start })` – periodisch, erstmals bei `start` (Standard: jetzt + Periode); `heat.cancel(id)`.
- Aufgaben feuern **exakt** zur geplanten simulierten Zeit, unabhängig von der Bildrate: die Laufzeit hält dort an (letzter Schritt verkürzt), und solange eine Aufgabe läuft (auch asynchron), steht die Simulation (höchstens 10 s Wandzeit). „Stopp“ beendet die Sandbox und meldet alle Aufgaben ab.
- Grenzen: dynamisches `import()` ist gesperrt; Skripte teilen keine Variablen zwischen zwei Ausführungen.

```js
// alle 60 s simulierte Zeit den Sensor T1 ausgeben, nach 1 h die Heizung abschalten
heat.every(60, async (t) => {
  const [s] = await heat.sensors.read();
  console.log(t, s.value - 273.15);
});
heat.at("1 h", () => heat.shape.update({ id: "rect-1", role: { kind: "none" } }));
await heat.sim.play();
```

## Szene

### `scene.get`

Liefert das aktuelle Szenendokument (JSON-Format v1, SI-Einheiten, siehe docs/scene-format.md).

- Bearbeitung: nein
- Rückgabe: Szenendokument

```js
await heat.call("scene.get", {});
```

### `scene.load`

Lädt eine Szene (prüft und migriert sie wie eine Datei), leert die Historie und setzt Feld und Zeit auf t = 0. Im CPU-Modus wird ein feines Gitter auf 128 Zellen heruntergerechnet.

- Bearbeitung: nein
- Rückgabe: { name, grid } der geladenen Szene

| Parameter | Typ | Pflicht | Beschreibung |
|---|---|---|---|
| `scene` | JSON | ja | Szenendatei ({ format, version, scene }) oder Szenendokument (JSON-Format v1) |

```js
await heat.call("scene.load", {"scene":{"name":"Leer","domain":{"width":0.1,"height":0.1},"grid":{"nx":32,"ny":32},"initialTemperature":293.15,"background":{"material":"air"},"boundary":{"west":{"type":"adiabatic"},"east":{"type":"adiabatic"},"south":{"type":"adiabatic"},"north":{"type":"adiabatic"}},"materials":{"air":{"name":"Luft","k":0.026,"rho":1.2,"cp":1005,"phase":"fluid"}},"shapes":[]}});
```

### `scene.update`

Ändert Eigenschaften der Szene: name, domain, grid, initialTemperature, depth, background, boundary (je Seite), flow, radiation, sun (null schaltet aus). Werte in SI wie im Szenenformat.

- Bearbeitung: ja
- Rückgabe: true

| Parameter | Typ | Pflicht | Beschreibung |
|---|---|---|---|
| `changes` | JSON | ja | Änderungen (Felder wie im Szenenformat) |

```js
await heat.call("scene.update", {"changes":{"grid":{"nx":128,"ny":64}}});
```

### `scene.setBoundary`

Setzt die Randbedingung einer Seite: adiabatic, dirichlet (T), neumann (qIn, positiv = Heizen) oder robin (h, Tinf).

- Bearbeitung: ja
- Rückgabe: true

| Parameter | Typ | Pflicht | Beschreibung |
|---|---|---|---|
| `side` | `west` \\| `east` \\| `south` \\| `north` | ja | Seite |
| `type` | `adiabatic` \\| `dirichlet` \\| `neumann` \\| `robin` | ja | Randtyp |
| `T` | Zahl \| Text mit Einheit | nein | Wandtemperatur (dirichlet) [K oder Text mit Einheit] |
| `qIn` | Zahl \| Text mit Einheit | nein | eintretender Wärmestrom (neumann) [W/m² oder Text mit Einheit] |
| `h` | Zahl \| Text mit Einheit | nein | Wärmeübergangskoeffizient (robin) [W/(m²·K) oder Text mit Einheit] |
| `Tinf` | Zahl \| Text mit Einheit | nein | Umgebungstemperatur (robin) [K oder Text mit Einheit] |

```js
await heat.call("scene.setBoundary", {"side":"west","type":"dirichlet","T":"80 °C"});
```

### `scene.apply`

Führt ein Kommando des Dokumentmodells unverändert aus (addShape, updateShape, transformShape, setMaterial, addSensor, updateScene, batch …; siehe src/core/scene/commands.ts). Ein Schritt der Historie.

- Bearbeitung: ja
- Rückgabe: true

| Parameter | Typ | Pflicht | Beschreibung |
|---|---|---|---|
| `command` | JSON | ja | Kommando-Objekt mit Feld type |

```js
await heat.call("scene.apply", {"command":{"type":"updateShape","id":"rect-1","changes":{"name":"Block A"}}});
```

## Formen

### `shape.add`

Fügt eine Form hinzu (oben in der Zeichenreihenfolge): Rechteck oder Ellipse mit Mittelpunkt x, y und Breite × Höhe, oder Polygon aus Weltpunkten (Lage in der Mitte der Hülle). Ohne Material gilt das der zuletzt gezeichneten Form.

- Bearbeitung: ja
- Rückgabe: { id }

| Parameter | Typ | Pflicht | Beschreibung |
|---|---|---|---|
| `kind` | `rect` \\| `ellipse` \\| `polygon` | ja | Formtyp |
| `x` | Zahl \| Text mit Einheit | nein | Mittelpunkt x (Rechteck, Ellipse; Standard Gebietsmitte) [m oder Text mit Einheit] |
| `y` | Zahl \| Text mit Einheit | nein | Mittelpunkt y [m oder Text mit Einheit] |
| `width` | Zahl \| Text mit Einheit | nein | Breite (Rechteck, Ellipse) [m oder Text mit Einheit] |
| `height` | Zahl \| Text mit Einheit | nein | Höhe (Rechteck, Ellipse) [m oder Text mit Einheit] |
| `points` | Liste von Liste von Zahl \| Text mit Einheit | nein | Eckpunkte des Polygons in Weltkoordinaten (≥ 3, ohne Selbstüberschneidung) |
| `rotation` | Zahl \| Text mit Einheit | nein | Drehung gegen den Uhrzeigersinn [rad oder Text mit Einheit] |
| `material` | Text | nein | Schlüssel eines Szenenmaterials |
| `name` | Text | nein | Anzeigename (Standard: die ID) |
| `role` | JSON | nein | Rolle: { kind: none } \| { kind: heater, power (W/m), thermostat? } \| { kind: fixed, temperature (K) } \| { kind: fan, speed (m/s) } |
| `initialTemperature` | Zahl \| Text mit Einheit | nein | eigene Anfangstemperatur [K oder Text mit Einheit] |
| `id` | Text | nein | eigene ID (Standard: Typ-N) |

```js
await heat.call("shape.add", {"kind":"rect","x":"120 mm","y":"50 mm","width":"30 mm","height":"10 mm","material":"copper"});
```

### `shape.update`

Ändert Name, Material, Rolle oder Anfangstemperatur einer Form (nicht genannte Felder bleiben).

- Bearbeitung: ja
- Rückgabe: true

| Parameter | Typ | Pflicht | Beschreibung |
|---|---|---|---|
| `id` | Text | ja | ID der Form |
| `name` | Text | nein | Anzeigename |
| `material` | Text | nein | Schlüssel eines Szenenmaterials |
| `role` | JSON | nein | Rolle (siehe shape.add) |
| `initialTemperature` | Zahl \| Text mit Einheit | nein | eigene Anfangstemperatur [K oder Text mit Einheit] |
| `clearInitialTemperature` | true/false | nein | true: eigene Anfangstemperatur entfernen (es gilt die der Szene) |

```js
await heat.call("shape.update", {"id":"rect-1","role":{"kind":"heater","power":50}});
```

### `shape.move`

Verschiebt bzw. dreht eine Form: neue Lage des Mittelpunkts und/oder Drehung.

- Bearbeitung: ja
- Rückgabe: true

| Parameter | Typ | Pflicht | Beschreibung |
|---|---|---|---|
| `id` | Text | ja | ID der Form |
| `x` | Zahl \| Text mit Einheit | nein | Mittelpunkt x [m oder Text mit Einheit] |
| `y` | Zahl \| Text mit Einheit | nein | Mittelpunkt y [m oder Text mit Einheit] |
| `rotation` | Zahl \| Text mit Einheit | nein | Drehung [rad oder Text mit Einheit] |

```js
await heat.call("shape.move", {"id":"rect-1","x":"60 mm","rotation":"30°"});
```

### `shape.delete`

Löscht eine Form.

- Bearbeitung: ja
- Rückgabe: true

| Parameter | Typ | Pflicht | Beschreibung |
|---|---|---|---|
| `id` | Text | ja | ID der Form |

```js
await heat.call("shape.delete", {"id":"rect-1"});
```

### `shape.reorder`

Ändert die Zeichenreihenfolge (spätere Formen liegen oben und überdecken frühere).

- Bearbeitung: ja
- Rückgabe: true

| Parameter | Typ | Pflicht | Beschreibung |
|---|---|---|---|
| `id` | Text | ja | ID der Form |
| `index` | Ganzzahl | ja | neue Position in der Liste (0 = unten) |

```js
await heat.call("shape.reorder", {"id":"rect-1","index":0});
```

## Materialien

### `material.list`

Durchsucht die Materialbibliothek (Name DE/EN, ID); Stoffwerte in SI mit Quelle in docs/materials.md.

- Bearbeitung: nein
- Rückgabe: Liste { id, name, phase, k, rho, cp, emissivity }

| Parameter | Typ | Pflicht | Beschreibung |
|---|---|---|---|
| `query` | Text | nein | Suchtext (leer = alle) |

```js
await heat.call("material.list", {"query":"kupfer"});
```

### `material.assign`

Weist einer Form oder dem Hintergrund ein Material zu: aus der Bibliothek (wird bei Bedarf in die Szene übernommen) oder ein vorhandenes Szenenmaterial.

- Bearbeitung: ja
- Rückgabe: { key } des zugewiesenen Szenenmaterials

| Parameter | Typ | Pflicht | Beschreibung |
|---|---|---|---|
| `target` | Text | ja | ID der Form oder „background“ |
| `library` | Text | nein | ID eines Bibliotheksmaterials (material.list) |
| `key` | Text | nein | Schlüssel eines Szenenmaterials |

```js
await heat.call("material.assign", {"target":"rect-1","library":"aluminium"});
```

### `material.set`

Legt ein Szenenmaterial an oder ersetzt es (k, rho, cp, phase; optional mu, beta, emissivity, solarAbsorptance, solarTransmittance – SI). material = null löscht ein unbenutztes Material.

- Bearbeitung: ja
- Rückgabe: true

| Parameter | Typ | Pflicht | Beschreibung |
|---|---|---|---|
| `key` | Text | ja | Schlüssel in der Szene |
| `material` | JSON | ja | Material-Objekt oder null |

```js
await heat.call("material.set", {"key":"eigen-1","material":{"name":"Dämmung","k":0.035,"rho":30,"cp":1400,"phase":"solid"}});
```

## Sensoren

### `sensor.add`

Setzt einen Sensor: thermometer (Punkt), heatFlux (Linie der Länge length, Normale unter angle), areaMean (Rechteck width × height) oder anemometer (Punkt).

- Bearbeitung: ja
- Rückgabe: { id }

| Parameter | Typ | Pflicht | Beschreibung |
|---|---|---|---|
| `kind` | `thermometer` \\| `heatFlux` \\| `areaMean` \\| `anemometer` | ja | Typ |
| `x` | Zahl \| Text mit Einheit | ja | Mittelpunkt x [m oder Text mit Einheit] |
| `y` | Zahl \| Text mit Einheit | ja | Mittelpunkt y [m oder Text mit Einheit] |
| `length` | Zahl \| Text mit Einheit | nein | Länge der Linie (heatFlux; Standard ⅕ der kürzeren Gebietsseite) [m oder Text mit Einheit] |
| `angle` | Zahl \| Text mit Einheit | nein | Richtung der Normalen (heatFlux; 0 = Fluss nach +x) [rad oder Text mit Einheit] |
| `width` | Zahl \| Text mit Einheit | nein | Breite (areaMean) [m oder Text mit Einheit] |
| `height` | Zahl \| Text mit Einheit | nein | Höhe (areaMean) [m oder Text mit Einheit] |
| `name` | Text | nein | Anzeigename (Standard: die ID) |
| `id` | Text | nein | eigene ID (Standard: T1, Q1, A1, U1 …) |

```js
await heat.call("sensor.add", {"kind":"thermometer","x":"150 mm","y":"50 mm","name":"Rechts"});
```

### `sensor.update`

Ändert Name oder Lage eines Sensors (nur die zum Typ passenden Felder).

- Bearbeitung: ja
- Rückgabe: true

| Parameter | Typ | Pflicht | Beschreibung |
|---|---|---|---|
| `id` | Text | ja | ID des Sensors |
| `name` | Text | nein | Anzeigename |
| `x` | Zahl \| Text mit Einheit | nein | Mittelpunkt x [m oder Text mit Einheit] |
| `y` | Zahl \| Text mit Einheit | nein | Mittelpunkt y [m oder Text mit Einheit] |
| `length` | Zahl \| Text mit Einheit | nein | Länge (heatFlux) [m oder Text mit Einheit] |
| `angle` | Zahl \| Text mit Einheit | nein | Normale (heatFlux) [rad oder Text mit Einheit] |
| `width` | Zahl \| Text mit Einheit | nein | Breite (areaMean) [m oder Text mit Einheit] |
| `height` | Zahl \| Text mit Einheit | nein | Höhe (areaMean) [m oder Text mit Einheit] |

```js
await heat.call("sensor.update", {"id":"T1","x":"80 mm"});
```

### `sensor.delete`

Löscht einen Sensor.

- Bearbeitung: ja
- Rückgabe: true

| Parameter | Typ | Pflicht | Beschreibung |
|---|---|---|---|
| `id` | Text | ja | ID des Sensors |

```js
await heat.call("sensor.delete", {"id":"T1"});
```

## Bearbeiten

### `edit.undo`

Macht die letzte Bearbeitung rückgängig (wie Strg+Z).

- Bearbeitung: nein
- Rückgabe: false, wenn es nichts rückgängig zu machen gab

```js
await heat.call("edit.undo", {});
```

### `edit.redo`

Stellt die zuletzt rückgängig gemachte Bearbeitung wieder her (wie Strg+Y).

- Bearbeitung: nein
- Rückgabe: false, wenn es nichts wiederherzustellen gab

```js
await heat.call("edit.redo", {});
```

## Simulation

### `sim.play`

Startet die Simulation.

- Bearbeitung: nein
- Rückgabe: true

```js
await heat.call("sim.play", {});
```

### `sim.pause`

Hält die Simulation an.

- Bearbeitung: nein
- Rückgabe: true

```js
await heat.call("sim.pause", {});
```

### `sim.step`

Rechnet ein Bild weiter (wie der Knopf „Einzelschritt“; nur angehalten wirksam).

- Bearbeitung: nein
- Rückgabe: true

```js
await heat.call("sim.step", {});
```

### `sim.reset`

Setzt Feld und Zeit auf t = 0 (Anfangstemperaturen der Szene). Geplante Aufgaben setzen neu auf.

- Bearbeitung: nein
- Rückgabe: true

```js
await heat.call("sim.reset", {});
```

### `sim.setMode`

Genauigkeitsmodus: interactive (große Schritte, schnell) oder accurate (kleine Schritte, Benchmarks).

- Bearbeitung: nein
- Rückgabe: true

| Parameter | Typ | Pflicht | Beschreibung |
|---|---|---|---|
| `mode` | `interactive` \\| `accurate` | ja | Modus |

```js
await heat.call("sim.setMode", {"mode":"accurate"});
```

### `sim.setSpeed`

Zeitraffer: Ziel-Echtzeitfaktor 1, 10, 100, 1000 oder max.

- Bearbeitung: nein
- Rückgabe: true

| Parameter | Typ | Pflicht | Beschreibung |
|---|---|---|---|
| `speed` | `1` \\| `10` \\| `100` \\| `1000` \\| `max` | ja | Faktor |

```js
await heat.call("sim.setSpeed", {"speed":"100"});
```

### `sim.setTimeMode`

Zeit-Betriebsart: transient (gemeinsame Uhr, Strömung gekoppelt) oder conduction (Leitungs-Zeitraffer, Strömung angehalten).

- Bearbeitung: nein
- Rückgabe: true

| Parameter | Typ | Pflicht | Beschreibung |
|---|---|---|---|
| `mode` | `transient` \\| `conduction` | ja | Betriebsart |

```js
await heat.call("sim.setTimeMode", {"mode":"conduction"});
```

### `sim.solveSteady`

Löst den stationären Zustand direkt (Mehrgitter-CG). Nicht mit Strömung, Strahlung, Sonne oder Thermostat; Fehler bei Szenen ohne feste Temperatur.

- Bearbeitung: nein
- Rückgabe: { converged, iterations, eta, ms }

```js
await heat.call("sim.solveSteady", {});
```

### `sim.runFor`

Startet die Simulation und hält sie nach der angegebenen simulierten Dauer genau an (letzter Schritt verkürzt). Antwortet, wenn die Zeit erreicht ist.

- Bearbeitung: nein
- Rückgabe: { time } beim Anhalten

| Parameter | Typ | Pflicht | Beschreibung |
|---|---|---|---|
| `duration` | Zahl \| Text mit Einheit | ja | simulierte Dauer [s oder Text mit Einheit] |

```js
await heat.call("sim.runFor", {"duration":0});
```

## Abfragen

### `sim.status`

Laufzeitzustand: Rechenwerk (gpu/cpu, Gittergrenze), läuft, simulierte Zeit, Schritte, Modus, Zeitraffer, Gitter, Schrittweite, Feldspanne, Strömung, Strahlung, Sonne, Thermostate.

- Bearbeitung: nein
- Rückgabe: Statusobjekt (SI)

```js
await heat.call("sim.status", {});
```

### `sensors.read`

Letzte Messwerte aller Sensoren (K, W/m bzw. m/s) mit der simulierten Zeit der Auswertung.

- Bearbeitung: nein
- Rückgabe: Liste { id, name, kind, value, unit, time }

```js
await heat.call("sensors.read", {});
```

### `sensors.log`

Verlauf der Sensorwerte: json (SI) oder csv (Anzeigeeinheiten, wie der CSV-Export).

- Bearbeitung: nein
- Rückgabe: json: { time: [...], series: { id: [...] } }; csv: Text

| Parameter | Typ | Pflicht | Beschreibung |
|---|---|---|---|
| `format` | `json` \\| `csv` | nein | Format (Standard json) |

```js
await heat.call("sensors.log", {"format":"json"});
```

### `balance.get`

Energiebilanz seit dem letzten Reset bzw. der letzten Szenenänderung (J je Meter Tiefe) und Genauigkeitsampel.

- Bearbeitung: nein
- Rückgabe: { stored, supplied, imbalance, relError, …, accuracy: { level, checks } }

```js
await heat.call("balance.get", {});
```

### `metrics.get`

Kennzahlen der gekoppelten Strömung (Pr, Ra, Re, Gr, Regime, Grenzschicht in Zellen, Boussinesq-Warnung; Nu je Wärmestrom-Sensor). null ohne gekoppelte Strömung.

- Bearbeitung: nein
- Rückgabe: { regime, nu } oder null

```js
await heat.call("metrics.get", {});
```

### `view.image`

Bild (PNG) des aktuellen Temperaturfelds mit der eingestellten Farbskala; ein Pixel je Zelle, bei großen Gittern verkleinert. Dazu Farbskala und Temperaturbereich (K).

- Bearbeitung: nein
- Rückgabe: { mimeType, data (Base64), width, height, colormap, range }

| Parameter | Typ | Pflicht | Beschreibung |
|---|---|---|---|
| `maxSize` | Ganzzahl | nein | längste Bildseite in px (Standard 512) |

```js
await heat.call("view.image", {"maxSize":256});
```

### `commands.list`

Katalog aller Kommandos mit Beschreibung und Parameterschema (JSON-Schema).

- Bearbeitung: nein
- Rückgabe: Liste { name, group, summary, params, returns, edit }

```js
await heat.call("commands.list", {});
```
