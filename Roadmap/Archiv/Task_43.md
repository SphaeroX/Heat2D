# Task_43: Verlauf Stufe 2 (exakte Zwischenpositionen, Szenenstände, Vorschau)

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_43.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Der Verlauf aus Task_26 wird erweitert: exakte Zwischenpositionen zwischen Schlüsselzuständen (Neuberechnung), Szenenstände über Bearbeitungen hinweg (Variante B), Vorschaubilder auf der Zeitleiste und Video aus dem Puffer.

## Kontext & Abhängigkeiten

- **Voraussetzung:** Task_42 archiviert.
- **Herkunft:** Funktionsabgleich mit Energy2D (Task_28), Aufarbeitung [`docs/research/Task_28-energy2d-funktionsabgleich.md`](../../docs/research/Task_28-energy2d-funktionsabgleich.md), Folge-Task aus Task_26 (Stufe 2, `Roadmap/Archiv/Task_26.md`, `docs/research/Task_26-verlaufspuffer.md` Abschnitt Stufe 2) – kein Energy2D-Abgleich. Lizenzgrenze: kein Energy2D-Quelltext, keine Energy2D-Beispieldateien – nur aus öffentlichen Beschreibungen ableiten, eigene Gleichungen mit Quelle.
- Ring und Schlüsselzustände `src/sim/history/`, GPU `src/sim/gpu/history.ts`, CPU-Modus `src/sim/cpu/engine.ts`; bitgleiche Fortsetzung bei gleicher Bildfolge.
- **Design:** Neue Bedienelemente zuerst im Artefakt `docs/design/haupt-editor.html` (wörtlicher CSS-Block, per Test geprüft) und in `docs/design.md` ergänzen; Gestaltungswerte nur aus Tokens, Feld-Overlays achromatisch. Design-Entscheidungen sind an den Agenten delegiert (Nutzer, 2026-12-03); Abnahme mit der Durchsicht am Ende.

## Umfang

**Gehört dazu:**

- Bild-Journal (Schrittzahlen je Bild), Neuberechnung aus dem nächsten Schlüsselzustand für exakte Zwischenpositionen (Bisektion mit Arbeitsplatz).
- Szenenstände nach Variante B: Bearbeitungen leeren den Verlauf nicht mehr, sondern legen einen Szenenstand an.
- Vorschaubilder auf der Zeitleiste, Video aus dem Puffer.

**Gehört nicht dazu:**

- Verlauf über Sitzungen hinweg (Speichern auf Platte).

## Research vorab

- **Zu klärende Fragen:** Schranken für die Wartezeit der Neuberechnung, Speicherbedarf der Szenenstände, Verhalten an „stationär lösen“-Sprüngen.
- **Ausgangspunkt:** `docs/research/Task_26-verlaufspuffer.md` (Stufe 2, Revolve-Abschnitt).
- **Ergebnis:** Aufarbeitung in [`docs/research/Task_43-verlauf-stufe2.md`](../../docs/research/Task_43-verlauf-stufe2.md) mit Testorakeln.
- **Freigabe durch den Nutzer vor der Umsetzung:** nein – Empfehlungen werden per Delegation übernommen (Nutzer, 2026-12-03) und im Task als „Entscheidung per Delegation“ notiert.

## Umsetzungsschritte

1. Research abgleichen.
2. Kern (TDD).
3. GPU/CPU.
4. Oberfläche, Doku.

## Tests

Alle Tests dieses Tasks werden permanent in `tests/` im Hauptverzeichnis des Projekts abgelegt (siehe `AGENTS.md`).

- Bitgleichheit der Zwischenposition gegen den Durchlauf (f64 und GPU), Szenenstand-Rundreise, Wartezeit-Messung.

## Akzeptanzkriterien

Der Task gilt erst als fertig, wenn alle Punkte erfüllt und durch Tests oder einen konkreten Befehl belegt sind:

- Alle Tests grün; Physik-Tests prüfen gegen analytische Lösungen, Benchmarks oder den f64-Referenzlöser, nie gegen die eigene GPU-Ausgabe.
- Jede Bildposition im Fenster ist bitgleich erreichbar; Bearbeitungen verwerfen den Verlauf nicht mehr.
- Bestehende Szenen und Benchmarks bleiben mit den Standardwerten bitgleich (Format v1 ohne Versionssprung, neue Felder optional).
- `docs/` aktuell (mindestens `docs/architecture.md`, `docs/user-guide.md`); Abgleich der betroffenen Oberflächenteile mit dem Design-Artefakt per Screenshot.

## Offene Fragen / Annahmen

- Annahme: Wartezeit für eine Zwischenposition ≤ 200 ms bei 1024².

## Notizen zu diesem Task

Taskspezifische Informationen während der Arbeit hier festhalten. Taskübergreifendes gehört in `Roadmap/README.md`.

- 2026-12-03: Angelegt von Task_28 (Nutzer: Empfehlungen der Research übernehmen, Design delegiert, ohne Rückfragen durcharbeiten).
- 2026-12-04: **Entscheidung per Delegation** (Research Abschnitt 5): Journal im f64-Kern vollständig, auf der GPU nur reine Leitungsbilder; Bisektion mit 4 Arbeitsplätzen (CPU); Variante B mit Szenendokument je Eintrag und `replaceScene` im Editor; `CpuEngine` standardmäßig Variante A; Wartezeit > 200 ms bei weiten Sprüngen auf 1024² hingenommen.
- Annahme „≤ 200 ms bei 1024²“ widerlegt: 1 Bild 12 ms, K/2 632 ms, K = 113 Bilder 1291 ms (Entwicklungs-GPU); Gegenmaßnahme: überholte Spulaufträge entfallen.

## Abschluss-Checkliste

Reihenfolge und Details stehen in `AGENTS.md`, Abschnitt "Abschluss- und Archivierungs-Workflow".

- [x] Falls vorhanden: "Research vorab" abgeschlossen und verlinkt
- [x] Alle Akzeptanzkriterien erfüllt, Tests liegen permanent in `tests/` und laufen grün
- [x] Abschnitt "Erkenntnisse für Folge-Agenten" unten ausgefüllt
- [x] Folge-Tasks und `Roadmap/README.md` geprüft und bei Bedarf angepasst
- [x] Datei ohne `RUN_` nach `Roadmap/Archiv/` verschoben

## Erkenntnisse für Folge-Agenten

- **Umgesetzt (und Abweichungen vom Plan):** `FrameJournal` (`src/sim/history/journal.ts`), `CpuEngine.historyGoto/historyThumb/historyTruncate(id, frame)`, GPU `replayHeatFrames` und `encodeCopyOut`, Controller über Positionen mit Seek-Koaleszenz, Szenenstände (Variante B) mit Kommando `replaceScene`, Zeitleiste mit Vorschau und Marken, Video aus dem Verlauf (`recordFrames`). Abweichung: auf der GPU sind nur reine Leitungsbilder nachrechenbar (asynchrone Eingänge wie Thermostat-Rücklesungen, Strahlung, Strömung nicht protokollierbar) – dort rastet das Spulen weiter auf Schlüssel ein; auf der GPU keine Arbeitsplätze (8 MiB je Platz bei 1024²). Partikel bleiben ausgeschlossen.
- **Learnings & Stolpersteine:** Der Controller sichert nach dem Bild – das letzte Journal-Bild ist dann identisch mit dem neuen Schlüssel und muss entfallen (`startKey`). Der GPU-Schritt-Uniform gilt je Auftrag: Nachrechnen mit Δt-Wechsel braucht einen Auftrag je Bild. „Stationär lösen“ ist ein Sprung ohne Bild → `breakChain`. Im E2E nach dem Anhalten kurz warten (Sichern läuft asynchron); die Standardszene hat keine Formen, Fingerabdruck daher über das ganze Dokument.
- **Wichtige Entscheidungen und ihre Gründe:** siehe Notizen (per Delegation); Variante A bleibt Standard im Kern, damit bestehende Tests und kopflose Skripte unverändert bleiben.
- **Auswirkungen auf Folge-Tasks:** Neue zustandsändernde Eingaben müssen ins Journal oder die Kette beenden (README, Querschnitt). Offener Ausbau: GPU-Journal für Strömung/Strahlung (Eingänge synchron machen), Partikel im Verlauf, Verlauf über Sitzungen (Nicht-Ziel dieses Tasks).
- **Hinweise zu Tests und Befehlen:** `npx vitest run tests/unit/sim/history tests/unit/sim/cpu/history-frames.test.ts tests/unit/ui/history-control-frames.test.ts tests/unit/ui/history-thumb.test.ts tests/unit/core/scene/replace-scene.test.ts`; GPU `npx vitest run tests/browser/sim/gpu/history-frames.test.ts`; E2E `npx playwright test tests/e2e/history-frames.spec.ts --project=app`.
