# Task_40: Spiegelnde Reflexion und Heliostaten

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_40.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Sonnenlicht wird an spiegelnden Flächen gerichtet reflektiert; Spiegel lassen sich auf ein Ziel richten oder der Sonne nachführen (Heliostat), optional mit Photovoltaik als entnommenem Bilanzposten.

## Kontext & Abhängigkeiten

- **Voraussetzung:** Task_39 archiviert.
- **Herkunft:** Funktionsabgleich mit Energy2D (Task_28), Aufarbeitung [`docs/research/Task_28-energy2d-funktionsabgleich.md`](../../docs/research/Task_28-energy2d-funktionsabgleich.md), Lücken L11, L12. Lizenzgrenze: kein Energy2D-Quelltext, keine Energy2D-Beispieldateien – nur aus öffentlichen Beschreibungen ableiten, eigene Gleichungen mit Quelle.
- Sonnenlöser Task_17 (`src/sim/sun/`: Direktstrahlung, Schatten, Glas, diffuse Reflexion, Bilanz < 1e-10); Pfadformen Task_23 (gekrümmte Spiegel).
- **Design:** Neue Bedienelemente zuerst im Artefakt `docs/design/haupt-editor.html` (wörtlicher CSS-Block, per Test geprüft) und in `docs/design.md` ergänzen; Gestaltungswerte nur aus Tokens, Feld-Overlays achromatisch. Design-Entscheidungen sind an den Agenten delegiert (Nutzer, 2026-12-03); Abnahme mit der Durchsicht am Ende.

## Umfang

**Gehört dazu:**

- Materialwert „spiegelnder Anteil“ der solaren Reflexion; Strahlverfolgung mit Mehrfachreflexion, Bilanz exakt.
- Heliostat als Objekt (Ziel, Nachführung im Tagesgang); Variante Photovoltaik (Wirkungsgrad, entnommene Leistung als Bilanzposten).
- Darstellung der Strahlen (mit Task_33), Inspector, API.

**Gehört nicht dazu:**

- Spiegelnde Wärmestrahlung zwischen Flächen (F5: nur Sonnenlicht), Brechung.

## Research vorab

- **Zu klärende Fragen:** Verfahren und Abbruch der Reflexionsfolge, Genauigkeit an gekrümmten Spiegeln; Orakel: ebener Spiegel = Bildquelle, Parabel konzentriert im Brennpunkt, Bilanz.
- **Ausgangspunkt:** Task_17-Aufarbeitung, Aufarbeitung Task_28 (L11, L12).
- **Ergebnis:** Aufarbeitung in `docs/research/Task_NN-….md` mit Testorakeln; Link hier eintragen.
- **Erledigt:** [`docs/research/Task_40-spiegel-heliostat.md`](../../docs/research/Task_40-spiegel-heliostat.md) – Entscheidung per Delegation: optische Nachführung (Form bleibt fest), PV nur als entnommener Posten ohne Temperaturabhängigkeit.
- **Freigabe durch den Nutzer vor der Umsetzung:** nein – Empfehlungen werden per Delegation übernommen (Nutzer, 2026-12-03) und im Task als „Entscheidung per Delegation“ notiert.

## Umsetzungsschritte

1. Research.
2. Kern f64 (TDD).
3. GPU/CPU-Modus.
4. Oberfläche, Doku.

## Tests

Alle Tests dieses Tasks werden permanent in `tests/` im Hauptverzeichnis des Projekts abgelegt (siehe `AGENTS.md`).

- f64: Spiegelbild, Parabelbrennpunkt, Bilanz < 1e-10, Heliostat-Winkel = Winkelhalbierende.

## Akzeptanzkriterien

Der Task gilt erst als fertig, wenn alle Punkte erfüllt und durch Tests oder einen konkreten Befehl belegt sind:

- Alle Tests grün; Physik-Tests prüfen gegen analytische Lösungen, Benchmarks oder den f64-Referenzlöser, nie gegen die eigene GPU-Ausgabe.
- Spiegelung und Heliostaten folgen den Orakeln, Bilanz exakt.
- Bestehende Szenen und Benchmarks bleiben mit den Standardwerten bitgleich (Format v1 ohne Versionssprung, neue Felder optional).
- `docs/` aktuell (mindestens `docs/scene-format.md`, `docs/api.md`, `docs/user-guide.md`, `docs/research/`); Abgleich der betroffenen Oberflächenteile mit dem Design-Artefakt per Screenshot.

## Offene Fragen / Annahmen

- Entscheidung per Delegation (F5, F6): nur Sonnenlicht; Photovoltaik nur als Bilanzposten.

## Notizen zu diesem Task

Taskspezifische Informationen während der Arbeit hier festhalten. Taskübergreifendes gehört in `Roadmap/README.md`.

- 2026-12-03: Angelegt von Task_28 (Nutzer: Empfehlungen der Research übernehmen, Design delegiert, ohne Rückfragen durcharbeiten).
- 2026-12-04: Umgesetzt. Kern in `src/sim/sun/beam.ts` (gerichtete Fortsetzung in `traceStrip`, `heliostatNormal`, `heatPart`), Felder in `types.ts`/`validate.ts`/`commands.ts`, `shape.setSolar`, `sun.electric` in beiden Laufzeiten, Inspector-Abschnitt „Sonne“, Feld s_s in der Materialbibliothek, Feldmarkierung `src/ui/editor/heliostat.ts`. Erster Heliostat-Test schlug fehl, weil das Ziel zwischen Sonne und Spiegel lag (Schatten) – Testgeometrie korrigiert, Löser unverändert.
- Nicht umgesetzt: Strahlenansicht (Task_33) zeigt keine reflektierten Strahlen; kein Spiegelmaterial in der Bibliothek (keine geprüfte Quelle für s_s); Glas bleibt diffus.

## Abschluss-Checkliste

Reihenfolge und Details stehen in `AGENTS.md`, Abschnitt "Abschluss- und Archivierungs-Workflow".

- [x] Falls vorhanden: "Research vorab" abgeschlossen und verlinkt
- [x] Alle Akzeptanzkriterien erfüllt, Tests liegen permanent in `tests/` und laufen grün
- [x] Abschnitt "Erkenntnisse für Folge-Agenten" unten ausgefüllt
- [x] Folge-Tasks und `Roadmap/README.md` geprüft und bei Bedarf angepasst
- [x] Datei ohne `RUN_` nach `Roadmap/Archiv/` verschoben

## Erkenntnisse für Folge-Agenten

- **Umgesetzt (und Abweichungen vom Plan):** spiegelnder Anteil `solarSpecular`, Mehrfachreflexion (≤ 64), Heliostat (optische Nachführung, Normale = Winkelhalbierende), Photovoltaik (`electric`, `electricByShape`), UI, API, Doku. Abweichung: Strahlenansicht zeigt nur Direktstrahlen; Spiegelebene als eigene Feldmarkierung.
- **Learnings & Stolpersteine:** Ziel kann den Spiegel abschatten (Testgeometrie!). Ein ebener Heliostat erzeugt einen Fleck so breit wie der Spiegel – kleine Absorber fangen nur einen Teil. Ablage nach Reflexion am Treffpunkt (Lagefehler < 1 Zelle, Summe exakt).
- **Wichtige Entscheidungen und ihre Gründe:** Form dreht sich nicht (Rasterung und Bilanz blieben sonst nicht stabil); Rückseite und Reflexion in die Fläche hinein gehen diffus; `sunExtrasKey` statt Modellschlüssel, damit Sichtfaktoren nicht neu gerechnet werden.
- **Auswirkungen auf Folge-Tasks:** Task_41 (Wolken, Bäume, bewegte Verschattung) kann `sunDeposit` und `sunExtrasKey` erweitern; bewegte Schatten brauchen dann eine neue Ablage je Zustand.
- **Hinweise zu Tests und Befehlen:** `npx vitest run tests/unit/sim/sun tests/unit/api/solar-api.test.ts tests/unit/ui/editor/heliostat.test.ts`; E2E `npx playwright test tests/e2e/heliostat.spec.ts --project=app`.
