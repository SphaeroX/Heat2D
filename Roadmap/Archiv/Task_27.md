# Task_27: Drehen wie Verschieben und Sperren von Körpern

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_27.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Körper lassen sich **so selbstverständlich drehen, wie sie sich heute verschieben lassen**: mit einem sichtbaren Drehgriff, per Tastatur, per Zwei-Finger-Geste und um einen wählbaren Drehpunkt. Außerdem lassen sich Körper **sperren**, damit Größe (und wahlweise Lage, Drehung oder alles) nicht versehentlich verändert wird – etwa beim Verschieben eines Nachbarkörpers oder beim Auswählen auf dem Tablet.

## Kontext & Abhängigkeiten

- **Voraussetzung:** Task_26 archiviert.
- **Relevantes Vorwissen:**
  - **Drehen gibt es schon, aber versteckt (Task_07):** Ziehen knapp **außerhalb einer Ecke** dreht (`ROTATE_PX` in `src/ui/editor/controller.ts`, Geste `rotate`, `rotateShape` in `shape-ops.ts`), Umschalt rastet auf 15° (`ROTATE_STEP`), Inspector-Feld „Drehung“ (`Inspector.svelte`, `transformShape`). In Task_07 als offener Punkt vermerkt: „kein Drehgriff im Entwurf“. Kurzanleitung beschreibt das Drehen nur in Klammern – Nutzer finden es nicht.
  - **Lage im Modell:** `Transform { x, y, rotation }` (rad, gegen den Uhrzeigersinn um die Position der Form), `src/core/scene/types.ts`. Drehung um einen anderen Punkt = Drehung + Verschiebung in **einem** Kommando.
  - **Gesten-Regel (Task_07):** während der Geste nur Vorschau an die Laufzeit, beim Loslassen genau **ein** Kommando (eine Undo-Stufe); Touch über CDP in E2E (`tests/e2e/`).
  - **Wirkung der Drehung:** Ventilator bläst entlang der lokalen +x-Achse (Task_14), Strahlung/Schatten nutzen die gedrehten Konturen (Task_16/17) – Drehen muss dort ohne Sonderfall weiterwirken.
  - **Abhängigkeit Task_23:** Freiform-/Spline-Körper und vereinigte Körper müssen ebenfalls drehbar und sperrbar sein (Knotenbearbeitung bei gesperrter Form aus).
  - **Design:** Drehgriff, Schloss-Symbol und Sperr-Schalter sind im Entwurf nicht enthalten → zuerst im Artefakt `docs/design/haupt-editor.html` ergänzen und abnehmen lassen. Abgenommenes Design: `Roadmap/README.md`, Abschnitt "Design-Referenz", und `docs/design.md`; Gestaltungswerte nur aus den zentralen Tokens; Feld-Overlays achromatisch.

## Umfang

**Gehört dazu:**

- **Drehgriff** an der Auswahl (z. B. Stiel mit Kreisgriff über der oberen Kante, mitgedreht), mit Drehcursor und Winkel-Chip während der Geste; die bisherige Drehzone außerhalb der Ecken bleibt erhalten.
- **Drehpunkt:** Standard = Position der Form; verschiebbarer Drehpunkt-Marker (Alt/Option bzw. eigener Griff), Rasten auf Mitte, Ecken, Kanten und Gitter.
- **Tastatur:** Drehen um feste Schritte (z. B. `[` / `]` = 15°, mit Umschalt 1°), Spiegeln/90°-Drehung als Befehle im Kontextmenü bzw. Bearbeiten-Menü.
- **Touch:** Zwei-Finger-Drehen der ausgewählten Form (ohne Konflikt mit Zoom/Schwenken der Ansicht – Regel im Design festlegen).
- **Mehrfachauswahl** (falls vorhanden; sonst nur Einzelform): gemeinsame Drehung um den gemeinsamen Mittelpunkt.
- **Sperren:** je Körper Sperrstufen – *Größe* (Standard beim Sperren), *Lage*, *Drehung*, *alles*; gesperrte Griffe sind ausgeblendet bzw. deaktiviert, Inspector-Felder schreibgeschützt mit Hinweis; Schloss-Symbol im Feld und in der Objektliste; Tastenkürzel (z. B. Strg+L). Gesperrte Körper bleiben auswählbar (Material/Rolle änderbar), Option „gesperrte Körper nicht auswählbar“ prüfen.
- **Szenenformat:** optionales Feld (z. B. `locked: { size, position, rotation }`), Prüfung, Rundreise, Teilen-Link; `docs/scene-format.md`.
- **Kommando-API/MCP:** Drehen um Punkt, Sperren/Entsperren; API-Kommandos respektieren Sperren nicht stillschweigend (Fehler oder ausdrückliches `force`) – entscheiden und dokumentieren. `docs/api.md` neu erzeugen.
- i18n DE/EN, Kurzanleitung (Drehen und Sperren prominent erklären).

**Gehört nicht dazu:**

- Scheren/Verzerren, freie Transformationsmatrix.
- Sperren ganzer Ebenen oder der Szene.

## Umsetzungsschritte

1. Design: Drehgriff, Drehpunkt, Winkel-Chip, Schloss-Symbol, Sperr-Schalter im Inspector/Kontextmenü, Touch-Regeln – im Artefakt ergänzen, `docs/design.md`, abnehmen lassen.
2. Kern (TDD): Drehung um beliebigen Punkt (`shape-ops.ts`, reine Funktion), Sperrfelder im Modell, Prüfung, Serialisierung; Kommandos, die gesperrte Eigenschaften nicht ändern.
3. Editor: Drehgriff, Drehpunkt, Tastatur, Zwei-Finger-Geste, Griffe bei Sperre.
4. Inspector, Objektliste, Menüs; API/MCP; Doku.
5. Tests und Abgleich mit dem Design-Artefakt.

## Tests

Alle Tests dieses Tasks werden permanent in `tests/` im Hauptverzeichnis des Projekts abgelegt (siehe `AGENTS.md`).

- **Unit:** Drehung um einen Punkt: Punkt bleibt fest, Fläche unverändert, 4 × 90° = Ausgangslage (bis Rundungsfehler), Rasten auf 15°; Sperre „Größe“ verhindert Skalieren, erlaubt Verschieben/Drehen; Sperre „alles“ verhindert jede Geometrieänderung; Sperrfelder Rundreise Datei/Teilen-Link, alte Dateien laden unverändert.
- **Unit (Physik unverändert):** Rasterung einer um 90° gedrehten Form = gespiegelte/transponierte Rasterung der ungedrehten (Lage auf dem Gitter passend gewählt).
- **Browser/E2E:** Drehgriff ziehen → genau eine Undo-Stufe, Winkel-Chip zeigt den Winkel; Tastatur `[`/`]`; Zwei-Finger-Drehen per CDP-Touch; gesperrte Form: Griffe fehlen, Ziehen an der Kante ändert die Größe nicht, Inspector-Feld schreibgeschützt.
- **API:** Drehen/Skalieren einer gesperrten Form wird gemäß Entscheidung abgewiesen bzw. nur mit `force` ausgeführt.

## Akzeptanzkriterien

Der Task gilt erst als fertig, wenn alle Punkte erfüllt und durch Tests oder einen konkreten Befehl belegt sind:

- Alle Tests grün.
- Drehen ist über einen sichtbaren Griff, Tastatur und Touch möglich, mit wählbarem Drehpunkt; jede Geste eine Undo-Stufe.
- Körper lassen sich (stufenweise) sperren; gesperrte Eigenschaften lassen sich weder per Maus/Touch noch über Inspector oder API versehentlich ändern.
- `docs/scene-format.md`, `docs/api.md`, `docs/design.md`, `docs/user-guide.md` aktualisiert.
- Abgleich mit dem abgenommenen Entwurf: Die betroffenen Oberflächenteile wurden im Browser gegen das Design-Artefakt geprüft (Screenshot), Abweichungen sind keine oder im Artefakt nachgezogen und abgenommen.

## Offene Fragen / Annahmen

- Annahme: „Sperren“ sperrt standardmäßig die **Größe** (Anlass des Wunsches); Lage/Drehung/alles sind zusätzliche Stufen.
- Offen: Sind gesperrte Körper weiterhin auswählbar? Vorschlag: ja (für Material/Rolle), aber nicht durch Rahmenauswahl/Ziehen verschiebbar, wenn die Lage gesperrt ist.
- Offen: Sollen API/MCP-Kommandos Sperren beachten? Vorschlag: ja, Fehler mit Hinweis; `force: true` erlaubt bewusste Änderung.

## Notizen zu diesem Task

Taskspezifische Informationen während der Arbeit hier festhalten. Taskübergreifendes gehört in `Roadmap/README.md`.

- **2026-12-03, Hinweis aus Task_23:** Es gibt einen Knotenmodus (`EditorController.editNodes`, Doppelklick auf Polygon/Pfadform) und Mehrfachauswahl per Umschalt-Klick. Gesperrte Körper sollten weder Knotenbearbeitung noch Boolesche Operationen erlauben (`shapeAction` in `App.svelte`, API `shape.union/…`); `resizeShape` skaliert Pfadformen bereits affin (`mapPath`).

## Abschluss-Checkliste

Reihenfolge und Details stehen in `AGENTS.md`, Abschnitt "Abschluss- und Archivierungs-Workflow".

- [x] Falls vorhanden: "Research vorab" abgeschlossen und verlinkt (keine Research vorgesehen)
- [x] Alle Akzeptanzkriterien erfüllt, Tests liegen permanent in `tests/` und laufen grün
- [x] Abschnitt "Erkenntnisse für Folge-Agenten" unten ausgefüllt
- [x] Folge-Tasks und `Roadmap/README.md` geprüft und bei Bedarf angepasst
- [x] Datei ohne `RUN_` nach `Roadmap/Archiv/` verschoben

## Erkenntnisse für Folge-Agenten

- **Umgesetzt (und Abweichungen vom Plan):** Kern `src/core/scene/rotate.ts` (`rotateAbout`, `flipShape`, `snapAngle`, `selectionPivot`, `pivotSnapPoints`) und `lock.ts` (`Shape.locked` = `{size?, position?, rotation?}`, nur `true` gespeichert, `lockViolation`), Prüfung in `validate.ts`, `updateShape` mit `locked` (null entfernt). Editor: Drehgriff 24 px über der oberen Kante (`ROTATE_HANDLE_PX`), Winkel-Chip, Drehpunkt-Marker (nur Editor-Zustand), `[`/`]`, Zwei-Finger-Drehen, Mehrfachauswahl, Spiegeln (Bearbeiten-Menü, inkl. 90° links/rechts und Sperren). Inspector-Zeile „Sperren“ (Segmentgruppe + Schloss = alles), deaktivierte Felder, Schloss-Badge im Objektkopf statt in einer Objektliste (gibt es nicht). API `shape.rotate`, `shape.flip`, `shape.lock`; `shape.move` und `shape.union/subtract/intersect` mit `force`. Abweichung: Option „gesperrte Körper nicht auswählbar“ nicht gebaut.
- **Learnings & Stolpersteine:** Der Drehpunkt-Marker sitzt standardmäßig genau auf der Formmitte – wer dort zum Verschieben zieht (bestehender Browser-Test `editor.test.ts`), bekam den Marker. Lösung: am Standardort nur mit Alt greifen, ein versetzter Marker direkt; beim Ziehen des Markers rasten Mitte/Ecken/Kantenmitten immer, Alt schaltet nur das Fangraster aus. Die Beispiel-Aluscheibe ist schon um 0,4 rad (22,9°) gedreht – Umschalt rastet die **absolute** Drehung auf 15°, nicht den Zuwachs. Werte im Inspector nutzen das echte Minuszeichen (U+2212).
- **Wichtige Entscheidungen und ihre Gründe (per Delegation):** Sperren standardmäßig = Größe (Strg+L schaltet Größe ein bzw. alles aus); gesperrte Körper bleiben auswählbar (sonst ließe sich die Sperre im Feld nicht lösen; Material/Rolle bleiben änderbar). API lehnt gesperrte Änderungen mit `rejected` ab („…ist gesperrt (Größe); mit force: true trotzdem ändern“) – nie stillschweigend. Lage-Sperre erlaubt Drehen um die eigene Position (Lage bleibt), nicht um fremde Punkte. Spiegeln und boolesche Kommandos zählen als Größenänderung. Zwei-Finger-Drehen nur, wenn beide Finger auf der ausgewählten Form aufsetzen; sonst Zoom/Schwenk wie bisher. Sperren wirken nur auf die Bearbeitung, nicht auf die Physik.
- **Auswirkungen auf Folge-Tasks:** Neue Kommandos, die Geometrie ändern (z. B. Task_31 Behälter, Task_30 Ausströmrichtung), sollten `lockViolation` prüfen und ein `force` anbieten. `rotateAbout` liefert `Placement {geometry, transform}`; ein Kommando daraus baut `placementsCommand` (Controller) bzw. `place` (API).
- **Hinweise zu Tests und Befehlen:** `npx vitest run tests/unit/core/scene/rotate-lock.test.ts tests/unit/ui/editor/rotate-lock.test.ts tests/unit/api/api.test.ts`; Browser `npx vitest run --project browser tests/browser/ui/rotate-lock.test.ts`; E2E `npx playwright test tests/e2e/rotate-lock.spec.ts --project=app` (Screenshots `app-drehen.png`, `app-sperren.png` mit `HEAT2D_E2E_SHOTS`). Sichtabgleich: App-Screenshots entsprechen der Ansicht `drehen-sperren` (Griff mit Stiel, Fadenkreuz, Chip „−30,0°“, Sperr-Zeile); die enge Kopfleiste bei 1440 px („Stationär lösen“ knapp) ist bekannt aus Task_26. Unter Volllast lief `tests/unit/sim/ref/two-bodies.test.ts` einmal in die 5-s-Grenze (allein grün).
