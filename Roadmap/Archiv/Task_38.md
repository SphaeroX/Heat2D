# Task_38: Partikel I: Bewegung, Stöße, Quellen

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_38.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Körperchen mit Masse und Größe bewegen sich unter Schwerkraft, Auftrieb und Strömungswiderstand, stoßen an Körper und aneinander; Partikelquellen; Partikel mit vorgegebener Bewegung können Sensoren tragen.

## Kontext & Abhängigkeiten

- **Voraussetzung:** Task_37 archiviert.
- **Herkunft:** Funktionsabgleich mit Energy2D (Task_28), Aufarbeitung [`docs/research/Task_28-energy2d-funktionsabgleich.md`](../../docs/research/Task_28-energy2d-funktionsabgleich.md), Lücken L03, L04, L08. Lizenzgrenze: kein Energy2D-Quelltext, keine Energy2D-Beispieldateien – nur aus öffentlichen Beschreibungen ableiten, eigene Gleichungen mit Quelle.
- Schwerkraft aus Task_32; Abstandsfelder der Formen (`src/sim/raster/sdf.ts`); Tracer als reine Darstellung (`src/render/flow-overlay.ts`).
- **Design:** Neue Bedienelemente zuerst im Artefakt `docs/design/haupt-editor.html` (wörtlicher CSS-Block, per Test geprüft) und in `docs/design.md` ergänzen; Gestaltungswerte nur aus Tokens, Feld-Overlays achromatisch. Design-Entscheidungen sind an den Agenten delegiert (Nutzer, 2026-12-03); Abnahme mit der Durchsicht am Ende.

## Umfang

**Gehört dazu:**

- Partikel und Partikelquellen als Dokumentobjekte (Durchmesser, Dichte, Anfangsgeschwindigkeit; Quelle mit Rate).
- Bewegungsgleichung mit Widerstandsgesetz (Stokes/Schiller-Naumann), Auftrieb, Schwerkraft; stabile Zeitintegration auch für kleine Partikel.
- Stöße gegen Körper (Abstandsfelder, Stoßzahl je Material) und untereinander.
- Vorgegebene Linear-/Drehbewegung, Sensoren an Partikeln; Darstellung, API, CPU-Modus.
- Einweg-Kopplung Fluid → Partikel.

**Gehört nicht dazu:**

- Rückwirkung auf das Fluid, Partikelwärme (Task_39).

## Research vorab

- **Zu klärende Fragen:** Widerstandsgesetz und Gültigkeit, steife Integration (exponentieller Integrator), Stoßmodell mit Stoßzahl, Ort der Rechnung (GPU/CPU), Verhalten im CPU-Modus; Orakel: Stokes-Sinkgeschwindigkeit, schiefer Wurf, Stoß mit Stoßzahl e, Impuls- und Energieerhaltung beim elastischen Stoß.
- **Ausgangspunkt:** Aufarbeitung Task_28 (L03, L04, L08).
- **Ergebnis:** Aufarbeitung in `docs/research/Task_NN-….md` mit Testorakeln; Link hier eintragen.
- **Freigabe durch den Nutzer vor der Umsetzung:** nein – Empfehlungen werden per Delegation übernommen (Nutzer, 2026-12-03) und im Task als „Entscheidung per Delegation“ notiert.

## Umsetzungsschritte

1. Research.
2. Kern f64 (TDD).
3. GPU/Darstellung.
4. Oberfläche, API, Doku.

## Tests

Alle Tests dieses Tasks werden permanent in `tests/` im Hauptverzeichnis des Projekts abgelegt (siehe `AGENTS.md`).

- f64: Sinkgeschwindigkeit, Wurfparabel, Stoß (e), Erhaltung; keine Partikel dringen in Körper.
- GPU ↔ f64 (falls GPU).
- Browser/E2E: Quelle anlegen, Partikel fallen.

## Akzeptanzkriterien

Der Task gilt erst als fertig, wenn alle Punkte erfüllt und durch Tests oder einen konkreten Befehl belegt sind:

- Alle Tests grün; Physik-Tests prüfen gegen analytische Lösungen, Benchmarks oder den f64-Referenzlöser, nie gegen die eigene GPU-Ausgabe.
- Partikel folgen den Orakeln; Szenen ohne Partikel bitgleich.
- Bestehende Szenen und Benchmarks bleiben mit den Standardwerten bitgleich (Format v1 ohne Versionssprung, neue Felder optional).
- `docs/` aktuell (mindestens `docs/scene-format.md`, `docs/api.md`, `docs/user-guide.md`, `docs/research/`); Abgleich der betroffenen Oberflächenteile mit dem Design-Artefakt per Screenshot.

## Offene Fragen / Annahmen

- Entscheidung per Delegation (F4): Partikel in zwei Tasks (I: Einweg, II: Kopplung), wie empfohlen.

## Notizen zu diesem Task

Taskspezifische Informationen während der Arbeit hier festhalten. Taskübergreifendes gehört in `Roadmap/README.md`.

- 2026-12-03: Angelegt von Task_28 (Nutzer: Empfehlungen der Research übernehmen, Design delegiert, ohne Rückfragen durcharbeiten).
- 2026-12-04: Research [`docs/research/Task_38-partikel-bewegung.md`](../../docs/research/Task_38-partikel-bewegung.md). Entscheidungen per Delegation: CPU-f64 in allen Laufzeiten statt GPU (≤ 5000 Partikel, wenige ms), Einweg-Kopplung, nicht im Verlauf, Stoßzahl Standard 0,8 und Mittelwert Partikel/Wand, fester Hintergrund kein Hindernis, Partikel nicht im Feld ziehbar (Bearbeitung im Szenen-Tab).
- Umsetzung: `src/sim/particles/engine.ts`, `runner.ts`; `src/core/scene/particles.ts`, Format/Prüfung/Kommandos; CPU-Engine, GPU-Laufzeit, kopfloser Host; API (7 Kommandos + `particles.read`); `ParticlePanel.svelte`, Einfügen-Menü, Darstellung in `FieldView`. Tests: 20 Kern, 7 Laufzeit, 16 Format, 4 API, E2E, Design-Kopie. Screenshot `docs/screens/task38-partikel.png`.

## Abschluss-Checkliste

Reihenfolge und Details stehen in `AGENTS.md`, Abschnitt "Abschluss- und Archivierungs-Workflow".

- [x] Falls vorhanden: "Research vorab" abgeschlossen und verlinkt
- [x] Alle Akzeptanzkriterien erfüllt, Tests liegen permanent in `tests/` und laufen grün
- [x] Abschnitt "Erkenntnisse für Folge-Agenten" unten ausgefüllt
- [x] Folge-Tasks und `Roadmap/README.md` geprüft und bei Bedarf angepasst
- [x] Datei ohne `RUN_` nach `Roadmap/Archiv/` verschoben

## Erkenntnisse für Folge-Agenten

- **Umgesetzt (und Abweichungen vom Plan):** Partikel, Quellen, Stöße (Körper, Rand, untereinander), vorgegebene Bewegung, Sensoren an Partikeln, Darstellung, API, CPU-/GPU-/kopfloser Betrieb. Keine GPU-Fassung (Research: lohnt nicht). Abweichung: Partikel sind im Feld nicht auswähl- oder ziehbar; Lage und Werte im Szenen-Tab bzw. per API; `motion` nur über Datei/API.
- **Learnings & Stolpersteine:** Eine waagrechte SVG-Linie hat eine Höhe von 0 und gilt in Playwright als unsichtbar (`toHaveCount` statt `toBeVisible`). Das Testmaterial `MAT.air` hat kein μ (nicht Bibliothek) – ohne μ fliegen Partikel ballistisch. Ein fester Hintergrund darf kein Hindernis sein.
- **Wichtige Entscheidungen und ihre Gründe:** Exponentieller Integrator mit f(Re) je Teilschritt eingefroren (stabil für jedes Δt, exakt bei konstanten Kräften); Teilschritte so, dass kein Partikel mehr als d/2 wandert (kein Tunneln); Stoßzahl als Mittelwert, damit Partikel- und Materialwert beide zählen.
- **Auswirkungen auf Folge-Tasks:** Task_39 (Kopplung) muss `particles`/`particleFeeders` aus `DISPLAY_ONLY` in `physicsUnchanged` nehmen (dann setzt eine Partikeländerung die Wärmerechnung zurück) und Partikelwärme/Impulsrückwirkung in Löser einspeisen; `ParticleBody` braucht dann T und c_p. Partikel gehören weiter nicht zum Verlauf (Task_43 prüfen).
- **Hinweise zu Tests und Befehlen:** `npx vitest run tests/unit/sim/particles tests/unit/core/scene/particles.test.ts tests/unit/api/particles-api.test.ts`; E2E `npx playwright test tests/e2e/particles.spec.ts --project=app`.
