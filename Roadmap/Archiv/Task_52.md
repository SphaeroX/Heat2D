# Task_52: Ergebnisse je Variante und Vergleichsansicht

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_52.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Jede Variante bekommt ein festgehaltenes **Ergebnis** (Kennwerte, Sensorwerte, Feldbild); alle Varianten lassen sich mit einem Klick unter gleichen Bedingungen rechnen und in einer **Vergleichsansicht** nebeneinanderstellen: Tabelle mit Abweichung zur Bezugsvariante, Feldbilder mit gemeinsamer Farbskala, übereinandergelegte Sensorkurven, Differenzfeld. Auftrag des Nutzers (2026-12-11): „mehrere Versionen … miteinander vergleichen, um das Beste herauszufinden.“

## Kontext & Abhängigkeiten

- **Task_50/51:** Projekt, Varianten, Variantenwechsel in der Laufzeit, Diff. Erkenntnisse lesen.
  - Schnittstellen (Stand Task_51): `diffScenes`/`SceneDiff`/`sameValue` in `src/core/project/diff.ts` (für den Fingerabdruck: „rein darstellende Felder“ wie Name, Notizen/Feldobjekte stehen dort getrennt in `property name` bzw. `objects`), API `case.diff`. Die Variantenleiste (`CaseBar.svelte`) hat rechts schon „Änderungen (n)“ und das Auge-Icon; die Änderungsliste (`ChangesPanel.svelte`) liegt als Tafel oben rechts in der Bühne – eine Vergleichsansicht sollte sich davon absetzen (eigener Dialog/Bereich).
  - Stand Task_50: Ein Wechsel (`ProjectSession.select` → `subscribe(fn(doc, switched=true))`) lädt die Szene per `Runtime.loadScene` neu (t = 0, Sensorlog und Verlauf geleert) – Ergebnisse einer Variante überleben den Wechsel heute **nicht**. Gespeicherte Ergebnisse brauchen ein neues optionales Feld der Variante: in `ProjectCase` (`src/core/project/types.ts`), in `orderCase` (`project.ts`, Feldreihenfolge), `caseJson` und `CASE_KEYS`/`decodeCase` (`serialize.ts`) ergänzen; `addCase` kopiert dann keine Ergebnisse (wie `origin`). Kopfloser Lauf je Variante: `HeadlessHost` hat `session()`/`loadProject`, `case.select` setzt dort ebenfalls t = 0 (`selectCaseApi` → `ctx.timeReset(0)`).
- **Messwerte:** Sensoren (`sensors.read`, `sensors.log`), Energiebilanz (`balance.get`), Kennzahlen (`metrics.get`), Genauigkeitsampel, „Stationär lösen“ (`sim.solveSteady`), `sim.runFor` (Task_18), Feldbild (`view.image`, `src/ui/field-image.ts`), Feldexport (Task_20).
- **Bericht (Task_29):** `src/report/model.ts` sammelt bereits Werte für eine Szene – Sammellogik wiederverwenden statt doppeln.
- **Design:** per Delegation; neue Ansicht „Vergleich“ in `docs/design.md` + Muster unter `docs/design/`, nur Tokens; Ampeln als Form + Text.

## Umfang

**Gehört dazu:**

- **Ergebnis einer Variante (`CaseResult`, Kern ohne DOM):** Zeitpunkt (simulierte Zeit, stationär ja/nein), Lauf-Einstellungen, Modus (Interaktiv/Genau), Backend (GPU/CPU), Gitter; Feldkennwerte T_min/T_max/T_mittel (gesamt und je Körper über die Zellen des Körpers), Sensorwerte (Endwert, Mittel/Min/Max, heruntergetastete Zeitreihe), Energiebilanz mit Fehler, Genauigkeitsampel, Kennzahlen (Ra, Re, Nu … soweit vorhanden), Feldbild (PNG) und das Temperaturfeld in reduzierter Auflösung für das Differenzfeld. **Fingerabdruck der Szene** (Hash der serialisierten Szene ohne reine Darstellungsfelder): Ändert sich die Variante, gilt ihr Ergebnis als „veraltet“ und wird so gekennzeichnet.
- **Lauf-Einstellungen des Projekts:** „stationär lösen“ oder „für Dauer t rechnen“ (simulierte Zeit), Modus; gelten für alle Varianten, damit die Ergebnisse vergleichbar sind.
- **Rechnen:** „Diese Variante rechnen“ und „Alle Varianten rechnen“ (nacheinander in der vorhandenen Laufzeit, mit Fortschritt je Variante und Abbruch; bereits aktuelle Ergebnisse werden übersprungen); danach ist die zuvor aktive Variante wieder aktiv. Ergebnisse werden im Projekt gehalten und in der Projektdatei gespeichert (optionales Feld `result` je Variante, Format v1 des Projekts ohne Versionssprung; Feldbild und Feld kompakt, Größenbudget je Variante festlegen und testen).
- **Vergleichsansicht (Dialog oder eigene Ansicht):**
  - Wahl der **Bezugsvariante** (Standard: erste) und der gezeigten Varianten.
  - **Tabelle:** Zeilen = Kennwerte (Sensoren, T_max je Körper, Bilanzposten …), Spalten = Varianten; je Zelle Wert, Δ absolut und relativ zur Bezugsvariante; je Zeile wählbar „kleiner ist besser / größer ist besser / neutral“, bester Wert markiert (Form + Text, nicht nur Farbe); Sortieren der Varianten nach einer Zeile; veraltete/fehlende Ergebnisse gekennzeichnet; Ampel je Variante.
  - **Feldbilder nebeneinander** mit **gemeinsamen Farbskalengrenzen** und einer Legende.
  - **Differenzfeld** T_Variante − T_Bezug (divergierende, bei 0 zentrierte Skala; nur bei gleichem Gebiet, sonst Hinweis; unterschiedliche Gitter werden auf das gröbere gemittelt).
  - **Sensorkurven** gleicher Sensor-ID über alle Varianten in einem Graphen (Strichmuster je Variante).
  - Export der Tabelle als CSV.
- **API/MCP:** `case.run` (eine/alle), `case.results` (Kennwerte als Daten), `case.compare` (Tabelle mit Δ zur Bezugsvariante).
- **Doku:** `docs/architecture.md`, `docs/project-format.md`, `docs/user-guide.md` (+ `.en`), `docs/design.md`, `docs/testing.md`, `docs/api.md`, Changelog.

**Gehört nicht dazu:**

- Vergleichsbericht als PDF/HTML/Markdown (Task_54), Optimierer (Task_55), paralleles Rechnen mehrerer Varianten, Vergleich von Strömungsfeldern über |u|max und Sensoren hinaus.

## Research vorab

- Keine eigene Recherche nötig. Orakel: analytische Lösungen (ebene Wand mit zwei Leitfähigkeiten → Wärmestrom verhält sich wie k₁/k₂; stationäre lineare Temperaturprofile → Differenzfeld analytisch bekannt) und der f64-Referenzlöser – nie die eigene GPU-Ausgabe.

## Umsetzungsschritte

1. Kern (TDD): `CaseResult`, Fingerabdruck, Vergleichstabelle (Δ, bester Wert, Sortierung), Differenzfeld inkl. Mittelung auf das gröbere Gitter.
2. Sammeln der Ergebnisse aus der Laufzeit (gemeinsam mit `src/report/model.ts`), Lauf-Einstellungen, „rechnen“ einzeln/alle mit Abbruch.
3. Speicherung im Projektformat (optional `result`), Größenbudget.
4. Design-Ergänzung, Vergleichsansicht, i18n.
5. API/MCP, Doku, Browser-/E2E-Tests.

## Tests

- **Unit (Kern):** Vergleichstabelle mit von Hand gerechneten Δ (absolut/relativ, Bezugswert 0 → relativ „–“); bester Wert je Richtung; Fingerabdruck ändert sich bei physikalisch wirksamer Änderung und nicht bei reiner Darstellung (Name, Farbe, Beschriftung); Differenzfeld zweier linearer Profile = analytische Differenz (1e-12); Mittelung 2:1 erhält den Flächenmittelwert exakt.
- **Physik (CPU/f64 und Browser/GPU):** zwei Varianten einer ebenen Wand mit k₁ und k₂ = 2k₁, stationär → Wärmestromsensor-Verhältnis 2 (Toleranz laut `docs/testing.md`), T-Profil-Differenz analytisch; Ergebnis von „Alle rechnen“ je Variante identisch zum Einzellauf derselben Szene.
- **Rundreise:** Projekt mit Ergebnissen speichern/laden → gleiche Tabelle; Größenbudget eingehalten; Ergebnis nach Änderung der Variante als veraltet markiert.
- **API:** Schema und Fehlerfälle (`case.run` bei laufendem Lauf, unbekannte Variante).
- **E2E:** zwei Varianten, „Alle rechnen“, Vergleich öffnen → Tabelle mit Δ, zwei Feldbilder, Differenzfeld sichtbar; CSV-Export.

## Entscheidungen per Delegation

- **Fingerabdruck:** FNV-1a über zwei 32-bit-Bahnen (16 Hex-Zeichen, kein Kryptohash) über kanonisches JSON mit sortierten Schlüsseln; ausgenommen sind Szenenname, `annotations` (Notizen/Feldobjekte/Beschriftungen), Namen und Sperren von Formen, Sensornamen sowie Materialname, -farbe und -muster. Alles andere (auch Sensorlagen, Tiefe, Partikel) zählt als Physik.
- **Ergebnis bleibt bei Bearbeitung erhalten** und wird nur als „veraltet“ markiert (Status aus Fingerabdruck + Lauf-Einstellungen), damit man alte Zahlen noch sieht; „Alle rechnen“ überspringt nur aktuelle.
- **Lauf-Einstellungen gelten für das ganze Projekt** (`project.run`, Standard stationär/Interaktiv); andere Einstellungen machen alle Ergebnisse veraltet.
- **Nach dem Lauf** ist die vorher aktive Variante wieder aktiv – bei t = 0 (die Laufzeit hält nur eine Szene; ihr alter Zeitstand ist verloren). Der Genauigkeitsmodus wird zurückgesetzt.
- **Gespeichert:** Feldbild als PNG (≤ 256 px, eigener Bereich, Skala der Ansicht) für Berichte; für die Vergleichsansicht zeichnet die UI aus dem reduzierten Feld (≤ 128 Zellen, Float32) neu, damit die Farbskala gemeinsam ist. Zeitreihen ≤ 200 Punkte. Budget 512 KiB je Variante (gemessen deutlich darunter).
- **Tabelle:** feste Zeilen `field.max/mean/min`, je Körper `max/mean`, je Sensor Endwert, Bilanz Zufuhr/Abfuhr/rel. Fehler, Kennzahlen; Richtung je Zeile per Knopf (neutral → kleiner → größer), im Projekt gespeichert (`project.compare`). Bester Wert: Stern + „bester“ + grüner Randbalken; Gleichstand markiert alle.
- **Differenzfeld:** eigene divergierende Skala `differenz` (ColorBrewer RdBu umgekehrt, 9 Stützstellen, Mitte unbunt) in `colormap.ts`/`design.md`, nicht im Dropdown; Bereich symmetrisch ±max|ΔT|.
- **Speichern:** mit Ergebnissen speichert die App auch bei nur einer Variante als Projektdatei (sonst gingen die Ergebnisse verloren).
- **UI-Ort:** Knöpfe „Rechnen“ und „Vergleich“ in der Variantenleiste (nur ab zwei Varianten sichtbar), Vergleich als großer modaler Dialog statt eigener Ansicht; Status je Reiter als Form (Kreis aktuell, Dreieck veraltet). Gestaltung im Block „Ergebnisse und Vergleich“ (`docs/design.md`), finale Sichtprüfung durch den Nutzer offen.

## Offene Fragen

- (keine)

## Erkenntnisse für Folge-Agenten

- **Kern:** `src/core/project/results.ts` (`CaseResult`, `RunSettings`, `DEFAULT_RUN_SETTINGS`, `runSettingsOf`, `sceneFingerprint`, `resultStatus`, `decodeCaseResult`/`decodeRunSettings` streng mit Pfad, `encodeField`/`decodeField`/`resultField`, Konstanten `SERIES_POINTS` 200, `RESULT_FIELD_MAX` 128, `RESULT_IMAGE_MAX` 256, `RESULT_BUDGET_BYTES` 512 KiB), `compare.ts` (`compareTable`, `sortCases`, `compareCsv`, Typen `Direction`, `CompareRow`, `CompareTable`), `field.ts` (`remapField`, `reduceField`, `differenceField`). Projekt: `Project.run`, `Project.compare`, `ProjectCase.result` (Format v1 ohne Versionssprung, Reihenfolge `…, active, run, compare, cases` bzw. `…, scene, result`); `setCaseResult`/`setRunSettings`/`setCompareSettings`, Sitzung `setResult`/`setRunSettings`/`setCompare` (ohne Undo, ohne Wechsel).
- **Rechnen:** `src/api/case-results.ts` – `collectCaseResult` (ohne DOM; Körperstatistik über Zellmittelpunkte mit `containsPoint`, Bilanz über `summarizeBalance`, Ampel `accuracyOf`, Kennzahlen `flowNumbers`, PNG über `src/render/png.ts`) und `runCases` (ein Lauf je Host, `onCaseRun`/`cancelCaseRun`/`caseRunActive`). Der Host braucht `readField` (sonst `case.run` → `unavailable`) und sollte `settle` haben: die App wartet über das neue `Runtime.settled` (Szene übernommen, kein Reset offen) und darauf, dass `stats.sensors.time === stats.simTime`; ohne das liest man nach einem Wechsel das Feld der alten Szene.
- **Dauer-Lauf** über den Planer (`scheduler.at(d)` nach `timeReset(0)`), wie `sim.runFor`. Ein stationärer Lauf bringt kein Bilanzfenster (`balance: null`) und als Zeitreihe nur einen Punkt.
- **App:** die Vergleichsansicht muss im Wurzelbereich der App stehen (neben den anderen Dialogen), nicht in der Bühne – dort war die Scrim-Fläche kleiner als der Dialog und der Schließen-Knopf lag außerhalb des Bildschirms (E2E-Timeout). `.dialog--compare` begrenzt sich mit `max-height: 100%` auf die Scrim.
- **Speichern:** mit Ergebnissen schreibt `saveFile` immer eine Projektdatei.
- **Tests:** Physik-Orakel ebene Wand (`tests/unit/api/case-results-api.test.ts`, Browser `tests/browser/ui/case-results.test.ts`): GPU trifft q = kΔT/L·H auf < 1 %, CPU (f64) auf < 0,1 %; Differenzfeld der Zweischichtwand weicht < 2·10⁻³ K von der analytischen Differenz ab (Float32-Speicherung). `FakeHost` hat jetzt `readField` (gleichförmiges Feld). E2E-Downloads brauchen den Rückfallweg (`showSaveFilePicker` = undefined).
- **Abweichung vom Task:** Das Sammeln der Ergebnisse teilt sich keinen Code mit `src/report/model.ts` (der Bericht baut sein Modell aus `ApiStats` + `ReportExtras`); Task_54 sollte den Vergleichsbericht direkt aus `CaseResult` bauen statt die Momentaufnahme des Berichts zu nutzen.
