# Task_16: Flächenstrahlung (Research)

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_16.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Graue, diffuse Wärmestrahlung zwischen Oberflächen wird berechnet: Sichtfaktoren per GPU-Raycasting durch das Belegungsgitter (mit Verdeckung), symmetrisiert (Reziprozität) und normiert (Bilanzschluss), dann Radiositätsaustausch mit linearisierter T⁴-Emission. Fenster, Heizkörper, Luftspalte und Thermoskannen werden dadurch physikalisch richtig.

## Kontext & Abhängigkeiten

- **Voraussetzung:** Task_15 archiviert.
- **Relevantes Vorwissen:** Bericht `reports/Energy2D Nachfolger Recherche und Plan.md`: „Strahlung gehört in den Kern“, „Strahlung und Phasenwechsel numerisch“. Energy2D: Patches 5 % der Gebietsbreite, 2 Sweeps, nur alle 20 Schritte, Ecken doppelt gezählt – alles vermeiden. Radiance Cascades nur als spätere Vorschau, nicht als Kern.

- **Aus dem Szenenmodell (Task_06):** Formen liegen analytisch im Dokument vor (Rechteck, Ellipse, Polygon mit Transformation; `src/core/scene/geometry.ts`, Abstandsfelder `src/sim/raster/sdf.ts`); Strahlungsflächen (Patches) lassen sich exakt aus den Kanten statt aus dem Zellraster gewinnen. Emissionsgrad ist noch kein Material-/Formfeld – Formatversion des Szenenformats erhöhen und Migration ergänzen (`docs/scene-format.md`).
- **Aus Task_08 (Emissionsgrad):** Die Bibliothek hat das Feld `emissivity` (`null` = unbekannt) samt `refs.emissivity`; bisher ist nur Natron-Kalk-Glas belegt (0,84, Pilkington). Emissionsgrade sind oberflächenabhängig – für Metalle Zustand (poliert/oxidiert) als eigene Einträge oder Feld vorsehen. Szenenmaterialien haben noch kein ε (Formatänderung nötig). Randbedingungen je Seite werden im Szenen-Tab über `src/ui/editor/boundary.ts` (`boundaryWithType`, `BOUNDARY_TYPES`) bearbeitet – ein Strahlungsrand fügt sich dort als weiterer Typ ein.
- **Aus Task_10 (Pfeile):** Wärmestrompfeile (`FieldOverlay`, `src/render/overlay.ts`) zeigen −k∇T aus den Flächenflüssen des Leitungsschemas (`src/sim/gpu/face-flux.wgsl`); Strahlungsflüsse als Pfeile wären eine zweite Pfeilquelle (eigener Puffer, gleiche Zeichen-Pipeline `vs_arrow`/`fs_arrow`, Längenformel `arrowLength` in `src/render/scale.ts`).
- **Aus Task_14 (Konvektion):** Strahlung muss in **beide** Betriebsarten: ungekoppelt (Wärmeschritte) und gekoppelt (`GpuConvection` → `GpuHeatSolver.encodeCoupledStage`, Heun mit τ aus der Strömungsuhr). Am einfachsten als zusätzliche Randquelle, die vor dem Bild in `cell.y`-ähnliche Quellen oder einen eigenen Puffer geht – dann wirkt sie in allen Pfaden gleich; Bilanzterm ergänzen (die gekoppelte Bilanzzeit kommt aus der externen Uhr, `setExternalClock`). Achtung: Stufenkernel hat 8 Storage-Buffer (Limit).
- **Aus Task_15 (Zeitraffer):** Es gibt zwei Zeit-Betriebsarten (`TimeMode` in `src/ui/time-control.ts`): transient (mit Strömung gekoppelt) und **Leitungs-Zeitraffer** (Kopplung aufgelöst, Strömung eingefroren, nur `GpuHeatSolver.encodeSteps` mit RKL2-Superschritten bis 27·Δt_pos). Strahlung muss auch im Zeitraffer wirken – bei großen Schritten ist die explizite Strahlungsquelle steif (εσT³-Linearisierung oder Begrenzung von Δt prüfen). Der Zeitraffer-Regler (`SpeedGovernor`) nimmt `solver.plan.dt` als Schrittlänge.

## Umfang

**Gehört dazu:**

- Emissionsgrad je Material (Bibliothek ergänzen) und je Gebietsrand; Strahlungsrand zur Umgebung.
- Flächenstücke (Patches) automatisch aus Festkörper-Fluid-Grenzen (bzw. Festkörper-Vakuum) bilden; Auflösung wählbar.
- Sichtfaktoren per kosinusverteiltem Raycasting (64–256 Strahlen je Patch, DDA durch Belegungsgitter) nur bei Geometrieänderung; Reziprozitäts-Symmetrisierung und Zeilennormierung.
- Radiosität lösen (iterativ bis Toleranz) und Nettostrahlungsflüsse als Randquellen in die Wärmeleitung einspeisen; Linearisierung für große Δt.
- Anzeige: Strahlungsflüsse optional als Pfeile; Strahlung ein/aus pro Szene.

**Gehört nicht dazu:**

- Sonne/Solarstrahlung (Task_17), teilnehmende Medien, spektrale Modelle, Zwei-Band-Modell (nach v1.0).

## Research vorab

Vom Nutzer für diesen Task gewählt. Vor dem ersten Code (aber nach der `RUN_`-Umbenennung) wird die Theorie aufgearbeitet. Erst wenn die Aufarbeitung steht, beginnen die Umsetzungsschritte.

<!-- RESEARCH-OFFEN: Nach Abschluss der Aufarbeitung Link eintragen und diese Zeile löschen. -->

- **Zu klärende Fragen:** 2D-Sichtfaktoren (Hottel-Fadenmethode als Referenz, 2D-Kosinusgesetz), Monte-Carlo-/Raycasting-Fehler und Strahlzahl, Reziprozität und Bilanzschluss, Radiositätslösung und T⁴-Linearisierung, Kopplung an die Leitung, Testfälle.
- **Vorgegebene Quellen / Normen / Referenzwerte:** Modest „Radiative Heat Transfer“; Fluent Theory Guide (S2S-Modell); Bericht-Tabelle (Hottel-Werte); `research_notes/physik_stand_der_technik.md`
- **Ausgangspunkt – vorhandene Recherche:** Zuerst den Bericht `reports/Energy2D Nachfolger Recherche und Plan.md` und die Notizen unter `research_notes/Energy2D Nachfolger Recherche und Plan/` (physik_stand_der_technik.md, numerik_und_solver.md, gpu_technik_und_architektur.md, energy2d_bestandsaufnahme.md, vergleichbare_tools_und_features.md) zu diesem Thema auswerten. Was dort belegt ist, wird übernommen und nur zitiert; neu recherchiert wird nur, was fehlt, dort als ungeprüft/Lehrbuchwissen/Schätzung markiert ist oder sich widerspricht. Die Aufarbeitung verweist auf die genutzten Stellen statt sie zu kopieren.
- **Freigabe durch den Nutzer vor der Umsetzung:** nein – nur informieren, wenn das Ergebnis vom Plan dieses Tasks abweicht

Vorgehen:

1. Recherchieren (Websuche, Fachliteratur, Dokumentation, Papers). Quellen mit Link notieren; keine Formel ohne Quelle oder eigene Herleitung übernehmen.
2. Die Theorie in `docs/research/Task_16-<thema>.md` aufarbeiten: Modell und Formeln mit Einheiten, betrachtete Varianten mit Vor- und Nachteilen, gewählter Ansatz mit Begründung, Gültigkeitsgrenzen und Annahmen, numerische Fallstricke.
3. **Testorakel ableiten:** Referenzwerte, analytische Lösungen, Grenzfälle oder Erhaltungsgrößen festhalten, gegen die die Tests in `tests/` prüfen. Die Tests prüfen gegen diese Werte, nicht gegen die eigene Implementierung.
4. Weicht das Ergebnis vom Plan dieses Tasks ab, Umsetzungsschritte und Akzeptanzkriterien anpassen und den Nutzer informieren, bevor Code entsteht. Ist oben eine Freigabe verlangt, die Aufarbeitung dem Nutzer vorlegen und erst nach seiner ausdrücklichen Zustimmung mit der Umsetzung beginnen.
5. Link auf die Aufarbeitung hier eintragen: **Aufarbeitung:** `docs/research/…`

## Umsetzungsschritte

1. Research abarbeiten (2D-Sichtfaktoren, Raycasting-Fehler, Reziprozität/Normierung, Linearisierung, Testfälle).
2. Patch-Bildung aus der Rasterung implementieren.
3. Raycasting-Kernel für Sichtfaktoren implementieren; Symmetrisierung und Normierung.
4. Radiositätslöser und Kopplung an die Wärmeleitung implementieren.
5. Emissionsgrade in Bibliothek und Inspector ergänzen.
6. Tests gegen Hottels Fadenmethode und Erhaltungstests schreiben; Kosten (Zeit pro Neuberechnung) messen.

## Tests

Alle Tests dieses Tasks werden permanent in `tests/` im Hauptverzeichnis des Projekts abgelegt (siehe `AGENTS.md`).

- Zwei gleich breite, senkrecht aneinanderstoßende Streifen: F = 0,2929 innerhalb 1 % (genügend Strahlen).
- Parallele Platten Breite w, Abstand h: F = √(1+(h/w)²) − h/w innerhalb 1 %.
- Geschlossene Umschließung: Summe aller Nettostrahlungsflüsse = 0 bis auf Rundung; Zeilensummen = 1.
- Zwei Platten mit ε = 1 und ΔT im Vakuum (Leitung aus): Fluss gegen σ(T₁⁴ − T₂⁴)·F (< 1 %).
- Energiebilanz der Gesamtszene mit Strahlung bleibt < 1e-5 relativ.

## Akzeptanzkriterien

Der Task gilt erst als fertig, wenn alle Punkte erfüllt und durch Tests oder einen konkreten Befehl belegt sind:

- Alle Tests grün.
- Neuberechnung der Sichtfaktoren bei Geometrieänderung bleibt für eine typische Szene unter 100 ms (gemessen, dokumentiert); sonst Plan anpassen und Nutzer informieren.

## Offene Fragen / Annahmen

- Offen bis Research: Anzahl Strahlen/Patches als Funktion der Modi Interaktiv/Genau.
- Annahme: Fluid (Luft) ist für Strahlung transparent.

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
