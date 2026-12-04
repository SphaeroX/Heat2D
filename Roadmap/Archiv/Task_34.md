# Task_34: Beschriftungen und Bilder im Feld

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_34.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Szenen erklären sich selbst: freie Textfelder, Beschriftungen an Körpern (auch mit laufenden Werten), Bilder (Clipart, Hintergrundbild zum Vergleich mit Wärmebildern), wahlweise ein Graph über dem Feld und eine Uhr im Export.

## Kontext & Abhängigkeiten

- **Voraussetzung:** Task_33 archiviert.
- **Herkunft:** Funktionsabgleich mit Energy2D (Task_28), Aufarbeitung [`docs/research/Task_28-energy2d-funktionsabgleich.md`](../../docs/research/Task_28-energy2d-funktionsabgleich.md), Lücken L25, L27–L30. Lizenzgrenze: kein Energy2D-Quelltext, keine Energy2D-Beispieldateien – nur aus öffentlichen Beschreibungen ableiten, eigene Gleichungen mit Quelle.
- Dokumentobjekte wie Sensoren (Task_09): eigene Kommandos mit Inversen, stabile IDs.
- Teilen-Link (Task_20, Grenze 32 000 Zeichen), Bericht (Task_29), Export (Task_20).
- **Design:** Neue Bedienelemente zuerst im Artefakt `docs/design/haupt-editor.html` (wörtlicher CSS-Block, per Test geprüft) und in `docs/design.md` ergänzen; Gestaltungswerte nur aus Tokens, Feld-Overlays achromatisch. Design-Entscheidungen sind an den Agenten delegiert (Nutzer, 2026-12-03); Abnahme mit der Durchsicht am Ende.

## Umfang

**Gehört dazu:**

- Textfelder als Dokumentobjekte (Text, Größe, Lage, Ausrichtung), Werkzeug „Text“, Bearbeiten im Feld.
- Beschriftung an Körpern (Name oder Vorlage mit Platzhaltern `{T}`, `{P}` für Mitteltemperatur, Leistung), folgt dem Körper.
- Bilder als Objekte (PNG/JPEG/SVG aus Datei, Deckkraft, vor/hinter dem Feld), Hintergrundbild; mitgelieferte Clipart selbst gezeichnet (SVG).
- Graph über dem Feld (Sensorgraph als Feldobjekt), Uhr im PNG/Video-Export.
- API/MCP: `label.*`, `image.*`; Szenenformat; Teilen: Bilder nur in der Datei, im Link ein Hinweis.

**Gehört nicht dazu:**

- Rich-Text, Zeichenwerkzeuge für Freihandnotizen.
- Bilder aus dem Netz laden.

## Umsetzungsschritte

1. Design-Ergänzung (Text-Werkzeug, Beschriftung, Bildobjekt, Feldgraph).
2. Kern: Objekte, Kommandos, Prüfung, Serialisierung (TDD).
3. Editor und Darstellung; Export; API.
4. Doku.

## Tests

Alle Tests dieses Tasks werden permanent in `tests/` im Hauptverzeichnis des Projekts abgelegt (siehe `AGENTS.md`).

- Unit: Rundreise, Prüfung, Undo je Objekt, Platzhalter-Auflösung mit bekannten Sensorwerten, Teilen ohne Bilder mit Hinweis.
- Browser/E2E: Text setzen und bearbeiten, Beschriftung folgt dem Verschieben, Bild laden, Export enthält Uhr.
- Physik unverändert: Rasterung und Löser bitgleich mit Beschriftungen/Bildern.

## Akzeptanzkriterien

Der Task gilt erst als fertig, wenn alle Punkte erfüllt und durch Tests oder einen konkreten Befehl belegt sind:

- Alle Tests grün; Physik-Tests prüfen gegen analytische Lösungen, Benchmarks oder den f64-Referenzlöser, nie gegen die eigene GPU-Ausgabe.
- Texte, Beschriftungen und Bilder lassen sich anlegen, bearbeiten, speichern und rückgängig machen; Physik unberührt.
- Bestehende Szenen und Benchmarks bleiben mit den Standardwerten bitgleich (Format v1 ohne Versionssprung, neue Felder optional).
- `docs/` aktuell (mindestens `docs/scene-format.md`, `docs/api.md`, `docs/user-guide.md`, `docs/design.md`); Abgleich der betroffenen Oberflächenteile mit dem Design-Artefakt per Screenshot.

## Offene Fragen / Annahmen

- Entscheidung per Delegation (F8): eigene Bilder nur in der Datei (Base64), Teilen-Link lässt sie weg und meldet das.
- Annahme: Texte sind nicht automatisch zweisprachig.

## Notizen zu diesem Task

Taskspezifische Informationen während der Arbeit hier festhalten. Taskübergreifendes gehört in `Roadmap/README.md`.

- 2026-12-03: Angelegt von Task_28 (Nutzer: Empfehlungen der Research übernehmen, Design delegiert, ohne Rückfragen durcharbeiten).
- 2026-12-04: Umgesetzt ohne Rückfragen (Nutzer: „entscheide selbst“). Modell `Annotation` (text, label, image, graph), Kommandos mit Inversen, Editor-Werkzeug Text, Einfügen-Menü, `AnnotationInspector`, Anzeige in `FieldView`, Export mit Uhr, Teilen-Hinweis, API `label.*`/`image.*`.
- Beim Bauen gefunden und behoben: `updateAnnotation` übersprang `undefined` – Undo ließ vorher fehlende Felder (z. B. `opacity`) stehen (Test „Undo nimmt vorher fehlende Felder wieder heraus“). E2E-Screenshot zeigte, dass mittig eingefügte Objekte die Körper verdeckten → Clipart oben rechts, Graph unten rechts, Graph-Kasten zu 85 % deckend, leerer Graph mit Hinweis. Neue Beschriftung wird sofort ausgewählt.

## Abschluss-Checkliste

Reihenfolge und Details stehen in `AGENTS.md`, Abschnitt "Abschluss- und Archivierungs-Workflow".

- [x] Falls vorhanden: "Research vorab" abgeschlossen und verlinkt (keine eigene Research; Grundlage Task_28)
- [x] Alle Akzeptanzkriterien erfüllt, Tests liegen permanent in `tests/` und laufen grün
- [x] Abschnitt "Erkenntnisse für Folge-Agenten" unten ausgefüllt
- [x] Folge-Tasks und `Roadmap/README.md` geprüft und bei Bedarf angepasst
- [x] Datei ohne `RUN_` nach `Roadmap/Archiv/` verschoben

## Erkenntnisse für Folge-Agenten

- **Umgesetzt (und Abweichungen vom Plan):** Alles aus dem Umfang. `scene.annotations` mit vier Arten; Textfelder (einzeilig), Beschriftungen an Körpern mit `{name}`/`{T}`/`{P}` (folgen über `dx`/`dy`), Bilder (Daten-URL PNG/JPEG/SVG ≤ 8 Mio. Zeichen, acht eigene Clipart-Umrisse) vor/hinter dem Feld, Feldgraph (kompakter `SensorGraph`). PNG/Video: Texte, Beschriftungen, Bilder und Uhr; der Feldgraph fehlt im Export (Grenze, dokumentiert). API: `label.add/update/delete/list`, `image.add/graph/update/delete/list` (Liste kürzt Daten-URLs). Abweichung: Hintergrundbild im Export als Bild mit Deckkraft 0,4 über dem deckenden Feld statt Feld halb durchsichtig (gleiche Mischung bei opacity 1).
- **Learnings & Stolpersteine:** MCP-SDK lehnt `tools/list` ab, wenn ein Array-`items` keine `description` hat (`description: undefined` im Schema) – Array-Parameter immer mit beschriebenem `items`. Biome formatiert lange Zeilen um; `sed`-Ersetzungen danach gezielt prüfen. Mittig eingefügte Objekte verdecken die Körper – erst der Screenshot zeigte das.
- **Wichtige Entscheidungen und ihre Gründe:** (per Delegation) Feldobjekte vor Formen treffbar, Hintergrundbilder erst ohne Formtreffer (sonst wäre bei einem Hintergrundbild keine Form mehr wählbar). Hintergrund = Feld mit Deckkraft 0,6 über dem Bild (Vergleich mit Wärmebildern). `{T}` als Mittel über Zellmittelpunkte in der Form (eigener 500-ms-Abfrager nur bei Bedarf, auch im CPU-Modus). Texte nicht automatisch zweisprachig (Annahme des Tasks). Eigene Bilder nur in der Datei (F8).
- **Auswirkungen auf Folge-Tasks:** Task_42 (Ansicht per API) kann `drawAnnotations`/`drawClock` für Bilder nutzen. Der ID-Raum „N…“ ist belegt. Neue Feldobjektarten: Typ, Validator, `annotationBox`, `FieldView`, `drawAnnotations`, Inspector, API ergänzen.
- **Hinweise zu Tests und Befehlen:** `npx vitest run tests/unit/core/scene/annotations.test.ts tests/unit/ui/editor/annotation-tool.test.ts tests/unit/ui/editor/annotation-factory.test.ts tests/unit/ui/label-values.test.ts tests/unit/api/annotations-api.test.ts`; Browser `npx vitest run --project browser tests/browser/ui/annotations.test.ts tests/browser/render/annotation-export.test.ts`; E2E `npx playwright test tests/e2e/annotations.spec.ts --project=app` (mit `HEAT2D_E2E_SHOTS` Screenshot).
