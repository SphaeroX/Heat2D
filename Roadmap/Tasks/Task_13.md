# Task_13: Strömung: Projektion auf versetztem Gitter (Research)

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_13.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Eine inkompressible Strömung auf einem versetzten (MAC-)Gitter mit inkrementeller Druckprojektion (Mehrgitterlöser aus Task_11), beschränkter Advektion zweiter Ordnung, Haftwänden an Körpern (über Flächenanteile), Einlass und offenem Auslass läuft auf der GPU und besteht die isothermen Benchmarks (deckelgetriebener Hohlraum, DFG-Zylinder).

## Kontext & Abhängigkeiten

- **Voraussetzung:** Task_12 archiviert.
- **Relevantes Vorwissen:** Bericht `reports/Energy2D Nachfolger Recherche und Plan.md`: „Strömung: inkrementelle Projektion und begrenzte, konservative Advektion“, „Lattice-Boltzmann ist schnell, aber der falsche Kern“, Benchmark-Tabelle. Keine Wirbelverstärkung (vorticity confinement), keine FFT-Poisson-Löser.

- **Aus dem Szenenmodell (Task_06):** Die Rasterung liefert je Zelle den Festphasenanteil (`F.SOLID`) und die offenen (Fluid-)Anteile der West- und Südfläche (`F.OPEN_W`, `F.OPEN_S`; `src/sim/raster/fields.ts`), auf CPU und GPU identisch. Ost-/Nordflächen am Gebietsrand gehören zu keiner Zelle (Gebietswand). Fluid ist, was ein Material mit `phase: "fluid"` füllt (Hintergrund oder Form). Fallstrick: Liegt eine Kante exakt auf einer Zellfläche, entscheidet das Vorzeichen von `d` (Rundung) über offen/zu – Flächen zwischen Fest- und Fluidzelle über die Nachbar-Volumenanteile absichern (Aufarbeitung Task_06, Abschnitt 7). Die Felder liegen nach der Rasterung als f64-Kopie auf der CPU (`SceneCompiler.fields`); für die GPU-Projektion als Buffer hochladen oder einen GPU-direkten Weg ergänzen.
- **Aus Task_08 (Materialbibliothek):** Bibliothek `src/core/materials/materials.json` (Format `heat2d-material-library` v1, geprüft durch `decodeLibrary`, Quelle je Wert in `refs`). Fluide liegen bereits mit k, ρ, c_p vor (`air-dry`, `water`, `argon`, `nitrogen`, `carbon-dioxide`, `ethylene-glycol`, `engine-oil`; Kategorie `fluid`, Phase `fluid`, NIST WebBook bzw. dokumentierte Ersatzquellen). μ und β als neue optionale Felder mit eigener `refs`-Fundstelle ergänzen, `LIBRARY_VERSION` erhöhen und `docs/materials.md` neu generieren (`HEAT2D_WRITE_DOCS=1 npx vitest run tests/unit/core/materials/materials-doc.test.ts`). Szenenmaterialien tragen μ/β dann ebenfalls (Formatänderung prüfen).

- **Aus Task_11 (Mehrgitter):** Generischer GPU-MGPCG `GpuMultigrid` (`src/sim/gpu/multigrid.ts` + `multigrid.wgsl`, f64-Orakel `src/sim/ref/multigrid.ts`, Aufarbeitung `docs/research/Task_11-mehrgitter-stationaer.md`, Abschnitte 2–4). Der Erzeuger schreibt den Operator der feinsten Ebene in `opsBuffer` (vec4 je Zelle: `cap`, `s0` (< 0 = inaktive Zelle, z. B. Festkörper), Flächengewicht Ost, Flächengewicht Nord – für den Druck: offene Flächenanteile × Δy/Δx bzw. Δx/Δy) und die rechte Seite ab `seg.B` in `vBuffer`; `encodeRebuild` (grobe Ebenen, nur bei Geometrieänderung), `encodeSolve`/`encodeBegin`+`encodeIterations`+`encodeFinish`, Lösung ab `seg.X`. Vorbild für die Brücke Erzeuger ↔ Mehrgitter: `src/sim/gpu/implicit.wgsl` (`build_fine`, `rhs`). **Für den Druck noch offen:** das Neumann-Problem ist singulär – rechte Seite vor dem Lösen auf Σb = 0 projizieren (Reduktion + Abzug), Deflation (`encodeDeflate`) nutzt `σ cap + s0` als Gewicht und ist dort 0 → stattdessen den Mittelwert der Lösung abziehen; die grobe 1×1-Ebene mit Diagonale 0 setzt der Glätter auf 0 (Pseudoinverse) – testen. Abbruchmaß ist der relative Fehler in der Energienorm √(rᵀz/r₀ᵀz₀) (nicht ‖r‖/‖b‖, das in f32 an Festkörper-/Fluidsprüngen nicht erreichbar ist). V(3,3) RB-GS, Überkorrektur ½ der groben Flächengewichte; 1024² ≈ 15 Iterationen, ≈ 2–3 ms je Iteration inklusive Dispatch-Kosten. `vBuffer` braucht 6,7 Floats je Zelle (2048²: 112 MB, knapp unter dem Mindestlimit 128 MiB).

- **Aus Task_12 (CPU-Modus):** Ohne WebGPU läuft die App im CPU-Modus (`src/sim/cpu/`: `CpuEngine` im Modul-Worker, `CpuClient`, Laufzeit `src/ui/cpu-runtime.ts`); er rechnet nur Leitung. Die f64-Projektion dieses Tasks ist zunächst Testorakel; im CPU-Modus Strömung erst freischalten, wenn sie bei ≤ 128² schnell genug ist (Messung wie `tests/e2e/cpu.spec.ts`), sonst Strömungsschalter im CPU-Modus deaktivieren und im Tooltip begründen. Die App kennt die Laufzeit nur über `src/ui/runtime.ts` (`Runtime`) – neue Laufzeit-Methoden dort und in beiden Implementierungen ergänzen.

## Umfang

**Gehört dazu:**

- MAC-Gitter: Geschwindigkeiten auf Flächen, Druck in Zellmitten; Fluid-Volumenanteile und offene Flächenanteile aus der Rasterung (Task_06).
- Advektion der Geschwindigkeit: beschränktes MacCormack/BFECC oder flussbegrenztes FV-Schema zweiter Ordnung.
- Viskose Diffusion (explizit bzw. implizit über Mehrgitter).
- Inkrementelle Projektion mit gewichteter Druck-Poisson-Gleichung (Flächenanteile) und dem Mehrgitter aus Task_11.
- Randbedingungen: Haftwand, Gleitwand, Geschwindigkeitseinlass, Druckauslass mit Rückströmbehandlung; bewegte Wand (für Hohlraum-Benchmark).
- CFL-gesteuerte Teilschritte mit Obergrenze pro Frame (Simulation wird langsamer, nicht ungenauer); globale NaN/Divergenz-Erkennung über das ganze Feld.
- Fluidwerte (ρ, μ) für Luft und Wasser in der Materialbibliothek; f64-CPU-Referenz der Projektion für Tests.

**Gehört nicht dazu:**

- Auftrieb und Temperaturkopplung (Task_14), Visualisierung der Strömung (Task_15).
- Turbulenzmodelle, Lattice-Boltzmann.

## Research vorab

Vom Nutzer für diesen Task gewählt. Vor dem ersten Code (aber nach der `RUN_`-Umbenennung) wird die Theorie aufgearbeitet. Erst wenn die Aufarbeitung steht, beginnen die Umsetzungsschritte.

<!-- RESEARCH-OFFEN: Nach Abschluss der Aufarbeitung Link eintragen und diese Zeile löschen. -->

- **Zu klärende Fragen:** Versetztes Gitter mit Teilzellen (Flächenanteile in Poisson und Advektion), inkrementelle Projektion, Wahl des Advektionsschemas mit Limiter, offene Ränder mit Rückströmung, CFL-Steuerung, Benchmarks und Toleranzen (Botella & Peyret, Ghia, DFG 2D-2).
- **Vorgegebene Quellen / Normen / Referenzwerte:** Selle et al. 2008 (MacCormack); Bridson „Fluid Simulation for Computer Graphics“; Ng, Min & Gibou 2009 bzw. Batty 2007 (Flächenanteile); Erturk et al. (Hohlraum); FEATFLOW DFG-Benchmark; `research_notes/numerik_und_solver.md`
- **Ausgangspunkt – vorhandene Recherche:** Zuerst den Bericht `reports/Energy2D Nachfolger Recherche und Plan.md` und die Notizen unter `research_notes/Energy2D Nachfolger Recherche und Plan/` (physik_stand_der_technik.md, numerik_und_solver.md, gpu_technik_und_architektur.md, energy2d_bestandsaufnahme.md, vergleichbare_tools_und_features.md) zu diesem Thema auswerten. Was dort belegt ist, wird übernommen und nur zitiert; neu recherchiert wird nur, was fehlt, dort als ungeprüft/Lehrbuchwissen/Schätzung markiert ist oder sich widerspricht. Die Aufarbeitung verweist auf die genutzten Stellen statt sie zu kopieren.
- **Freigabe durch den Nutzer vor der Umsetzung:** nein – nur informieren, wenn das Ergebnis vom Plan dieses Tasks abweicht

Vorgehen:

1. Recherchieren (Websuche, Fachliteratur, Dokumentation, Papers). Quellen mit Link notieren; keine Formel ohne Quelle oder eigene Herleitung übernehmen.
2. Die Theorie in `docs/research/Task_13-<thema>.md` aufarbeiten: Modell und Formeln mit Einheiten, betrachtete Varianten mit Vor- und Nachteilen, gewählter Ansatz mit Begründung, Gültigkeitsgrenzen und Annahmen, numerische Fallstricke.
3. **Testorakel ableiten:** Referenzwerte, analytische Lösungen, Grenzfälle oder Erhaltungsgrößen festhalten, gegen die die Tests in `tests/` prüfen. Die Tests prüfen gegen diese Werte, nicht gegen die eigene Implementierung.
4. Weicht das Ergebnis vom Plan dieses Tasks ab, Umsetzungsschritte und Akzeptanzkriterien anpassen und den Nutzer informieren, bevor Code entsteht. Ist oben eine Freigabe verlangt, die Aufarbeitung dem Nutzer vorlegen und erst nach seiner ausdrücklichen Zustimmung mit der Umsetzung beginnen.
5. Link auf die Aufarbeitung hier eintragen: **Aufarbeitung:** `docs/research/…`

## Umsetzungsschritte

1. Research abarbeiten (Schema, Randbedingungen, Benchmarks, Toleranzen).
2. MAC-Datenlayout und Fluid-/Flächenanteile anbinden.
3. Advektions- und Diffusionskernel implementieren.
4. Projektion mit Mehrgitter-Poisson und gewichteten Flächen implementieren.
5. Randbedingungen inkl. Auslass mit Rückströmbehandlung implementieren.
6. CFL-Steuerung und globale Divergenz-/NaN-Erkennung implementieren.
7. CPU-Referenz für die Projektion und Benchmarks als Tests umsetzen.
8. Durchsatz messen und dokumentieren.

## Tests

Alle Tests dieses Tasks werden permanent in `tests/` im Hauptverzeichnis des Projekts abgelegt (siehe `AGENTS.md`).

- Nach Projektion: diskrete Divergenz < Toleranz in allen Fluidzellen; kein Durchfluss durch Festkörperflächen (Flächenanteil 0).
- Deckelgetriebener Hohlraum Re = 1000: Stromfunktionsminimum gegen Botella & Peyret (0,1189366) innerhalb 1 % im Modus „Genau“.
- DFG-Zylinder 2D-2 (Re = 100): Strouhal-Zahl 0,30188 innerhalb 2 %, C_D,max 3,22 innerhalb 3 % im Modus „Genau“.
- Konvergenzordnung der Advektion ≥ 2 an glattem Testfeld (MMS/Taylor-Green-Wirbel).
- Robustheit: Szene mit hoher Einlassgeschwindigkeit läuft ohne Absturz (Teilschritte steigen, keine NaN).

## Akzeptanzkriterien

Der Task gilt erst als fertig, wenn alle Punkte erfüllt und durch Tests oder einen konkreten Befehl belegt sind:

- Alle Tests grün (Benchmarks dürfen als langsame Testgruppe separat laufen; Befehl dokumentiert).
- In der App ist eine Strömungsszene (Kanal mit Hindernis) lauffähig.
- Keine Energiezufuhr durch Numerik: kinetische Energie in geschlossener Box ohne Antrieb nimmt monoton ab (Test).

## Offene Fragen / Annahmen

- Offen bis Research: MacCormack-Variante vs. FV-Schema für die Geschwindigkeit.
- Ungeprüft: offizielle DFG-Referenzintervalle – im Research prüfen.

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
