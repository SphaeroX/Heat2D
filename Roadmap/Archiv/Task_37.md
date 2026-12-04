# Task_37: Wärmestromsensor für alle Übertragungsarten

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_37.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Der Wärmestromsensor zeigt Leitung, Enthalpiestrom der Strömung und Strahlung getrennt und als Summe.

## Kontext & Abhängigkeiten

- **Voraussetzung:** Task_36 archiviert.
- **Herkunft:** Funktionsabgleich mit Energy2D (Task_28), Aufarbeitung [`docs/research/Task_28-energy2d-funktionsabgleich.md`](../../docs/research/Task_28-energy2d-funktionsabgleich.md), Lücke L17. Lizenzgrenze: kein Energy2D-Quelltext, keine Energy2D-Beispieldateien – nur aus öffentlichen Beschreibungen ableiten, eigene Gleichungen mit Quelle.
- Sensorprogramm `src/sim/sensors/program.ts` (f64) und WGSL; Advektion in Flussform (Task_14), Strahlung an Oberflächen (Task_16), Sonne (Task_17).
- **Design:** Neue Bedienelemente zuerst im Artefakt `docs/design/haupt-editor.html` (wörtlicher CSS-Block, per Test geprüft) und in `docs/design.md` ergänzen; Gestaltungswerte nur aus Tokens, Feld-Overlays achromatisch. Design-Entscheidungen sind an den Agenten delegiert (Nutzer, 2026-12-03); Abnahme mit der Durchsicht am Ende.

## Umfang

**Gehört dazu:**

- Advektionsfluss ρc_p·u·(T − T_ref) über die Sensorlinie aus dem Schema von Task_14.
- Strahlungsfluss an Oberflächen, die die Linie schneidet (Task_16/17).
- Anzeige getrennt und Summe in Liste, Graph, CSV; API `sensor.read` mit Anteilen.

**Gehört nicht dazu:**

- Neue Sensorarten.

## Umsetzungsschritte

1. Kern f64 (TDD) mit Orakeln.
2. WGSL, CPU-Modus.
3. Anzeige, API, Doku.

## Tests

Alle Tests dieses Tasks werden permanent in `tests/` im Hauptverzeichnis des Projekts abgelegt (siehe `AGENTS.md`).

- f64: Poiseuille-Kanal mit bekanntem Enthalpiestrom, Kontrollvolumen aus vier Linien schließt die Bilanz (< 1e-6 relativ), reine Leitung unverändert.
- GPU ↔ f64.
- Browser: Anteile in der Liste.

## Akzeptanzkriterien

Der Task gilt erst als fertig, wenn alle Punkte erfüllt und durch Tests oder einen konkreten Befehl belegt sind:

- Alle Tests grün; Physik-Tests prüfen gegen analytische Lösungen, Benchmarks oder den f64-Referenzlöser, nie gegen die eigene GPU-Ausgabe.
- Summe der Anteile schließt die Energiebilanz eines Kontrollvolumens.
- Bestehende Szenen und Benchmarks bleiben mit den Standardwerten bitgleich (Format v1 ohne Versionssprung, neue Felder optional).
- `docs/` aktuell (mindestens `docs/api.md`, `docs/user-guide.md`); Abgleich der betroffenen Oberflächenteile mit dem Design-Artefakt per Screenshot.

## Offene Fragen / Annahmen

- Annahme: T_ref des Enthalpiestroms = Bezugstemperatur der Szene (wie Bilanz).

## Notizen zu diesem Task

Taskspezifische Informationen während der Arbeit hier festhalten. Taskübergreifendes gehört in `Roadmap/README.md`.

- 2026-12-03: Angelegt von Task_28 (Nutzer: Empfehlungen der Research übernehmen, Design delegiert, ohne Rückfragen durcharbeiten).
- 2026-12-04: Aufarbeitung [`docs/research/Task_37-waermestrom-alle-arten.md`](../../docs/research/Task_37-waermestrom-alle-arten.md). Entscheidung per Delegation: Sensorwert = Summe (reine Leitung bitgleich), Anteile in Liste/API/Verlauf/CSV, Graph zeigt die Summe, Sonne nicht im Strahlungsanteil, T_ref = Bezugstemperatur des Lösers.
- Umgesetzt: f64 (`evaluateSensorsCpu` mit `FluxExtras`, `radiationLineWeights`, `advectiveFaceFlux`), GPU-Pass `sensor-parts.wgsl`, GPU-Laufzeit (Kopplung + Radiosität), CPU-Modus (Strahlung), kopflos/API, Sensorliste, CSV, Doku, Screenshot `docs/screens/task37-waermestromanteile.png`.

## Abschluss-Checkliste

Reihenfolge und Details stehen in `AGENTS.md`, Abschnitt "Abschluss- und Archivierungs-Workflow".

- [x] Falls vorhanden: "Research vorab" abgeschlossen und verlinkt
- [x] Alle Akzeptanzkriterien erfüllt, Tests liegen permanent in `tests/` und laufen grün
- [x] Abschnitt "Erkenntnisse für Folge-Agenten" unten ausgefüllt
- [x] Folge-Tasks und `Roadmap/README.md` geprüft und bei Bedarf angepasst
- [x] Datei ohne `RUN_` nach `Roadmap/Archiv/` verschoben

## Erkenntnisse für Folge-Agenten

- **Umgesetzt (und Abweichungen vom Plan):** Leitung + Enthalpiestrom + Strahlung je Wärmestromsensor in f64, GPU (eigener Pass), CPU-Modus (ohne Strömung), API, Liste, Verlauf, CSV. Abweichung: Der Graph zeigt nur die Summe, die Sonne fehlt im Strahlungsanteil (beides offen).
- **Learnings & Stolpersteine:** Geschlossene Linienzüge schließen die Bilanz nur, wenn Paare durch Ecken einheitlich gezählt werden: für beide Linien gilt die Regel „Kreuzprodukt > 0“ auch für die Linienenden gegenüber der Verbindungsgeraden. Linienenden deshalb direkt in m rechnen, nicht über Zellkoordinaten. sensors.wgsl nutzt bereits 8 Speicherpuffer (Standardlimit); `patch` ist in WGSL reserviert. Der kopflose Einzelschritt schreibt nicht in den Verlauf, für Verlaufstests `sim.runFor` nehmen. `radiation: {}` ohne `boundary` ist ungültig, das Modell meldet dann nur einen Fehler.
- **Wichtige Entscheidungen und ihre Gründe:** Strahlung über Paarkreuzungen statt über Zellquellen in der Nähe der Linie: Nur so misst auch eine Linie im freien Spalt die Strahlung, und geschlossene Züge stimmen mit der Zellbilanz überein. Gewichte je Linie werden einmal je Modell vorab berechnet (Cache), pro Bild bleibt ein Skalarprodukt.
- **Auswirkungen auf Folge-Tasks:** Task_40 (spiegelnde Reflexion) ändert den Strahlungsaustausch. Gibt es Paare nicht mehr nur als direkte Sichtlinien, muss `radiationLineWeights` den Pfad berücksichtigen. Task_42 (Ansicht per API) kann `parts` nutzen.
- **Hinweise zu Tests und Befehlen:** `npx vitest run tests/unit/sim/sensors/flux-parts.test.ts tests/unit/api/flux-parts-api.test.ts`, Browser `npx vitest run --project browser tests/browser/sim/gpu/sensor-parts.test.ts`, E2E `npx playwright test tests/e2e/flux-parts.spec.ts --project=app`.
