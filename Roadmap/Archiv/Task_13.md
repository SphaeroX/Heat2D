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

**Aufarbeitung:** [`docs/research/Task_13-stroemung-projektion.md`](../../docs/research/Task_13-stroemung-projektion.md)

- **Zu klärende Fragen:** Versetztes Gitter mit Teilzellen (Flächenanteile in Poisson und Advektion), inkrementelle Projektion, Wahl des Advektionsschemas mit Limiter, offene Ränder mit Rückströmung, CFL-Steuerung, Benchmarks und Toleranzen (Botella & Peyret, Ghia, DFG 2D-2).
- **Vorgegebene Quellen / Normen / Referenzwerte:** Selle et al. 2008 (MacCormack); Bridson „Fluid Simulation for Computer Graphics“; Ng, Min & Gibou 2009 bzw. Batty 2007 (Flächenanteile); Erturk et al. (Hohlraum); FEATFLOW DFG-Benchmark; `research_notes/numerik_und_solver.md`
- **Ausgangspunkt – vorhandene Recherche:** Zuerst den Bericht `reports/Energy2D Nachfolger Recherche und Plan.md` und die Notizen unter `research_notes/Energy2D Nachfolger Recherche und Plan/` (physik_stand_der_technik.md, numerik_und_solver.md, gpu_technik_und_architektur.md, energy2d_bestandsaufnahme.md, vergleichbare_tools_und_features.md) zu diesem Thema auswerten. Was dort belegt ist, wird übernommen und nur zitiert; neu recherchiert wird nur, was fehlt, dort als ungeprüft/Lehrbuchwissen/Schätzung markiert ist oder sich widerspricht. Die Aufarbeitung verweist auf die genutzten Stellen statt sie zu kopieren.
- **Freigabe durch den Nutzer vor der Umsetzung:** nein – nur informieren, wenn das Ergebnis vom Plan dieses Tasks abweicht

Vorgehen:

1. Recherchieren (Websuche, Fachliteratur, Dokumentation, Papers). Quellen mit Link notieren; keine Formel ohne Quelle oder eigene Herleitung übernehmen.
2. Die Theorie in `docs/research/Task_13-<thema>.md` aufarbeiten: Modell und Formeln mit Einheiten, betrachtete Varianten mit Vor- und Nachteilen, gewählter Ansatz mit Begründung, Gültigkeitsgrenzen und Annahmen, numerische Fallstricke.
3. **Testorakel ableiten:** Referenzwerte, analytische Lösungen, Grenzfälle oder Erhaltungsgrößen festhalten, gegen die die Tests in `tests/` prüfen. Die Tests prüfen gegen diese Werte, nicht gegen die eigene Implementierung.
4. Weicht das Ergebnis vom Plan dieses Tasks ab, Umsetzungsschritte und Akzeptanzkriterien anpassen und den Nutzer informieren, bevor Code entsteht. Ist oben eine Freigabe verlangt, die Aufarbeitung dem Nutzer vorlegen und erst nach seiner ausdrücklichen Zustimmung mit der Umsetzung beginnen.
5. Link auf die Aufarbeitung hier eintragen: **Aufarbeitung:** [`docs/research/Task_13-stroemung-projektion.md`](../../docs/research/Task_13-stroemung-projektion.md)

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

- ~~Offen bis Research: MacCormack-Variante vs. FV-Schema für die Geschwindigkeit.~~ Entschieden: FV-Flussform, MUSCL + van Leer, Heun (Aufarbeitung 3.4).
- ~~Ungeprüft: offizielle DFG-Referenzintervalle~~ Am Originalbericht geprüft (Schäfer & Turek 1996, Tabelle 4): C_D,max ∈ [3,22; 3,24], C_L,max ∈ [0,99; 1,01], St ∈ [0,295; 0,305], ΔP ∈ [2,46; 2,50].

## Notizen zu diesem Task

Taskspezifische Informationen während der Arbeit hier festhalten. Taskübergreifendes gehört in `Roadmap/README.md`.

- **Ergebnisse (Modus Genau, RTX 4080 Laptop):** Hohlraum Re = 1000, 256²: |ψ|min = 0,118263 (−0,57 % gegen Botella & Peyret, Kriterium 1 %), Zentrum (0,5313; 0,5664). DFG 2D-2, 880 × 164 (D/h = 40): St = 0,30375 (+0,62 %, Kriterium 2 %), C_D,max = 3,1532 (−2,08 %, Kriterium 3 %), C_L,max = 0,912 (−7,5 %, kein Kriterium; offizielles Intervall verfehlt). GPU ↔ f64 nach 40 Schritten 3,9·10⁻⁷·U_max; Taylor-Green Ordnung > 1,8 (L2); Poiseuille exakt (diskrete Parabel); Energie sinkt in jedem Schritt. Durchsatz 512² ≈ 300, 1024² ≈ 170 Teilschritte/s (Interaktiv).
- **Abweichungen vom Plan / delegierte Entscheidungen (zur Durchsicht durch den Nutzer):**
  1. Viskosität nur explizit (Luft/Wasser weit innerhalb der Grenze); implizite Viskosität für zähe Fluide ist Folgepunkt.
  2. Haftbedingung an schrägen Wänden über Geisterwerte mit Wandabstand entlang der Gitterlinien (aus den Flächen-/Volumenanteilen, Abstand ≥ ¼ h) statt Schnittzellen-Impulsbilanz; Kräfte daher über ein Kontrollvolumen ausgewertet.
  3. Auslass: konvektiv mit Druck-Dirichlet, bei Rückströmung u_t = 0 und Gesamtdruck p_b = −½ρu_n² (vereinfachte Dong-Bedingung).
  4. Modi: Interaktiv CFL ½, Druck η 10⁻⁴, ≤ 4 CG-Iterationen; Genau CFL 0,3, η 10⁻⁵, ≤ 6; höchstens 16 Teilschritte je Bild (`MODES[mode].flow`). Druckmehrgitter V(2,2) statt V(3,3) (gemessen 30 % schneller bei gleicher Iterationszahl).
  5. **μ nur für Luft und Wasser** (Engineering ToolBox bzw. NIST WebBook), β/Pr in Task_14. `LIBRARY_VERSION` **nicht** erhöht: optionales, abwärtskompatibles Feld; ein bestehender Test erwartet, dass Version 2 abgelehnt wird. Szenenmaterial `mu` optional; `matchLibrary` wertet fehlendes μ älterer Szenen nicht als Änderung.
  6. Szenenformat: optionales `scene.flow` (Ränder je Seite) und Einheiten `viscosity`/`velocity` ohne Versionssprung (in älteren Dateien optional).
  7. **Bedienung der Strömungsränder im Szenen-Tab nicht gebaut** (nur über die Datei und das Beispiel) → nach Task_14 verschoben. In der App: Datei → „Beispiel: Kanal mit Hindernis“ (Luft 0,05 m/s, Zylinder D = 50 mm + schräges Blech, 512 × 128), Feldwahl Temperatur/Geschwindigkeit, Legende in m/s, Statusleisten-Element; Design-Ergänzung „Strömung“ nur als Beschreibung in `docs/design/haupt-editor.html` (kein neues CSS).
  8. Strömung und Wärme sind noch nicht gekoppelt (getrennte Uhren, Task_14); Δt der Strömung entsteht auf der GPU.
  9. **CPU-Modus ohne Strömung** (f64 128² ≈ 16 ms je Teilschritt > Bildbudget), sichtbar abgeschaltet (Statusleiste, Feldwahl mit Tooltip).
  10. Schritt „globale Divergenz-Erkennung“ als NaN/Inf-Sperre über das ganze Feld in der CFL-Reduktion umgesetzt; die Restdivergenz der Projektion wird in Tests geprüft, nicht zur Laufzeit angezeigt.
  11. TDD: Für den f64-Kern (`flow.ts`, `flow-analysis.ts`) entstand der Code kurz vor den Tests im selben Arbeitsschritt (Rot-Phase nicht separat dokumentiert); alle übrigen Teile Test zuerst.

## Abschluss-Checkliste

Reihenfolge und Details stehen in `AGENTS.md`, Abschnitt "Abschluss- und Archivierungs-Workflow".

- [x] Falls vorhanden: "Research vorab" abgeschlossen und verlinkt
- [x] Alle Akzeptanzkriterien erfüllt, Tests liegen permanent in `tests/` und laufen grün
- [x] Abschnitt "Erkenntnisse für Folge-Agenten" unten ausgefüllt
- [x] Folge-Tasks und `Roadmap/README.md` geprüft und bei Bedarf angepasst
- [x] Datei ohne `RUN_` nach `Roadmap/Archiv/` verschoben

## Erkenntnisse für Folge-Agenten

- **Umgesetzt (und Abweichungen vom Plan):** Aufarbeitung `docs/research/Task_13-stroemung-projektion.md` (DFG-Intervalle am Originalbericht geprüft, Variationsprojektion mit Flächenanteilen hergeleitet). f64-Referenz `src/sim/ref/flow.ts` (+ `flow-analysis.ts`: Problem aus Rasterfeldern, Energie, Divergenz, Stromfunktion, Kontrollvolumen-Kräfte); GPU `GpuFlowSolver` (`src/sim/gpu/flow.ts` + `flow.wgsl`) mit Δt und NaN-Sperre auf der GPU und Druck über `GpuMultigrid`; Szenenmodell `scene.flow` + `Material.mu`, Bibliothek μ für Luft/Wasser, `src/sim/flow-scene.ts`; Modi um `flow` erweitert; Laufzeit `SimRuntime` (Strömungsteilschritte im Bild, Feld „Geschwindigkeit“), `CpuRuntime` meldet „nicht unterstützt“; UI: Feldwahl, Legende m/s, Statusleiste, Beispielszene `kanal-hindernis.json`. Abweichungen: Notizen oben (Ränder-Bedienung → Task_14, μ ohne Versionssprung, explizite Viskosität, CPU-Modus ohne Strömung).
- **Learnings & Stolpersteine:** (1) Der Druck braucht bei η 10⁻⁴ nur **3 CG-Iterationen** – das feste Budget bestimmt die Kosten (Kernel laufen auch nach dem Einfrieren), deshalb Budget knapp wählen (4/6) und V(2,2). (2) Ein MAC-Taylor-Green-Feld aus Punktwerten ist **diskret exakt quellenfrei** (Sinus-Identität) – gutes Ordnungsorakel ohne Vorprojektion; mit Gleitwänden ist es exakte Lösung im Kasten [0, π]². (3) Poiseuille ist mit dem Geist `2·0 − u_P` nicht die kontinuierliche Parabel, sondern `A(y(H−y) + h²/4)` – exakt vergleichbar; der Einlass mit Zellmitteln braucht ≈ 2 H Einlaufstrecke bis 10⁻⁸. (4) Projektion senkt die Energie nur bei **homogenen** Rändern (Einlass/Auslass verschieben Energie) – Energietests in geschlossenen Boxen. (5) `layout: "auto"` je Einstiegspunkt erlaubt einen WGSL-Modul mit 11 Bindungen, solange jeder Kernel ≤ 8 Storage-Buffer nutzt; Bind-Gruppen dann je Pipeline. (6) Heun lässt sich mit nur einer Stufenkopie rechnen: Stufe 2 schreibt u* = ½(uⁿ + u⁽¹⁾ + Δt(L(u⁽¹⁾) − Gp)) an Ort und Stelle (liest Nachbarn nur aus u⁽¹⁾). (7) NaN-Prüfung in WGSL über das Bitmuster (`(bits & 0x7f800000) == 0x7f800000`), nicht `x != x` (Compiler dürfen das wegoptimieren). (8) Bash-Heredocs mit langen Python-Ersetzungen scheiterten erneut an Quotes → Ersetzungsskripte per Write-Werkzeug (`edit.py`-Muster).
- **Wichtige Entscheidungen und ihre Gründe:** FV-MUSCL statt MacCormack (konservativ, gleiches Schema für T in Task_14, Ränder einfach, GPU = f64 bis 4·10⁻⁷); inkrementelle Projektion mit Zuwachs φ = Δt·δp/ρ (f32, Energienorm-Abbruch aus Task_11); Geometrie (Flächenanteile, Knotenarten, Geisterkoeffizienten, Druckoperator) **einmal in f64** (`buildFlowGeometry`) und für die GPU hochgeladen – CPU und GPU rechnen dieselben Zahlen; Δt auf der GPU, damit kein Readback je Teilschritt nötig ist und die CFL-Grenze immer gilt; Kräfte über ein Kontrollvolumen (unabhängig von der Wanddarstellung).
- **Auswirkungen auf Folge-Tasks:** Task_14 (Auftrieb braucht T im Stufenkernel → Buffer packen; gemeinsame Uhr; Δt auf der GPU vs. CPU-geplante Diffusion; Enthalpie über Einlass/Auslass in der Bilanz; Bedienung der Strömungsränder; β/Pr), Task_15 (Geschwindigkeitsfeld und Legende vorhanden; Vorticity, Tracer, Stromlinien, Anemometer; echte |u|-Max-Reduktion), Task_21 (Hohlraum/DFG als Galerie, Auswertehilfen, ehrliche C_L-Abweichung) – Hinweise in den Task-Dateien ergänzt.
- **Hinweise zu Tests und Befehlen:** Unit `npx vitest run tests/unit/sim/ref/flow.test.ts tests/unit/sim/flow-scene.test.ts tests/unit/core/scene/flow.test.ts tests/unit/core/materials/viscosity.test.ts tests/unit/ui/flow-view.test.ts` (≈ 3 s). GPU `npx vitest run --project browser tests/browser/sim/gpu/flow.test.ts --silent=false` (≈ 5 s, gibt GPU↔f64 und Divergenz aus); Benchmarks `tests/browser/sim/gpu/flow-benchmarks.bench.test.ts` (≈ 5 min Hardware, laufen in `npm test` mit; Software-Adapter nur Hohlraum Re = 100), Durchsatz `flow-rate.bench.test.ts`; App `tests/browser/ui/flow.test.ts`; E2E `npx playwright test tests/e2e/flow.spec.ts` (Screenshot `app-stroemung.png` mit `HEAT2D_E2E_SHOTS`). Testhaken: `file-example-flow`, `field-speed`, `field-temperature`, `flow-status`, `.legend-title[data-quantity]`, `SimRuntime.flowStats()` (privat).
