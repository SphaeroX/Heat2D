# Task_36: Wärmeverlust in die Tiefe und Randprofile

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_36.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Dünne Bauteile verlieren Wärme über Vorder- und Rückseite wie im echten Versuch (Wärmeübergang in z-Richtung); Randtemperaturen lassen sich als Profil entlang einer Seite vorgeben.

## Kontext & Abhängigkeiten

- **Voraussetzung:** Task_35 archiviert.
- **Herkunft:** Funktionsabgleich mit Energy2D (Task_28), Aufarbeitung [`docs/research/Task_28-energy2d-funktionsabgleich.md`](../../docs/research/Task_28-energy2d-funktionsabgleich.md), Lücken L10, L16. Lizenzgrenze: kein Energy2D-Quelltext, keine Energy2D-Beispieldateien – nur aus öffentlichen Beschreibungen ableiten, eigene Gleichungen mit Quelle.
- `scene.depth` rechnet bisher nur Anzeigen um; Randbedingungen je Seite (`BoundarySpec`), Bilanz `src/sim/balance.ts`.
- **Design:** Neue Bedienelemente zuerst im Artefakt `docs/design/haupt-editor.html` (wörtlicher CSS-Block, per Test geprüft) und in `docs/design.md` ergänzen; Gestaltungswerte nur aus Tokens, Feld-Overlays achromatisch. Design-Entscheidungen sind an den Agenten delegiert (Nutzer, 2026-12-03); Abnahme mit der Durchsicht am Ende.

## Umfang

**Gehört dazu:**

- Je Szene (optional je Material) ein Wärmeübergang h_z und eine Umgebungstemperatur T_∞,z: Quellterm −2h_z(T − T_∞,z)/Tiefe in Leitung und Konvektion (f64, GPU, CPU-Modus), eigener Bilanzposten.
- Randtemperatur als Profil (Stützstellen entlang der Seite, linear).
- Inspector, API, Szenenformat, Hinweis zur Gültigkeit (Biot-Zahl in der Tiefe).

**Gehört nicht dazu:**

- Echte 3D-Rechnung.

## Research vorab

- **Zu klärende Fragen:** Herleitung aus der Rippengleichung (gerade Rippe), Gültigkeitsgrenze Bi_z = h_z·d/(2k) ≪ 1, Zusammenspiel mit `scene.depth`, implizite Behandlung; Orakel: gerade Rippe mit cosh-Lösung, Abkühlung eines Blechs (exponentiell).
- **Ausgangspunkt:** Aufarbeitung Task_28 (L10, L16), VDI-Wärmeatlas/Incropera (Rippe).
- **Ergebnis:** Aufarbeitung in `docs/research/Task_NN-….md` mit Testorakeln; Link hier eintragen.
- **Freigabe durch den Nutzer vor der Umsetzung:** nein – Empfehlungen werden per Delegation übernommen (Nutzer, 2026-12-03) und im Task als „Entscheidung per Delegation“ notiert.

## Umsetzungsschritte

1. Research, Orakel.
2. Kern und f64 (TDD).
3. GPU, CPU-Modus, Bilanz.
4. Oberfläche, API, Doku.

## Tests

Alle Tests dieses Tasks werden permanent in `tests/` im Hauptverzeichnis des Projekts abgelegt (siehe `AGENTS.md`).

- f64: Rippe gegen cosh-Lösung (Konvergenz 2. Ordnung), Blech-Abkühlung exponentiell, Bilanz; Randprofil linear entlang der Seite.
- GPU ↔ f64, implizit/stationär.
- Browser: Einstellung im Inspector.

## Akzeptanzkriterien

Der Task gilt erst als fertig, wenn alle Punkte erfüllt und durch Tests oder einen konkreten Befehl belegt sind:

- Alle Tests grün; Physik-Tests prüfen gegen analytische Lösungen, Benchmarks oder den f64-Referenzlöser, nie gegen die eigene GPU-Ausgabe.
- Tiefenverlust und Randprofile entsprechen den Orakeln; Standard (aus) bitgleich.
- Bestehende Szenen und Benchmarks bleiben mit den Standardwerten bitgleich (Format v1 ohne Versionssprung, neue Felder optional).
- `docs/` aktuell (mindestens `docs/scene-format.md`, `docs/api.md`, `docs/user-guide.md`, `docs/research/`); Abgleich der betroffenen Oberflächenteile mit dem Design-Artefakt per Screenshot.

## Offene Fragen / Annahmen

- Entscheidung per Delegation (F10): L10 wird umgesetzt (hoher Nutzen), L16 als kleiner Zusatz.

## Notizen zu diesem Task

Taskspezifische Informationen während der Arbeit hier festhalten. Taskübergreifendes gehört in `Roadmap/README.md`.

- 2026-12-03: Angelegt von Task_28 (Nutzer: Empfehlungen der Research übernehmen, Design delegiert, ohne Rückfragen durcharbeiten).
- 2026-12-04: Research [`docs/research/Task_36-tiefenverlust-randprofile.md`](../../docs/research/Task_36-tiefenverlust-randprofile.md) (Rippengleichung, h_V = 2h/d, Orakel). Entscheidung per Delegation: Tiefenverlust je Szene (nicht je Material), Vorgabe h = 10 W/(m²K), T∞ = Umgebung; Profile nur für feste Randtemperaturen; Biot-Prüfung nur für feste Stoffe.
- Umgesetzt: f64 (`Coefficients.depth`, Operator/Diagonale/RKL2/implizit/Mehrgitter/Bilanz/Konvektion), GPU (heat.wgsl, implicit.wgsl, `bnd`-Einträge je Zelle, Diagnosefeld 7), CPU-Modus über den Referenzlöser, Szene `depthLoss` und `profile`, Inspector (`DepthLoss.svelte`, `BoundaryProfile.svelte`), Bilanzzeile, API `scene.setDepthLoss`, `scene.setBoundary.profile`, Doku, Screenshots `docs/screens/task36-tiefenverlust*.png`.

## Abschluss-Checkliste

Reihenfolge und Details stehen in `AGENTS.md`, Abschnitt "Abschluss- und Archivierungs-Workflow".

- [x] Falls vorhanden: "Research vorab" abgeschlossen und verlinkt
- [x] Alle Akzeptanzkriterien erfüllt, Tests liegen permanent in `tests/` und laufen grün
- [x] Abschnitt "Erkenntnisse für Folge-Agenten" unten ausgefüllt
- [x] Folge-Tasks und `Roadmap/README.md` geprüft und bei Bedarf angepasst
- [x] Datei ohne `RUN_` nach `Roadmap/Archiv/` verschoben

## Erkenntnisse für Folge-Agenten

- **Umgesetzt (und Abweichungen vom Plan):** Tiefenverlust als Szenenfeld `depthLoss` {h, Tinf} (h_V = 2h/Tiefe) in allen Lösern mit Bilanzposten `depth`; Randprofile für feste Randtemperaturen. Abweichung: kein Tiefenverlust je Material (offen, braucht neue Materialeigenschaft mit Quelle); keine Profile für Wärmestrom/Wärmeübergang.
- **Learnings & Stolpersteine:** RKL2-Test mit τ = 20·Δt_pos und 8 Stufen ist instabil (StabilityError) – 15·Δt_pos nehmen. Gekoppelte Tests brauchen das CFL-Limit `flowTimeStep`, sonst NaN. Der GPU-Implizit-Pfad nutzt die Strahlungs-/dynamischen Quellen weiterhin nicht, die Tiefeneinträge aber immer.
- **Wichtige Entscheidungen und ihre Gründe:** Eigener Eintrag je Zelle im `bnd`-Puffer statt Einrechnen in die Quelle, damit der Bilanzposten exakt ist und der Term implizit in der Diagonale steht. Änderung von h_V oder T∞ erzwingt einen vollständigen Neuaufbau im `SceneCompiler`.
- **Auswirkungen auf Folge-Tasks:** Task_37 (Wärmestromsensor) kann den Posten `depth` als eigene Übertragungsart ausweisen. Neue Zellsenken nach dem Muster `Coefficients.depth`.
- **Hinweise zu Tests und Befehlen:** `npx vitest run tests/unit/sim/ref/depth-loss.test.ts tests/unit/sim/depth-scene.test.ts`, Browser `npx vitest run --project browser tests/browser/sim/gpu/depth-loss.test.ts`, E2E `npx playwright test tests/e2e/depth-loss.spec.ts --project=app`.
