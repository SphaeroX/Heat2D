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

Ändert Eigenschaften der Szene: name, domain, grid, initialTemperature, depth, background, boundary (je Seite), flow (mit flow.tracer.diffusivity für die Markierung, flow.humidity {ambient 0…1, pressure Pa, diffusivity m²/s, buoyancy} für die Luftfeuchte und flow.boundary.<Seite>.temperature (K)/humidity (0…1) für den Zustand einströmender Luft an inlet/outlet), radiation, sun, gravity (null schaltet aus bzw. setzt gravity auf den Standard zurück). Werte in SI wie im Szenenformat.

- Bearbeitung: ja
- Rückgabe: true

| Parameter | Typ | Pflicht | Beschreibung |
|---|---|---|---|
| `changes` | JSON | ja | Änderungen (Felder wie im Szenenformat) |

```js
await heat.call("scene.update", {"changes":{"grid":{"nx":128,"ny":64}}});
```

### `scene.setGravity`

Setzt die Schwerkraft für den Auftrieb (Task_32): gleichförmig mit Winkel (0 = nach −y, gegen den Uhrzeigersinn) oder radial zum Zentrum (x, y) mit konstantem Betrag. Betrag aus magnitude, sonst aus preset (earth 9,80665, moon 1,62, mars 3,71, zero 0 m/s²), sonst bleibt der bisherige. Gibt die neue Schwerkraft zurück.

- Bearbeitung: ja
- Rückgabe: Gravity

| Parameter | Typ | Pflicht | Beschreibung |
|---|---|---|---|
| `kind` | `uniform` \\| `radial` | nein | Art (Standard uniform) |
| `preset` | `earth` \\| `moon` \\| `mars` \\| `zero` | nein | Voreinstellung des Betrags |
| `magnitude` | Zahl | nein | Betrag \|g\| in m/s² (0 = aus) |
| `angle` | Zahl \| Text mit Einheit | nein | Richtung (uniform), Standard 0 [rad oder Text mit Einheit] |
| `x` | Zahl \| Text mit Einheit | nein | Zentrum x (radial, nötig) [m oder Text mit Einheit] |
| `y` | Zahl \| Text mit Einheit | nein | Zentrum y (radial, nötig) [m oder Text mit Einheit] |

```js
await heat.call("scene.setGravity", {"preset":"moon","angle":"30 deg"});
```

### `scene.setBoundary`

Setzt die Randbedingung einer Seite: adiabatic, dirichlet (T, optional profile), neumann (qIn, positiv = Heizen) oder robin (h, Tinf).

- Bearbeitung: ja
- Rückgabe: true

| Parameter | Typ | Pflicht | Beschreibung |
|---|---|---|---|
| `side` | `west` \\| `east` \\| `south` \\| `north` | ja | Seite |
| `type` | `adiabatic` \\| `dirichlet` \\| `neumann` \\| `robin` | ja | Randtyp |
| `T` | Zahl \| Text mit Einheit | nein | Wandtemperatur (dirichlet) [K oder Text mit Einheit] |
| `profile` | JSON | nein | Randprofil (dirichlet, Task_36): Liste [s, T] in SI (s in m entlang der Seite – West/Ost ab unten, Süd/Nord ab links –, T in K), s streng steigend; linear dazwischen, ersetzt T |
| `qIn` | Zahl \| Text mit Einheit | nein | eintretender Wärmestrom (neumann) [W/m² oder Text mit Einheit] |
| `h` | Zahl \| Text mit Einheit | nein | Wärmeübergangskoeffizient (robin) [W/(m²·K) oder Text mit Einheit] |
| `Tinf` | Zahl \| Text mit Einheit | nein | Umgebungstemperatur (robin) [K oder Text mit Einheit] |

```js
await heat.call("scene.setBoundary", {"side":"west","type":"dirichlet","T":"80 °C"});
```

### `scene.setDepthLoss`

Wärmeverlust in die Tiefe (Task_36): Vorder- und Rückseite des Schnitts geben mit h je Seite an Tinf ab (Quelle −2h(T − Tinf)/Tiefe in jeder freien Zelle). h = 0 schaltet aus; fehlt Tinf, bleibt der bisherige Wert bzw. die Umgebungstemperatur. Gilt für Bi = h·Tiefe/(2k) ≪ 1. Gibt die Einstellung oder null zurück.

- Bearbeitung: ja
- Rückgabe: DepthLoss | null

| Parameter | Typ | Pflicht | Beschreibung |
|---|---|---|---|
| `h` | Zahl \| Text mit Einheit | ja | Wärmeübergang je Seite [W/(m²·K) oder Text mit Einheit] |
| `Tinf` | Zahl \| Text mit Einheit | nein | Umgebungstemperatur [K oder Text mit Einheit] |

```js
await heat.call("scene.setDepthLoss", {"h":10,"Tinf":"20 °C"});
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

### `shade.add`

Setzt einen Verschatter (Task_41), der nur das direkte Sonnenlicht abschwächt (nicht Leitung, Strömung, Flächenstrahlung): kind cloud (Ellipse, Vorlage τ = 0,3, zieht mit 1 % der Gebietsbreite je s nach +x), tree (Ellipse als Krone, τ = 0,4, ruhend) oder custom (Rechteck, undurchsichtig). Bewegung vx, vy mit Wiedereintritt am Gebietsrand; darf außerhalb des Gebiets liegen.

- Bearbeitung: ja
- Rückgabe: { id }

| Parameter | Typ | Pflicht | Beschreibung |
|---|---|---|---|
| `kind` | `cloud` \\| `tree` \\| `custom` | ja | Art |
| `x` | Zahl \| Text mit Einheit | nein | Mitte x (Standard der Vorlage) [m oder Text mit Einheit] |
| `y` | Zahl \| Text mit Einheit | nein | Mitte y (Standard der Vorlage) [m oder Text mit Einheit] |
| `width` | Zahl \| Text mit Einheit | nein | Breite [m oder Text mit Einheit] |
| `height` | Zahl \| Text mit Einheit | nein | Höhe [m oder Text mit Einheit] |
| `transmittance` | Zahl | nein | Durchlässigkeit τ für Sonnenlicht |
| `vx` | Zahl \| Text mit Einheit | nein | Geschwindigkeit in x [m/s oder Text mit Einheit] |
| `vy` | Zahl \| Text mit Einheit | nein | Geschwindigkeit in y [m/s oder Text mit Einheit] |
| `name` | Text | nein | Anzeigename (Standard: die ID) |
| `id` | Text | nein | eigene ID (Standard: V1, V2, …) |

```js
await heat.call("shade.add", {"kind":"cloud","y":"90 mm","vx":"0.5 m/s"});
```

### `shade.update`

Ändert einen Verschatter (Task_41); velocity = null hält ihn an.

- Bearbeitung: ja
- Rückgabe: true

| Parameter | Typ | Pflicht | Beschreibung |
|---|---|---|---|
| `id` | Text | ja | ID des Verschatters |
| `name` | Text | nein | Anzeigename |
| `kind` | `cloud` \\| `tree` \\| `custom` | nein | Art |
| `x` | Zahl \| Text mit Einheit | nein | Mitte x [m oder Text mit Einheit] |
| `y` | Zahl \| Text mit Einheit | nein | Mitte y [m oder Text mit Einheit] |
| `width` | Zahl \| Text mit Einheit | nein | Breite [m oder Text mit Einheit] |
| `height` | Zahl \| Text mit Einheit | nein | Höhe [m oder Text mit Einheit] |
| `transmittance` | Zahl | nein | Durchlässigkeit τ |
| `vx` | Zahl \| Text mit Einheit | nein | Geschwindigkeit in x [m/s oder Text mit Einheit] |
| `vy` | Zahl \| Text mit Einheit | nein | Geschwindigkeit in y [m/s oder Text mit Einheit] |
| `velocity` | JSON | nein | null: ruhend |

```js
await heat.call("shade.update", {"id":"V1","transmittance":0.5});
```

### `shade.remove`

Löscht einen Verschatter (Task_41).

- Bearbeitung: ja
- Rückgabe: true

| Parameter | Typ | Pflicht | Beschreibung |
|---|---|---|---|
| `id` | Text | ja | ID des Verschatters |

```js
await heat.call("shade.remove", {"id":"V1"});
```

### `scene.transformAll`

Alles verschieben/skalieren (Task_42) in einem Schritt: p' = origin + scale·(p − origin) + (dx, dy) für Formen (Lage, Größe, Wanddicke, Heliostat-Ziel), Sensoren, Feldobjekte, Partikel (Lage; Durchmesser bleibt), Partikelquellen, Verschatter und die Mitte radialer Schwerkraft. Gebiet, Gitter, Stoffwerte, Leistungen und Drehwinkel bleiben.

- Bearbeitung: ja
- Rückgabe: true

| Parameter | Typ | Pflicht | Beschreibung |
|---|---|---|---|
| `scale` | Zahl | nein | Maßstab (> 0, Standard 1) |
| `dx` | Zahl \| Text mit Einheit | nein | Verschiebung in x [m oder Text mit Einheit] |
| `dy` | Zahl \| Text mit Einheit | nein | Verschiebung in y [m oder Text mit Einheit] |
| `origin` | JSON | nein | Bezugspunkt { x, y } der Skalierung (Standard: Gebietsmitte) |

```js
await heat.call("scene.transformAll", {"scale":0.5,"dx":"10 mm"});
```

## Projekt und Varianten

### `case.list`

Listet die Varianten (Fälle) des Projekts in Leistenreihenfolge mit ID, Name, Notiz, Ursprungsvariante (basedOn) und Herkunft; dazu die aktive Variante. Alle übrigen Kommandos wirken auf die aktive Variante.

- Bearbeitung: nein
- Rückgabe: { active, cases: [{ id, name, note, basedOn, origin, active }] } (basedOn/origin null, wenn nicht gesetzt)

```js
await heat.call("case.list", {});
```

### `case.add`

Legt eine Variante an: Kopie einer Variante (from, Standard: die aktive; behält die IDs von Formen, Sensoren und Objekten, basedOn = from) oder mit empty eine leere Szene mit deren Einstellungen (Gebiet, Gitter, Ränder, Materialien). Neue Varianten stehen am Ende der Leiste; mit select (Standard) wird sie aktiv und die Simulation beginnt für sie bei t = 0.

- Bearbeitung: nein
- Rückgabe: { id, name } der neuen Variante

| Parameter | Typ | Pflicht | Beschreibung |
|---|---|---|---|
| `from` | Text | nein | ID der Vorlage (Standard: aktive Variante) |
| `empty` | true/false | nein | leer statt Kopie (ohne basedOn) |
| `name` | Text | nein | Name (Standard: nächster freier Buchstabe A, B, C …) |
| `note` | Text | nein | Notiz (Freitext) |
| `select` | true/false | nein | neue Variante aktiv setzen (Standard true) |

```js
await heat.call("case.add", {"from":"C1","name":"dicker","note":"Wand 2 cm"});
```

### `case.select`

Wechselt die aktive Variante. Ihre Szene geht in die Laufzeit, Feld, Zeit, Sensorverlauf und Verlauf beginnen bei t = 0 (Undo-Historien bleiben je Variante erhalten). Keine Wirkung, wenn sie schon aktiv ist.

- Bearbeitung: nein
- Rückgabe: { id, name } der aktiven Variante

| Parameter | Typ | Pflicht | Beschreibung |
|---|---|---|---|
| `id` | Text | ja | ID der Variante |

```js
await heat.call("case.select", {"id":"C2"});
```

### `case.rename`

Benennt eine Variante um (Name nicht leer).

- Bearbeitung: nein
- Rückgabe: true

| Parameter | Typ | Pflicht | Beschreibung |
|---|---|---|---|
| `id` | Text | ja | ID der Variante |
| `name` | Text | ja | neuer Name |

```js
await heat.call("case.rename", {"id":"C2","name":"dicker"});
```

### `case.setNote`

Setzt die Notiz (Freitext) einer Variante; leerer Text entfernt sie.

- Bearbeitung: nein
- Rückgabe: true

| Parameter | Typ | Pflicht | Beschreibung |
|---|---|---|---|
| `id` | Text | ja | ID der Variante |
| `note` | Text | ja | Notiz |

```js
await heat.call("case.setNote", {"id":"C2","note":"Wand 2 cm statt 1 cm"});
```

### `case.move`

Verschiebt eine Variante in der Leiste an die Position index (0 = vorn, wird begrenzt).

- Bearbeitung: nein
- Rückgabe: Liste der IDs in neuer Reihenfolge

| Parameter | Typ | Pflicht | Beschreibung |
|---|---|---|---|
| `id` | Text | ja | ID der Variante |
| `index` | Ganzzahl | ja | Zielposition (0 = vorn) |

```js
await heat.call("case.move", {"id":"C2","index":0});
```

### `case.delete`

Löscht eine Variante (die letzte bleibt). Varianten, die auf ihr beruhen, erhalten ihre Ursprungsvariante als basedOn (bzw. keines). War sie aktiv, wird die rechte Nachbarin aktiv (sonst die linke) und beginnt bei t = 0.

- Bearbeitung: nein
- Rückgabe: { active } nach dem Löschen

| Parameter | Typ | Pflicht | Beschreibung |
|---|---|---|---|
| `id` | Text | ja | ID der Variante |

```js
await heat.call("case.delete", {"id":"C2"});
```

### `case.diff`

Unterschied zweier Varianten über die stabilen IDs (Task_51): je Form neu/entfernt/geändert mit den Merkmalen verschoben (Δx, Δy in m), gedreht (Δ in rad), Geometrie, Material, Rolle, Reihenfolge und übrigen Eigenschaften (alt → neu), dazu Sensoren, Szenenwerte (Gebiet, Gitter, Ränder, Hintergrund, Materialwerte, Strömung/Strahlung/Sonne …) und weitere Objekte. Toleranzfrei: gespeicherte Zahlen gleich oder nicht. Standard: die aktive Variante gegen ihre Ursprungsvariante.

- Bearbeitung: nein
- Rückgabe: { from: {id, name}, to: {id, name}, count, shapes: [{ id, name, status, changes }], sensors, scene: [{ field, from, to }], objects } – nicht gesetzte Werte als null; Format in docs/project-format.md, „Diff“

| Parameter | Typ | Pflicht | Beschreibung |
|---|---|---|---|
| `from` | Text | nein | ID der Bezugsvariante (Standard: Ursprungsvariante basedOn von to) |
| `to` | Text | nein | ID der verglichenen Variante (Standard: aktive) |

```js
await heat.call("case.diff", {"from":"C1","to":"C2"});
```

### `case.revert`

Setzt Körper der aktiven Variante auf ihren Stand in der Ursprungsvariante zurück (Task_51): Lage, Drehung und Geometrie (scope all: zusätzlich Name, Material, Rolle, Anfangstemperatur, Behälter, Sonne); dort vorhandene, hier gelöschte Körper werden an ihrer alten Stelle wiederhergestellt, fehlende Materialien kommen mit. Ein Schritt der Historie. Gesperrte Körper werden abgelehnt, außer mit force (die Sperre bleibt).

- Bearbeitung: ja
- Rückgabe: { reverted, restored, unchanged, notInOrigin, conflict } – IDs je Ergebnis (notInOrigin: neue Körper, conflict: ID anderweitig belegt)

| Parameter | Typ | Pflicht | Beschreibung |
|---|---|---|---|
| `ids` | Liste von Text | ja | IDs der Körper |
| `scope` | `geometry` \\| `all` | nein | geometry = Lage, Drehung, Geometrie (Standard); all = auch Material, Rolle usw. |
| `from` | Text | nein | ID der Bezugsvariante (Standard: Ursprungsvariante der aktiven) |
| `force` | true/false | nein | gesperrte Körper trotzdem zurücksetzen |

```js
await heat.call("case.revert", {"ids":["rect-1"],"from":"C2"});
```

### `case.setRunSettings`

Lauf-Einstellungen des Projekts (Task_52) für case.run: stationär lösen (steady) oder eine simulierte Dauer rechnen (duration), Genauigkeitsmodus. Gelten für alle Varianten; vorhandene Ergebnisse mit anderen Einstellungen gelten danach als veraltet.

- Bearbeitung: nein
- Rückgabe: { kind, duration?, mode }

| Parameter | Typ | Pflicht | Beschreibung |
|---|---|---|---|
| `kind` | `steady` \\| `duration` | ja | Art des Laufs |
| `duration` | Zahl \| Text mit Einheit | nein | simulierte Dauer (nur bei duration, > 0) [s oder Text mit Einheit] |
| `mode` | `interactive` \\| `accurate` | nein | Genauigkeitsmodus (Standard interactive) |

```js
await heat.call("case.setRunSettings", {"kind":"duration","duration":60,"mode":"interactive"});
```

### `case.run`

Rechnet Varianten nacheinander mit den Lauf-Einstellungen (case.setRunSettings) und hält je Variante das Ergebnis fest (Kennwerte, Sensoren, Bilanz, Ampel, Feldbild, reduziertes Temperaturfeld und – soweit die Laufzeit sie liefert – reduzierte Felder weiterer Größen: Energie, |u|, ω, Markierung, Feuchte; gespeichert in der Projektdatei). Ohne ids/all: die aktive Variante. Aktuelle Ergebnisse werden übersprungen (force rechnet neu). Danach ist die vorher aktive Variante wieder aktiv (t = 0). Abgelehnt, solange ein Lauf läuft (case.cancel bricht ab).

- Bearbeitung: nein
- Rückgabe: { cases: [{ id, status: computed|skipped|failed|cancelled, error? }], active }

| Parameter | Typ | Pflicht | Beschreibung |
|---|---|---|---|
| `ids` | Liste von Text | nein | Varianten in dieser Reihenfolge |
| `all` | true/false | nein | alle Varianten in Leistenreihenfolge |
| `force` | true/false | nein | auch aktuelle Ergebnisse neu rechnen |

```js
await heat.call("case.run", {"ids":["C2"]});
```

### `case.cancel`

Bricht einen laufenden case.run ab: die gerade gerechnete Variante wird nicht festgehalten, die übrigen werden übersprungen (status cancelled).

- Bearbeitung: nein
- Rückgabe: { cancelled } (false, wenn nichts lief)

```js
await heat.call("case.cancel", {});
```

### `case.results`

Festgehaltene Ergebnisse der Varianten mit Status current (passt zu Szene und Lauf-Einstellungen), stale (veraltet) oder missing. Ohne full ohne Feldbild, Temperaturfeld, weitere Felder (fields: nur Gitter und Gebiet) und Zeitreihen.

- Bearbeitung: nein
- Rückgabe: { run, cases: [{ id, name, status, result }] } (result: CaseResult wie in docs/project-format.md oder null)

| Parameter | Typ | Pflicht | Beschreibung |
|---|---|---|---|
| `ids` | Liste von Text | nein | Varianten (Standard: alle) |
| `full` | true/false | nein | mit Feldbild (PNG Base64), Temperaturfeld (Float32 Base64) und Zeitreihen |

```js
await heat.call("case.results", {});
```

### `case.compare`

Vergleichstabelle der Varianten (Task_52): Zeilen = Kennwerte (Feld, Körper, Sensoren, Bilanz, Kennzahlen; Schlüssel wie field.max, body.<id>.max, sensor.<id>), Spalten = Varianten mit Wert, Δ und Δ relativ zur Bezugsvariante (Bezugswert 0 → rel null) und bestem Wert je Richtung (min/max; neutral ohne). Mit difference zusätzlich das Differenzfeld T_Variante − T_Bezug (nur bei gleichem Gebiet; verschiedene Gitter auf das gröbere gemittelt). Ohne reference/directions gelten die gespeicherten Einstellungen (case.setCompare).

- Bearbeitung: nein
- Rückgabe: json: { reference, cases: [{ id, name, status, accuracy, reference }], rows: [{ key, group, name, stat, quantity, direction, cells: [{ id, value, delta, rel, best }], best }], difference: { ok, nx, ny, width, height, maxAbs, data (Float32 Base64) } | { ok: false, reason } | null }; csv: Text

| Parameter | Typ | Pflicht | Beschreibung |
|---|---|---|---|
| `reference` | Text | nein | Bezugsvariante (Standard: gespeicherte, sonst erste) |
| `ids` | Liste von Text | nein | gezeigte Varianten in dieser Reihenfolge (Standard: alle) |
| `directions` | JSON | nein | Richtung je Zeilenschlüssel { "field.max": "min" } (min, max, neutral) |
| `groups` | Liste von `field` \\| `body` \\| `sensor` \\| `balance` \\| `metric` | nein | Kennwert-Gruppen der Tabelle: field, body, sensor, balance, metric (Standard: gespeicherte Auswahl, sonst alle) |
| `sensors` | Liste von Text | nein | Sensoren der Gruppe sensor (Standard: gespeicherte Auswahl, sonst alle) |
| `difference` | Text | nein | Variante für das Differenzfeld |
| `format` | `json` \\| `csv` | nein | json (Standard) oder csv (SI) |

```js
await heat.call("case.compare", {"reference":"C1","directions":{"field.max":"min"}});
```

### `case.setCompare`

Speichert die Einstellungen der Vergleichsansicht im Projekt: Bezugsvariante, Richtung je Kennwert (min = kleiner ist besser, max = größer ist besser, neutral) und seit Task_85 die Auswahl für Vergleichsansicht und Vergleichsbericht (choice: Varianten, Bildgrößen, Sensoren, Kennwert-Gruppen). Leere Angaben entfernen sie.

- Bearbeitung: nein
- Rückgabe: { reference?, directions?, choice? }

| Parameter | Typ | Pflicht | Beschreibung |
|---|---|---|---|
| `reference` | Text | nein | Bezugsvariante |
| `directions` | JSON | nein | { Zeilenschlüssel: min\|max\|neutral } |
| `choice` | JSON | nein | { cases?: [IDs], fields?: [temperature\|energy\|speed\|vorticity\|marker\|humidity\|mixingRatio\|dewPoint], sensors?: [IDs], groups?: [field\|body\|sensor\|balance\|metric] } – fehlende Felder = Standard (alle Varianten, Temperatur, alle Sensoren, alle Gruppen) |

```js
await heat.call("case.setCompare", {"reference":"C1","directions":{"field.max":"min"}});
```

### `case.applyColorScales`

Überträgt die festen Farbskalen (scene.colorScales, je Größe; view.set { scales }) einer Variante auf andere Varianten (Task_84): die Skalen der Ziele werden ersetzt, auch entfernt, wenn die Vorlage für eine Größe keine feste Skala hat. Je geänderter Variante ein Schritt in deren Historie (edit.undo in dieser Variante nimmt ihn zurück). Neue Varianten (case.add, auch leer, und erzeugte Schnitte) übernehmen die Skalen ihrer Vorlage ohnehin.

- Bearbeitung: nein
- Rückgabe: { from, changed: IDs der geänderten Varianten }

| Parameter | Typ | Pflicht | Beschreibung |
|---|---|---|---|
| `from` | Text | nein | Vorlage (Standard: aktive Variante) |
| `to` | Liste von Text | nein | Ziele (Standard: alle übrigen Varianten) |

```js
await heat.call("case.applyColorScales", {"from":"C1"});
```

### `optimize.run`

Optimiert bzw. studiert eine Ausgangsvariante (Task_55): Stellgrößen (variables: { target, lo, hi, step?, start?, levels? }; target z. B. { kind: x|y, shapes }, { kind: width|height|rotation|scale|power|temperature|wall|fillLevel, shape }, { kind: material, shapes, options }, { kind: boundary, side, field: h|Tinf|T }, { kind: materialValue, material, field: k|rho|cp|emissivity }), Zielgröße als Zeile der Vergleichstabelle (objective: { key, sense: min|max|target, target? }) und Nebenbedingungen ({ key, op: <=|>=, limit }). Jeder Punkt wird wie case.run mit den Lauf-Einstellungen gerechnet (Hilfsvariante, danach entfernt). method optimize: Brent (1 Größe) bzw. Mustersuche mit Ersatzmodell (2–6), Auswahllisten aufgezählt; study: volles Raster (1–3 Größen). Wartet bis zum Ende; optimize.cancel bricht ab.

- Bearbeitung: nein
- Rückgabe: { running, method, base, variables: [{ label, unit, kind, lo, hi, resolution, steps, options? }], objective, constraints, budget, evaluations: [{ n, x, value, constraints, feasible, invalid, reason?, level, phase, bestSoFar, combo? }], best, reason: resolution|budget|cancelled|flat|infeasible, diagnosis: [{ resolution, deltaF, curvature, uncertainty, gridLimited }], epsilon, warnings, error }

| Parameter | Typ | Pflicht | Beschreibung |
|---|---|---|---|
| `method` | `optimize` \\| `study` | nein | Standard optimize |
| `base` | Text | nein | Ausgangsvariante (Standard: aktive) |
| `variables` | Liste von JSON | ja | 1–6 Stellgrößen (Studie: 1–3) |
| `objective` | JSON | ja | { key, sense: min\|max\|target, target? } |
| `constraints` | Liste von JSON | nein | Nebenbedingungen |
| `budget` | Ganzzahl | nein | Zahl der Auswertungen |
| `restarts` | Ganzzahl | nein | Neustarts (2–6 Größen) |
| `maxEvaluations` | Ganzzahl | nein | Obergrenze der Studie (Standard 200, höchstens 1000) |
| `countRed` | true/false | nein | rote Genauigkeitsampel trotzdem werten |
| `tolF` | Zahl | nein | Abbruch, wenn alle Nachbarn um weniger besser sind |
| `resume` | true/false | nein | mit dem Speicher des letzten Laufs fortsetzen |

```js
await heat.call("optimize.run", {"variables":[{"target":{"kind":"x","shapes":["rect-1"]},"lo":0.03,"hi":0.17}],"objective":{"key":"field.max","sense":"min"},"budget":8});
```

### `optimize.status`

Stand des laufenden bzw. letzten Optimierungslaufs mit Protokoll (je Auswertung: Stellgrößen, Wert, Nebenbedingungen, Ampel, Phase, bester bisher) und Diagnose; null ohne Lauf.

- Bearbeitung: nein
- Rückgabe: Stand wie optimize.run bzw. null

```js
await heat.call("optimize.status", {});
```

### `optimize.cancel`

Bricht eine laufende Optimierung bzw. Studie ab; die laufende Auswertung zählt nicht, das Ergebnis ist der beste der gerechneten Punkte (reason cancelled).

- Bearbeitung: nein
- Rückgabe: { cancelled } (false, wenn nichts lief)

```js
await heat.call("optimize.cancel", {});
```

### `optimize.adopt`

Übernimmt Auswertungen des letzten Laufs als neue Varianten (Kopie der Ausgangsvariante mit den Stellgrößen, Name aus den Stellgrößen, Notiz mit Zielwert, Ergebnis der besten 16 Auswertungen inklusive, Herkunft optimize). Ohne evaluations/count: der beste Punkt; count: die besten N gültigen; ohne Lauf: nichts. Die aktive Variante bleibt.

- Bearbeitung: nein
- Rückgabe: { cases: [{ id, name, evaluation }] }

| Parameter | Typ | Pflicht | Beschreibung |
|---|---|---|---|
| `evaluations` | Liste von Ganzzahl | nein | Nummern aus dem Protokoll |
| `count` | Ganzzahl | nein | die besten N gültigen |
| `name` | Text | nein | Name (nur bei einer Variante; Standard aus den Stellgrößen) |

```js
await heat.call("optimize.adopt", {});
```

### `project.get`

Liefert das Projekt als Projektdatei (format heat2d-project, Version 1, siehe docs/project-format.md) mit allen Varianten und ihren Szenen.

- Bearbeitung: nein
- Rückgabe: Projektdatei als JSON

```js
await heat.call("project.get", {});
```

### `project.load`

Lädt ein Projekt (Projektdatei, prüft und migriert jede Szene) oder eine Szenendatei (wird ein Projekt mit einer Variante). Ersetzt alle Varianten und Historien; die aktive Variante beginnt bei t = 0. Im CPU-Modus werden feine Gitter heruntergerechnet.

- Bearbeitung: nein
- Rückgabe: { name, cases, active } (cases = Anzahl der Varianten)

| Parameter | Typ | Pflicht | Beschreibung |
|---|---|---|---|
| `project` | JSON | ja | Projektdatei ({ format: "heat2d-project", … }) oder Szenendatei |

```js
await heat.call("project.load", {"project":{"format":"heat2d-scene","version":1,"units":{"length":"m","angle":"rad","temperature":"K","power":"W/m","conductivity":"W/(m·K)","density":"kg/m³","specificHeat":"J/(kg·K)","heatTransferCoefficient":"W/(m²·K)","heatFlux":"W/m²","viscosity":"Pa·s","velocity":"m/s","expansion":"1/K"},"scene":{"name":"Leer","domain":{"width":0.1,"height":0.1},"grid":{"nx":32,"ny":32},"initialTemperature":293.15,"background":{"material":"air"},"boundary":{"west":{"type":"adiabatic"},"east":{"type":"adiabatic"},"south":{"type":"adiabatic"},"north":{"type":"adiabatic"}},"materials":{"air":{"name":"Luft","k":0.026,"rho":1.2,"cp":1005,"phase":"fluid"}},"shapes":[]}}});
```

## Formen

### `shape.add`

Fügt eine Form hinzu (oben in der Zeichenreihenfolge): Rechteck oder Ellipse mit Mittelpunkt x, y und Breite × Höhe, Polygon aus Weltpunkten oder Pfadform (Splines, Löcher) aus Konturen bzw. aus Linien-, Spline- und Bogen-Abschnitten (segments); Polygon und Pfad liegen in der Mitte der Hülle. Ohne Material gilt das der zuletzt gezeichneten Form.

- Bearbeitung: ja
- Rückgabe: { id }; mit closed: false zusätzlich { overlap, thin } (Selbstüberschneidung vereinigt, Wand dünner als eine Zelle)

| Parameter | Typ | Pflicht | Beschreibung |
|---|---|---|---|
| `kind` | `rect` \\| `ellipse` \\| `polygon` \\| `path` | ja | Formtyp |
| `x` | Zahl \| Text mit Einheit | nein | Mittelpunkt x (Rechteck, Ellipse; Standard Gebietsmitte) [m oder Text mit Einheit] |
| `y` | Zahl \| Text mit Einheit | nein | Mittelpunkt y [m oder Text mit Einheit] |
| `width` | Zahl \| Text mit Einheit | nein | Breite (Rechteck, Ellipse) [m oder Text mit Einheit] |
| `height` | Zahl \| Text mit Einheit | nein | Höhe (Rechteck, Ellipse) [m oder Text mit Einheit] |
| `points` | Liste von Liste von Zahl \| Text mit Einheit | nein | Eckpunkte des Polygons in Weltkoordinaten (≥ 3, ohne Selbstüberschneidung) |
| `contours` | Liste von Liste von Liste von Zahl \| Text mit Einheit | nein | Pfadform: Konturen aus Knoten in Weltkoordinaten; Griffe (ix, iy, ox, oy) relativ zum Knoten, Kante i → i+1 ist die kubische Bézierkurve p_i, p_i + out_i, p_i+1 + in_i+1, p_i+1. Füllregel gerade-ungerade (innere Konturen = Löcher), keine Überschneidungen |
| `segments` | JSON | nein | Pfadform aus Abschnitten (Task_72/73, statt contours): [{ type: line \| spline, points: [[x, y], …], smooth?, corners? } \| { type: arc, through?: [x, y], to: [x, y], smooth? }]. Der erste Punkt des ersten Abschnitts ist der Start, jeder weitere Punkt hängt eine Kante des Abschnittstyps an; Spline-Abschnitte sind Kurven durch ihre Passpunkte (wie das Spline-Werkzeug), Linien Strecken. Am Übergang Linie ↔ Spline liegt standardmäßig ein Knick; smooth: true macht den Anfangspunkt des Abschnitts zu einem glatten (tangentialen) Übergang (beim ersten Abschnitt: den Startpunkt); corners = Indizes in points für Eckpunkte innerhalb eines Splines. Bogen (arc): Kreisbogen vom Ende des vorigen Abschnitts über through nach to, ohne through tangential an den vorigen Abschnitt (Radius ergibt sich); kollineare Punkte ergeben eine Strecke, Öffnungswinkel über 359° wird abgewiesen, der erste Abschnitt ist kein Bogen. Endet der letzte Abschnitt auf dem Start, schließt er den Umriss, sonst schließt eine Linie. Koordinaten in m oder mit Einheit |
| `closed` | true/false | nein | false: segments als offener Linienzug ohne Schließkante übernehmen und mit thickness zur Wand aufdicken (Task_75; Karosserieblech, Leitbleche) – Ergebnis ist eine geschlossene Pfadform aus Strecken, Kurven mit der Zerlegungstoleranz der Rasterung genähert, Selbstüberschneidungen vereinigt. Standard true |
| `thickness` | Zahl \| Text mit Einheit | nein | Wanddicke bei closed: false (Standard zwei Zellen, auf eine gültige Ziffer aufgerundet) [m oder Text mit Einheit] |
| `align` | `center` \\| `left` \\| `right` | nein | Lage der Wand zur Linie bei closed: false: center (mittig, Standard), left bzw. right (ganz links/rechts in Zeichenrichtung) |
| `cap` | `butt` \\| `round` | nein | Enden der Wand bei closed: false: butt (stumpf, Standard) oder round (Halbkreis); Ecken mit Gehrung (Grenze 4, darüber gekappt) |
| `rotation` | Zahl \| Text mit Einheit | nein | Drehung gegen den Uhrzeigersinn [rad oder Text mit Einheit] |
| `material` | Text | nein | Schlüssel eines Szenenmaterials |
| `name` | Text | nein | Anzeigename (Standard: die ID) |
| `role` | JSON | nein | Rolle: { kind: none } \| { kind: heater, power (W/m), thermostat?, thermistor?: { alpha (1/K), reference (K) }, schedule?: { points: [[t (s), Faktor auf power]], periodic? } } \| { kind: fixed, temperature (K), schedule?: { points: [[t (s), T (K)]], periodic? } } \| { kind: fan, speed (m/s), outlet? }; Thermistor: P = power·max(0, 1 + alpha·(T − reference)) je Zelle; Zeitprofil linear, periodisch mit Periode = letzter Zeitpunkt; outlet = { edge: Kantenindex } (Rechteck 0 rechts, 1 oben, 2 links, 3 unten; Polygon/Pfad gerade Kanten) oder { angle: Blasrichtung relativ zur Form (rad) }; ohne outlet bläst der Ventilator entlang lokal +x |
| `initialTemperature` | Zahl \| Text mit Einheit | nein | eigene Anfangstemperatur [K oder Text mit Einheit] |
| `container` | JSON | nein | Behälter: { wallThickness (m oder Text, Rechteck auch { left, right, bottom, top }), open? (nur Rechteck, Oberseite offen), fill?: { material, level? (0…1, Standard 1, im Formkoordinatensystem), role? (none\|heater\|fixed), initialTemperature? }, emptyMaterial? (Leerraum, Standard Hintergrund; nicht bei open) } |
| `id` | Text | nein | eigene ID (Standard: Typ-N) |

```js
await heat.call("shape.add", {"kind":"rect","x":"120 mm","y":"50 mm","width":"30 mm","height":"10 mm","material":"copper"});
```

### `shape.addAirMass`

Fügt eine Luftmasse hinzu (Task_59): Form aus dem strömenden Fluid der Szene mit eigener Anfangstemperatur, ganz unten in der Zeichenreihenfolge (Körper bleiben darüber). Sie strömt mit; ohne Fluid in der Szene abgelehnt. Geometrie wie shape.add.

- Bearbeitung: ja
- Rückgabe: { id }

| Parameter | Typ | Pflicht | Beschreibung |
|---|---|---|---|
| `kind` | `rect` \\| `ellipse` \\| `polygon` \\| `path` | ja | Formtyp |
| `x` | Zahl \| Text mit Einheit | nein | Mittelpunkt x (Rechteck, Ellipse; Standard Gebietsmitte) [m oder Text mit Einheit] |
| `y` | Zahl \| Text mit Einheit | nein | Mittelpunkt y [m oder Text mit Einheit] |
| `width` | Zahl \| Text mit Einheit | nein | Breite (Rechteck, Ellipse) [m oder Text mit Einheit] |
| `height` | Zahl \| Text mit Einheit | nein | Höhe (Rechteck, Ellipse) [m oder Text mit Einheit] |
| `points` | Liste von Liste von Zahl \| Text mit Einheit | nein | Eckpunkte des Polygons in Weltkoordinaten |
| `contours` | Liste von Liste von Liste von Zahl \| Text mit Einheit | nein | Pfadform wie bei shape.add |
| `rotation` | Zahl \| Text mit Einheit | nein | Drehung gegen den Uhrzeigersinn [rad oder Text mit Einheit] |
| `temperature` | Zahl \| Text mit Einheit | ja | Anfangstemperatur der Luftmasse [K oder Text mit Einheit] |
| `humidity` | Zahl \| Text mit Einheit | nein | relative Anfangsfeuchte bei der Anfangstemperatur (Task_61, 0…1 bzw. %; wirkt mit flow.humidity, Standard: spezifische Feuchte der Umgebung) [1 oder Text mit Einheit] |
| `marked` | true/false | nein | Luftmasse markieren (Task_60; Feld „Markierung“, Sensor markerMean) |
| `name` | Text | nein | Anzeigename (Standard: die ID) |
| `id` | Text | nein | eigene ID (Standard: L-N) |

```js
await heat.call("shape.addAirMass", {"kind":"rect","x":"50 mm","y":"25 mm","width":"40 mm","height":"20 mm","temperature":"21 °C"});
```

### `shape.importSvg`

Übernimmt die Flächen einer SVG-Datei als Pfadformen (Task_44): je Füllfarbe eine Gruppe mit eigenem Material, Löcher nach der Füllregel, Bögen und Kurven exakt, Polygone auf ½ Zelle vereinfacht. Text, Bilder, Verläufe und Masken werden ignoriert und gemeldet. dryRun liefert nur den Plan (Gruppen, Kennzahlen, Warnungen). Ein Schritt der Historie.

- Bearbeitung: ja
- Rückgabe: { ids, groups: [{ key, label, outlines, material, include }], stats: { shapes, parts, holes, nodes, minWidth }, warnings: [{ code, count, detail? }], scale (m je Quelleinheit), bounds { x0, y0, x1, y1 } } (dryRun ohne ids)

| Parameter | Typ | Pflicht | Beschreibung |
|---|---|---|---|
| `svg` | Text | ja | SVG-Text (UTF-8, ≤ 8 Mio. Zeichen, keine DTD mit Entitäten) |
| `placement` | `fit` \\| `trueSize` \\| `reference` | nein | Maßstab: fit = ins Gebiet einpassen (Standard, Rand margin), trueSize = wahre Größe aus der Datei, reference = ein Maß des Inhalts vorgeben |
| `margin` | Zahl | nein | Rand beim Einpassen je Seite (Anteil, Standard 0,1) |
| `referenceAxis` | `width` \\| `height` | nein | Bezugsmaß: Breite oder Höhe des Inhalts (Standard width) |
| `referenceLength` | Zahl \| Text mit Einheit | nein | Bezugsmaß: wahre Länge dieser Ausdehnung [m oder Text mit Einheit] |
| `anchor` | `center` \\| `bottom` | nein | Lage: Mitte des Gebiets (Standard) oder mittig auf dem Boden; x/y setzen die Mitte direkt |
| `x` | Zahl \| Text mit Einheit | nein | Mitte des Inhalts x (statt anchor) [m oder Text mit Einheit] |
| `y` | Zahl \| Text mit Einheit | nein | Mitte des Inhalts y (statt anchor) [m oder Text mit Einheit] |
| `simplify` | Zahl \| Text mit Einheit | nein | Toleranz der Polygon-Vereinfachung (Standard ½ Zelle, 0 = aus); Kurven bleiben exakt [m oder Text mit Einheit] |
| `merge` | true/false | nein | Teile einer Gruppe zu einer Form vereinen (Standard true) |
| `strokeMode` | `fill` \\| `wall` \\| `skip` | nein | geschlossene Striche: fill = Fläche (Standard), wall = Wand der Strichbreite, skip = weglassen |
| `openStrokes` | `wall` \\| `skip` | nein | offene Striche als Wand der Strichbreite oder weglassen (Standard) |
| `minArea` | Zahl | nein | kleinere Teile weglassen (m², Standard ¼ Zellfläche) |
| `groups` | JSON | nein | je Gruppenschlüssel (Füllfarbe #rrggbb bzw. group) { material?, role?, initialTemperature? (K oder Text), include? (false = weglassen) }; ohne Material gilt das der zuletzt gezeichneten Form |
| `dryRun` | true/false | nein | nur planen: Gruppen, Kennzahlen, Warnungen, Lage; nichts ändern |

```js
await heat.call("shape.importSvg", {"svg":"<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"40mm\" height=\"20mm\" viewBox=\"0 0 40 20\"><rect width=\"40\" height=\"20\" fill=\"#b87333\"/></svg>","placement":"trueSize","groups":{"#b87333":{"material":"copper"}}});
```

### `shape.importOutlines`

Übernimmt generische Umrisse als Pfadformen – derselbe Weg wie shape.importSvg, für Skripte und die Konturerkennung: Konturen aus Knoten [x, y] oder [x, y, ix, iy, ox, oy] in Quellkoordinaten (Einheit unit, y nach oben oder mit yDown nach unten), je Umriss Gruppe und Füllregel.

- Bearbeitung: ja
- Rückgabe: { ids, groups: [{ key, label, outlines, material, include }], stats: { shapes, parts, holes, nodes, minWidth }, warnings: [{ code, count, detail? }], scale (m je Quelleinheit), bounds { x0, y0, x1, y1 } } (dryRun ohne ids)

| Parameter | Typ | Pflicht | Beschreibung |
|---|---|---|---|
| `outlines` | Liste von JSON | ja | Umrisse in Quellkoordinaten |
| `unit` | Zahl \| Text mit Einheit | nein | Länge einer Quelleinheit (für placement trueSize; Standard 1 m) [m oder Text mit Einheit] |
| `yDown` | true/false | nein | y der Quelle zeigt nach unten (Bilder, SVG) |
| `placement` | `fit` \\| `trueSize` \\| `reference` | nein | Maßstab: fit = ins Gebiet einpassen (Standard, Rand margin), trueSize = wahre Größe aus der Datei, reference = ein Maß des Inhalts vorgeben |
| `margin` | Zahl | nein | Rand beim Einpassen je Seite (Anteil, Standard 0,1) |
| `referenceAxis` | `width` \\| `height` | nein | Bezugsmaß: Breite oder Höhe des Inhalts (Standard width) |
| `referenceLength` | Zahl \| Text mit Einheit | nein | Bezugsmaß: wahre Länge dieser Ausdehnung [m oder Text mit Einheit] |
| `anchor` | `center` \\| `bottom` | nein | Lage: Mitte des Gebiets (Standard) oder mittig auf dem Boden; x/y setzen die Mitte direkt |
| `x` | Zahl \| Text mit Einheit | nein | Mitte des Inhalts x (statt anchor) [m oder Text mit Einheit] |
| `y` | Zahl \| Text mit Einheit | nein | Mitte des Inhalts y (statt anchor) [m oder Text mit Einheit] |
| `simplify` | Zahl \| Text mit Einheit | nein | Toleranz der Polygon-Vereinfachung (Standard ½ Zelle, 0 = aus); Kurven bleiben exakt [m oder Text mit Einheit] |
| `merge` | true/false | nein | Teile einer Gruppe zu einer Form vereinen (Standard true) |
| `strokeMode` | `fill` \\| `wall` \\| `skip` | nein | geschlossene Striche: fill = Fläche (Standard), wall = Wand der Strichbreite, skip = weglassen |
| `openStrokes` | `wall` \\| `skip` | nein | offene Striche als Wand der Strichbreite oder weglassen (Standard) |
| `minArea` | Zahl | nein | kleinere Teile weglassen (m², Standard ¼ Zellfläche) |
| `groups` | JSON | nein | je Gruppenschlüssel (Füllfarbe #rrggbb bzw. group) { material?, role?, initialTemperature? (K oder Text), include? (false = weglassen) }; ohne Material gilt das der zuletzt gezeichneten Form |
| `dryRun` | true/false | nein | nur planen: Gruppen, Kennzahlen, Warnungen, Lage; nichts ändern |

```js
await heat.call("shape.importOutlines", {"outlines":[{"contours":[[[0,0],[30,0],[30,10],[0,10]]],"group":"a"}],"unit":"1 mm","placement":"trueSize","groups":{"a":{"material":"copper"}}});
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
| `role` | JSON | nein | Rolle (siehe shape.add; Ventilator mit outlet = Austrittsfläche) |
| `initialTemperature` | Zahl \| Text mit Einheit | nein | eigene Anfangstemperatur [K oder Text mit Einheit] |
| `clearInitialTemperature` | true/false | nein | true: eigene Anfangstemperatur entfernen (es gilt die der Szene) |
| `marked` | true/false | nein | Luftmasse markieren (Anteil 1, Feld „Markierung“ und Sensor markerMean); false hebt die Markierung auf |
| `initialHumidity` | Zahl \| Text mit Einheit | nein | relative Anfangsfeuchte einer Luftmasse (Task_61, 0…1 bzw. %, bei ihrer Anfangstemperatur) [1 oder Text mit Einheit] |
| `clearInitialHumidity` | true/false | nein | true: eigene Anfangsfeuchte entfernen (es gilt die spezifische Feuchte der Umgebung) |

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
| `force` | true/false | nein | true: Sperren der Form übergehen (Task_27); ohne wird eine gesperrte Änderung abgelehnt |

```js
await heat.call("shape.move", {"id":"rect-1","x":"60 mm","rotation":"30°"});
```

### `shape.rotate`

Dreht eine Form um einen Punkt (Task_27; ohne Punkt um ihre eigene Lage). Positive Winkel drehen gegen den Uhrzeigersinn.

- Bearbeitung: ja
- Rückgabe: true

| Parameter | Typ | Pflicht | Beschreibung |
|---|---|---|---|
| `id` | Text | ja | ID der Form |
| `angle` | Zahl \| Text mit Einheit | ja | Drehwinkel [rad oder Text mit Einheit] |
| `x` | Zahl \| Text mit Einheit | nein | Drehpunkt x (Standard: Lage der Form) [m oder Text mit Einheit] |
| `y` | Zahl \| Text mit Einheit | nein | Drehpunkt y (Standard: Lage der Form) [m oder Text mit Einheit] |
| `force` | true/false | nein | true: Sperren der Form übergehen (Task_27); ohne wird eine gesperrte Änderung abgelehnt |

```js
await heat.call("shape.rotate", {"id":"rect-1","angle":"90°"});
```

### `shape.flip`

Spiegelt eine Form an einer Achse durch ihre Lage (Task_27): „h“ links ↔ rechts, „v“ oben ↔ unten.

- Bearbeitung: ja
- Rückgabe: true

| Parameter | Typ | Pflicht | Beschreibung |
|---|---|---|---|
| `id` | Text | ja | ID der Form |
| `axis` | `h` \\| `v` | ja | Spiegelachse |
| `force` | true/false | nein | true: Sperren der Form übergehen (Task_27); ohne wird eine gesperrte Änderung abgelehnt |

```js
await heat.call("shape.flip", {"id":"rect-1","axis":"h"});
```

### `shape.fillet`

Rundet Ecken zwischen zwei geraden Kanten ab (Task_74): Verrundung mit Radius (Kreisbogen tangential an beide Kanten) oder Fase mit Abstand. Rechteck und Polygon werden zur Pfadform. Zu große Werte werden auf die halbe kürzere Kante begrenzt (limited), Ecken an Kurven übersprungen (skipped).

- Bearbeitung: ja
- Rückgabe: { id, applied, skipped: [{ node, reason: curve|straight }], limited: [{ node, radius }] }

| Parameter | Typ | Pflicht | Beschreibung |
|---|---|---|---|
| `id` | Text | ja | ID der Form |
| `radius` | Zahl \| Text mit Einheit | ja | Radius (Verrundung) bzw. Abstand von der Ecke (Fase), > 0 [m oder Text mit Einheit] |
| `nodes` | Liste von Ganzzahl | nein | Knotenindizes, fortlaufend über alle Konturen (Rechteck: 0 unten links, 1 unten rechts, 2 oben rechts, 3 oben links vor der Drehung; Polygon: Punktreihenfolge); ohne: alle Ecken |
| `mode` | `round` \\| `chamfer` | nein | round = Verrundung (Standard), chamfer = Fase |
| `force` | true/false | nein | true: Sperren der Form übergehen (Task_27); ohne wird eine gesperrte Änderung abgelehnt |

```js
await heat.call("shape.fillet", {"id":"rect-1","radius":"5 mm"});
```

### `shape.smooth`

Glättet die Kontur einer Form (Task_80): nahezu gerade Abschnitte werden echte Strecken, Kurven wenige G1-stetige Bézier-Stücke bzw. Kreisbögen, Ecken bleiben scharf (corners: false = alles glatt). Jeder Punkt der neuen Kontur liegt etwa ≤ tolerance von der alten, die Fläche ändert sich höchstens um ≈ tolerance × Umfang. Rechteck, Polygon und Ellipse werden zur Pfadform; eine Undo-Stufe.

- Bearbeitung: ja
- Rückgabe: { id, nodes } (Knotenzahl nach dem Glätten)

| Parameter | Typ | Pflicht | Beschreibung |
|---|---|---|---|
| `id` | Text | ja | ID der Form |
| `tolerance` | Zahl \| Text mit Einheit | ja | größte Abweichung von der bisherigen Kontur, > 0 (z. B. „1 mm“) [m oder Text mit Einheit] |
| `corners` | true/false | nein | Ecken scharf erhalten (Standard true); false = überall tangential |
| `force` | true/false | nein | true: Sperren der Form übergehen (Task_27); ohne wird eine gesperrte Änderung abgelehnt |

```js
await heat.call("shape.smooth", {"id":"rect-1","tolerance":"1 mm"});
```

### `shape.lock`

Sperrt oder entsperrt Größe, Lage und Drehung einer Form (Task_27; nicht genannte Sperren bleiben). Gesperrte Formen weisen Änderungen ab, außer mit force.

- Bearbeitung: ja
- Rückgabe: { locked }

| Parameter | Typ | Pflicht | Beschreibung |
|---|---|---|---|
| `id` | Text | ja | ID der Form |
| `size` | true/false | nein | Größe (Skalieren, Knoten, Spiegeln, boolesche Kommandos) |
| `position` | true/false | nein | Lage (Verschieben, Drehen um fremden Punkt) |
| `rotation` | true/false | nein | Drehung |

```js
await heat.call("shape.lock", {"id":"rect-1","size":true});
```

### `shape.setContainer`

Macht eine Form zum Behälter (Wand, Hohlraum, Füllung mit Füllstand) oder ändert bzw. entfernt ihn (remove: true). Ventilatoren können keine Behälter sein. Füllungen ruhen bei Strömung, außer ihr Material ist flow.fluid (scene.update).

- Bearbeitung: ja
- Rückgabe: true

| Parameter | Typ | Pflicht | Beschreibung |
|---|---|---|---|
| `id` | Text | ja | ID der Form |
| `container` | JSON | nein | Behälter: { wallThickness (m oder Text, Rechteck auch { left, right, bottom, top }), open? (nur Rechteck, Oberseite offen), fill?: { material, level? (0…1, Standard 1, im Formkoordinatensystem), role? (none\|heater\|fixed), initialTemperature? }, emptyMaterial? (Leerraum, Standard Hintergrund; nicht bei open) } |
| `remove` | true/false | nein | true: Behälter entfernen (Vollkörper) |

```js
await heat.call("shape.setContainer", {"id":"rect-1","container":{"wallThickness":"2 mm","fill":{"material":"air","level":0.6}}});
```

### `shape.setSolar`

Sonnenfunktionen einer Form (Task_40): heliostat = Zielpunkt { x, y } (die spiegelnde Fläche wird optisch nachgeführt, sodass die Sonne den Punkt trifft; Material braucht solarSpecular), photovoltaic = Wirkungsgrad η (0…1, Anteil des absorbierten Sonnenlichts als elektrische Leistung). null entfernt das jeweilige Feld.

- Bearbeitung: ja
- Rückgabe: true

| Parameter | Typ | Pflicht | Beschreibung |
|---|---|---|---|
| `id` | Text | ja | ID der Form |
| `heliostat` | JSON | nein | { x, y } (m oder Text mit Einheit) oder null |
| `photovoltaic` | JSON | nein | Wirkungsgrad 0…1 oder null |

```js
await heat.call("shape.setSolar", {"id":"rect-1","heliostat":{"x":"0.8 m","y":"0.7 m"}});
```

### `shape.dissolveContainer`

Löst einen Behälter in eigene Formen auf (Wand behält die ID, dazu Leerraum und Füllung); ein Schritt der Historie. Bei einer Form ohne Behälter ändert sich nichts.

- Bearbeitung: ja
- Rückgabe: { ids } der entstandenen Formen (Zeichenreihenfolge)

| Parameter | Typ | Pflicht | Beschreibung |
|---|---|---|---|
| `id` | Text | ja | ID des Behälters |

```js
await heat.call("shape.dissolveContainer", {"id":"rect-1"});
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

### `shape.union`

Vereinigt Formen zu einer Pfadform (geometrische Vereinigung, Splines bleiben erhalten). Material, Rolle, Name und Platz in der Zeichenreihenfolge kommen vom obersten Körper. Mit einer ID: Form in eine Pfadform umwandeln.

- Bearbeitung: ja
- Rückgabe: { id }

| Parameter | Typ | Pflicht | Beschreibung |
|---|---|---|---|
| `ids` | Liste von Text | ja | IDs der Formen |
| `force` | true/false | nein | true: Sperren der Form übergehen (Task_27); ohne wird eine gesperrte Änderung abgelehnt |

```js
await heat.call("shape.union", {"ids":["rect-1"]});
```

### `shape.subtract`

Zieht von der untersten der Formen alle anderen ab (Ergebnis als Pfadform mit deren Eigenschaften, die abgezogenen Körper verschwinden). Mit einer ID: in eine Pfadform umwandeln.

- Bearbeitung: ja
- Rückgabe: { id }

| Parameter | Typ | Pflicht | Beschreibung |
|---|---|---|---|
| `ids` | Liste von Text | ja | IDs der Formen |
| `force` | true/false | nein | true: Sperren der Form übergehen (Task_27); ohne wird eine gesperrte Änderung abgelehnt |

```js
await heat.call("shape.subtract", {"ids":["rect-1"]});
```

### `shape.intersect`

Schnittmenge der Formen als Pfadform (Eigenschaften vom obersten Körper); leeres Ergebnis wird abgelehnt. Mit einer ID: in eine Pfadform umwandeln.

- Bearbeitung: ja
- Rückgabe: { id }

| Parameter | Typ | Pflicht | Beschreibung |
|---|---|---|---|
| `ids` | Liste von Text | ja | IDs der Formen |
| `force` | true/false | nein | true: Sperren der Form übergehen (Task_27); ohne wird eine gesperrte Änderung abgelehnt |

```js
await heat.call("shape.intersect", {"ids":["rect-1"]});
```

### `shape.split`

Trennt eine mehrteilige Pfadform in je einen Körper pro Außenkontur (mit ihren Löchern). Eine einteilige Form bleibt unverändert.

- Bearbeitung: ja
- Rückgabe: { ids }

| Parameter | Typ | Pflicht | Beschreibung |
|---|---|---|---|
| `id` | Text | ja | ID der Form |

```js
await heat.call("shape.split", {"id":"rect-1"});
```

### `shape.cut`

Messer (Task_48): schneidet Formen entlang eines Linienzugs (Weltkoordinaten) durch; jede durchtrennte Form wird durch ihre Teile ersetzt (Eigenschaften der Ausgangsform). Ohne ids alle Formen; Formen mit gesperrter Größe oder Lage bleiben unverändert und werden gezählt. Schnittbreite 10⁻⁶ der größeren Gebietskante.

- Bearbeitung: ja
- Rückgabe: { ids, locked } – IDs der neuen Teile, Zahl übersprungener gesperrter Formen

| Parameter | Typ | Pflicht | Beschreibung |
|---|---|---|---|
| `line` | Liste von Liste von Zahl \| Text mit Einheit | ja | Punkte des Linienzugs in Weltkoordinaten (≥ 2); die Linie muss die Form ganz durchqueren |
| `ids` | Liste von Text | nein | nur diese Formen schneiden (Standard: alle) |

```js
await heat.call("shape.cut", {"line":[[0.05,0],[0.05,0.1]]});
```

## Materialien

### `material.list`

Durchsucht die Materialbibliothek (Name DE/EN, ID); Stoffwerte in SI mit Quelle in docs/materials.md.

- Bearbeitung: nein
- Rückgabe: Liste { id, name, phase, k, rho, cp, emissivity, color, texture }

| Parameter | Typ | Pflicht | Beschreibung |
|---|---|---|---|
| `query` | Text | nein | Suchtext (leer = alle) |

```js
await heat.call("material.list", {"query":"kupfer"});
```

### `material.scene`

Materialien der Szene mit aufgelöster Darstellung (Farbe #RRGGBB, Textur; Quelle own = eigene Werte, library = Bibliothek, auto = automatische Farbe).

- Bearbeitung: nein
- Rückgabe: Liste { key, name, phase, color, texture, source }

```js
await heat.call("material.scene", {});
```

### `material.setAppearance`

Darstellung eines Szenenmaterials (reine Anzeige, Physik unverändert): Farbe #RRGGBB und/oder Textur (none, plain, brushed, hatch, grain, brick, stipple, fiber, glass, dots); reset = true entfernt beide (zurück zu Bibliothek bzw. automatischer Farbe). Ein Undo-Schritt.

- Bearbeitung: ja
- Rückgabe: aufgelöste Darstellung { color, texture, source }

| Parameter | Typ | Pflicht | Beschreibung |
|---|---|---|---|
| `key` | Text | ja | Schlüssel des Szenenmaterials |
| `color` | Text | nein | Farbe #RRGGBB |
| `texture` | `none` \\| `plain` \\| `brushed` \\| `hatch` \\| `grain` \\| `brick` \\| `stipple` \\| `fiber` \\| `glass` \\| `dots` | nein | Textur |
| `reset` | true/false | nein | true = Farbe und Textur entfernen |

```js
await heat.call("material.setAppearance", {"key":"copper","color":"#C87533","texture":"brushed"});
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

Legt ein Szenenmaterial an oder ersetzt es (k, rho, cp, phase; optional mu, beta, emissivity, solarAbsorptance, solarTransmittance, solarSpecular – spiegelnder Anteil der Sonnenreflexion – SI). material = null löscht ein unbenutztes Material.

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

Setzt einen Sensor: thermometer (Punkt), heatFlux (Linie der Länge length, Normale unter angle), areaMean (Rechteck width × height), anemometer (Punkt), volumeFlow (Linie wie heatFlux; Volumenstrom in m²/s je Meter Tiefe, Zusatzwert Q⁺), markerMean (Rechteck wie areaMean; Anteil markierter Luft 0…1) oder hygrometer (Rechteck wie areaMean; Luftfeuchte als measure = relative 0…1, mixingRatio kg/kg oder dewPoint K; nur mit flow.humidity).

- Bearbeitung: ja
- Rückgabe: { id }

| Parameter | Typ | Pflicht | Beschreibung |
|---|---|---|---|
| `kind` | `thermometer` \\| `heatFlux` \\| `areaMean` \\| `anemometer` \\| `volumeFlow` \\| `markerMean` \\| `hygrometer` | ja | Typ |
| `measure` | `relative` \\| `mixingRatio` \\| `dewPoint` | nein | Messgröße des Hygrometers (Standard relative) |
| `x` | Zahl \| Text mit Einheit | ja | Mittelpunkt x [m oder Text mit Einheit] |
| `y` | Zahl \| Text mit Einheit | ja | Mittelpunkt y [m oder Text mit Einheit] |
| `length` | Zahl \| Text mit Einheit | nein | Länge der Linie (heatFlux, volumeFlow; Standard ⅕ der kürzeren Gebietsseite) [m oder Text mit Einheit] |
| `angle` | Zahl \| Text mit Einheit | nein | Richtung der Normalen (heatFlux, volumeFlow; 0 = Fluss nach +x) [rad oder Text mit Einheit] |
| `width` | Zahl \| Text mit Einheit | nein | Breite (areaMean, markerMean, hygrometer) [m oder Text mit Einheit] |
| `height` | Zahl \| Text mit Einheit | nein | Höhe (areaMean, markerMean, hygrometer) [m oder Text mit Einheit] |
| `name` | Text | nein | Anzeigename (Standard: die ID) |
| `id` | Text | nein | eigene ID (Standard: T1, Q1, A1, U1, F1 …) |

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
| `width` | Zahl \| Text mit Einheit | nein | Breite (areaMean, markerMean, hygrometer) [m oder Text mit Einheit] |
| `height` | Zahl \| Text mit Einheit | nein | Höhe (areaMean, markerMean, hygrometer) [m oder Text mit Einheit] |
| `measure` | `relative` \\| `mixingRatio` \\| `dewPoint` | nein | Messgröße des Hygrometers |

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

## Beschriftungen

### `label.add`

Setzt ein Textfeld bei (x, y) oder – mit shape – eine Beschriftung, die dem Körper folgt; Platzhalter {name}, {T} (Mitteltemperatur), {P} (Leistung).

- Bearbeitung: ja
- Rückgabe: { id }

| Parameter | Typ | Pflicht | Beschreibung |
|---|---|---|---|
| `text` | Text | ja | Text bzw. Vorlage der Beschriftung |
| `shape` | Text | nein | ID des Körpers (Beschriftung statt Textfeld) |
| `x` | Zahl \| Text mit Einheit | nein | Lage x (Textfeld; Standard Gebietsmitte) [m oder Text mit Einheit] |
| `y` | Zahl \| Text mit Einheit | nein | Lage y (Textfeld; Standard Gebietsmitte) [m oder Text mit Einheit] |
| `size` | Zahl \| Text mit Einheit | nein | Texthöhe (Standard 1/25 der kürzeren Gebietsseite) [m oder Text mit Einheit] |
| `align` | `start` \\| `middle` \\| `end` | nein | Ausrichtung am Punkt (Textfeld; Standard start) |
| `dx` | Zahl \| Text mit Einheit | nein | Versatz zur Form x (Beschriftung) [m oder Text mit Einheit] |
| `dy` | Zahl \| Text mit Einheit | nein | Versatz zur Form y (Beschriftung) [m oder Text mit Einheit] |
| `id` | Text | nein | eigene ID (Standard: N1, N2 …) |

```js
await heat.call("label.add", {"text":"Heizung: {T}","shape":"rect-1"});
```

### `label.update`

Ändert Text, Lage, Größe, Ausrichtung oder Versatz eines Textfelds bzw. einer Beschriftung.

- Bearbeitung: ja
- Rückgabe: true

| Parameter | Typ | Pflicht | Beschreibung |
|---|---|---|---|
| `id` | Text | ja | ID des Textfelds bzw. der Beschriftung |
| `text` | Text | nein | Text bzw. Vorlage |
| `shape` | Text | nein | anderer Körper (Beschriftung) |
| `x` | Zahl \| Text mit Einheit | nein | Lage x (Textfeld) [m oder Text mit Einheit] |
| `y` | Zahl \| Text mit Einheit | nein | Lage y (Textfeld) [m oder Text mit Einheit] |
| `size` | Zahl \| Text mit Einheit | nein | Texthöhe [m oder Text mit Einheit] |
| `align` | `start` \\| `middle` \\| `end` | nein | Ausrichtung |
| `dx` | Zahl \| Text mit Einheit | nein | Versatz zur Form x (Beschriftung) [m oder Text mit Einheit] |
| `dy` | Zahl \| Text mit Einheit | nein | Versatz zur Form y (Beschriftung) [m oder Text mit Einheit] |

```js
await heat.call("label.update", {"id":"N1","text":"Probe 2","size":"6 mm"});
```

### `label.delete`

Löscht ein Textfeld oder eine Beschriftung.

- Bearbeitung: ja
- Rückgabe: true

| Parameter | Typ | Pflicht | Beschreibung |
|---|---|---|---|
| `id` | Text | ja | ID |

```js
await heat.call("label.delete", {"id":"N1"});
```

### `label.list`

Listet Textfelder und Beschriftungen (Felder wie im Szenenformat, Längen in m).

- Bearbeitung: nein
- Rückgabe: Liste der Textfelder und Beschriftungen

```js
await heat.call("label.list", {});
```

## Bilder und Feldgraphen

### `image.add`

Setzt ein Bild: mitgelieferte Clipart („clipart:sun“, cloud, house, tree, person, flame, snowflake, cup) oder ein eigenes Bild als Daten-URL (PNG, JPEG, SVG; nur in der Datei, nicht im Teilen-Link). background = über das ganze Gebiet hinter dem Feld.

- Bearbeitung: ja
- Rückgabe: { id }

| Parameter | Typ | Pflicht | Beschreibung |
|---|---|---|---|
| `src` | Text | ja | clipart:<Name> oder data:image/…;base64,… |
| `x` | Zahl \| Text mit Einheit | nein | Mittelpunkt x (Standard Gebietsmitte) [m oder Text mit Einheit] |
| `y` | Zahl \| Text mit Einheit | nein | Mittelpunkt y (Standard Gebietsmitte) [m oder Text mit Einheit] |
| `width` | Zahl \| Text mit Einheit | nein | Breite (Standard ¼ der kürzeren Gebietsseite) [m oder Text mit Einheit] |
| `height` | Zahl \| Text mit Einheit | nein | Höhe (Standard = Breite) [m oder Text mit Einheit] |
| `opacity` | Zahl | nein | Deckkraft 0…1 (Standard 1) |
| `layer` | `front` \\| `back` | nein | vor oder hinter dem Feld |
| `background` | true/false | nein | über das ganze Gebiet hinter dem Feld |
| `locked` | true/false | nein | als Vorlage sperren: im Feld nicht anklickbar/verschiebbar (Nachzeichnen) |
| `id` | Text | nein | eigene ID (Standard: N1, N2 …) |

```js
await heat.call("image.add", {"src":"clipart:house","x":"150 mm","y":"50 mm","width":"30 mm"});
```

### `image.graph`

Setzt einen Graphen der Sensorwerte ins Feld (Standard: alle Sensoren, 40 % × 20 % des Gebiets, mittig). Nicht im PNG- und Videoexport.

- Bearbeitung: ja
- Rückgabe: { id }

| Parameter | Typ | Pflicht | Beschreibung |
|---|---|---|---|
| `x` | Zahl \| Text mit Einheit | nein | Mittelpunkt x [m oder Text mit Einheit] |
| `y` | Zahl \| Text mit Einheit | nein | Mittelpunkt y [m oder Text mit Einheit] |
| `width` | Zahl \| Text mit Einheit | nein | Breite [m oder Text mit Einheit] |
| `height` | Zahl \| Text mit Einheit | nein | Höhe [m oder Text mit Einheit] |
| `sensors` | Liste von Text | nein | IDs der Sensoren |
| `id` | Text | nein | eigene ID |

```js
await heat.call("image.graph", {"sensors":["T1"]});
```

### `image.update`

Ändert Quelle, Lage, Größe, Deckkraft, Ebene oder Sperre (Vorlage) eines Bilds bzw. Lage, Größe, Sensoren eines Feldgraphen.

- Bearbeitung: ja
- Rückgabe: true

| Parameter | Typ | Pflicht | Beschreibung |
|---|---|---|---|
| `id` | Text | ja | ID des Bilds bzw. Feldgraphen |
| `src` | Text | nein | neue Bildquelle (Bild) |
| `x` | Zahl \| Text mit Einheit | nein | Mittelpunkt x [m oder Text mit Einheit] |
| `y` | Zahl \| Text mit Einheit | nein | Mittelpunkt y [m oder Text mit Einheit] |
| `width` | Zahl \| Text mit Einheit | nein | Breite [m oder Text mit Einheit] |
| `height` | Zahl \| Text mit Einheit | nein | Höhe [m oder Text mit Einheit] |
| `opacity` | Zahl | nein | Deckkraft (Bild) |
| `layer` | `front` \\| `back` | nein | Ebene (Bild) |
| `locked` | true/false | nein | als Vorlage sperren (Bild); false entsperrt |
| `sensors` | Liste von Text | nein | Sensoren (Feldgraph) |

```js
await heat.call("image.update", {"id":"N2","opacity":0.5});
```

### `image.scale`

Maßstab über Bezugsmaß (Nachzeichnen): Zwei Punkte im Bild (Feldlage, z. B. Radmitte zu Radmitte) sollen die wahre Länge haben; das Bild wird um ihren Mittelpunkt skaliert, das Seitenverhältnis bleibt.

- Bearbeitung: ja
- Rückgabe: { x, y, width, height } des Bilds danach (m)

| Parameter | Typ | Pflicht | Beschreibung |
|---|---|---|---|
| `id` | Text | ja | ID des Bilds |
| `ax` | Zahl \| Text mit Einheit | ja | Bezugspunkt A, x [m oder Text mit Einheit] |
| `ay` | Zahl \| Text mit Einheit | ja | Bezugspunkt A, y [m oder Text mit Einheit] |
| `bx` | Zahl \| Text mit Einheit | ja | Bezugspunkt B, x [m oder Text mit Einheit] |
| `by` | Zahl \| Text mit Einheit | ja | Bezugspunkt B, y [m oder Text mit Einheit] |
| `length` | Zahl \| Text mit Einheit | ja | wahre Länge der Strecke A–B [m oder Text mit Einheit] |

```js
await heat.call("image.scale", {"id":"N2","ax":"165 mm","ay":"80 mm","bx":"175 mm","by":"80 mm","length":"2.7 m"});
```

### `image.delete`

Löscht ein Bild oder einen Feldgraphen.

- Bearbeitung: ja
- Rückgabe: true

| Parameter | Typ | Pflicht | Beschreibung |
|---|---|---|---|
| `id` | Text | ja | ID |

```js
await heat.call("image.delete", {"id":"N2"});
```

### `image.trace`

Erkennt die Umrisse eines Bilds im Feld und übernimmt sie als Pfadformen an der Stelle des Bilds – je Teil eine Form (merge: eine Form), ein Schritt der Historie. Verfahren (Task_45/46/78): threshold = Schwelle fest oder nach Otsu; object = Farbmodell im Rahmen mit Saaten; brush = Pinselstriche über der Kontur (innen Objekt, außen Hintergrund, Kante im Streifen; refine = Rand im Band verfeinern); path = Anker, verbunden über Kantenwege; ai = KI-Segmentierer (EdgeTAM) mit Klicks (object/background) oder Rahmen, Rand danach auf die Bildkante verfeinert – nur in der App (Modell ≈ 21 MB, beim ersten Gebrauch geladen). Auswahl per Punkt, größtes Teil, Löcher. dryRun liefert nur Kennzahlen. Läuft, wo die Laufzeit Bilder dekodieren kann (App).

- Bearbeitung: ja
- Rückgabe: { ids, mode, threshold (verwendete Schwelle 0…1), detected, selected, unmatched, angle (°), detail (px), trace: { parts, holes, nodes }, stats, warnings } (dryRun ohne ids)

| Parameter | Typ | Pflicht | Beschreibung |
|---|---|---|---|
| `id` | Text | ja | ID des Bild-Feldobjekts |
| `mode` | `threshold` \\| `object` \\| `brush` \\| `path` \\| `ai` | nein | Verfahren (Standard threshold) |
| `frame` | Liste von Zahl | nein | Rahmen [u0, v0, u1, v1] (threshold, object, path, ai; object ohne Rahmen: Bild mit 2 % Einzug; ai: Rahmen-Prompt; ohne Klick und Rahmen Klick in die Bildmitte) |
| `object` | Liste von Liste von Zahl | nein | object: Objekt-Saaten; ai: Klicks auf das Objekt |
| `background` | Liste von Liste von Zahl | nein | object: Hintergrund-Saaten; ai: Klicks auf den Hintergrund |
| `tolerateLightness` | true/false | nein | object, brush: Helligkeit schwächer gewichten (Schatten, Glanz) |
| `strokes` | Liste von Liste von Liste von Zahl | nein | brush: Striche als Punktfolgen; mindestens einer muss das Objekt umschließen |
| `radius` | Zahl | nein | brush: Pinselradius in Bildpixeln (Standard 8) |
| `refine` | true/false | nein | brush: Rand im Band seitenbewusst verfeinern (Standard false; ai: immer) |
| `wheels` | true/false | nein | brush, ai: Räder als Kreise und Bodenlinie (Fahrzeug in Seitenansicht; Standard false) |
| `path` | Liste von Liste von Liste von Zahl | nein | path: geschlossene Züge, je mindestens 3 Anker |
| `snap` | true/false | nein | path: Anker über Kantenwege verbinden (Standard true) |
| `select` | Liste von Liste von Zahl | nein | nur Teile, die einen dieser Punkte enthalten |
| `keep` | `all` \\| `largest` | nein | Standardauswahl ohne select (Standard all; object, ai: largest) |
| `fillHoles` | true/false | nein | Löcher weglassen (Standard false; object, ai: true) |
| `holes` | Liste von Liste von Zahl | nein | Punkte in Löchern: kehren fillHoles je Loch um |
| `maxNodes` | Ganzzahl | nein | Knotenobergrenze über alle gewählten Teile (Toleranz wird bis 8 px erhöht) |
| `levelGround` | true/false | nein | längste untere Hüllkante waagerecht drehen (0,2° … 15°) |
| `smooth` | true/false | nein | Konturen glätten (Task_80): Geraden als Strecken, Kurven G1-stetig bzw. als Kreisbögen, Ecken scharf; Toleranz = detail (Dialog: 4 px). Standard false = Kurvenanpassung aus Task_45 |
| `channel` | `luma` \\| `alpha` \\| `color` | nein | Kanal: luma = dunkel ist Vordergrund (Standard), alpha = deckend, color = weit weg von color |
| `color` | Text | nein | Hintergrundfarbe #rrggbb für channel color (Standard #ffffff) |
| `threshold` | Zahl | nein | Schwelle 0…1 auf dem Kanal (Standard: automatisch nach Otsu) |
| `invert` | true/false | nein | Vorder- und Hintergrund tauschen |
| `blur` | Zahl | nein | Glättung σ in Arbeitspixeln (Standard 0,7) |
| `minArea` | Zahl | nein | Mindestfläche je Kontur als Anteil der Bildfläche (Standard 0,001) |
| `detail` | Zahl | nein | Toleranz der Kurvenanpassung in Arbeitspixeln (Standard 1; größer = weniger Knoten) |
| `maxSide` | Ganzzahl | nein | lange Seite der Arbeitsgröße in px (Standard 1024) |
| `material` | Text | nein | Material der neuen Formen (Standard: zuletzt gezeichnete Form) |
| `merge` | true/false | nein | alle Teile zu einer Form (Standard false: je Teil eine Form) |
| `dryRun` | true/false | nein | nur erkennen: Kennzahlen, Schwelle, Warnungen; nichts ändern |

```js
await heat.call("image.trace", {"id":"N2","detail":1,"dryRun":true});
```

### `image.list`

Listet Bilder und Feldgraphen; eigene Bilder mit gekürzter Quelle („data:image/png;base64,…“).

- Bearbeitung: nein
- Rückgabe: Liste der Bilder und Feldgraphen

```js
await heat.call("image.list", {});
```

## Partikel

### `particle.add`

Setzt ein Partikel (Kugel mit Durchmesser und Dichte) mit Anfangsgeschwindigkeit. Es bewegt sich unter Schwerkraft, Auftrieb und Widerstand im Fluid der Szene und stößt an Körper (Stoßzahl je Material) und andere Partikel. Mit `motion` folgt es einer vorgegebenen Bahn (linear: vx, vy; rotation: cx, cy, omega in rad/s) und kann Sensoren tragen (`sensor.attach`).

- Bearbeitung: ja
- Rückgabe: { id }

| Parameter | Typ | Pflicht | Beschreibung |
|---|---|---|---|
| `x` | Zahl \| Text mit Einheit | ja | Mittelpunkt x [m oder Text mit Einheit] |
| `y` | Zahl \| Text mit Einheit | ja | Mittelpunkt y [m oder Text mit Einheit] |
| `diameter` | Zahl \| Text mit Einheit | nein | Durchmesser (Standard 2 mm) [m oder Text mit Einheit] |
| `density` | Zahl \| Text mit Einheit | nein | Dichte (Standard 1000 kg/m³) [kg/m³ oder Text mit Einheit] |
| `vx` | Zahl \| Text mit Einheit | nein | Anfangsgeschwindigkeit x [m/s oder Text mit Einheit] |
| `vy` | Zahl \| Text mit Einheit | nein | Anfangsgeschwindigkeit y [m/s oder Text mit Einheit] |
| `restitution` | Zahl | nein | Stoßzahl (Standard 0,8) |
| `motion` | JSON | nein | vorgegebene Bewegung wie im Szenenformat |
| `temperature` | Zahl \| Text mit Einheit | nein | Temperatur (Task_39; fehlt: ohne Wärmeaustausch) [K oder Text mit Einheit] |
| `specificHeat` | Zahl | nein | spez. Wärmekapazität in J/(kg·K) (Standard 800) |
| `conductivity` | Zahl | nein | Wärmeleitfähigkeit in W/(m·K) (fehlt: keine Thermophorese) |
| `name` | Text | nein | Anzeigename (Standard: die ID) |
| `id` | Text | nein | eigene ID (Standard: P1, P2, …) |

```js
await heat.call("particle.add", {"x":"50 mm","y":"90 mm","diameter":"3 mm","density":7800});
```

### `particle.update`

Ändert Felder eines Partikels; `motion: null` entfernt die vorgegebene Bewegung.

- Bearbeitung: ja
- Rückgabe: true

| Parameter | Typ | Pflicht | Beschreibung |
|---|---|---|---|
| `id` | Text | ja | ID des Partikels |
| `name` | Text | nein | Anzeigename |
| `x` | Zahl \| Text mit Einheit | nein | Mittelpunkt x [m oder Text mit Einheit] |
| `y` | Zahl \| Text mit Einheit | nein | Mittelpunkt y [m oder Text mit Einheit] |
| `diameter` | Zahl \| Text mit Einheit | nein | Durchmesser [m oder Text mit Einheit] |
| `density` | Zahl \| Text mit Einheit | nein | Dichte [kg/m³ oder Text mit Einheit] |
| `vx` | Zahl \| Text mit Einheit | nein | Anfangsgeschwindigkeit x [m/s oder Text mit Einheit] |
| `vy` | Zahl \| Text mit Einheit | nein | Anfangsgeschwindigkeit y [m/s oder Text mit Einheit] |
| `restitution` | Zahl | nein | Stoßzahl |
| `motion` | JSON | nein | vorgegebene Bewegung oder null |
| `temperature` | Zahl \| Text mit Einheit | nein | Temperatur (Task_39; fehlt: ohne Wärmeaustausch) [K oder Text mit Einheit] |
| `specificHeat` | Zahl | nein | spez. Wärmekapazität in J/(kg·K) (Standard 800) |
| `conductivity` | Zahl | nein | Wärmeleitfähigkeit in W/(m·K) (fehlt: keine Thermophorese) |

```js
await heat.call("particle.update", {"id":"P1","vx":"0.2 m/s"});
```

### `particle.delete`

Löscht ein Partikel.

- Bearbeitung: ja
- Rückgabe: true

| Parameter | Typ | Pflicht | Beschreibung |
|---|---|---|---|
| `id` | Text | ja | ID des Partikels |

```js
await heat.call("particle.delete", {"id":"P1"});
```

### `feeder.add`

Setzt eine Partikelquelle: Strecke der Breite width um (x, y), Ausströmrichtung angle (0 = +x, −90° = nach unten), rate Partikel je s mit speed; höchstens max Partikel (Standard 500, gesamt 5000).

- Bearbeitung: ja
- Rückgabe: { id }

| Parameter | Typ | Pflicht | Beschreibung |
|---|---|---|---|
| `x` | Zahl \| Text mit Einheit | ja | Mittelpunkt x [m oder Text mit Einheit] |
| `y` | Zahl \| Text mit Einheit | ja | Mittelpunkt y [m oder Text mit Einheit] |
| `width` | Zahl \| Text mit Einheit | nein | Breite (Standard ⅕ der kürzeren Gebietsseite) [m oder Text mit Einheit] |
| `angle` | Zahl \| Text mit Einheit | nein | Richtung (Standard −90° = nach unten) [rad oder Text mit Einheit] |
| `rate` | Zahl | nein | Partikel je Sekunde (Standard 10) |
| `speed` | Zahl \| Text mit Einheit | nein | Austrittsgeschwindigkeit (Standard 0) [m/s oder Text mit Einheit] |
| `diameter` | Zahl \| Text mit Einheit | nein | Durchmesser (Standard 2 mm) [m oder Text mit Einheit] |
| `density` | Zahl \| Text mit Einheit | nein | Dichte (Standard 1000 kg/m³) [kg/m³ oder Text mit Einheit] |
| `restitution` | Zahl | nein | Stoßzahl (Standard 0,8) |
| `max` | Ganzzahl | nein | Höchstzahl |
| `temperature` | Zahl \| Text mit Einheit | nein | Temperatur der Partikel (Task_39; fehlt: ohne Wärmeaustausch) [K oder Text mit Einheit] |
| `specificHeat` | Zahl | nein | spez. Wärmekapazität in J/(kg·K) (Standard 800) |
| `conductivity` | Zahl | nein | Wärmeleitfähigkeit in W/(m·K) (fehlt: keine Thermophorese) |
| `name` | Text | nein | Anzeigename (Standard: die ID) |
| `id` | Text | nein | eigene ID (Standard: F1, F2, …) |

```js
await heat.call("feeder.add", {"x":"50 mm","y":"95 mm","rate":20});
```

### `feeder.update`

Ändert Felder einer Partikelquelle.

- Bearbeitung: ja
- Rückgabe: true

| Parameter | Typ | Pflicht | Beschreibung |
|---|---|---|---|
| `id` | Text | ja | ID der Quelle |
| `name` | Text | nein | Anzeigename |
| `x` | Zahl \| Text mit Einheit | nein | Mittelpunkt x [m oder Text mit Einheit] |
| `y` | Zahl \| Text mit Einheit | nein | Mittelpunkt y [m oder Text mit Einheit] |
| `width` | Zahl \| Text mit Einheit | nein | Breite [m oder Text mit Einheit] |
| `angle` | Zahl \| Text mit Einheit | nein | Richtung [rad oder Text mit Einheit] |
| `rate` | Zahl | nein | Partikel je Sekunde |
| `speed` | Zahl \| Text mit Einheit | nein | Austrittsgeschwindigkeit [m/s oder Text mit Einheit] |
| `diameter` | Zahl \| Text mit Einheit | nein | Durchmesser [m oder Text mit Einheit] |
| `density` | Zahl \| Text mit Einheit | nein | Dichte [kg/m³ oder Text mit Einheit] |
| `restitution` | Zahl | nein | Stoßzahl |
| `max` | Ganzzahl | nein | Höchstzahl |
| `temperature` | Zahl \| Text mit Einheit | nein | Temperatur (Task_39; fehlt: ohne Wärmeaustausch) [K oder Text mit Einheit] |
| `specificHeat` | Zahl | nein | spez. Wärmekapazität in J/(kg·K) (Standard 800) |
| `conductivity` | Zahl | nein | Wärmeleitfähigkeit in W/(m·K) (fehlt: keine Thermophorese) |

```js
await heat.call("feeder.update", {"id":"F1","rate":5});
```

### `feeder.delete`

Löscht eine Partikelquelle (ihre Partikel entfallen).

- Bearbeitung: ja
- Rückgabe: true

| Parameter | Typ | Pflicht | Beschreibung |
|---|---|---|---|
| `id` | Text | ja | ID der Quelle |

```js
await heat.call("feeder.delete", {"id":"F1"});
```

### `particle.setCollisions`

Schaltet die Stöße der Partikel untereinander ein oder aus (Standard: ein).

- Bearbeitung: ja
- Rückgabe: true

| Parameter | Typ | Pflicht | Beschreibung |
|---|---|---|---|
| `on` | true/false | ja | true = Stöße untereinander |

```js
await heat.call("particle.setCollisions", {"on":false});
```

### `particle.setCoupling`

Schaltet die Rückwirkung der Partikel ein oder aus (Task_39, Standard: aus): Wärmeaustausch und Stoßwärme gehen ins Temperaturfeld, der Widerstand als Kraft in die Strömung (Schicht = Partikeldurchmesser). Die Partikeltemperatur folgt dem Feld auch ohne Rückwirkung.

- Bearbeitung: ja
- Rückgabe: true

| Parameter | Typ | Pflicht | Beschreibung |
|---|---|---|---|
| `on` | true/false | ja | true = Rückwirkung ein |

```js
await heat.call("particle.setCoupling", {"on":true});
```

### `sensor.attach`

Hängt ein Thermometer oder Anemometer an ein Partikel (misst dann an dessen Ort) oder löst es (particle weglassen).

- Bearbeitung: ja
- Rückgabe: true

| Parameter | Typ | Pflicht | Beschreibung |
|---|---|---|---|
| `id` | Text | ja | ID des Sensors |
| `particle` | Text | nein | ID des Partikels; fehlt: lösen |

```js
await heat.call("sensor.attach", {"id":"T1","particle":"P1"});
```

## Abfragen

### `particles.read`

Aktueller Zustand aller Partikel (auch der aus Quellen): Ort (m), Geschwindigkeit (m/s), Durchmesser (m), vorgegebene Bewegung, Temperatur (K, falls gesetzt; Task_39); mit der simulierten Zeit und dem Energiestand der Kopplung (J/m: innere Energie, abgegebene Wärme, Stoßwärme, offen).

- Bearbeitung: nein
- Rückgabe: { time, particles: [{ id, x, y, vx, vy, diameter, driven, temperature? }], energy? }

```js
await heat.call("particles.read", {});
```

### `sim.status`

Laufzeitzustand: Rechenwerk (gpu/cpu, Gittergrenze), läuft, simulierte Zeit, Schritte, GPU-Zeit des letzten Rechen-Batches (`gpuMs`, ms, Entwicklerhilfe; null im CPU-Modus bzw. ohne Messung), Modus, Zeitraffer, Gitter, Schrittweite, Feldspanne, Strömung, Strahlung, Sonne, Thermostate. `warnings` listet Einschränkungen des Ergebnisses: „convectionOff“ = Leitungs-Zeitraffer bei eingeschalteter Strömung, Konvektion wird nicht gerechnet (für Konvektion `sim.setTimeMode` „transient“).

- Bearbeitung: nein
- Rückgabe: Statusobjekt (SI) mit `warnings: string[]`

```js
await heat.call("sim.status", {});
```

### `sensors.read`

Letzte Messwerte aller Sensoren (K, W/m bzw. m/s) mit der simulierten Zeit der Auswertung. Wärmestromsensoren messen die Summe aus Leitung, Enthalpiestrom der Strömung ρc_p·u·(T − T_ref) und Strahlung; `parts` nennt die Anteile (W/m).

- Bearbeitung: nein
- Rückgabe: Liste { id, name, kind, value, unit, time, parts? { conduction, advection, radiation } }

```js
await heat.call("sensors.read", {});
```

### `sensors.log`

Verlauf der Sensorwerte: json (SI) oder csv (Anzeigeeinheiten, wie der CSV-Export).

- Bearbeitung: nein
- Rückgabe: json: { time: [...], series: { id: [...] } } (Wärmestromsensoren zusätzlich `<id>.conduction`, `<id>.advection`, `<id>.radiation`); csv: Text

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

### `report.create`

Bericht der aktuellen Momentaufnahme (Szene, Körper, Materialien mit Quellen, Sensoren mit Mittel/Extremwerten, Energiebilanz, Genauigkeitsampel, Annahmen, Anhang mit Szene und CSV). Für KI-Clients: format markdown (Text in text) oder json (Modell); pdf/html/markdown liefern die Datei als Base64.

- Bearbeitung: nein
- Rückgabe: json: Berichtsmodell; sonst { fileName, mimeType, data (Base64), bytes, text? (markdown: bericht.md) }

| Parameter | Typ | Pflicht | Beschreibung |
|---|---|---|---|
| `format` | `pdf` \\| `html` \\| `markdown` \\| `json` | ja | pdf, html, markdown (ZIP mit Bildern) oder json |
| `language` | `de` \\| `en` | nein | Sprache (Standard: die der App) |
| `template` | `short` \\| `full` | nein | Vorlage: short = Kurzbericht, full = vollständig (Standard) |
| `sections` | Liste von `head` \\| `scene` \\| `bodies` \\| `materials` \\| `figures` \\| `sensors` \\| `accuracy` \\| `assumptions` \\| `notes` \\| `appendix` | nein | Abschnitte (statt der Vorlage): head, scene, bodies, materials, figures, sensors, accuracy, assumptions, notes, appendix |
| `title` | Text | nein | Titel (Standard: Simulationsbericht) |
| `author` | Text | nein | Autor |
| `notes` | Text | nein | Notizen/Fazit (reiner Text) |
| `paper` | `A4` \\| `Letter` | nein | Papierformat (Standard A4) |
| `download` | true/false | nein | zusätzlich in der App herunterladen (Download-Ordner); nicht für json |

```js
await heat.call("report.create", {"format":"json","template":"short"});
```

### `report.compare`

Vergleichsbericht über mehrere Varianten (Task_54): Kopf mit Projekt und Lauf-Einstellungen, Übersicht (Rangfolge nach der Zielgröße, Vergleichstabelle mit Δ zur Bezugsvariante, bester Wert markiert), je Variante Notiz, Herkunft, Änderungen, Feldbild (gemeinsame Farbskala), Kennwerte, Bilanz und Genauigkeitsampel, Differenzfelder, Sensorgraphen über alle Varianten, Annahmen, Anhang (Projektdatei und Vergleichs-CSV). Werte = case.compare. Veraltete oder nicht gerechnete Varianten werden markiert (vorher case.run).

- Bearbeitung: nein
- Rückgabe: json: Berichtsmodell (kind compare); sonst { fileName, mimeType, data (Base64), bytes, text? (markdown: bericht.md) }

| Parameter | Typ | Pflicht | Beschreibung |
|---|---|---|---|
| `format` | `pdf` \\| `html` \\| `markdown` \\| `json` | ja | pdf, html, markdown (ZIP mit Bildern) oder json |
| `ids` | Liste von Text | nein | Varianten in dieser Reihenfolge (mindestens zwei; Standard: gespeicherte Auswahl, sonst alle) |
| `reference` | Text | nein | Bezugsvariante (Standard: gespeicherte, wenn gewählt, sonst die erste) |
| `fields` | Liste von `temperature` \\| `energy` \\| `speed` \\| `vorticity` \\| `marker` \\| `humidity` \\| `mixingRatio` \\| `dewPoint` | nein | Task_85: Größen für den Bildvergleich und die Differenzbilder (Standard: gespeicherte Auswahl, sonst temperature; leer = keine Bilder). Größen ohne Ergebnisfeld erscheinen als Hinweis. |
| `groups` | Liste von `field` \\| `body` \\| `sensor` \\| `balance` \\| `metric` | nein | Kennwert-Gruppen der Tabelle: field, body, sensor, balance, metric (Standard: gespeicherte Auswahl, sonst alle) |
| `sensors` | Liste von Text | nein | Sensoren der Gruppe sensor (Standard: gespeicherte Auswahl, sonst alle) |
| `target` | Text | nein | Zielgröße für die Rangfolge: Zeilenschlüssel wie bei case.compare (field.max, sensor.<id>, …) |
| `direction` | `min` \\| `max` | nein | Richtung der Zielgröße: min = kleiner besser (Standard), max = größer besser |
| `language` | `de` \\| `en` | nein | Sprache (Standard: die der App) |
| `template` | `short` \\| `full` | nein | short = nur Übersicht, full = vollständig (Standard) |
| `sections` | Liste von `head` \\| `overview` \\| `images` \\| `cases` \\| `differences` \\| `sensors` \\| `optimization` \\| `assumptions` \\| `notes` \\| `appendix` | nein | Abschnitte (statt der Vorlage): head, overview, images, cases, differences, sensors, optimization, assumptions, notes, appendix |
| `title` | Text | nein | Titel (Standard: Variantenvergleich) |
| `author` | Text | nein | Autor |
| `notes` | Text | nein | Notizen/Fazit (reiner Text) |
| `paper` | `A4` \\| `Letter` | nein | Papierformat (Standard A4) |
| `download` | true/false | nein | zusätzlich in der App herunterladen (Download-Ordner); nicht für json |

```js
await heat.call("report.compare", {"format":"markdown","target":"field.max","direction":"min","template":"short"});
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

### `guide.read`

Anleitungen für KI-Modelle: Arbeitsablauf, Urteil und Fallstricke, die in den Beschreibungen der Kommandos fehlen. Vor dem ersten Schritt einer Aufgabe die passende Anleitung ganz lesen. Anleitungen: simulate – immer zuerst: von der Aufgabe zur geprüften Zahl; flow – sobald sich ein Fluid bewegt oder Strahlung, Sonne, Feuchte oder Partikel mitspielen; drawing – für Formen jenseits von Rechteck und Ellipse, SVG-Import oder ein Bild als Vorlage; compare – für Vergleiche von Varianten, Optimierung, Parameterstudie oder einen Bericht; reference – abschnittsweise bei Bedarf: JSON-Formen, Antwortgrößen, Fehlermeldungen. Ohne topic: Übersicht mit Abschnitten und ungefähren Kosten in Token. Abschnitte, die erst später gebraucht werden, nennt later mit dem Zeitpunkt; dann einzeln mit section lesen.

- Bearbeitung: nein
- Rückgabe: ohne topic { guides: [{ topic, title, when, tokens, sections }] }, sonst { topic, title, section?, tokens, text (Markdown), later?, note? }

| Parameter | Typ | Pflicht | Beschreibung |
|---|---|---|---|
| `topic` | Text | nein | Anleitung: simulate, flow, drawing, compare, reference; ohne: Übersicht |
| `section` | Text | nein | ein Abschnitt der Anleitung nach seiner Überschrift (auch ohne Nummer oder ein eindeutiger Teil davon); nur mit topic |

```js
await heat.call("guide.read", {});
```

### `commands.list`

Katalog aller Kommandos mit Beschreibung und Parameterschema (JSON-Schema).

- Bearbeitung: nein
- Rückgabe: Liste { name, group, summary, params, returns, edit }

```js
await heat.call("commands.list", {});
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

### `sim.heatBrush`

Wärmetropfer (wie Werkzeug „Wärme“): heizt (power > 0) bzw. kühlt (power < 0) eine Kreisfläche, solange er gesetzt ist und die Simulation läuft; eigener Bilanzposten, nicht in der Historie. Ohne x/y: aus.

- Bearbeitung: nein
- Rückgabe: { x, y, radius, power } oder null (aus)

| Parameter | Typ | Pflicht | Beschreibung |
|---|---|---|---|
| `x` | Zahl \| Text mit Einheit | nein | Mittelpunkt x [m oder Text mit Einheit] |
| `y` | Zahl \| Text mit Einheit | nein | Mittelpunkt y [m oder Text mit Einheit] |
| `radius` | Zahl \| Text mit Einheit | nein | Radius (Standard 5 % der kürzeren Gebietsseite) [m oder Text mit Einheit] |
| `power` | Zahl \| Text mit Einheit | nein | Leistung je Meter Tiefe, negativ = kühlen (Standard 200 W/m) [W/m oder Text mit Einheit] |

```js
await heat.call("sim.heatBrush", {"x":"50 mm","y":"30 mm","radius":"5 mm","power":100});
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

### `history.list`

Verlauf (Task_26): gespeicherte Zustände im Ringpuffer mit simulierter Zeit, gewählter Eintrag (`cursor`, null = Gegenwart), Spanne und Speicher. `supported: false` mit `reason` (off, budget, unavailable), wenn der Verlauf aus ist.

- Bearbeitung: nein
- Rückgabe: { supported, reason?, entries: [{ id, time, stepCount, jump? }], cursor, span, usedBytes, budgetBytes }

```js
await heat.call("history.list", {});
```

### `history.seek`

Spult im Pausenzustand auf einen gespeicherten Zustand (`entry`) oder den nächstgelegenen zu einer Zeit (`time`, rastet ein). Danach liefern sim.status, sensors.read, balance.get und view.image diesen Zeitpunkt; sim.start rechnet von dort weiter und verwirft die spätere Zukunft.

- Bearbeitung: nein
- Rückgabe: { id, time, stepCount, jump? }

| Parameter | Typ | Pflicht | Beschreibung |
|---|---|---|---|
| `time` | Zahl \| Text mit Einheit | nein | Zielzeit (rastet ein) [s oder Text mit Einheit] |
| `entry` | Ganzzahl | nein | Eintrag (id aus history.list) |

```js
await heat.call("history.seek", {"time":0});
```

### `history.step`

Im Pausenzustand einen Eintrag zurück (-1) oder vor (1); `big` springt zehn Einträge (begrenzt auf Anfang/Ende).

- Bearbeitung: nein
- Rückgabe: { id, time, stepCount, jump? }

| Parameter | Typ | Pflicht | Beschreibung |
|---|---|---|---|
| `direction` | Ganzzahl | ja | -1 zurück, 1 vor |
| `big` | true/false | nein | großer Sprung (zehn Einträge) |

```js
await heat.call("history.step", {"direction":-1});
```

### `view.setMaterials`

Materialdarstellung auf dem Feld ein- oder ausschalten (Saum in Materialfarbe + Muster; Browser-Einstellung, nicht in der Szene).

- Bearbeitung: nein
- Rückgabe: { visible }

| Parameter | Typ | Pflicht | Beschreibung |
|---|---|---|---|
| `visible` | true/false | ja | true = anzeigen (Standard der App) |

```js
await heat.call("view.setMaterials", {"visible":true});
```

### `view.get`

Ansicht der App (Task_42): dargestelltes Feld, Farbskala, Bereich der angezeigten Größe ("auto" oder { min, max } in SI der Größe, Temperatur in K), scales = alle festen Farbskalen der Szene je Größe (Task_83), Isothermen und Abstand, Wärmestrompfeile, Overlays (Schalter über dem Feld) und Temperatureinheit. Feste Skalen gehören zur Szene, alles andere ist Browser-Einstellung.

- Bearbeitung: nein
- Rückgabe: { field, colormap, range, scales, isotherms, isoStep, arrows, arrowMode, overlays, unit }

```js
await heat.call("view.get", {});
```

### `view.set`

Ansicht ändern (Task_42, wie die Ansichtsbefehle von Skripten): nur die genannten Teile. range = "auto" oder { min, max } für die angezeigte Größe (nach einem Feldwechsel im selben Aufruf; SI der Größe, Temperatur und Geschwindigkeit auch als Text mit Einheit); scales = { Größe: "auto" | { min, max } } für temperature, energy (J/m³), speed (m/s), vorticity (1/s), marker (0…1), humidity (0…1), mixingRatio (kg/kg), dewPoint (K). Feste Skalen werden in der Szene gespeichert (ein Schritt der Historie, Task_83); overlays = { Name: true|false } für materials, tracers, streamlines, fluxLines, velocityArrows, rulers, grid, viewFactors, sunRays; unit = Temperatureinheit der Anzeige (°C, K, °F). Liefert die neue Ansicht.

- Bearbeitung: nein
- Rückgabe: wie view.get

| Parameter | Typ | Pflicht | Beschreibung |
|---|---|---|---|
| `field` | `temperature` \\| `speed` \\| `vorticity` \\| `material` \\| `energy` | nein | dargestelltes Feld |
| `colormap` | `inferno` \\| `viridis` \\| `cividis` \\| `waermebild` \\| `graustufen` | nein | Farbskala |
| `range` | JSON | nein | "auto" oder { min, max } der angezeigten Größe |
| `scales` | JSON | nein | feste Farbskalen je Größe: { temperature: { min, max } \| "auto", speed: …, … } |
| `isotherms` | true/false | nein | Isothermen zeigen |
| `isoStep` | JSON | nein | "auto" oder 0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50 |
| `arrows` | true/false | nein | Wärmestrompfeile zeigen |
| `arrowMode` | `linear` \\| `log` | nein | Pfeillänge |
| `overlays` | JSON | nein | Schalter über dem Feld |
| `unit` | `°C` \\| `K` \\| `°F` | nein | Temperatureinheit der Anzeige |

```js
await heat.call("view.set", {"colormap":"graustufen","range":{"min":"20 °C","max":"80 °C"},"overlays":{"grid":true}});
```
