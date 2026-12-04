# Task_26: Zurück- und Vorspulen im Pausenzustand (Verlaufspuffer)

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_26.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Während die Simulation läuft, merkt sich die App den Verlauf in einem **Ringpuffer** fester Größe. Ist sie **pausiert**, kann der Nutzer auf einer Zeitleiste **zurück- und wieder vorspulen** (Ziehen, Einzelschritt zurück/vor, Tasten) und sieht Feld, Overlays, Sensorwerte und Energiebilanz des jeweiligen Zeitpunkts. Wird an einem früheren Zeitpunkt weitergerechnet, läuft die Simulation von genau diesem Zustand aus weiter – **bitgleich** zu dem, was sie damals berechnet hätte; die „Zukunft“ danach wird verworfen.

## Kontext & Abhängigkeiten

- **Voraussetzung:** Task_25 archiviert.
- **Relevantes Vorwissen:**
  - **Vorab-Research:** [`docs/research/Task_26-verlaufspuffer.md`](../../docs/research/Task_26-verlaufspuffer.md) (Stand 2026-12-03) – Zustandstabelle, Determinismusbefund, Speicherrechnung, Strategie, Testorakel, Risiken. Abschnittsverweise unten („Research 3.1“) meinen diese Datei.
  - **Laufzeiten:** Gemeinsame Schnittstelle `Runtime` (`src/ui/runtime.ts`) mit `SimRuntime` (WebGPU, `src/ui/sim-runtime.ts`) und `CpuRuntime` (f64 im Worker, `src/ui/cpu-runtime.ts`, Rechenkern `src/sim/cpu/engine.ts`). Heute gibt es Start/Pause, Einzelschritt (`stepOnce`), Reset auf t = 0 und `readField`. Die Oberfläche kennt nur die Schnittstelle – Verlaufsfunktionen dort ergänzen und in beiden Laufzeiten umsetzen.
  - **Was zum Zustand gehört** (vollständige Liste mit Datei und Feld: Research 3.1 und 3.2). Über die ursprüngliche Aufzählung hinaus sind das: der Kompensationsterm `lo` der Temperatur, der ganze Druckpuffer mit Randdruck, die Radiosität J (Jacobi ist warm gestartet), die gültige Sonnen-Deposition samt Profilwinkel, der eingestellte (ggf. verkürzte) Zeitschrittplan, `radDtLimit`, die letzten Sensorwerte (Thermostat) und der Bilanzstand auf der CPU (`e0`, `sup`). Kein Löser hat Startwerte mit Gedächtnis (CG beginnt bei x = 0). Tracer-Partikel sind nur Darstellung und werden nach jedem Sprung neu gesetzt.
  - **Speicherbedarf (Research 5.1):** 8 B je Zelle nur Leitung, 20 B je Zelle mit Strömung – 1024²: 8 MiB bzw. 20 MiB je Zustand (nicht 4/16 MB). In 256 MiB passen bei 1024² also 32 bzw. 12 Zustände; der Abstand der Einträge richtet sich nach dem Budget.
  - **Determinismus (Research 4):** Die GPU-Kernel sind deterministisch; Fortsetzen ist bitgleich möglich, eine Toleranz ist nicht nötig. Von der Wanduhr abhängig ist die Bildschleife (Schritte je Bild, Sensorverzögerung der Thermostate, Strömungsuhr, Sonnen-Worker). Bitgleichheit gegen den ununterbrochenen Lauf gilt deshalb bei **gleicher Bildfolge**; für Leitung, Strömung und Konvektion ohne Strahlung/Sonne/Thermostat bei jeder Bildfolge.
  - **Szenenänderungen während des Laufs (Task_07):** Bearbeiten ist live; `setScene` behält das Feld, setzt aber Bilanz/Löserzeit zurück. Verhalten des Verlaufs: offene Frage unten (Research 7.1).
  - **Zeitsteuerung/Design:** `TimeControls.svelte` (`.time` mit Reset, Schritt, Play, `.time-readout`, Zeitraffer), Sensorgraph `SensorGraph.svelte`. Eine Zeitleiste/ein Spulregler ist im Entwurf nicht enthalten → zuerst im Artefakt `docs/design/haupt-editor.html` ergänzen und abnehmen lassen. Abgenommenes Design: `Roadmap/README.md`, Abschnitt "Design-Referenz", und `docs/design.md`; Gestaltungswerte nur aus den zentralen Tokens.
  - **Kommando-API/MCP (Task_18/19):** Verlauf auch per API steuerbar (`sim.history.list`, `sim.history.seek`), damit ein KI-Client frühere Zustände auswerten kann. Weil Spulen den Zustand wirklich in den Löser zurückstellt, liefern die vorhandenen Abfragen (`sim.status`, Sensoren, `view.image`) ohne Änderung den gewählten Zeitpunkt.
  - **Planer (Task_18):** `SimScheduler` (`src/api/scheduler.ts`) entfernt einmalige Aufgaben beim Auslösen; fürs Weiterrechnen ab einem früheren Punkt braucht er `rewind(t)` (Research 7.4).
  - **Bekannte Stolpersteine im Bestand (Research 3.3):** `SensorLog.push` leert den Verlauf bei einer früheren Zeit; `SimRuntime.reset()` setzt die Regler nicht zurück (der CPU-Rechenkern schon); `SimRuntime.stepOnce()` rechnet ohne die dynamischen Quellen des Bilds.
  - **Export (Task_20):** Videoexport könnte künftig aus dem Puffer erzeugt werden (nicht Teil dieses Tasks, Schnittstelle aber nicht verbauen).

## Umfang

**Gehört dazu:**

- **Ringpuffer** mit konfigurierbarem Speicherbudget (Vorgabe 256 MiB GPU, 128 MiB auf kleinen Geräten, 64 MiB im CPU-Modus; Einstellung im Browser unter `heat2d.history`), ältester Eintrag wird überschrieben; Anzeige der verfügbaren Zeitspanne. Unter 4 Plätzen im Budget ist der Verlauf aus, mit Erklärung.
- **Aufzeichnung** ohne spürbare Kosten im Lauf: verlustfreie Vollzustände als Kopie auf der GPU (`copyBufferToBuffer`, kein Readback der Felder), Abstand in Bildern, adaptiv zum Budget.
- **Spulen im Pausenzustand:** Zeitleiste/Regler mit Ziehen, Einzelschritt zurück/vor, Tastenkürzel (z. B. ← / →, Umschalt für große Sprünge), Sprung an Anfang/Ende des Puffers; Anzeige von simulierter Zeit und Position im Puffer. Feld, Overlays (Isothermen, Pfeile, Strömungsfeld), Sensorwerte, Graph-Cursor und Bilanz zeigen den gewählten Zeitpunkt.
- **Weiterrechnen ab einem früheren Zeitpunkt:** Zustand vollständig wiederherstellen, Zukunft im Puffer und im Sensorverlauf verwerfen (mit klarer Anzeige), Planer zurückstellen, bitgleiche Fortsetzung.
- **Zwischen Einträgen:** Die Research empfiehlt **Einrasten auf Einträge** in diesem Task; exakte Zwischenpositionen durch Neuberechnung sind machbar, aber eine zweite Stufe (siehe offene Fragen).
- **Szenenänderungen, Zeit-Betriebsart, Modus, „Stationär lösen“, Reset:** festgelegtes Verhalten (siehe offene Fragen), dokumentiert und getestet.
- Beide Laufzeiten (GPU und CPU-Modus), Kommando-API/MCP, i18n DE/EN, Kurzanleitung, `docs/architecture.md`.

**Gehört nicht dazu:**

- Rückwärtsrechnen der Wärmeleitung (physikalisch schlecht gestellt) – Spulen erfolgt nur über gespeicherte Zustände bzw. Vorwärts-Neuberechnung.
- Speichern des Puffers in der Szenendatei oder im Teilen-Link.
- Videoexport aus dem Puffer (Folge-Task).
- Spulen während die Simulation läuft (nur im Pausenzustand; beim Start springt die Anzeige ans Ende bzw. es wird ab der gewählten Stelle weitergerechnet).
- Verlustbehaftete Vorschaubilder (f16) für flüssigeres Ziehen – erst nach Messung entscheiden (Research 5.2).

## Research vorab

**Vorab erledigt am 2026-12-03 auf Wunsch des Nutzers** (vor dem Start des Tasks, ohne `RUN_`-Umbenennung): [`docs/research/Task_26-verlaufspuffer.md`](../../docs/research/Task_26-verlaufspuffer.md).

**Beim Start auf Aktualität prüfen**, bevor Code entsteht:

1. Zustandstabelle (Research 3) gegen den dann aktuellen Code abgleichen – Task_23 bis Task_25 können Löser, Laufzeit und Zeitsteuerung geändert haben (neue Puffer, neue Variablen in `SimRuntime`/`CpuEngine`).
2. Die als ungeprüft markierten Quellen nachlesen (Research 2: Wortlaut WGSL 15.7.5 und WebGPU-Fehlerbereiche, Griewank & Walther, Online-Checkpointing).
3. Die Kostenschätzungen (Research 6.1) durch Messungen ersetzen – sie stammen aus vorhandenen Messwerten, nicht aus eigenen Läufen.
4. Abweichungen in der Research-Datei nachtragen (Datum), dann erst die Umsetzungsschritte beginnen.

- **Zu klärende Fragen und Antworten der Research:**
  1. Vollständige Zustandsliste je Laufzeit → Research 3.1 (GPU) und 3.2 (CPU), Prüfung über den Fremdinstanz-Test (Research 8).
  2. Determinismus der GPU-Kernel → bitgleich, keine Toleranz; Einschränkung „gleiche Bildfolge“ (Research 4).
  3. Speicherstrategie → verlustfreie Schlüsselzustände im Ring, Abstand nach Budget; Revolve nur als Gedanke; f16-Bilder nicht in diesem Task (Research 5, 6).
  4. Kosten der Aufzeichnung und Spullatenz → Schätzung im Zielbereich, Messplan (Research 6.1).
  5. Szenenänderungen, Zeit-Betriebsarten, „Stationär lösen“, Skriptaufgaben, Sensorverlauf → Research 7.
- **Vorgegebene Quellen:** WebGPU-Spezifikation (Pufferkopien, Speichergrenzen); Literatur zu Checkpointing (Griewank & Walther, „Algorithm 799: Revolve“, ACM TOMS 2000).
- **Ausgangspunkt – vorhandene Recherche:** `docs/architecture.md` (Laufzeit, Messwerte) und die Erkenntnisse der Tasks 07, 09, 13–15, 17, 18 in `Roadmap/Archiv/`.
- **Freigabe durch den Nutzer vor der Umsetzung:** nein – nur informieren, wenn das Ergebnis vom Plan abweicht. **Abweichungen, über die der Nutzer informiert wurde bzw. beim Start zu informieren ist:** (a) „bitgleich“ gilt bei gleicher Bildfolge (Research 4.3), (b) Zustände sind doppelt so groß wie angenommen, (c) Empfehlung Einrasten statt Zwischenpositionen und Aufteilung in zwei Stufen.

## Umsetzungsschritte

Reihenfolge ist TDD-Reihenfolge: je Schritt zuerst der genannte Test (rot), dann der Code. Vor Schritt 2 müssen die offenen Fragen unten entschieden sein.

1. **Research prüfen** (Abschnitt oben, Punkte 1–4) und Abweichungen nachtragen.
2. **Design:** Zeitleiste/Spulregler mit Marken der Einträge, Schritt-zurück-Knopf, Anzeige von Pufferspanne und Position, Hinweis „Zukunft wird verworfen“, Zustand „Verlauf aus/zu wenig Speicher“, Graph-Cursor, Einstellung des Budgets, Tablet/Touch, hell/dunkel – in `docs/design/haupt-editor.html` ergänzen, in `docs/design.md` festhalten, abnehmen lassen.
3. **Kern ohne DOM** (`src/sim/history/`, Tests `tests/unit/sim/history/`):
   - `ring.ts`: `HistoryRing<M>` – Plätze aus Budget und Platzgröße, `push(meta)` (überschreibt den ältesten, liefert den Platzindex), `findByTime(t)`, `truncateAfter(id)`, `clear()`, `entries`, `span`; Abstandsregel `keyInterval(slots, frameSeconds, targetSpan)`.
   - `types.ts`: `HistoryEntryInfo { id, time, stepCount, jump?: "steady" }`, `HistoryInfo { supported, reason?, entries, cursor, head, span, usedBytes, budgetBytes, interval }`, `stateBytes(grid, { flow, patches })` (Formeln aus Research 5.1).
   - `SensorLog.truncateAfter(t)` (`src/sim/sensors/log.ts`).
   - `SimScheduler.rewind(t)` (`src/api/scheduler.ts`) samt Aufbewahren gefeuerter einmaliger Aufgaben und Herkunft „von einer Aufgabe angelegt“; `HeatApi.onTimeRewind(t)`.
   - `ThermostatController.capture()/restore()`, `ThermostatBank.capture()/restore()` (`src/sim/thermostat.ts`, `src/sim/dynamics.ts`).
4. **CPU-Laufzeit:**
   - `RefHeatSolver.captureState()/restoreState()` (Feld, Zeit, Schritte, `e0`, `sup`, Zeitschrittplan) – Test Research 8.1.
   - `CpuEngine.historyCapture()`, `historyRestore(id)`, `historyTruncate(id)`, `historyClear()`, `setHistoryBudget(bytes)`; Zustände bleiben im Worker, zurück gehen nur Metadaten – Test Research 8.2 (inkl. Fremdinstanz).
   - Nachrichten in `src/sim/cpu/protocol.ts`/`host.ts`/`client.ts`; `CpuRuntime`: Aufzeichnung alle K Bilder, Eintrag beim Anhalten, Spulen über `frame({ steps: 0 })`, kein `log.push` neben der Gegenwart.
5. **GPU-Laufzeit:**
   - Rohzugriff für Tests: θ und `lo` getrennt, u/v/p, Uhr-Plätze.
   - `GpuHeatSolver.stateBuffers()`, `captureBalance()/restoreBalance()` (leert die Akkumulatoren, erhöht `epoch`), `GpuFlowSolver.stateBuffers()`, `GpuRadiation.stateBuffers()` + `needInit` – Tests Research 8.3 Löserebene (inkl. Fremdinstanz, Hardware und SwiftShader).
   - `src/sim/gpu/history.ts`: `GpuHistory` – ein Puffer je Platz (`COPY_SRC | COPY_DST`), Anlegen bei Bedarf mit `pushErrorScope("out-of-memory")`, `encodeCapture(encoder, slot)`, `encodeRestore(encoder, slot)`, kleiner Rücklesepuffer je Platz für Diagnose und Uhr.
   - `SimRuntime`: Aufzeichnung im Bild-Encoder nach den Schritten, Eintrag beim Anhalten und nach „Stationär lösen“, Zurücksetzen (Puffer, CPU-Zustand, Sonnen-Deposition als gehaltenes Array, Uhr und Sensoren neu lesen, Tracer neu setzen, ein Bild ohne Schritte), Sprungzähler gegen veraltete Rücklesungen, Verlaufsgrenzen (Szene, Betriebsart, Modus, Reset, Laden, Gitter, Geräteverlust), deterministischer Testantrieb – Test Research 8.3 Laufzeitebene.
6. **Schnittstelle `Runtime`** (`src/ui/runtime.ts`), in beiden Laufzeiten:
   - `historySeek(target: { entry: number } | { time: number }): Promise<HistoryEntryInfo | null>` (nur angehalten; `time` rastet auf den nächstgelegenen Eintrag),
   - `historyStep(direction: -1 | 1, big?: boolean): Promise<HistoryEntryInfo | null>`,
   - `setHistoryBudget(bytes: number): void` (0 = aus),
   - `RuntimeStats.history: HistoryInfo`; `setRunning(true)` neben der Gegenwart verwirft die Zukunft und meldet es einmalig (`history.discarded`).
7. **Oberfläche:** `TimeControls.svelte` (Zeitleiste, Schritt zurück, Spanne), `SensorGraph.svelte` + `src/ui/measure/graph.ts` (Cursor), `src/ui/editor/shortcuts.ts` (Tasten), Einstellung des Budgets, Hinweis beim Verwerfen, `App.svelte` (`ApiHost`), i18n `de.ts`/`en.ts`.
8. **API/MCP:** Kommandos `sim.history.list`, `sim.history.seek`, `sim.history.step` in `src/api/catalog.ts` (mit gültigem Beispiel für den Katalogtest), `ApiHost`/`headless-host.ts`, `docs/api.md` neu erzeugen; MCP übernimmt sie aus dem Katalog.
9. **Messungen und Doku:** Aufzeichnungskosten und Spullatenz messen (Research 6.1, Messplan), `docs/architecture.md` (Abschnitt Verlaufspuffer, Messwerte, Regel „neuer Zustandspuffer gehört in die Sicherung“), `docs/user-guide.md` (Funktion und Grenzen, u. a. Skripte mit eigenem Gedächtnis), `docs/testing.md` (neue Befehle), Abgleich mit dem Design-Artefakt.

## Tests

Alle Tests dieses Tasks werden permanent in `tests/` im Hauptverzeichnis des Projekts abgelegt (siehe `AGENTS.md`). Vergleiche auf Bitgleichheit immer byteweise (`Uint8Array` über dem Puffer bzw. `Object.is` je Zahl), nie mit Toleranz.

- **Unit (Ringpuffer, `tests/unit/sim/history/ring.test.ts`):** Belegung ≤ Budget bei jeder Folge von `push`; nach Plätze + 3 Einträgen fehlen genau die 3 ältesten; `findByTime` liefert bei Zeiten vor dem ersten, zwischen zwei und nach dem letzten Eintrag den nächstgelegenen (Gleichstand → der frühere); `truncateAfter` entfernt genau die späteren Einträge; halbes Budget → doppelter Abstand; weniger als 4 Plätze → `supported: false`.
- **Unit (Löser f64, `tests/unit/sim/ref-solver-state.test.ts`):** 40 Schritte gegen 17 + Sichern + 9 + Zurücksetzen + 23, für explizit, RKL2, implizit: Feld, Zeit, Schrittzahl und `readEnergy()` bitgleich; dasselbe mit einer frisch erzeugten Löserinstanz.
- **Bitgleichheit CPU (`tests/unit/sim/cpu/history.test.ts`):** Folge `frame({ steps: 3 })`, 30 Bilder gegen 11 + Sichern + 7 + Zurücksetzen + 19. Szenen: Leitung, Thermostat PI, Sonne mit Tagesgang, Flächenstrahlung, Zeitgrenze des Planers mit verkürztem Schritt. Gleich: `theta`, `sensors`, `energy`, `thermostats`, `time`, `stepCount` jedes Bilds; zusätzlich Fremdinstanz.
- **Bitgleichheit GPU, Löserebene (`tests/browser/sim/gpu/history.test.ts`):** `GpuHeatSolver` (explizit, RKL2 s = 10, implizit), `GpuFlowSolver` (Hohlraum 64², CFL-gesteuert), `GpuConvection` (beheizter Hohlraum 48²), `GpuRadiation` (zwei Platten, Sonne, Stellgröße): Rohpuffer θ, `lo`, u, v, p, Uhr und J bitgleich, auch in einer Fremdinstanz; grün auf echter GPU und mit `HEAT2D_WEBGPU=swiftshader`.
- **Bitgleichheit GPU, Laufzeit (`tests/browser/ui/history.test.ts`):** `SimRuntime` mit deterministischem Antrieb; Szenen Kanal mit Hindernis, Konvektion mit Ventilator, Flächenstrahlung, „Haus in der Sonne mit geregelter Heizung“: Rohpuffer, Reglerzustände, Zeit und Bilanz bitgleich. Ohne den Antrieb (freie Bildschleife) nur für Leitung und Konvektion: Feld bitgleich, Bilanz innerhalb 1e-6·(|E| + |E₀|).
- **Anzeige am Verlaufspunkt (browser):** Nach `historySeek` stimmen `readField()`, Sensorwerte und Bilanz mit den beim Aufzeichnen gelesenen Werten überein; der Sensorverlauf bleibt unverändert, solange nicht weitergerechnet wird.
- **Skriptaufgaben (`tests/unit/api/scheduler.test.ts`):** einmalige Aufgabe bei t = 100, Lauf bis 150, zurück auf 60, weiter → feuert genau einmal erneut mit Zeit 100; periodische (Periode 30) feuert bei 90, 120, 150; eine von einer Aufgabe angelegte Folgeaufgabe existiert danach genau einmal.
- **Sensorverlauf (`tests/unit/sim/sensors/log.test.ts`):** `truncateAfter(t)` lässt Zeilen ≤ t unverändert, entfernt spätere; ohne Verdichtung ist der Verlauf nach Zurückspulen und Weiterrechnen gleich dem ununterbrochenen Lauf.
- **Verlaufsgrenzen:** Verhalten gemäß Entscheidung zu Szenenänderung, Zeit-Betriebsart, Modus, Reset, Laden, „Stationär lösen“ – je ein Test in beiden Laufzeiten (Eintragsliste vorher/nachher).
- **Speicher:** Budget wird nie überschritten (Summe der Platzgrößen); ein künstlich fehlschlagendes Anlegen (Fehlerbereich) senkt das Budget, ohne dass die Simulation stoppt.
- **Leistung (`tests/browser/sim/gpu/history-rate.bench.test.ts`, E2E analog `tests/e2e/visual.spec.ts`):** Schrittrate mit Aufzeichnung ≥ 98 % der Rate ohne, bei 1024² für Leitung (RKL2) und Strömung; Spulen auf einen Eintrag < 50 ms bis `onSubmittedWorkDone` des gezeichneten Bilds (1024² GPU, 256² CPU).
- **API (`tests/unit/api/`):** `sim.history.list/seek/step` über den Fake-Host und die kopflose App; Katalogtest führt die Beispiele aus.
- **E2E (`tests/e2e/history.spec.ts`):** Pausieren, mit Regler und Tasten zurück/vor, Sensorwert und Graph-Cursor folgen, Weiterrechnen mit Hinweis; Touch-Geste auf Tablet; CPU-Modus (`?backend=cpu`).

## Akzeptanzkriterien

Der Task gilt erst als fertig, wenn alle Punkte erfüllt und durch Tests oder einen konkreten Befehl belegt sind:

- Alle Tests grün.
- Im Pausenzustand lässt sich innerhalb der Pufferspanne zurück- und vorspulen; Feld, Overlays, Sensoren und Bilanz zeigen den gewählten Zeitpunkt.
- Weiterrechnen ab einem früheren Zeitpunkt ist im CPU-Modus und auf der GPU bitgleich: Zustand am Verlaufspunkt identisch, Fortsetzung bei gleicher Bildfolge identisch zum ununterbrochenen Lauf (Research 4.3), belegt auch mit einer Fremdinstanz.
- Speicherbudget wird eingehalten; Aufzeichnungskosten und Spullatenz im Zielbereich (gemessen, in `docs/architecture.md` festgehalten).
- Kommando-API/MCP, `docs/api.md`, `docs/user-guide.md`, `docs/design.md` aktualisiert; Research verlinkt.
- Abgleich mit dem abgenommenen Entwurf: Die betroffenen Oberflächenteile wurden im Browser gegen das Design-Artefakt geprüft (Screenshot), Abweichungen sind keine oder im Artefakt nachgezogen und abgenommen.

## Offene Fragen / Annahmen

Die Empfehlungen stammen aus der Vorab-Research; entschieden ist nichts davon. Vor Umsetzungsschritt 2 beim Nutzer klären.

- **Offen: Szenenänderungen.** (A) Jede physikalisch wirksame Änderung leert den Verlauf, wie heute die Bilanz; reine Sensor-/Namensänderungen nicht. (B) Einträge bleiben über Änderungen hinweg, Zurückspulen vor eine Änderung stellt beim Weiterrechnen die damalige Szene als Undo-fähiges Kommando wieder her. **Empfehlung: A in diesem Task, B als Folge-Task.** Grund: B braucht beim Spulen eine Neu-Rasterung (bei 1024² ≥ 70 ms), das Strahlungsmodell aus dem Worker, eine Lösung für Vorschau-Zwischenstände beim Ziehen und für Gitterwechsel (Research 7.1).
- **Offen: Bearbeiten im zurückgespulten Zustand.** **Empfehlung: erlauben; die Bearbeitung gilt als „Weiterrechnen von hier“** – der gezeigte Zustand wird Gegenwart, die Zukunft wird mit Hinweis verworfen (unter A leert die Änderung den Verlauf ohnehin). Grund: passt zu „Bearbeiten ist live“, kein gesperrter Editor. Alternative: Bearbeiten erst nach ausdrücklichem „Von hier weiterrechnen“.
- **Offen: Wortlaut „bitgleich“.** In Szenen mit Strahlung, Sonne oder Thermostat hängt die Rechnung von der Bildfolge ab (Wanduhr). **Empfehlung: Kriterium wie oben fassen** (identischer Zustand, identische Fortsetzung bei gleicher Bildfolge). Wer exakte Wiedergabe auch dieser Fälle in der App will, braucht das Bild-Journal der zweiten Stufe.
- **Offen: Zwischen Einträgen.** **Empfehlung: in diesem Task Einrasten auf Einträge**; exakte Zwischenpositionen (Bild-Journal + Neuberechnung) als zweite Stufe. Grund: Die Neuberechnung kostet so viel wie das Rechnen selbst – bei den budgetbedingten Abständen 20 bis 300 Bilder je Sprung, bei 1024² mit Strömung Sekunden (Research 5.2).
- **Offen: Ring oder ausdünnender Verlauf.** Ring = die letzten ≈ 60 s Laufzeit in gleichmäßigen Abständen; ausdünnend = ganzer Lauf seit t = 0, nach hinten gröber. **Empfehlung: Ring** (entspricht dem Ziel, beschränkte Wartezeit, „Reset auf t = 0“ gibt es schon). Die Zielspanne (Vorgabe 60 s) bitte bestätigen.
- **Offen: Zeit-Betriebsart und Genauigkeitsmodus.** **Empfehlung: Wechsel ist eine Verlaufsgrenze** (leert den Verlauf). Grund: Der Wechsel baut Kopplung und Bilanz um; Einträge der anderen Betriebsart zurückzuholen wäre fehleranfällig (Research 7.2).
- **Offen: Skriptaufgaben beim Zurückspulen.** **Empfehlung:** periodische und nach dem Rückspulpunkt gefeuerte einmalige Aufgaben feuern erneut; von Aufgaben angelegte Folgeaufgaben werden entfernt und entstehen neu; Variablen im Skript werden nicht zurückgespult (dokumentierte Grenze, Research 7.4).
- **Offen: Aufteilung des Tasks (Vorschlag, keine neuen Dateien angelegt).** Der Umfang ist groß (zwei Laufzeiten, Planer, Design, API). **Empfehlung: Task_26 = Stufe 1** (Schlüsselzustände, Einrasten, Variante A, beide Laufzeiten, Oberfläche, API). **Folge-Task = Stufe 2** (Bild-Journal mit exakten Zwischenpositionen, Szenenstände nach Variante B, ggf. Vorschaubilder, Video aus dem Puffer). Falls der Nutzer alles in einem Task will, wächst er etwa auf das Doppelte.
- Annahme: Standard-Speicherbudget 256 MiB auf der GPU (128 MiB, wenn `navigator.deviceMemory` ≤ 4 oder grober Zeiger), 64 MiB im CPU-Modus; Einstellung im Browser, nicht in der Szene. Eine Abfrage des freien Grafikspeichers gibt es in WebGPU nicht.
- Annahme: „Reset“ und Laden leeren den Puffer; „Stationär lösen“ legt einen neuen Eintrag an (Kennzeichen Sprung), frühere Einträge bleiben. Geräteverlust leert den Puffer.
- Annahme: Die Auffälligkeiten aus Research 3.3 (Regler-Reset der GPU-Laufzeit, Einzelschritt ohne dynamische Quellen) werden in diesem Task mit je einem Test geklärt und angeglichen, weil der Verlauf gleiches Verhalten beider Laufzeiten braucht.

## Notizen zu diesem Task

Taskspezifische Informationen während der Arbeit hier festhalten. Taskübergreifendes gehört in `Roadmap/README.md`.

- 2026-12-03: Vorab-Research erstellt (nur Code-Lektüre und Rechnung, keine GPU-Läufe); Task um Schnittstellen, TDD-Reihenfolge und Testkriterien erweitert. Kein Anwendungscode, keine Tests.
- 2026-12-03, Entscheidungen per Delegation (Nutzer: Empfehlungen übernehmen, Design selbst entscheiden, ohne Rückfragen durcharbeiten): Stufe 1 (Einrasten, Variante A), Bearbeiten im zurückgespulten Zustand = Weiterrechnen von hier, Wortlaut „bitgleich bei gleicher Bildfolge“, Ring mit 60 s Zielspanne, Zeit-Betriebsart und Modus sind Verlaufsgrenzen, Skriptaufgaben feuern nach dem Zurückspulen erneut. Stufe 2 geht als Folge-Task in Task_28 ein.

## Abschluss-Checkliste

Reihenfolge und Details stehen in `AGENTS.md`, Abschnitt "Abschluss- und Archivierungs-Workflow".

- [x] Falls vorhanden: "Research vorab" abgeschlossen und verlinkt (vorab erstellt 2026-12-03; beim Start auf Aktualität geprüft)
- [x] Alle Akzeptanzkriterien erfüllt, Tests liegen permanent in `tests/` und laufen grün (Design-Sichtprüfung durch den Nutzer offen, per Delegation)
- [x] Abschnitt "Erkenntnisse für Folge-Agenten" unten ausgefüllt
- [x] Folge-Tasks und `Roadmap/README.md` geprüft und bei Bedarf angepasst
- [x] Datei ohne `RUN_` nach `Roadmap/Archiv/` verschoben

## Erkenntnisse für Folge-Agenten

- **Umgesetzt (und Abweichungen vom Plan):** Stufe 1 in beiden Laufzeiten: Ring (`src/sim/history/ring.ts`), `HistoryController` (`src/ui/history-control.ts`), GPU-Sicherung über Pufferkopien (`src/sim/gpu/history.ts`, `stateRegions()` in Wärme-, Strömungs- und Strahlungslöser), CPU im Worker (`CpuEngine.history*`, Nachricht `history`), `SensorLog.truncateAfter`, `SimScheduler.rewind`, Regler-`capture/restore`; Oberfläche: Zeitleiste `HistoryBar.svelte` in der Zeitsteuerung, Graph-Cursor, Komma/Pfeile, Hinweis-Toast, Einstellung „Verlaufsspeicher“ (`src/ui/history-settings.ts`, `heat2d.history`). **Abweichungen:** Kommandos heißen `history.list/seek/step` statt `sim.history.*` (Katalogregel `^[a-z]+\.[a-zA-Z]+$`). Statt eines „deterministischen Antriebs“ prüft die Laufzeitebene Spulen und Weiterrechnen über `stepOnce` (gleiche Bildfolge) und die Löserebene mit festen Schrittfolgen; `GpuConvection` und `GpuRadiation` haben keinen eigenen Löserebenen-Test (Konvektion nutzt die Puffer von Wärme und Strömung; J ist über `stateRegions()` gesichert und im Laufzeittest abgedeckt). Bilanz-Zufuhr nach dem Weiterrechnen nur innerhalb 1e-6·(|E| + |E₀|) gleich, weil die f32-Akkumulatoren je Diagnose summiert werden. Research 3.3 angeglichen: GPU-`reset()` setzt die Regler zurück, GPU-`stepOnce()` rechnet über die Bildschleife (dynamische Quellen, Zeitgrenze) – Test in `tests/browser/ui/sun-thermostat.test.ts`.
- **Learnings & Stolpersteine:** Der Toast-Container `.ed-toasts` erscheint nur, wenn seine Bedingung den Toast mit aufzählt – der Hinweis „Zukunft verworfen“ fehlte auf der GPU, im CPU-Modus fiel es wegen des CPU-Hinweises nicht auf (E2E deckte es auf). Die Zeitleiste muss schmal bleiben (96 px Regler, sichtbar nur „−Δt“), sonst schneidet die Kopfleiste bei 1440 px „Stationär lösen“ ab. Mit gekoppelter Strömung liest die Sicherung die Uhr zurück, um die Eintragszeit zu korrigieren. Im zurückgespulten Zustand darf die Laufzeit nicht in den Sensorverlauf schreiben, und `api.onFrame` läuft nicht (Planer steht).
- **Wichtige Entscheidungen und ihre Gründe:** siehe Notizen (alle per Delegation nach den Empfehlungen der Research). Zusätzlich: Budget-Vorgaben 256/128/64 MiB; weniger als 4 Plätze → Verlauf aus; Taste Komma (Umschalt: 10), ←/→ spulen nur ohne Auswahl und angehalten; ein Allokationsfehler (`out-of-memory`-Fehlerbereich) senkt das Budget statt die Simulation zu stoppen.
- **Auswirkungen auf Folge-Tasks:** Jeder neue zustandstragende GPU-Puffer gehört in `stateRegions()` des Lösers (Regel in `docs/architecture.md`), sonst bricht `tests/browser/sim/gpu/history.test.ts` bzw. die Bitgleichheit. Neue Verlaufsgrenzen (Szenenänderung) laufen über `applyScene`/`pump`. Stufe 2 (Bild-Journal mit Zwischenpositionen, Szenenstände nach Variante B, Vorschaubilder, Video aus dem Puffer) ist ein Folge-Task aus Task_28.
- **Hinweise zu Tests und Befehlen:** Löser: `npx vitest run --project browser tests/browser/sim/gpu/history.test.ts`; Laufzeit/UI: `tests/browser/ui/history.test.ts`, `history-ui.test.ts`; Messung `tests/browser/sim/gpu/history-rate.bench.test.ts --silent=false` (1024² RKL2: 99,9 % Rate, Zurücksetzen 3,7 ms); E2E `npx playwright test tests/e2e/history.spec.ts --project=app` (Screenshot `app-verlauf.png` mit `HEAT2D_E2E_SHOTS`).
