# Projekt-Dateiformat (JSON, Version 1)

> Wann lesen: bevor du Projekte mit Varianten (Fälle, Task_50), ihr Dateiformat, die Kommandos `case.*`/`project.*` oder die Variantenleiste änderst. Umsetzung: `src/core/project/` (`types.ts`, `project.ts`, `serialize.ts`, `session.ts`, kein DOM); Szenen in den Varianten folgen [scene-format.md](scene-format.md).

## Grundsätze

- Ein **Projekt** hat einen Namen, eine geordnete Liste von **Varianten** (Fällen) und eine aktive Variante. Jede Variante hält eine vollständige Szene (Szenenformat v1).
- Datei: JSON-Objekt, Endung `.heat2d-project.json`, MIME `application/json`, UTF-8, Einheiten SI wie in der Szenendatei.
- Strikte Prüfung wie bei Szenen: unbekannte oder fehlende Felder, falsche Typen, doppelte IDs, unbekannte oder zyklische `basedOn`, unbekannte `active` werden abgelehnt. Fehlerpfade reichen bis in die Szene (`cases[1].scene.shapes[0].geometry.width: …`).
- Rundreise: `parseProject(serializeProject(p))` ergibt dasselbe Projekt; `serializeProject` ist deterministisch (2 Leerzeichen, `\n` am Ende, feste Feldreihenfolge).
- Eine **Szenendatei** lädt als Projekt mit einer Variante (`projectFromScene`: ID `C1`, Name `A`); `parseProjectOrScene` erkennt beide Formate an `format`. Ein Projekt mit einer Variante speichert die App weiter als Szenendatei.

## Aufbau

```json
{
  "format": "heat2d-project",
  "version": 1,
  "sceneVersion": 1,
  "units": { "length": "m", "angle": "rad", "temperature": "K", … },
  "name": "Wanddämmung",
  "active": "C2",
  "cases": [
    { "id": "C1", "name": "A", "note": "", "scene": { … } },
    { "id": "C2", "name": "dicker", "note": "Wand 2 cm", "basedOn": "C1", "scene": { … } },
    { "id": "C3", "name": "Z = 120 mm", "note": "", "basedOn": "C1",
      "origin": { "kind": "mesh-slice", "model": { "name": "auto.stl", "checksum": "3f2a…" }, "axis": "z",
                  "position": 120, "unit": 0.001, "matrix": [0.0012, 0, 0, 0.0012, 0.01, 0.02], "shapes": ["path-3"] },
      "scene": { … } }
  ],
  "models": [ { "checksum": "3f2a…", "name": "auto.stl", "vertices": 1234, "triangles": 2464,
                "precision": "f32", "positions": "<Base64>", "indices": "<Base64>" } ]
}
```

| Feld | Typ | Bedeutung |
|---|---|---|
| `format` | `"heat2d-project"` | Formatkennung |
| `version` | Ganzzahl | Version des Projektformats (1). Ältere Versionen laufen durch `PROJECT_MIGRATIONS`. |
| `sceneVersion` | Ganzzahl ≤ aktuelle Szenenversion | Version der eingebetteten Szenen; jede Szene läuft durch die Szenen-Migrationen (`migrateScene`). |
| `units` | Objekt | genau `SCENE_UNITS` (wie Szenendatei) |
| `name` | Text | Projektname (Dateiname beim Speichern) |
| `active` | Text | ID der aktiven Variante, muss in `cases` stehen |
| `run` | Objekt, optional (Task_52) | Lauf-Einstellungen für „Variante rechnen“: `{ kind: "steady" \| "duration", duration?, mode: "interactive" \| "accurate" }`; `duration` (s, > 0) nur und genau bei `duration`. Fehlt: stationär, Interaktiv. |
| `compare` | Objekt, optional (Task_52) | Vergleichsansicht: `reference` (Text, ID der Bezugsvariante; fehlt oder unbekannt → erste), `directions` (`{ Zeilenschlüssel: "min" \| "max" \| "neutral" }`), Task_85 `choice` (Auswahl, siehe unten) |
| `compare.choice` | Objekt, optional (Task_85) | Auswahl für Vergleichsbericht und -ansicht, jedes Feld optional (fehlt = Standard): `cases` (IDs der Berichtsvarianten in Reihenfolge; unbekannte werden übergangen, weniger als zwei bekannte → alle), `fields` (Größen der Feldbilder/Differenzbilder aus `temperature`, `energy`, `speed`, `vorticity`, `marker`, `humidity`, `mixingRatio`, `dewPoint`; Standard `["temperature"]`, leer = keine Bilder), `sensors` (Sensor-IDs für Tabelle und Kurven; Standard alle), `groups` (Kennwert-Gruppen `field`, `body`, `sensor`, `balance`, `metric`; Standard alle). Gespeichert in fester Reihenfolge ohne Doppelte; leere Auswahl entfällt. |
| `cases` | Liste, ≥ 1 Eintrag | Varianten in Leistenreihenfolge |
| `cases[i].id` | Text, eindeutig | stabile ID (`C1`, `C2` …; neue Varianten bekommen `C<max+1>`) |
| `cases[i].name` | Text | Anzeigename (Standard: nächster freier Buchstabe A, B, C …, nach Z: AA …) |
| `cases[i].note` | Text | Freitext-Notiz (leer erlaubt) |
| `cases[i].basedOn` | Text, optional | ID der Vorlage („von A“). Nur bei Kopien; zeigt auf eine vorhandene andere Variante, ohne Zyklus. |
| `cases[i].origin` | Objekt, optional | Herkunft der Variante: JSON-Objekt mit nicht leerem `kind`, übrige Werte beliebiges JSON. Wird beim Kopieren nicht vererbt. `kind: "mesh-slice"` (Task_53) wird streng geprüft, siehe „Schnitte eines 3D-Modells“. Task_55: `kind: "optimize"` (aus dem Optimierer übernommen: `evaluation` Nummer der Auswertung, `objective` Zeilenschlüssel, `value` Zielwert SI, `x` Stellgrößen SI bzw. Index der Auswahlliste); `kind: "optimize-run"` kennzeichnet die Hilfsvariante eines laufenden Optimierers (wird am Ende entfernt und nicht in der Leiste gezeigt). |
| `cases[i].scene` | Szene | wie `scene` in der Szenendatei (ohne Kopf) |
| `cases[i].result` | Objekt, optional (Task_52) | festgehaltenes Ergebnis (`CaseResult`, siehe unten); steht nach `scene`, wird beim Kopieren nicht übernommen |

| `models` | Liste, optional (Task_53) | eingebettete 3D-Modelle (siehe unten); steht nach `cases`, fehlt ohne Modelle |

Die Felder von Task_52 und Task_53 sind optional: Dateien ohne sie bleiben gültig und unverändert (kein Versionssprung).

## Schnitte eines 3D-Modells (Task_53, `src/core/project/mesh-slices.ts`, `slice-origin.ts`, `models.ts`)

Mehrere Schnitte eines Modells werden je eine Variante. **Herkunft** `origin` (streng, unbekannte Felder abgelehnt, Fehler mit Pfad `cases[i].origin.…`):

| Feld | Typ | Bedeutung |
|---|---|---|
| `kind` | `"mesh-slice"` | Kennung |
| `model` | `{ name, checksum }` | Dateiname und Prüfsumme des Modells (16 Hex-Zeichen, FNV-1a über zwei 32-Bit-Bahnen über die verschweißten Ecken als f64 LE und die Indizes als u32 LE, `meshChecksum`) |
| `axis` | `"x" \| "y" \| "z"` | Schnittachse |
| `position` | Zahl | Lage der Ebene **in Modelleinheiten** (wie im Dialog angezeigt) |
| `unit` | Zahl > 0 | Meter je Modelleinheit |
| `matrix` | 6 Zahlen | Abbildung Ebenenkoordinaten → Szene `[a, b, c, d, e, f]` (x′ = a·u + c·v + e, y′ = b·u + d·v + f) – für alle Schnitte einer Achse gleich |
| `shapes` | Liste von Texten | IDs der Schnittkörper in dieser Variante |

**Gemeinsame Einpassung:** `sliceSeries(mesh, planes, { unit, tol? })` (`src/core/mesh/series.ts`) liefert je Ebene `{ index, plane, slice, source }`; leere Ebenen stehen in `empty`. `source.frame` ist die Hülle des **Modells** in den Ebenenkoordinaten der Achse (`modelFrame`); `planImport` richtet Einpassen, Bezugsmaß und Lage an `frame` statt an der Hülle der Umrisse aus, so ergeben alle Schnitte einer Achse dieselbe Abbildung (`ImportPlan.matrix`). Ebenen gleichmäßig: `evenPositions(a, b, n, "exclude" | "include" | "centered")`.

**Operationen:** `addSliceCases(p, { from?, model, unit, items: [{ name, plane, plan }], reuseEmpty?, embed? })` → `{ project, ids }`: je Schnitt eine Variante aus der Ausgangsvariante (Standard aktiv; Gebiet, Ränder, Sensoren, übrige Körper bleiben) plus die Schnittkörper, `basedOn` = Ausgangsvariante, Name „Y = 120 mm“ (`sliceCaseName`); mit `reuseEmpty` übernimmt eine Ausgangsvariante ohne Körper und ohne Herkunft den ersten Schnitt. `revertSliceCases(current, before, ids)` nimmt eine Serie zurück (übrige Varianten behalten ihren Stand). `resliceCommand(doc, origin, plan, position)` → `{ command, origin }`: ein `batch`, das nur die Schnittkörper ersetzt (gleiche IDs und Namen, gleiche Stelle in der Zeichenreihenfolge); die Sitzung setzt Kommando und neue Herkunft mit `ProjectSession.executeWithOrigin` in **einem** Undo-Schritt. `sliceGroupOptions` übernimmt Material, Rolle und Anfangstemperatur des alten Schnittkörpers. Kein Kommando in der API (Modelldateien bräuchten einen Upload-Weg); `case.list`/`project.get` liefern die Herkunft.

**Eingebettete Modelle** (`models[i]`, streng geprüft, Pfad `models[i].…`): `checksum` (wie oben, wird beim Laden nachgerechnet; doppelte abgelehnt), `name`, `vertices`, `triangles` (ganze Zahlen ≥ 1), `precision` (`"f32"`, wenn jede Koordinate verlustfrei als float32 darstellbar ist – STL –, sonst `"f64"`), `positions` (Base64, Ecken LE), `indices` (Base64, u32 LE, jeder Index < `vertices`). Höchstens `MODEL_EMBED_MAX_BYTES` = 8 MiB Binärdaten (≈ 10,7 MB Base64); größere Modelle werden nicht eingebettet, „Schnitt neu legen“ fragt dann nach der Datei und vergleicht die Prüfsumme. Beim Löschen der letzten Variante, die ein Modell nutzt, fällt es weg (`pruneModels`). Eine Projektdatei mit eingebettetem Modell wird auch mit nur einer Variante als Projekt gespeichert.

## Ergebnisse je Variante (Task_52, `src/core/project/results.ts`)

`CaseResult` hält, was eine Rechnung der Variante ergeben hat (alle Werte SI, K):

| Feld | Bedeutung |
|---|---|
| `fingerprint` | `sceneFingerprint(scene)` der gerechneten Szene: FNV-1a (2 × 32 bit, 16 Hex-Zeichen) über kanonisches JSON (sortierte Schlüssel) **ohne Darstellungsfelder** – Szenenname, Notizen/Feldobjekte (`annotations`), Namen und Sperren von Formen, Sensornamen, Materialname/-farbe/-muster, feste Farbskalen (`colorScales`, Task_83). Jede physikalisch wirksame Änderung ändert ihn. |
| `settings` | Lauf-Einstellungen des Laufs (wie `run`) |
| `time`, `steady` | simulierte Zeit am Ende (s); stationär gelöst und konvergiert |
| `backend`, `grid` | `gpu` \| `cpu`; Rechengitter (im CPU-Modus ggf. heruntergerechnet) |
| `field` | `{ min, max, mean }` über das ganze Gebiet (Mittel flächengewichtet) |
| `bodies[]` | je Form `{ id, name, min, max, mean, cells }` über die Zellen, deren Mittelpunkt in der Form liegt (0 Zellen: Zelle am Mittelpunkt) |
| `sensors[]` | `{ id, name, kind, unit (K, W/m, m/s), value, mean, min, max, series: { t, v } }`: Endwert, zeitgewichtete Statistik über den Lauf, Zeitreihe heruntergetastet auf ≤ 200 Punkte (`null` = kein Wert); ohne Verlauf (stationär) ein Punkt |
| `balance` | `{ supplied, removed, stored, error, relError }` – mittlere Leistungen über das Bilanzfenster (W/m), `relError` null ohne Umsatz; `null` ohne Bilanzfenster (stationär gelöst) |
| `accuracy` | Ampel `{ level, checks: [{ key, level, value }] }` wie `balance.get` |
| `metrics[]` | `{ name, value }`: `Pr`, `Ra`, `Re`, `Gr`, `Nu.<Sensor>`, `umax` (nur mit gekoppelter Strömung) |
| `image` | Feldbild `{ png (Base64), width, height, colormap, minK, maxK }`, längere Seite ≤ 256 px, eigener Bereich |
| `temperature` | Feld `{ nx, ny, width, height, data }`: flächentreu gemittelt auf längere Seite ≤ 128 Zellen, `data` = Float32 Little Endian in Base64, zeilenweise `j·nx + i`, j = 0 unten |
| `fields` | optional (Task_84): Felder weiterer Größen im selben Format, Schlüssel = Anzeigegrößen mit Farbskala außer Temperatur (`RESULT_FIELD_NAMES`): `energy` ρc_p·(T − T₀) in J/m³, `speed` \|u\| in m/s, `vorticity` ω = ∂v/∂x − ∂u/∂y in 1/s, `marker` 0…1, `humidity` φ 0…1, `mixingRatio` kg/kg, `dewPoint` K (Einheiten wie `scene.colorScales`). Nur was die Laufzeit liefert: Strömung und Skalare in der GPU-Laufzeit, Energie in GPU-Laufzeit und kopflosem Rechenkern, im CPU-Modus der App keine. Zellen ohne Fluid (Markierung, Feuchte) sind NaN und zählen beim Mitteln nicht (`remapMasked`). Feuchte ohne Tauwasser-/Übersättigungsmarkierung der Ansicht. Fehlt bei älteren Ergebnissen – sie bleiben gültig (Vergleich: „kein Feld dieser Größe“). Unbekannte Schlüssel werden abgelehnt (Pfad `result.fields.<Größe>`). |

**Status** (`resultStatus(case, runSettingsOf(project))`): `current` (Fingerabdruck und Lauf-Einstellungen passen), `stale` (Szene physikalisch geändert oder andere Lauf-Einstellungen), `missing`. Bearbeiten entfernt kein Ergebnis; es wird nur veraltet.

**Größenbudget:** ein serialisiertes `result` bleibt unter `RESULT_BUDGET_BYTES` = 512 KiB (typisch < 150 KiB: Feld 128 × 64 ≈ 44 KiB Base64, Bild < 60 KiB, Reihen 200 Punkte je Sensor); Test `tests/unit/api/case-results-api.test.ts`. Die weiteren Felder (`fields`) entstehen so fein wie `temperature` (≤ 128 Zellen) und werden stufenweise gröber (`RESULT_FIELD_STEPS` 128, 96, 64, 48, 32, 24, 16 – alle Größen gleich), bis das Ergebnis ins Budget passt; passt keine Stufe, entfallen sie (`fitResultFields` in `src/api/case-results.ts`, Test mit 640 × 480 Zellen und Rauschen in `tests/unit/api/result-fields.test.ts`). `temperature`, `image`, Fingerabdruck und Status bleiben unverändert.

**Vergleich** (`src/core/project/compare.ts`): `compareTable(entries, { reference?, ids?, directions? })` → `{ reference, cases[{ id, name, status, accuracy, reference }], rows[] }`. Zeilen in fester Reihenfolge: `field.max|mean|min`, `body.<id>.max|mean`, `sensor.<id>` (Endwert), `balance.supplied|removed|relError`, `metric.<name>`; Vereinigung über die Varianten (Bezug zuerst). Je Zelle `{ value, delta = value − Bezug, rel = delta/|Bezug| (null bei Bezug 0), best }`; `best` je Richtung `min`/`max` (Gleichstand: alle), `neutral` ohne. `sortCases(table, key, order?)` (beste zuerst, ohne Wert zuletzt, stabil), `compareCsv` (Komma, Punkt als Dezimalzeichen, Wert je Variante, dann Δ und Δ % je Nicht-Bezug). **Differenzfeld** (`src/core/project/field.ts`): `differenceField(a, b)` = a − b nur bei gleichem Gebiet (sonst `{ ok: false, reason: "domain" }`), verschiedene Gitter je Achse flächentreu auf das gröbere gemittelt (`remapField`). Task_84: `resultGrid(result, größe)` liefert das Feld jeder Größe (Temperatur oder `fields`), die Vergleichsansicht bildet Feldbilder und Differenzfeld der gewählten Größe.

**Skala der Feldbilder im Vergleich** (Task_84, `compareScale` in `src/report/compare/view.ts`, auch für den Bericht gedacht): Es zählen die gezeigten Varianten mit Feld der Größe. Haben alle dieselbe feste Skala (`scene.colorScales`), gilt sie („fest“); sonst die feste Skala der **Bezugsvariante** mit Hinweis; hat der Bezug keine, der gemeinsame automatische Bereich (|u| ab 0, ω symmetrisch um 0, sonst Minimum … Maximum) – mit Hinweis, wenn eine andere Variante eine feste hat. Farbskala je Größe wie die Ansicht (`compareColormap`; Temperatur und Energie die gewählte).

**Auswahl** (Task_85, `src/core/project/compare-choice.ts`): `resolveChoice(choice)` → `{ fields, sensors (null = alle), groups }`, `decodeCompareChoice` (strenge Prüfung mit Pfad, `CompareChoiceError`), `chosenCaseIds`, `choiceTableFilter` → `compareTable(…, { groups?, sensors? })` (filtert nur Zeilen; Spalten, Bezug und Werte unverändert). Der Vergleichsbericht nutzt sie für Tabellen, CSV, Variantenabschnitte (Sensortabelle nur mit Gruppe `sensor`, Bilanz nur mit `balance`) und Sensorkurven; die Rangfolge nach der Zielgröße rechnet immer aus allen Zeilen. Der Abschnitt **Bildvergleich** (`images`) zeigt je gewählter Größe die Feldbilder aller Varianten nebeneinander mit `compareScale` (feste Skala der Szenen bzw. gemeinsamer Bereich) und einer Legende; die Differenzfelder zeigen dieselben Größen (Temperatur wie bisher einzeln, weitere als Raster). Ändern: `case.setCompare { choice }` (ersetzt wie `reference`/`directions` die gespeicherten Einstellungen), Berichtsdialog und Vergleichsansicht speichern sie dort.

## Operationen (`src/core/project/project.ts`)

Alle rein (neues Projekt, Eingabe unverändert), Fehler als `ProjectError` (API: `rejected`):

- `addCase(p, { from?, empty?, name?, note?, origin?, scene? })` → `{ project, id }`. Kopie (Standard, Vorlage `from` oder die aktive): tiefe Kopie der Szene, **IDs von Formen, Sensoren und Objekten bleiben gleich**, `basedOn = from`. `empty`: leere Szene mit den Einstellungen der Vorlage (Gebiet, Gitter, Ränder, Materialien, feste Farbskalen, ohne Formen, Sensoren, Notizen, Partikel, Verschattungen), ohne `basedOn`. `scene` setzt eine fertige Szene (Schnitte, Optimierer); hat sie keine eigenen festen Farbskalen, **erbt sie die der Vorlage** (Task_84) – neue Varianten zeigen so immer mit denselben Skalen wie ihre Vorlage. Neue Varianten stehen am Ende; die aktive bleibt.
- `renameCase` (Name nicht leer), `setCaseNote`, `setCaseScene`, `selectCase`, `moveCase(p, id, index)` (Index begrenzt).
- Task_52: `setCaseResult(p, id, result | undefined)`, `setRunSettings(p, run)` (geprüft), `setCompareSettings(p, { reference?, directions? })` (leer entfernt das Feld). `addCase` übernimmt kein `result`.
- `deleteCase`: die letzte Variante bleibt; Varianten mit `basedOn` auf die gelöschte zeigen danach auf deren Vorlage (oder verlieren `basedOn`); war sie aktiv, wird die rechte Nachbarin aktiv, sonst die linke.

## Sitzung (`ProjectSession`, `src/core/project/session.ts`)

Verhält sich für die aktive Variante wie `SceneHistory` (`doc`, `execute`, `undo`, `redo`, `reset`, `canUndo`, `canRedo`, `subscribe`), mit **eigener Undo-Historie je Variante**. `select`, `addCase`, `rename`, `setNote`, `move`, `remove`, `loadProject`, Task_53 `replaceProject` (ganzes Projekt ersetzen, Historien unveränderter Varianten bleiben; Wechsel nur bei neuer aktiver Szene) und `executeWithOrigin(cmd, origin)` (Kommando und Herkunft in einem Undo-Schritt; `SceneHistory.onStep`), Task_52 `setResult`, `setRunSettings`, `setCompare` (ohne Undo-Schritt, melden über `onProject`); Task_84 `applyColorScales({ from?, to? })` überträgt die festen Farbskalen der Vorlage (Standard aktiv) auf die Ziele (Standard alle übrigen) – sie werden **ersetzt** (auch entfernt), je geänderter Variante ein `updateScene`-Schritt in **deren** Historie (Undo in dieser Variante), Rückgabe der geänderten IDs, unbekannte IDs → `ProjectError` ohne Änderung; `subscribe(fn(doc, switched))` meldet Wechsel der aktiven Variante mit `switched = true`, `onSwitch` und `onProject` zusätzlich. Die App lädt bei einem Wechsel die Szene in die Laufzeit (`Runtime.loadScene`, t = 0, Sensorverlauf und Verlauf leer); `HeadlessHost` ebenso.

## Diff (`src/core/project/diff.ts`, Task_51)

`diffScenes(base, target)` vergleicht zwei Szenen **über die IDs** (Kopien behalten die IDs, also Ursprung ↔ Variante) und **toleranzfrei** (exakter Zahlenvergleich, Schlüsselreihenfolge egal, fehlender Wert = `undefined`). Ergebnis `SceneDiff`:

- `shapes: ShapeDiff[]` – `{ id, name, status: "added" | "removed" | "changed", changes }`, Reihenfolge der Zielszene, entfernte danach in Ursprungsreihenfolge. `changes` (Reihenfolge fest): `moved { from, to, dx, dy }` (Mittelpunkt, m), `rotated { from, to, delta }` (rad), `geometry { from, to }`, `material { from, to }` (Schlüssel), `role { from, to }`, `order { from, to }` (Index; minimale Menge über die längste gemeinsame Teilfolge), `property { field, from, to }` (Name, Anfangstemperatur, Behälter, Sperre, Heliostat, Photovoltaik, weitere Felder).
- `sensors: SensorDiff[]` – wie Formen, Änderungen `moved` bzw. `property`.
- `scene: SceneValueChange[]` – `{ field, from, to }` für Gebiet, Gitter, Tiefe, Anfangstemperatur, Hintergrund, `boundary.<seite>`, `materials.<schlüssel>`, Strömung, Strahlung, Sonne, Schwerkraft, Tiefenverlust, Partikeleinstellungen und künftige Felder; der Szenenname zählt nicht.
- `objects: ObjectDiff[]` – Notizen/Feldobjekte, Partikel, Partikelquellen, Verschatter: `{ list, id, name, status }`.

Hilfen: `diffCount`, `isEmptyDiff`, `changedShapeIds` (geänderte und entfernte Formen), `shapeChanges`, `sameValue`.

**Zurücksetzen** (`src/core/project/revert.ts`): `revertShapes(base, target, ids, { scope: "geometry" | "all", force? })` → ein Kommando (bei mehreren Teilen ein `batch`, also ein Undo-Schritt). `geometry` übernimmt Lage, Drehung, Spiegelung und Form aus dem Ursprung; `all` zusätzlich Name, Material, Rolle, Anfangstemperatur, Behälter, Heliostat, Photovoltaik (fehlende Materialien werden ergänzt). Im Ziel gelöschte Formen werden **wiederhergestellt** (gleiche ID, Einfügestelle hinter der nächsten vorhandenen Vorgängerin des Ursprungs). Gesperrte Formen bleiben (Liste `locked`), außer mit `force`; die Sperre selbst bleibt. Ergebnis `{ command, reverted, restored, locked, unchanged, notInOrigin, conflict }`.

## API

`case.list`, `case.add`, `case.select`, `case.rename`, `case.setNote`, `case.move`, `case.delete`, `case.diff`, `case.revert`, Task_52 `case.setRunSettings`, `case.run`, `case.cancel`, `case.results`, `case.compare`, `case.setCompare`, Task_84 `case.applyColorScales { from?, to? }` → `{ from, changed }`, `project.get`, `project.load` (siehe [api.md](api.md)). `case.run { ids?, all?, force? }` rechnet nacheinander (Ablauf `src/api/case-results.ts`: Variante wählen, Modus setzen, Reset, auf die Laufzeit warten (`ApiHost.settle`), stationär lösen bzw. bis `duration` rechnen, Feld lesen (`ApiHost.readField`, Task_84 dazu `ApiHost.readResultFields` → MAC-Geschwindigkeiten, ρc_p, Markierung, Feuchte), Ergebnis festhalten), überspringt aktuelle Ergebnisse, aktiviert danach die vorher aktive Variante (t = 0) und den vorherigen Modus; abgelehnt während eines Laufs; `case.cancel` bricht ab. `case.diff { from?, to? }` liefert den Diff als JSON (`to` Standard aktive Variante, `from` Standard deren Ursprung); `case.revert { ids, scope?, from?, force? }` setzt Formen der aktiven Variante zurück (ein Undo-Schritt, gesperrte → `locked`). Alle übrigen Kommandos wirken auf die aktive Variante; `scene.load` ersetzt nur deren Szene. Teilen per Link enthält nur die aktive Variante.
