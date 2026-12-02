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

Taskspezifische Informationen während der Arbeit hier festhalten. Taskübergreifendes gehört in `Roadmap/README.md`.

## Abschluss-Checkliste

Reihenfolge und Details stehen in `AGENTS.md`, Abschnitt "Abschluss- und Archivierungs-Workflow".

- [ ] Falls vorhanden: "Research vorab" abgeschlossen und verlinkt
- [ ] Alle Akzeptanzkriterien erfüllt, Tests liegen permanent in `tests/` und laufen grün
- [ ] Abschnitt "Erkenntnisse für Folge-Agenten" unten ausgefüllt
- [ ] Folge-Tasks und `Roadmap/README.md` geprüft und bei Bedarf angepasst
- [ ] Datei ohne `RUN_` nach `Roadmap/Archiv/` verschoben

## Erkenntnisse für Folge-Agenten

<!-- ERKENNTNISSE-OFFEN: Vor der Archivierung ausfüllen und diese Zeile löschen. -->

Vor der Archivierung vom Agenten auszufüllen. Schreibe so, dass ein Agent, der diesen Task nie gesehen hat, davon bei späteren Tasks profitiert:

- **Umgesetzt (und Abweichungen vom Plan):**
- **Learnings & Stolpersteine:**
- **Wichtige Entscheidungen und ihre Gründe:**
- **Auswirkungen auf Folge-Tasks:**
- **Hinweise zu Tests und Befehlen:**
