# Task_32: Schwerkraft einstellbar (Betrag, Richtung, aus, radial)

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_32.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Die Szene bekommt eine einstellbare Schwerkraft: Betrag (Voreinstellungen Erde, Mond, Mars, 0 g), Richtung (Winkel frei) und „aus“ – in einer zweiten Stufe auch radial um einen Punkt (z. B. Mantelkonvektion). Ausdrücklicher Nutzerwunsch vom 2026-12-03.

## Kontext & Abhängigkeiten

- **Voraussetzung:** Task_31 archiviert.
- **Herkunft:** Funktionsabgleich mit Energy2D (Task_28), Aufarbeitung [`docs/research/Task_28-energy2d-funktionsabgleich.md`](../../docs/research/Task_28-energy2d-funktionsabgleich.md), Lücken L01, L02. Lizenzgrenze: kein Energy2D-Quelltext, keine Energy2D-Beispieldateien – nur aus öffentlichen Beschreibungen ableiten, eigene Gleichungen mit Quelle.
- **Heute fest:** `GRAVITY = 9.80665` in `src/sim/ref/convection.ts` (Auftrieb nur in −y, `addBuoyancy`), dieselbe Konstante in `src/sim/regime.ts` (Ra) und `src/ui/sim-runtime.ts` (`gBeta`), GPU-Kraftfeld in `src/sim/gpu/` (Task_14, `Node.force`).
- **Feste Bezugstemperatur** des Auftriebs (Task_14) bleibt; die wählbare Auftriebsnäherung von Energy2D wird bewusst nicht übernommen.
- **Verlauf (Task_26):** Schwerkraft ist Szenenzustand – Änderung ist eine physikalisch wirksame Szenenänderung (Verlaufsgrenze).
- **Design:** Neue Bedienelemente zuerst im Artefakt `docs/design/haupt-editor.html` (wörtlicher CSS-Block, per Test geprüft) und in `docs/design.md` ergänzen; Gestaltungswerte nur aus Tokens, Feld-Overlays achromatisch. Design-Entscheidungen sind an den Agenten delegiert (Nutzer, 2026-12-03); Abnahme mit der Durchsicht am Ende.

## Umfang

**Gehört dazu:**

- Szenenformat: optionales `scene.gravity` (`{ "kind": "uniform", "magnitude", "angle" }` bzw. `{ "kind": "radial", "magnitude", "x", "y" }` bzw. aus), Standard = heutiges Verhalten bitgleich; Prüfung, Rundreise, Teilen-Link.
- Auftrieb auf u- **und** v-Flächen in f64-Referenz (CPU-Modus) und WGSL; radial als zweite Stufe im selben Task.
- Kennzahlen Ra/Regime mit |g| und der Länge in Schwerkraftrichtung; Beschleunigungskriterium (Task_17) mit |g|; Boussinesq-Warnung.
- Inspector (Szenen-Tab, Abschnitt Strömung): Voreinstellung, Betrag, Winkel bzw. Zentrum; Schwerkraftpfeil im Feld (achromatisch), API `scene.update` bzw. eigenes Kommando, MCP.
- Kurzanleitung, `docs/scene-format.md`, `docs/api.md`.

**Gehört nicht dazu:**

- Zeitabhängige Schwerkraft, Corioliskraft/rotierende Bezugssysteme.
- Änderung der Auftriebsnäherung (bleibt Boussinesq mit fester Bezugstemperatur).

## Research vorab

- **Zu klärende Fragen:** Diskretisierung des Auftriebs auf dem MAC-Gitter, sodass ein hydrostatischer Ruhezustand bei beliebiger Richtung und radial in Ruhe bleibt (keine Scheinströmung); Orakel: de Vahl Davis mit um 90° gedrehter Schwerkraft = gedrehte Szene (Nu), geneigter Hohlraum mit veröffentlichten Nu-Werten, radialer Fall (Ringspalt mit Zentralschwerkraft, veröffentlichter Benchmark suchen) oder Ruhezustandsprüfung; Ra-Länge bei schräger Schwerkraft.
- **Ausgangspunkt:** `docs/research/Task_14-konvektion-kopplung.md`, Aufarbeitung Task_28 (L01, L02).
- **Ergebnis:** Aufarbeitung [`docs/research/Task_32-schwerkraft.md`](../../docs/research/Task_32-schwerkraft.md) mit Testorakeln.
- **Freigabe durch den Nutzer vor der Umsetzung:** nein – Empfehlungen werden per Delegation übernommen (Nutzer, 2026-12-03) und im Task als „Entscheidung per Delegation“ notiert.

## Umsetzungsschritte

1. Research abschließen, Orakel festlegen.
2. Kern (TDD): Szenenfeld, Prüfung, Migration, Standard bitgleich.
3. f64-Referenz: Auftrieb mit Richtung (dann radial), Ruhezustand, gedrehte Szene.
4. GPU-Kernel und CPU-Modus; Kennzahlen.
5. Oberfläche (Design zuerst), API/MCP, Doku.

## Tests

Alle Tests dieses Tasks werden permanent in `tests/` im Hauptverzeichnis des Projekts abgelegt (siehe `AGENTS.md`).

- Unit: Szenenformat (Standard fehlt im JSON, Rundreise, Fehlerpfade); Kennzahlen mit |g|.
- f64-Referenz: de Vahl Davis Ra 10⁴ mit Schwerkraft nach +x = um 90° gedrehte Szene (Nu und Felder bis Rundung), g = 0 → reine Leitung, hydrostatischer Ruhezustand bleibt in Ruhe (|u| < 1e-10) für Winkel 0/30/90° und radial.
- Browser/GPU: GPU ↔ f64 (< 1e-4·ΔT_max), Benchmarks unverändert grün.
- Browser/E2E: Voreinstellung wählen, Pfeil im Feld, Undo.

## Akzeptanzkriterien

Der Task gilt erst als fertig, wenn alle Punkte erfüllt und durch Tests oder einen konkreten Befehl belegt sind:

- Alle Tests grün; Physik-Tests prüfen gegen analytische Lösungen, Benchmarks oder den f64-Referenzlöser, nie gegen die eigene GPU-Ausgabe.
- Schwerkraft ist in Betrag, Richtung und als „aus“ einstellbar, radial um einen Punkt verfügbar; Ruhezustände bleiben in Ruhe.
- Gedrehte Schwerkraft liefert dieselben Kennzahlen wie die gedrehte Szene.
- Bestehende Szenen und Benchmarks bleiben mit den Standardwerten bitgleich (Format v1 ohne Versionssprung, neue Felder optional).
- `docs/` aktuell (mindestens `docs/scene-format.md`, `docs/api.md`, `docs/user-guide.md`, `docs/research/`); Abgleich der betroffenen Oberflächenteile mit dem Design-Artefakt per Screenshot.

## Offene Fragen / Annahmen

- Entscheidung per Delegation (F7): Radial im selben Task als zweite Stufe.
- Annahme: Winkel 0° = nach unten (−y), gegen den Uhrzeigersinn positiv; Anzeige als Pfeil.

## Notizen zu diesem Task

Taskspezifische Informationen während der Arbeit hier festhalten. Taskübergreifendes gehört in `Roadmap/README.md`.

- 2026-12-03: Angelegt von Task_28 (Nutzer: Empfehlungen der Research übernehmen, Design delegiert, ohne Rückfragen durcharbeiten).
- 2026-12-03/04: Umgesetzt. Entscheidungen per Delegation: (1) Format `{kind:"uniform",magnitude,angle}` / `{kind:"radial",magnitude,x,y}`, „aus“ = Betrag 0, fehlt = Erde −y. (2) Radial mit konstantem Betrag, Koeffizienten aus dem diskreten Gradienten der Zellmitten-Abstände (well-balanced). (3) Eigenes Kommando `scene.setGravity` (Voreinstellung, Betrag, Winkel mit Einheit, Zentrum; radial verlangt Zentrum). (4) Pfeil im Feld nur mit Strömung und ausdrücklich gesetzter Schwerkraft, damit bestehende Szenen unverändert aussehen. (5) GPU-Uniform auf 64 Byte erweitert (`gx`, `gy`, `mode`). (6) Keine Literatur-Nu für geneigte Hohlräume: Richtung exakt über Symmetrie (gedrehte Szene), Gleichgewicht über Ruhezustand.
- Abweichung Testplan: Ruhezustand nicht „|u| < 1e-10 nach 50 Schritten“, sondern < 10⁻⁹·gβ·10 K nach 1500 Schritten mit Δt ≤ 0,5/N (erster Schritt hinterlässt einen viskos abklingenden Rest, wie im Task_14-Test; großes Δt schaukelt bei schräger Schichtung auf, Befund in der Aufarbeitung).
- CPU-Modus: hat keine gekoppelte Konvektion (Task_13/14), daher keine Änderung nötig. Boussinesq-Warnung unverändert (β·ΔT).

## Abschluss-Checkliste

Reihenfolge und Details stehen in `AGENTS.md`, Abschnitt "Abschluss- und Archivierungs-Workflow".

- [x] Falls vorhanden: "Research vorab" abgeschlossen und verlinkt
- [x] Alle Akzeptanzkriterien erfüllt, Tests liegen permanent in `tests/` und laufen grün
- [x] Abschnitt "Erkenntnisse für Folge-Agenten" unten ausgefüllt
- [x] Folge-Tasks und `Roadmap/README.md` geprüft und bei Bedarf angepasst
- [x] Datei ohne `RUN_` nach `Roadmap/Archiv/` verschoben

## Erkenntnisse für Folge-Agenten

- **Umgesetzt (und Abweichungen vom Plan):** `scene.gravity` (Format, Prüfung, Kommando, Teilen), `src/core/scene/gravity.ts`, `src/sim/gravity.ts` (`buoyancyOf`), f64 `addBuoyancyForces`, WGSL `force_buoy` mit Modus, Ra/Regime mit |g| und `gravityLength`, Szenen-Tab-Steuerung, Feldpfeil, API `scene.setGravity`, Doku. Ruhezustandstest mit angepasstem Kriterium (siehe Notizen).
- **Learnings & Stolpersteine:** Expliziter Auftrieb + großes Δt in schräg geschichteter stabiler Schichtung ist instabil (Δt·N ≳ 1); bei 0°/90° maskiert die exakte Balance das. Erster gekoppelter Schritt hinterlässt immer einen kleinen Rest (Druck startet bei 0). `cos(π/2)` ≠ 0 – kleine Fremdkomponente ist harmlos, aber deshalb ist der Standard über `angle === 0` gesondert behandelt.
- **Wichtige Entscheidungen und ihre Gründe:** Standardrichtung nimmt den alten Code-Pfad (bitgleich, keine Benchmark-Verschiebung). Radiale Koeffizienten aus Potentialdifferenzen statt r̂ an der Fläche (sonst Scheinströmung O(h²)).
- **Auswirkungen auf Folge-Tasks:** Neue Auftriebsquellen/Richtungen über `ConvectionParams.gravity`. Mögliche Verbesserung: Zeitschrittgrenze aus der Auftriebsfrequenz N im `coupledTimeStep` und GPU-Δt.
- **Hinweise zu Tests und Befehlen:** `npx vitest run tests/unit/sim/ref/gravity-convection.test.ts tests/unit/core/scene/gravity.test.ts tests/unit/sim/gravity-params.test.ts`; GPU `timeout 300 npx vitest run --project browser tests/browser/sim/gpu/convection.test.ts`; E2E `npx playwright test tests/e2e/gravity.spec.ts --project=app`.
