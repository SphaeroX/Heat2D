# Task_35: Wärmetropfer und veränderliche Quellen (Thermistor, Zeitprofil)

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_35.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Heizen und Kühlen durch Berühren bei laufender Simulation (Werkzeug „Wärme“, Touch); Wärmequellen, deren Leistung von der Temperatur (PTC/NTC) oder von der Zeit abhängt.

## Kontext & Abhängigkeiten

- **Voraussetzung:** Task_34 archiviert.
- **Herkunft:** Funktionsabgleich mit Energy2D (Task_28), Aufarbeitung [`docs/research/Task_28-energy2d-funktionsabgleich.md`](../../docs/research/Task_28-energy2d-funktionsabgleich.md), Lücken L09, L15. Lizenzgrenze: kein Energy2D-Quelltext, keine Energy2D-Beispieldateien – nur aus öffentlichen Beschreibungen ableiten, eigene Gleichungen mit Quelle.
- Rolle `heater` (`power`, `thermostat`) in `src/core/scene/types.ts`, Quellen in Leitung und Konvektion (CPU/GPU), Thermostat (Task_17), Energiebilanz `src/sim/balance.ts`.
- Implizite Schritte und „stationär lösen“ (Task_11) müssen temperaturabhängige Quellen kennen.
- **Design:** Neue Bedienelemente zuerst im Artefakt `docs/design/haupt-editor.html` (wörtlicher CSS-Block, per Test geprüft) und in `docs/design.md` ergänzen; Gestaltungswerte nur aus Tokens, Feld-Overlays achromatisch. Design-Entscheidungen sind an den Agenten delegiert (Nutzer, 2026-12-03); Abnahme mit der Durchsicht am Ende.

## Umfang

**Gehört dazu:**

- Werkzeug „Wärme“ (Taste, Radius, Leistung in W/m; Umschalt = kühlen; Maus/Stift/Touch), Eintrag als eigener Bilanzposten, nicht in der Undo-Historie.
- Heizrolle mit Temperaturkoeffizient α und Bezugstemperatur: P(T) = P₀·(1 + α(T − T₀)) mit Begrenzung ≥ 0 (PTC/NTC).
- Zeitprofil der Leistung bzw. der festen Temperatur (Stützstellen, linear, optional periodisch).
- Inspector, API/MCP, Szenenformat.

**Gehört nicht dazu:**

- Elektrische Netzwerke, Joule-Wärme aus Stromdichte (Nicht-Ziel).

## Research vorab

- **Zu klärende Fragen:** Belegte Thermistor-Kennlinie (linear vs. exponentiell/β-Modell) mit Quelle; Behandlung in expliziten, RKL2- und impliziten Schritten (Linearisierung, Stabilität beim thermischen Durchgehen eines NTC); Orakel: Einknoten-Gleichung C·dT/dt = P(T) − G(T − T∞) analytisch.
- **Ausgangspunkt:** Task_17 (Thermostat), Task_11 (implizit), Aufarbeitung Task_28 (L09, L15).
- **Ergebnis:** Aufarbeitung [`docs/research/Task_35-waermetropfer-thermistor.md`](../../docs/research/Task_35-waermetropfer-thermistor.md) mit Testorakeln. **Entscheidung per Delegation:** lineare Kennlinie P₀·max(0, 1 + α(T − T₀)) (β-Modell nicht nötig für die Lehrzwecke, lineare Näherung in Datenblättern üblich), Linearisierung je Zelle um den Bildanfangswert (α < 0 implizit über den A-Anteil, α > 0 verzögert), Zeitprofil stückweise linear, Wärmetropfer als Laufzeitzustand.
- **Freigabe durch den Nutzer vor der Umsetzung:** nein – Empfehlungen werden per Delegation übernommen (Nutzer, 2026-12-03) und im Task als „Entscheidung per Delegation“ notiert.

## Umsetzungsschritte

1. Research, Orakel.
2. Kern und f64-Referenz (TDD).
3. GPU-Kernel, CPU-Modus, Bilanz.
4. Werkzeug und Oberfläche (Design zuerst), API, Doku.

## Tests

Alle Tests dieses Tasks werden permanent in `tests/` im Hauptverzeichnis des Projekts abgelegt (siehe `AGENTS.md`).

- f64: Einknotenfall gegen die analytische Lösung (PTC stabil, NTC mit Gleichgewicht), Zeitprofil exakt an Stützstellen, Bilanz < 1e-6 relativ mit Wärmetropfer.
- GPU ↔ f64; stationär lösen mit PTC.
- Browser/E2E: Wärmetropfer per Maus und Touch erwärmt, Umschalt kühlt, Bilanzposten sichtbar.

## Akzeptanzkriterien

Der Task gilt erst als fertig, wenn alle Punkte erfüllt und durch Tests oder einen konkreten Befehl belegt sind:

- Alle Tests grün; Physik-Tests prüfen gegen analytische Lösungen, Benchmarks oder den f64-Referenzlöser, nie gegen die eigene GPU-Ausgabe.
- Berühren heizt/kühlt sichtbar und bilanztreu; Thermistor und Zeitprofil folgen den Orakeln.
- Bestehende Szenen und Benchmarks bleiben mit den Standardwerten bitgleich (Format v1 ohne Versionssprung, neue Felder optional).
- `docs/` aktuell (mindestens `docs/scene-format.md`, `docs/api.md`, `docs/user-guide.md`, `docs/research/`); Abgleich der betroffenen Oberflächenteile mit dem Design-Artefakt per Screenshot.

## Offene Fragen / Annahmen

- Annahme: Wärmetropfer wirkt nur, solange gedrückt wird, mit konstanter Leistung über eine Kreisfläche.

## Notizen zu diesem Task

Taskspezifische Informationen während der Arbeit hier festhalten. Taskübergreifendes gehört in `Roadmap/README.md`.

- 2026-12-03: Angelegt von Task_28 (Nutzer: Empfehlungen der Research übernehmen, Design delegiert, ohne Rückfragen durcharbeiten).
- 2026-12-04: Umgesetzt. Quellen laufen über die bestehende Zusammensetzung dynamischer Quellen Q = A(Tb − T) + B (`combineSources` / WGSL `combine`), damit Leitung, Konvektion, implizite Schritte und Bilanz sie ohne weitere Pfade sehen. E2E zeigte: die Beispielszene startet laufend – Play nur drücken, wenn `aria-pressed` false ist.
- Reduktionen: GPU-Implizitschritt nimmt den Thermistor-A-Anteil nachlaufend; GPU-„Stationär lösen“ mit Thermistor/Profil gesperrt (CPU: Picard ≤ 30 Iterationen, 1e-6); Profil als Bildtreppe ≤ 10 s; `{P}` in Beschriftungen zeigt die Nennleistung; Tropfer wirkt nur bei laufender Simulation.

## Abschluss-Checkliste

Reihenfolge und Details stehen in `AGENTS.md`, Abschnitt "Abschluss- und Archivierungs-Workflow".

- [x] Falls vorhanden: "Research vorab" abgeschlossen und verlinkt
- [x] Alle Akzeptanzkriterien erfüllt, Tests liegen permanent in `tests/` und laufen grün
- [x] Abschnitt "Erkenntnisse für Folge-Agenten" unten ausgefüllt
- [x] Folge-Tasks und `Roadmap/README.md` geprüft und bei Bedarf angepasst
- [x] Datei ohne `RUN_` nach `Roadmap/Archiv/` verschoben

## Erkenntnisse für Folge-Agenten

- **Umgesetzt (und Abweichungen vom Plan):** Werkzeug „Wärme“ (W, Flamme in der Sensorgruppe, Umschalt kühlt, Maus/Stift/Touch, Ring im Overlay, Inspector-Panel Radius/Leistung), Bilanzposten `supplied.brush`; Rollenfelder `thermistor` (Wärmequelle) und `schedule` (Wärmequelle als Faktor, feste Temperatur in K); Inspector „Veränderliche Quelle“; API `sim.heatBrush`. Abweichung: GPU-„Stationär lösen“ ist mit Thermistor/Profil gesperrt statt nichtlinear gelöst.
- **Learnings & Stolpersteine:** `UCTL` im WGSL ist jetzt `vec4f` (U, α, T₀, 0); α = 0 und Faktor 1 ergeben bitgleich den alten Term (u − 1)·qV. Feste Temperaturen mit Profil werden am Bildanfang über `setFixedTemperatures` (T- und lo-Puffer) gesetzt. Die Hit-Test-Funktionen liegen jetzt in `src/core/scene/hit.ts` (vorher `shape-ops.ts`).
- **Wichtige Entscheidungen und ihre Gründe:** Thermistor linear mit Begrenzung ≥ 0 (Einknoten-Orakel geschlossen lösbar); α < 0 implizit über A (stabil auch bei großem τ), α > 0 verzögert (NTC-Durchgehen ist physikalisch, nicht numerisch). Tropfer nicht im Dokument (kein Undo, nicht im Teilen-Link), gleichmäßig auf freie Zellen der Kreisscheibe.
- **Auswirkungen auf Folge-Tasks:** Task_36 (Wärmeverlust in die Tiefe) kann als weiterer A/B-Beitrag in `combineSources` bzw. als eigener Bilanzposten nach dem Muster `brush` laufen; Task_37 (Wärmestromsensor) muss Tropfer- und Thermistorquellen nicht gesondert kennen (Volumenquellen). Task_42 (Ansicht per API) kann `sim.heatBrush` nutzen.
- **Hinweise zu Tests und Befehlen:** `npx vitest run tests/unit/sim/cpu/thermistor-cpu.test.ts tests/unit/sim/variable-sources.test.ts`; GPU `npx vitest run --project browser tests/browser/sim/gpu/variable-sources.test.ts`; E2E `npx playwright test tests/e2e/heat-brush.spec.ts --project=app`.
