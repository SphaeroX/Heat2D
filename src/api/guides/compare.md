# Varianten, Optimierung, Berichte

Leitsatz: **Ausgangsfall absichern, genau eine Sache ändern, alle Fälle unter gleichen Bedingungen rechnen und einen Unterschied nur nennen, wenn er größer ist als der Rechenfehler.** Eine Variante erbt jeden Fehler ihrer Vorlage; wie der Ausgangsfall entsteht, steht in `guide_read { "topic": "simulate" }`.

## 1. Wann Varianten

- **Variante**, sobald zwei Zustände nebeneinander stehen sollen (mit und ohne Dämmung, Kupfer statt Stahl). Wer dieselbe Szene nacheinander ändert, verliert den alten Stand.
- **Direkt ändern**, solange der Ausgangsfall noch nicht stimmt. **Studie oder Optimierung** (`optimize_run`) ab etwa fünf Werten derselben Größe.
- **Alle Werkzeuge zum Bearbeiten, Rechnen und Messen wirken auf die aktive Variante.** Vor jeder Änderung `case_list {}` prüfen, der Nutzer kann selbst umschalten.
- `case_add` macht die Kopie aktiv. IDs von Formen und Sensoren bleiben gleich, darauf beruhen Tabelle und Diff: Formen ändern, nicht löschen und neu anlegen.
- `case_select` beginnt bei t = 0; festgehaltene Ergebnisse bleiben. `edit_undo` wirkt nur in der Historie der aktiven Variante.
- `scene_load` ersetzt nur die Szene der aktiven Variante, `project_load` **alle** Varianten.

## 2. Vorgehen

1. **Ausgangsfall fertig machen:** Geometrie, Gitter, Ränder, Materialien, alle Sensoren. Rechnen, Bilanz und Gitter prüfen, mit `case_rename` nach dem Inhalt benennen.
2. **Kopieren, genau eine Sache ändern:** `case_add` mit `name` und `note`. Jede Variante wieder vom Ausgangsfall ableiten (`from`), sonst mischen sich die Einflüsse.
3. **Änderung prüfen:** `case_diff {}` gegen die Vorlage. Steht dort mehr als geplant, zurücknehmen (`edit_undo`, für Formen `case_revert`). `count` 0 heißt: Die Änderung landete woanders.
4. **Rechnen:** `case_setRunSettings`, dann `case_run { "all": true }`. `status` jeder Variante lesen: Der Aufruf meldet auch Erfolg, wenn eine `failed` ist.
5. **Auswerten:** `case_results {}` (Ampel, `steady`, `grid`), dann `case_compare`.

```calls
// Ausgangsfall: beheizter Block auf einer gekühlten Platte
material_set { "key": "stahl", "material": { "name": "Stahl", "k": 50, "rho": 7850, "cp": 490, "phase": "solid" } }
material_set { "key": "kupfer", "material": { "name": "Kupfer", "k": 400, "rho": 8960, "cp": 385, "phase": "solid" } }
scene_update { "changes": { "grid": { "nx": 100, "ny": 50 } } }
scene_setBoundary { "side": "south", "type": "dirichlet", "T": "20 °C" }
shape_add { "id": "platte", "kind": "rect", "x": "50 mm", "y": "5 mm", "width": "80 mm", "height": "10 mm", "material": "stahl" }
shape_add { "id": "block", "kind": "rect", "x": "50 mm", "y": "15 mm", "width": "20 mm", "height": "10 mm", "material": "kupfer", "role": { "kind": "heater", "power": 500 } }
case_rename { "id": "C1", "name": "Platte Stahl" }
// Variante: nur das Material der Platte
case_add { "from": "C1", "name": "Platte Kupfer", "note": "Einfluss der Plattenleitfähigkeit" }
shape_update { "id": "platte", "material": "kupfer" }
case_diff {}
case_setRunSettings { "kind": "steady", "mode": "interactive" }
case_run { "all": true }
case_results {}
case_compare { "reference": "C1", "groups": ["body"], "directions": { "body.block.max": "min" } }
```

### Lauf-Einstellungen (gelten für alle Varianten)

- `steady`: Endzustand direkt; nur reine Wärmeleitung mit Temperaturbezug (feste Temperatur oder Konvektionsrand). Mit Strömung, Strahlung, Sonne oder Thermostat `duration` nehmen: Der Lauf schlägt sonst fehl. **Nur Strömung im CPU-Modus meldet `computed`**, gerechnet ist dann allein die Leitung.
- `duration`: jede Variante ab t = 0 gleich lang. Für den Endzustand zählt die **trägste**. Abschätzung für einen Körper, der über h kühlt: τ ≈ ρ·c_p·V/(h·A), Dauer etwa 5 τ. Probe: Dauer verdoppeln, die Zielgrößen dürfen sich kaum ändern.
- Zeitraffer und Zeit-Betriebsart der App gelten bei `duration` weiter. Vorher `sim_status {}`: `speed` soll `max` sein (`sim_setSpeed { "speed": "max" }`); `timeMode` `conduction` hält die Strömung an.
- `interactive` zum Erkunden, `accurate` für Zahlen, die weitergegeben werden.

### Während und nach dem Lauf

- Nach `case_run` steht die vorher aktive Variante **bei t = 0**: `sensors_read`, `balance_get`, `view_image` und `report_create` zeigen den Anfangszustand. Werte aus `case_results` und `case_compare` nehmen; für ein Bild die Variante wählen und mit `sim_solveSteady` oder `sim_runFor` neu rechnen.
- Der Server wartet höchstens 600 s („Heat2D antwortet nicht“), dein Client vielleicht kürzer; die App rechnet weiter. Nicht neu starten, sondern später `case_results {}` lesen. Lange Varianten einzeln mit `ids` rechnen, abbrechen mit `case_cancel`.
- Solange gerechnet wird, nichts bearbeiten: Die App schaltet die aktive Variante um, die Änderung träfe die falsche.

## 3. Gleiche Bedingungen

- Gebiet, Gitter, Ränder und Sensoren **vor dem Kopieren** festlegen. Spätere Korrekturen gelten nur in der aktiven Variante und müssen überall wiederholt werden.
- Braucht eine Variante ein feineres Gitter (dünne Schicht), bekommen es alle.
- **Ein Sensor steht fest im Raum.** Bewegt die Variante den Körper, misst er vielleicht nur noch Luft. Dann `body.<id>.max` oder `body.<id>.mean` vergleichen, sie wandern mit. Sie zählen alle Zellen im Umriss, auch von einer oberen Form überdeckte.

| Status | Bedeutung | Tun |
|---|---|---|
| `current` | passt zu Szene und Lauf-Einstellungen | verwenden |
| `stale` | Szene (auch ein Sensor) oder Lauf-Einstellungen geändert, alte Werte bleiben sichtbar, **auch wenn der neue Lauf fehlschlägt** | neu rechnen, dabei `failed` in der Antwort beachten |
| `missing` | noch kein Ergebnis: nie gerechnet, oder jeder Lauf schlug fehl | rechnen, `error` aus `case_run` lesen |

Namen, Notizen und feste Farbskalen machen nichts veraltet. `case_run` überspringt Aktuelles (`skipped`); `force` nur, wenn sich etwas außerhalb der Szene änderte, etwa die Zeit-Betriebsart.

## 4. Vergleichen und beurteilen

| Zeilenschlüssel | Wert |
|---|---|
| `field.max`, `field.mean`, `field.min` | ganzes Gebiet samt Hintergrund, K |
| `body.<id>.max`, `body.<id>.mean` | Körper, K |
| `sensor.<id>` | Endwert in der Einheit des Sensors |
| `balance.supplied`, `balance.removed`, `balance.relError` | Mittel über den Lauf in W/m, Fehler als Anteil; **fehlen nach `steady`** |
| `metric.<Name>` | `Ra`, `Re`, `Pr`, `Gr`, `umax`, `Nu.<Sensor>`; nur mit Strömung |

- Wärmestrom im Endzustand: `heatFlux`-Sensor, nicht `balance.removed`.
- Richtung `min`, `max` oder `neutral` (Standard, dann ist `best` leer). `case_setCompare` speichert Bezug und Richtungen und **ersetzt** dabei alle früheren Angaben.
- `delta` = Variante − Bezug. **`rel` bei Temperaturen nicht zitieren**, es bezieht sich auf Kelvin. Stattdessen die Übertemperaturen T − T_Umgebung ins Verhältnis setzen.

### Wann ein Unterschied zählt

- **Gitterprobe:** Bezug und beste Variante mit doppelt feinem Gitter rechnen. Faustregel: Der Unterschied soll mindestens dreimal so groß sein wie seine Verschiebung durch das Gitter; sonst lautet die Aussage „kein belastbarer Unterschied“.
- **Bilanzfehler** deutlich unter dem relativen Unterschied der Wärmeströme. Ampel `interactive`: unter 10⁻⁴ gut, ab 10⁻² rot; `accurate`: unter 10⁻⁵ gut, ab 10⁻³ rot.
- **Zellen über den dünnsten Körper:** `interactive` gut ab 10, rot unter 2; `accurate` gut ab 20, rot unter 5.
- Nach `steady` fehlt die Bilanz; `accuracy.level` `none` heißt „nicht bewertet“, nicht „gut“. `steady: false` im Ergebnis eines stationären Laufs heißt: nicht konvergiert.
- Beim Bericht an den Nutzer Bezug, Bedingung (stationär oder Dauer), Gitter und Unsicherheit nennen.

### Bilder vergleichbar machen

Automatische Farbskalen passen sich jedem Bild an und verstecken Unterschiede. Vor `view_image` eine feste Skala setzen und auf vorhandene Varianten übertragen; neue erben sie von der Vorlage:

```calls app
view_set { "scales": { "temperature": { "min": "20 °C", "max": "80 °C" } } }
case_applyColorScales {}
view_image {}
```

### Antworten klein halten

- `case_compare` mit `groups` und `ids` ist am billigsten, `format` `csv` noch kompakter. `case_results` ohne `full`: Bilder und Felder kosten bis 512 KiB je Variante.
- `project_get` enthält alle Szenen **samt Ergebnissen**, schnell über 100 000 Zeichen. Zum Überblick `case_list`, zum Lesen einer Szene `scene_get`. Für `project_load` müsstest du das ganze Projekt als Parameter schreiben; Speichern und Öffnen dem Nutzer in der App überlassen.

## 5. Optimierung und Parameterstudie
<!-- read when: vor dem ersten optimize_run -->

`optimize_run` rechnet Kandidaten aus einer Ausgangsvariante, jeden als vollen Lauf mit den Einstellungen aus `case_setRunSettings`. Die Ausgangsvariante bleibt unverändert.

- **`study`** zeigt den Verlauf: 1–3 Größen, volles Raster mit `levels` Stufen (Standard 5); über 200 Läufe nur mit `maxEvaluations` (höchstens 1000).
- **`optimize`** sucht den besten Punkt, 1–6 Größen, und findet nur ein **lokales** Optimum. Gegenmittel: vorher eine grobe Studie, anderer `start`, bei 2–6 Größen `restarts`.
- **Budget** = Zahl der Läufe: Standard 25 bei einer Größe, 20·(n+1) bei n Größen (höchstens 400); mindestens 8 bzw. 3·(n+1), mal Zahl der Materialkombinationen (höchstens 24). Dauer ≈ ein Lauf × Budget: grob erkunden, den Gewinner fein nachrechnen.

### Aufgabe formulieren

In `variables`, `objective` und `constraints` stehen **reine SI-Zahlen** (m, K, rad, W/m). Text wie "40 mm" wird abgelehnt („Grenzen lo und hi fehlen“).

| `target` | Hinweis |
|---|---|
| `{ "kind": "x", "shapes": ["a", "b"] }`, auch `y` | gemeinsamer Versatz, Wert = Mittelpunkt der ersten Form |
| `{ "kind": "width", "shape": "a" }`, auch `height`, `rotation`, `scale` | wächst um den Mittelpunkt, Kanten wandern; `scale` ist ein Faktor |
| `{ "kind": "power", "shape": "a" }`, auch `temperature` | Rolle `heater` bzw. `fixed` |
| `{ "kind": "wall", "shape": "a" }`, auch `fillLevel` (0…1) | nur Behälter |
| `{ "kind": "material", "shapes": ["a"], "options": ["stahl", "kupfer"] }` | Schlüssel der Szene, ohne `lo`/`hi`, Wert = Index |
| `{ "kind": "boundary", "side": "south", "field": "h" }`, auch `Tinf`, `T` | Rand `robin`, für `T` `dirichlet` |
| `{ "kind": "materialValue", "material": "stahl", "field": "k" }`, auch `rho`, `cp`, `emissivity` | wirkt auf alles aus diesem Material |

- **Ziel:** ein Zeilenschlüssel mit `sense` `min`, `max` oder `target` (Sollwert in `target`). Wandert der Körper, `body.<id>.max` statt eines Sensors.
- **`balance.*` braucht `duration`.** Nach `steady` fehlt die Zeile und jede Auswertung ist ungültig.

```calls
// Wo bleibt der Heizer am kühlsten? Kühlung links und, schwächer, rechts
material_set { "key": "alu", "material": { "name": "Aluminium", "k": 200, "rho": 2700, "cp": 900, "phase": "solid" } }
scene_setBoundary { "side": "west", "type": "robin", "h": 1000, "Tinf": "20 °C" }
scene_setBoundary { "side": "east", "type": "robin", "h": 500, "Tinf": "20 °C" }
shape_add { "id": "platte", "kind": "rect", "x": "50 mm", "y": "10 mm", "width": "100 mm", "height": "20 mm", "material": "alu" }
shape_add { "id": "heizer", "kind": "rect", "x": "50 mm", "y": "25 mm", "width": "15 mm", "height": "10 mm", "material": "alu", "role": { "kind": "heater", "power": 500 } }
case_setRunSettings { "kind": "steady" }
optimize_run { "method": "study", "variables": [{ "target": { "kind": "x", "shapes": ["heizer"] }, "lo": 0.01, "hi": 0.09, "levels": 5 }], "objective": { "key": "body.heizer.max", "sense": "min" } }
optimize_run { "variables": [{ "target": { "kind": "x", "shapes": ["heizer"] }, "lo": 0.01, "hi": 0.09 }], "objective": { "key": "body.heizer.max", "sense": "min" }, "constraints": [{ "key": "body.platte.max", "op": "<=", "limit": 353.15 }], "budget": 12 }
// Bester Punkt knapp neben lo: Die Bereichsgrenze bestimmt mit. Nachbarwerte springen um bis zu 0,1 K, das ist Gitterrauschen
optimize_adopt { "name": "Heizer optimal" }
```

### Lauf und Ergebnis

- Der Aufruf antwortet **erst am Ende**. Läuft er in die Zeitgrenze, rechnet die App weiter: `optimize_status {}` abfragen, bis `running` `false` ist. Bis dahin nichts bearbeiten, aktiv ist eine Hilfsvariante, die am Ende verschwindet. `optimize_cancel` beendet, fertige Auswertungen bleiben.
- `reason`: `resolution` = fertig bis zur Rasterweite; `budget` = aufgebraucht, dieselbe Aufgabe mit `resume` fortsetzen (gerechnete Punkte kosten nichts); `infeasible` = kein zulässiger Punkt. `best` ist auch dann gesetzt: `feasible` dieser Auswertung prüfen.
- **Feinheitsgrenze:** Längen und Lagen laufen auf Viertelzellen. `diagnosis` mit `gridLimited: true` heißt flaches Optimum, keine genauere Lage angeben. Für mehr Feinheit das Gitter verfeinern, nicht `step` verkleinern.
- **Rote Ampel zählt nicht** (`invalid`, „rote Ampel“); meist ist ein Körper zu dünn für das Gitter. Gitter verfeinern; `countRed` nur zum Erkunden und mit Hinweis.
- Liegt das Optimum am Rand des Bereichs, bestimmt die Grenze das Ergebnis: erweitern oder so berichten.
- `optimize_adopt` legt den besten Punkt (oder `count` beste) als neue Variante an, die aktive bleibt. Verfügbar ist nur der **letzte** Lauf. Auch hier steht die aktive Variante nach dem Lauf bei t = 0. Danach fein in `accurate` nachrechnen und mit dem Ausgangsfall vergleichen.

## 6. Berichte
<!-- read when: vor dem ersten Bericht -->

- `report_create` zeigt den **aktuellen Zustand der aktiven Variante**; nach `case_run` also erst neu rechnen.
- `report_compare` nutzt die festgehaltenen Ergebnisse von mindestens zwei Varianten und rechnet nichts; Veraltetes ist markiert, vorher `case_run { "all": true }`. Eine Rangfolge gibt es nur mit `target`.

| Format | Was du bekommst |
|---|---|
| `markdown` | lesbaren Text und eine ZIP-Datei mit Bildern und Anhängen; Standardwahl |
| `json` | Modell mit SI-Werten, Bilder nur als Maße. Bei `report_compare` hängt **auch mit `short`** die ganze Projektdatei daran: stattdessen `case_compare` |
| `html`, `pdf` | nur die Datei, keinen Text für dich |

- Dein Urteil mit Bedingungen und Unsicherheit gehört in `notes` (reiner Text).
- `download` legt die Datei in den Download-Ordner des Nutzers; der sichere Weg zur PDF-Datei, nur auf Wunsch setzen.

```calls app
report_compare { "format": "markdown", "template": "short", "target": "field.max", "direction": "min" }
```

## 7. Warnzeichen

| Beobachtung | Ursache und Abhilfe |
|---|---|
| Zwei Varianten völlig gleich | Änderung in der falschen Variante, `case_diff` zeigt `count` 0 |
| Nach `case_run` überall Anfangstemperatur | normal, t = 0; `case_results` lesen |
| `failed`, „Stationäres Problem ist singulär“ | feste Temperatur oder Konvektionsrand fehlt |
| `failed`, „Stationär lösen“ nicht möglich | Strömung, Strahlung, Sonne oder Thermostat: `duration` |
| Zeile nur in manchen Spalten gefüllt | Körper oder Sensor fehlt dort oder hat eine andere ID |
| Rangfolge dreht sich mit der Dauer | nicht eingeschwungen: länger rechnen oder den Zeitpunkt nennen |
| Lauf mit `duration` dauert ewig | Zeitraffer nicht auf `max` |
| Alle Auswertungen `invalid` | `reason` lesen: Kennwert fehlt, rote Ampel, nicht konvergiert |

Weitere Meldungen: `guide_read { "topic": "reference", "section": "5. Fehlermeldungen" }`.
