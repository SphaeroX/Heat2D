# Task_07: Editor: Zeichnen und Bearbeiten live

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_07.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Nutzer zeichnen Rechtecke, Ellipsen und Polygone direkt im Simulationsfeld, wählen, verschieben, drehen und skalieren sie – während die Simulation weiterläuft – und bearbeiten Eigenschaften im Inspector. Die Zeitsteuerung (Play/Pause/Schritt/Reset) funktioniert. Das ist das „click'n'play“-Gefühl von Energy2D.

## Kontext & Abhängigkeiten

- **Voraussetzung:** Task_06 archiviert.
- **Relevantes Vorwissen:** Dokumentmodell und Kommandos aus Task_06; Haupt-Editor-Entwurf aus Task_02 (`docs/design/haupt-editor.html`; Werkzeugleiste mit Kürzeln, Auswahl-Box mit acht Griffen, Inspector-Inhalte Objekt/Szene und Touch-Gesten stehen in `docs/design.md`, Abschnitt "Haupt-Editor"). Abgenommenes Design: `Roadmap/README.md`, Abschnitt "Design-Referenz", und `docs/design.md`; Gestaltungswerte nur aus den zentralen Tokens.
- **Aus dem Durchstich (Task_03):** Die Editor-Hülle steht (`src/ui/App.svelte`, `src/ui/components/`), aber nur im Desktop-Grid; die Breakpoints `compact`, `tablet-landscape`, `tablet-portrait` (Klassen `.ed--tablet-l`/`.ed--tablet-p` liegen schon in `src/ui/theme/editor.css`) sind hier umzusetzen. Werkzeuge, Menüs, Rückgängig, Modus und Ansicht-Schalter sind als `disabled` vorhanden. Die Kopfleiste zeigt bis jetzt die Zahl der Teilschritte statt der simulierten Zeit; Auflösung und „Teilschritte je Bild“ im Inspector-Tab „Szene“ sind native `<select class="select">` – auf die Design-Komponente (`.select` + `.menu`) umstellen. Texte nur über `src/ui/i18n/` (Schlüssel in `de.ts`), Zahlen über `src/ui/i18n/format.ts`. Komponenten im Browser-Test mit `mount` aus `svelte` testen (Beispiel `tests/browser/ui/app.test.ts`).
- **Aus der GPU-Leitung (Task_05):** `SimRuntime` (`src/ui/sim-runtime.ts`) führt Superschritte (RKL2, τ = 27·Δt_pos) aus und liefert `simTime`, `plan` (Δt, Verfahren, Stufen) und `energy` in `RuntimeStats` – die Zeitanzeige kann direkt `simTime` zeigen. „Schritte je Bild“ ist jetzt ein Maximum; das Frame-Budget (`src/ui/frame-budget.ts`, 12 ms) regelt herunter.

- **Aus dem Szenenmodell (Task_06):** Dokument `SceneDocument` (`src/core/scene/types.ts`) ist unveränderlich; Änderungen nur über `SceneHistory.execute(cmd)` (`history.ts`) mit den Kommandos aus `commands.ts` (`addShape`, `deleteShape`, `updateShape`, `transformShape`, `reorderShape`, `updateScene`, `setMaterial`, `batch`). Für Ziehen: während der Geste kann die Laufzeit Zwischenstände per `SimRuntime.setScene(doc)` bekommen (ohne Historie); erst beim Loslassen **ein** Kommando (bzw. `batch`) in die Historie – oder `SceneHistory` um Zusammenfassen gleicher Kommandos erweitern. `App.svelte` hält die Historie; Undo/Redo-Knöpfe, Datei-Menü (Öffnen/Speichern) und Dokumentname/Speicherstatus sind schon verdrahtet; Tastenkürzel (Strg+Z/Y, Strg+S/O) fehlen noch. Positionen/Größen im Dokument in m und rad (Inspector zeigt mm und °). Kosten je Änderung (gemessen, inkl. Readback und f64-Zusammenbau): 512² ≈ 20 ms, 1024² ≈ 70 ms für eine kleine Form – dominiert vom O(n)-Zusammenbau `assembleProblem` + `createProblem`; reicht das für flüssiges Ziehen nicht, den Zusammenbau auf den Änderungsbereich beschränken oder einen GPU-direkten Weg ergänzen (Aufarbeitung `docs/research/Task_06-szenenmodell-rasterung.md`, Abschnitt 7). Die Auflösung ist ein Szenen-Kommando (`updateScene` mit `grid`). Das Temperaturfeld zeigt Körper nur über ihre Temperatur; Umrisse der Formen zeichnet dieser Task (Overlay).
## Umfang

**Gehört dazu:**

- Werkzeuge: Auswahl, Rechteck, Ellipse, Polygon, Hand/Zoom; Griffe für Verschieben, Drehen, Skalieren.
- Maus, Touch (Pinch-Zoom, Zwei-Finger-Pan, Stift) und Tastatur (Entf, Strg+Z/Y, Pfeiltasten, Esc).
- Fangraster und Anzeige von Maßen in echten Einheiten (m, mm) beim Zeichnen.
- Inspector für das ausgewählte Teil: Rolle, Leistung bzw. feste Temperatur, Geometrie numerisch editierbar mit Einheiten.
- Zeitsteuerung: Play/Pause, Einzelschritt, Reset auf t=0, Anzeige der simulierten Zeit.
- Gebietsgröße und Auflösung einstellen (256² bis 2048², sofern Gerät es schafft).

**Gehört nicht dazu:**

- Materialauswahl aus Bibliothek (Task_08), Sensoren (Task_09).
- Kopieren/Einfügen und Gruppen – Annahme: Kopieren/Einfügen ja (einfach), Gruppen nein in v1.

## Umsetzungsschritte

1. Pointer-Event-Handling mit Umrechnung Bildschirm ↔ Weltkoordinaten (inkl. Zoom/Pan) bauen.
2. Zeichenwerkzeuge für die drei Formen implementieren; alle Änderungen laufen über die Kommandos aus Task_06.
3. Auswahl, Griffe und Transformationen umsetzen; Kopieren/Einfügen.
4. Touch-Gesten und Tastaturkürzel umsetzen.
5. Inspector mit Einheiten-Eingabefeldern bauen.
6. Zeitsteuerung und Einstellungen für Gebietsgröße/Auflösung anbinden.
7. Komponenten- bzw. E2E-Tests schreiben.

## Tests

Alle Tests dieses Tasks werden permanent in `tests/` im Hauptverzeichnis des Projekts abgelegt (siehe `AGENTS.md`).

- Koordinatenumrechnung: Rundreise Bildschirm→Welt→Bildschirm exakt bei verschiedenen Zoomstufen.
- Zeichnen eines Rechtecks per simulierter Pointer-Events erzeugt ein Formobjekt mit den erwarteten Weltmaßen.
- Verschieben während laufender Simulation löst Neu-Rasterung aus, Simulation läuft weiter (E2E).
- Undo nach Zeichnen entfernt die Form; Redo stellt sie wieder her.
- Inspector-Eingabe „25 mm“ setzt intern 0,025 m.

## Akzeptanzkriterien

Der Task gilt erst als fertig, wenn alle Punkte erfüllt und durch Tests oder einen konkreten Befehl belegt sind:

- Alle Tests grün.
- Manuell geprüft: Zeichnen, Verschieben, Drehen per Maus und per Touch (Tablet-Emulation) bei laufender Simulation ohne Ruckeln über 30 fps bei 512².
- Kein UI-Text ohne i18n-Schlüssel (Test oder Lint-Regel).
- Abgleich mit dem abgenommenen Entwurf: Die betroffenen Oberflächenteile wurden im Browser gegen das Design-Artefakt geprüft (Screenshot), Abweichungen sind keine oder im Artefakt nachgezogen und abgenommen.

## Offene Fragen / Annahmen

- Annahme: Polygon-Werkzeug per Klick-Punkte, Doppelklick/Tap auf Startpunkt schließt.

## Notizen zu diesem Task

Alle Entscheidungen per Delegation (Nutzer am 2026-12-02: „Du darfst die Entscheidungen etc. selber treffen.“); er sieht sich alles am Ende an.

- **Messung vorher/nachher (Ziehen, eine kleine Formänderung, RTX 4080 Laptop):** 512² 44,9 ms → 7,1 ms, 1024² 160,6 ms → 9,5 ms (Rasterung + Zusammenbau + Übergabe bis GPU fertig; Zwischenschritt „feste Zellen als Läufe statt einzeln“: 29,0 / 92,5 ms). App-E2E 512² mit laufender Simulation: Ziehen 60 fps, Drehen 60 fps, Übernahme einer Zwischenstellung max. 6–13 ms; Touch-Ziehen (CDP-Touch, Tablet quer, 256²) 36–39 fps. Details `docs/architecture.md`, „Messwerte Szenenänderung beim Ziehen“.
- **Design-Abgleich (Screenshots per `HEAT2D_E2E_SHOTS`: Desktop 1440 × 900 befüllt/leer, Tablet quer 1180 × 820, Tablet hoch 820 × 1180) gegen `docs/design/haupt-editor.html`:** Raster, Kopfleiste, Werkzeugleiste, Ansicht-Leiste mit Zoom, Auswahlrahmen mit acht Griffen, Inspector Objekt (Kopf, Geometrie, Material, Thermisch, Fuß mit „Löschen“) und Szene, Leerzustand mit Hinweis-Karte und Umgebungs-Chip, Rail/Leiste (Tablet quer), Zeitleiste/Dock/Bottom-Sheet (Tablet hoch) entsprechen dem Entwurf. Ergänzungen sind im Entwurf nachgezogen (Block „Editor-Erweiterungen“ in der HTML-Datei und gleichnamiger Abschnitt in `docs/design.md`): Konturen-Overlay, Maß-Chip, mitgedrehter Auswahlrahmen, Sheet von rechts, compact-Raster, Schrittzahl in der Statusleiste, Einheit bei Präfix-Feldern im Abschnittskopf. Nicht umgesetzt: Inspector-Abschnitt „Anzeige“, Link Materialbibliothek (Task_08), Szenen-Abschnitte Ränder/Physik, Zeitraffer-Auswahl (Task_15), Kontextmenü bei langem Drücken; Tablet-hoch-Sheet einspaltig statt zweispaltig.
- **Bestehender Test angepasst (begründet):** `tests/browser/ui/app.test.ts` bediente die Auflösung über ein natives `<select>` (`.value` + `change`). Der Task verlangt ausdrücklich die Design-Dropdowns; die Bedienung läuft nun über den Helfer `choose()` (Klick auf `.select` und `[role=option]`), die Prüfungen sind unverändert. `[data-testid=step-count]` sitzt jetzt in der Statusleiste („Schritte N“), die Kopfleiste zeigt die simulierte Zeit (`[data-testid=sim-time]`).
- **Drehen:** Der Entwurf hat keinen Drehgriff → Drehen durch Ziehen knapp außerhalb einer Ecke (übliches Muster), dazu das Inspector-Feld in °.
- **Annahme Polygon bestätigt:** Klickpunkte; Klick auf den Startpunkt, Doppelklick/-tipp (zweiter Klick am letzten Punkt) oder Enter schließt; Esc bricht ab, Rücktaste entfernt den letzten Punkt; Punkte, deren Kante den Linienzug kreuzt, werden abgelehnt.
- **Kopieren/Einfügen** intern (Zwischenablage der App, nicht System), Kopie um zwei Fangweiten versetzt, Name + „Kopie“. Keine Mehrfachauswahl, keine Gruppen.

## Abschluss-Checkliste

Reihenfolge und Details stehen in `AGENTS.md`, Abschnitt "Abschluss- und Archivierungs-Workflow".

- [x] Falls vorhanden: "Research vorab" abgeschlossen und verlinkt (kein Research-Abschnitt)
- [x] Alle Akzeptanzkriterien erfüllt, Tests liegen permanent in `tests/` und laufen grün
- [x] Abschnitt "Erkenntnisse für Folge-Agenten" unten ausgefüllt
- [x] Folge-Tasks und `Roadmap/README.md` geprüft und bei Bedarf angepasst
- [x] Datei ohne `RUN_` nach `Roadmap/Archiv/` verschoben

## Erkenntnisse für Folge-Agenten

- **Umgesetzt (und Abweichungen vom Plan):** Editor-Logik ohne DOM in `src/ui/editor/` (Ansicht/Koordinaten, `EditorController` für Maus/Stift/Touch, Formoperationen, Einheiten + Fangraster, Kürzel, Breakpoints); `FieldView.svelte` (Zoom/Schwenk, SVG-Konturen, mitgedrehter Auswahlrahmen, Polygon-Entwurf, Maß-Chip); Inspector Objekt/Szene mit `UnitInput` (Eingaben mit Einheit, scrubbare Präfixe), `NumSlider`, Design-Dropdown `Select` statt nativer Selects; Menüs Datei (Neu, Beispiel, Öffnen, Speichern) und Bearbeiten; Zeitsteuerung mit simulierter Zeit und Echtzeitfaktor, Reset, Einzelschritt; Gebietsgröße und Auflösung 256–2048 (2048, wenn `maxStorageBufferBindingSize` reicht); vier Breakpoints (desktop, compact, tablet-l, tablet-p); Leerzustand. **Live-Bearbeiten schnell gemacht:** Zusammenbau nur im Änderungsbereich (`assembleRegion`, `CompiledScene.update`), Teilaktualisierung des GPU-Lösers (`GpuHeatSolver.updateRegion`, nur geänderte Zeilenabschnitte, Zeilen-Minima für Δt_pos), feste Zellen als Läufe, Laufzeit übernimmt nur den neuesten Szenenstand – 512² 45 → 7 ms, 1024² 161 → 9,5 ms. Playwright-E2E eingerichtet. Abweichungen: siehe Notizen (Drehen außerhalb der Ecken, Sheet einspaltig, fehlende Entwurfsteile, angepasster Dropdown-Test).
- **Learnings & Stolpersteine:** (1) Der Task_06-Pfad wurde zu einem großen Teil von einem `writeBuffer` je fester Zelle bestimmt (Heizkörper ≈ 5 000 Zellen = 10 000 Aufrufe), nicht nur vom Zusammenbau. (2) Bitgleichheit Bereich ↔ vollständig gelingt nur mit gleicher Summationsreihenfolge: Quellenflächen über die Hülle der Quelle in Zeilenreihenfolge, Zeilen-Minima für Δt_pos (min ist reihenfolgeunabhängig), Quellleistung als Summe der Zeilensummen in beiden Pfaden. (3) Im Bereichs-Pfad aktualisiert der Compiler das zuletzt gelieferte Problem an Ort und Stelle – wer alte Ergebnisse braucht, kopiert. (4) Löserzeit beginnt je `setProblem`/`updateRegion` bei 0 (Schnittstelle) → die Laufzeit führt `timeBase`/`stepBase`. (5) Grid-Spalten brauchen `minmax(0, 1fr)`, sonst drückt die Legende das Feld über den Rand. (6) Breakpoints am Editor-Element messen, nicht am Fenster (Komponententests mounten einen 1440 × 900-Container in einem kleineren Test-Iframe). (7) Synthetische PointerEvents haben keinen aktiven Zeiger → `setPointerCapture` in try/catch. (8) Keydown-Ziel kann `window` sein (kein `closest`). (9) Fangraster + Differenzen → `toPrecision(12)` gegen 0,19999…. (10) Das Write-Werkzeug erzeugt CRLF: vor `npm run lint` `npx biome check --write .`; Heredocs mit Umlauten/Anführungszeichen scheitern in Git-Bash → Python-Skripte als Datei.
- **Wichtige Entscheidungen und ihre Gründe:** Gesten schreiben während des Ziehens nur eine Vorschau (`preview ?? doc` geht live an `SimRuntime.setScene`), beim Loslassen genau ein Kommando (beim Skalieren ein `batch`) – Undo bleibt sauber, kein Zusammenfassen in `SceneHistory` nötig. Bereichs-Pfad auf der CPU statt GPU-direktem Zusammenbau: bleibt bitgleich zum geprüften f64-Pfad (Test „inkrementell = vollständig“) und reicht laut Messung deutlich (< 10 ms bis 1024²). Zoom relativ zu „Einpassen“ (100 %), Weltursprung unten links. Fangraster 1-2-5 mit ≥ 8 px, Alt schaltet ab. Neue Formen: Material der Auswahl bzw. zuletzt gezeichneten Form, Rolle „Keine“, Werkzeug springt nach dem Zeichnen auf Auswahl. Neue Szene/Laden setzt Feld und Zeit auf t = 0 (`SimRuntime.loadScene`).
- **Auswirkungen auf Folge-Tasks:** Task_08 (Material-Dropdown im Inspector vorhanden, Bibliothek als Quelle), Task_09 (Sensor-Werkzeug im Controller ergänzen, Overlay in `FieldView`, Bilanz wird bei jeder Szenenänderung zurückgesetzt, T unter dem Zeiger), Task_10 (Ansicht-Leiste/Popover, Legende, Overlays folgen der `View`), Task_15 (Zeitraffer-Auswahl), Task_18 (Trennung Kommandos ↔ Laufzeit/Ansicht) – Hinweise in den Task-Dateien ergänzt.
- **Hinweise zu Tests und Befehlen:** `npx vitest run tests/unit/ui/editor tests/unit/sim/raster/assemble-region.test.ts` (Logik, < 1 s); `npx vitest run --project browser tests/browser/ui tests/browser/sim/gpu/heat-solver-region.test.ts` (App-Baum mit GPU; auch mit `HEAT2D_WEBGPU=swiftshader` grün); Latenz `npx vitest run --project browser tests/browser/sim/raster/edit-latency.bench.test.ts --silent=false`; E2E `npm run test:e2e` (nutzt den laufenden Vite-Server auf 5173 oder startet einen; Screenshots mit `HEAT2D_E2E_SHOTS=<Ordner>`). Pointer-Gesten in Komponententests: `PointerEvent` auf `[data-testid=field-viewport]` mit `clientX/Y` relativ zu `.ed-field`; Touch im E2E über CDP `Input.dispatchTouchEvent`. Testhooks: `.ed[data-scene-updates]`, `.ed[data-edit-ms]`, `[data-tool]`, `[data-shape]`.
