# Task_59 – Luftaustausch: getrennte Luftmassen, Luftfeuchte, Lüften

> Wann lesen: bevor du Luftmassen mit eigenem Anfangszustand, einen transportierten Skalar (Luftfeuchte, Markierung/Tracer), Feuchte-Ansichten und -Sensoren, den Feuchteanteil im Auftrieb oder ein Lüftungs-Beispiel planst oder änderst. Strömungsschema: [`Task_13-stroemung-projektion.md`](Task_13-stroemung-projektion.md), Kopplung mit der Temperatur: [`Task_14-konvektion-kopplung.md`](Task_14-konvektion-kopplung.md), Fluidregel (welches Fluid strömt): [`Task_31-behaelter-fuellung.md`](Task_31-behaelter-fuellung.md), Abschnitt 5.

Stand: 2026-12-16. SI-Einheiten, 2D-Schnitt, integrale Größen je Meter Tiefe. Reine Aufarbeitung: kein Code und kein Test geändert. Alle Sollwerte sind unabhängig nachgerechnet (Python/numpy, f64); wie, steht in Abschnitt 11. Was nicht an der Quelle geprüft werden konnte, ist als **nicht verifiziert** markiert.

Nutzerwunsch: ein Fenster simulieren, draußen z. B. 2 °C, innen 21–22 °C, mit verschiedenen Luftfeuchten, und sehen, wie sich die Luft austauscht (Lüften). Die Luftmassen sollen getrennt angegeben werden können, nicht nur über den Hintergrund.

## 1. Ausgangslage im Code (Ist-Stand)

### 1.1 Getrennte Luftmassen gehen schon – aber versteckt

- `src/sim/raster/shapes.ts`, `compileShapes`: jede Form bekommt `shapes[o + S.T0] = sh.initialTemperature ?? doc.initialTemperature`; der Hintergrund `t0: doc.initialTemperature`. Das Anfangsfeld je Zelle ist energietreu gemischt (`F.RC_T0` = Σ Anteil·ρc_p·T₀, `src/sim/raster/fields.ts`; `assembleProblem` in `src/sim/raster/assemble.ts` liefert `T0`).
- Dieselbe Datei, Fluidregel aus Task_31: `isFluid(key) = phase === "fluid" && (flowing === undefined || key === flowing)`. Eine Form strömt also nur mit, wenn ihr **Materialschlüssel gleich dem des strömenden Fluids** ist (`flowingFluid(doc)`: `flow.fluid`, sonst der Hintergrund).
- Folge: Eine Form aus dem Material des Hintergrunds (z. B. `air-dry`) mit eigener `initialTemperature` ist heute schon eine eigene Luftmasse, die strömt und sich mischt. Der Inspector hat das Feld bereits (`src/ui/components/Inspector.svelte`, „Anfangstemp.“, Kommando `updateShape` mit `changes.initialTemperature`).
- **Gemessen mit dem f64-Referenzlöser des Projekts** (Szene nur aus Hintergrund + einer Fluid-Form, über `rasterizeScene` → `assembleProblem` → `flowProblemFromScene` → `stepCoupled`; Aufbau in 7.6): Die warme Hälfte läuft als Schwerestrom über die kalte, Frontgeschwindigkeit 1,6 % unter dem DNS-Wert von Härtel et al. (2000); T bleibt in [T_kalt, T_warm] bis 10⁻¹² K, Energie bis 10⁻¹³ relativ.
- **Fallstrick (gemessen):** Dieselbe Szene mit einem zweiten Luft-Material (anderer Schlüssel, gleiche Stoffwerte) → die Form hat Fluidanteil 0 (7680 von 15 360 Zellen ohne Fluid), die „Luftmasse“ ruht wie ein Festkörper. Das ist die gewollte Regel aus Task_31, für diesen Anwendungsfall aber eine Falle.
- Zweiter Fallstrick: Formen überdecken sich in Zeichenreihenfolge. Ein Luft-Rechteck, das nach den Wänden gezeichnet wird, ersetzt die Wände.

### 1.2 Bezugstemperatur, offene Ränder

- `scene.initialTemperature` ist dreierlei zugleich: Anfangstemperatur des Hintergrunds, Auftriebsbezug T_b und Temperatur einströmenden Fluids. Fundstellen: `src/ui/sim-runtime.ts`, `updateConvection`: `params = { cf: ρc_p, gBeta: g·β, tb: doc.initialTemperature, gravity }`; `src/sim/ref/convection.ts`, `stepCoupled` reicht `params.tb` als `tin` an `advectiveFaceFlux`; GPU: `Prm.thb = T_b − T_ref` in `src/sim/gpu/convection.wgsl`; Doku: `docs/scene-format.md` („Bezugstemperatur und Temperatur einströmenden Fluids = `scene.initialTemperature`“). `tRef` der GPU-Differenzform ist ebenfalls `doc.initialTemperature` (`assemble.ts`).
- Strömungsränder je Gebietsseite (`FlowBoundary` in `src/core/scene/types.ts`): `wall`, `slip`, `inlet` (Geschwindigkeit, Profil), `outlet`. Ein Auslass ist ein offener Rand mit p′ = 0, wobei p′ die Abweichung vom hydrostatischen Druck der Dichte ρ(T_b) ist; Rückströmung ist erlaubt (stabilisiert mit p_b = −½ρu_n²) und kommt mit T_b herein. Eine eigene Temperatur je Seite gibt es nicht, einen Zustand je Randabschnitt auch nicht (Ränder gelten für die ganze Seite).
- Thermische Ränder (`boundary.<seite>`: adiabat, Dirichlet, Neumann, Robin) wirken unabhängig davon nur auf die Leitung.

### 1.3 Was für „draußen 2 °C, innen 21 °C, Fenster offen“ fehlt

Für trockene Luft fehlt physikalisch nichts: Umgebung 2 °C (= `scene.initialTemperature`, zugleich Außenzone und Einströmtemperatur), Raumluft als Luft-Form mit 21 °C, Wände als Körper, offene Außenränder als `outlet`. Es fehlt:

1. ein auffindbarer Weg, eine Luftmasse anzulegen (Werkzeug, richtiges Material, richtige Reihenfolge) und ein Hinweis, wenn eine Fluid-Form ruht;
2. die Luftfeuchte als transportierte Größe samt Eingabe, Ansicht, Sensor, Bilanz;
3. ein Maß für den Luftaustausch. Die Temperatur taugt dafür nicht, sobald Wände Wärme abgeben (die eingeströmte Luft wird wieder warm); es braucht einen Skalar, der nur mit der Luft wandert;
4. ein Zustand je Rand (Zulufttemperatur und -feuchte am Einlass; Reservoir am Auslass) – für das Fenster-Beispiel nicht nötig, siehe 2;
5. ein geprüftes Vorgehen für „Fenster geht zur Zeit t auf“ (heute: Scheibe bei laufender Rechnung löschen; die Teilaktualisierung `updateRegion` behält das Temperaturfeld). Nicht getestet: ein anfangs geschlossener Raum ist ein Fluidgebiet ohne Verbindung zum Auslass (Druckproblem mit zusätzlichem Nullraum) – im Task prüfen.

### 1.4 Boussinesq bei ΔT ≈ 20 K

- β·ΔT = 3,411·10⁻³ · 19 = 0,065 < 0,1 (Warnschwelle aus Task_14): keine Warnung. Tatsächliche Dichtedifferenz (ρ_a − ρ_i)/ρ_a = 6,46 % trocken, 6,70 % mit Feuchte (7.5).
- Fehlerskala der Näherung ≈ β·ΔT/2 ≈ 3 %. Allein die Wahl des Bezugs verschiebt g′: ΔT/T_warm = 0,0646, ΔT/T_kalt = 0,0691, Heat2D rechnet mit β(293,15 K) → 0,0648. Das sind ±3,4 % in g′ und ±1,7 % in den Geschwindigkeiten (u ∝ √g′).
- Weitere Folge der konstanten Dichte: Volumen- statt Massenmischung (gleiche Volumina kalt/warm haben die Massenanteile 0,517/0,483) und gleich große Volumenströme hinein und hinaus statt gleicher Massenströme. Beides liegt in derselben Größenordnung von 3 %.
- Bewertung: für Lüften im Winter zulässig. Deutlich größer sind die Unsicherheiten aus 2D und fehlender Turbulenz (8).
- Regime-Anzeige (`src/sim/regime.ts`): Ein Raum mit 2,5 m und ΔT = 19 K hat Gr ≈ 5·10⁹ … 5·10¹⁰ und wird als „turbulent – 2D nicht repräsentativ“ gemeldet. Das bleibt richtig und muss im Beispiel erklärt werden (9).

## 2. Datenmodell für getrennte Luftmassen

| Variante | Inhalt | Urteil |
|---|---|---|
| (a) Fluid-Formen mit Anfangszustand | vorhandene Form (Material = strömendes Fluid) mit `initialTemperature`, neu `initialHumidity` und Markierung | **Empfohlen als Datengrundlage.** Rechnet heute schon richtig (1.1), kein neuer Objekttyp, Editor/Undo/API/Teilen vorhanden. Die zwei Fallstricke (Materialschlüssel, Reihenfolge) fängt ein Werkzeug „Luftmasse“ ab. |
| (b) eigenes Objekt „Luftmasse/Anfangsbereich“ | Liste `airMasses[]` mit Geometrie, T, φ; ohne Material, wirkt nur auf Fluidzellen | Sauberer (kann Möbel überdecken, ohne sie zu ersetzen), aber verdoppelt die Editor-Infrastruktur (Auswahl, Griffe, Kommandos, Katalog, Diff, Bericht). **Zurückstellen.** Später ohne Formatbruch möglich: `expandScene` kann solche Bereiche als Fluid-Formen unter alle Körper legen (so wie heute Behälterfüllungen). |
| (c1) Zustand am Einlass | `inlet.temperature?`, `inlet.humidity?` | Billig (nur `tin` je Seite statt global), sinnvoll für Zuluft/Lüftungsanlage. **In den Feuchte-Task aufnehmen**, wenn dort ohnehin der Randzustand der Feuchte entsteht. |
| (c2) Reservoir am Auslass | Rückströmung mit eigenem T, φ je Seite | Nur richtig mit **hydrostatischem Randdruck des Reservoirs**: p′_b(x) = −ρ₀·σ_res·g⃗·(x − x_ref) mit der relativen Dichteabweichung σ_res = β(T_res − T_b) + β_q(q_res − q_b) und einem gemeinsamen Bezugspunkt x_ref für alle offenen Seiten (g⃗ zeigt nach unten; ein warmes Reservoir hat also nach oben wachsenden Überdruck). Ohne das entstünde am Rand ein falscher Antrieb. Eigene Arbeit im Strömungslöser (f64 + GPU). **Folge-Task**, für den Nutzerwunsch nicht nötig. |

Empfohlenes Modell (Stufe 1):

- **Außenzustand = Umgebung der Szene.** `scene.initialTemperature` bleibt Außen-, Bezugs- und Einströmtemperatur; neu dazu die Umgebungsfeuchte. Das passt zur Oberfläche („Umgebungstemp.“) und zur Entscheidung aus Task_14. Die Außenluft ist Teil des Gebiets (Außenzone vor der Wand) mit offenen Rändern.
- **Innenzustand = Luftmasse**: Fluid-Form aus dem strömenden Fluid mit eigener Anfangstemperatur und -feuchte. Ein neues Werkzeug „Luftmasse“ legt sie an: Material = `flowingFluid(doc)`, Einfügen **unter** alle vorhandenen Körper, Felder Temperatur, rel. Feuchte, „markieren“.
- **Hinweis** in der Oberfläche (keine Fehlermeldung), wenn bei eingeschalteter Strömung eine Fluid-Form wegen anderen Schlüssels ruht.
- Vorschlag für die Felder (alle optional, ohne Versionssprung, wie bisher bei neuen optionalen Feldern):
  - `flow.humidity?: { ambient: number; pressure?: number; diffusivity?: number; buoyancy?: boolean }` – rel. Umgebungsfeuchte 0…1 bei `initialTemperature`; Gesamtdruck (Standard 101 325 Pa); D (Standard 2,4·10⁻⁵ m²/s); Feuchteanteil im Auftrieb (Standard an). Das Feld schaltet den Feuchtetransport ein.
  - `Shape.initialHumidity?: number` – rel. Feuchte 0…1 bei der Anfangstemperatur der Form; ohne Angabe gilt die spezifische Feuchte der Umgebung.
  - `flow.tracer?: { diffusivity?: number }` und `Shape.marked?: boolean` – passive Markierung c (1 in markierten Luftmassen, 0 sonst und im Zustrom).
- Gespeichert wird die **relative** Feuchte (so denkt der Nutzer: „21 °C / 50 %“); die Rasterung rechnet sie mit der Anfangstemperatur der Form in die spezifische Feuchte q₀ um. Zellmittel wie bei T₀: fluidvolumengewichtet (neues Rasterfeld Σ Fluidanteil·q₀).

Darstellung von Luftmassen und Mischung:

- Im Editor: Luftmassen als gestrichelte Kontur mit Etikett (T, φ), nicht als gefüllter Körper; in der Materialansicht weiter als Luft.
- In der Rechnung: Temperaturfeld (vorhanden), neu rel. Feuchte, absolute Feuchte, Taupunkt und „Markierung“ (Anteil der ursprünglich markierten Luft). Die Markierung ist das eigentliche Bild der Mischung; sie ist auch dann eindeutig, wenn beide Luftmassen gleich feucht sind.

## 3. Physik der Feuchte

### 3.1 Zustandsgröße

Transportiert wird die **spezifische Feuchte q** (kg Wasserdampf je kg feuchte Luft). Gründe: q mischt sich linear (massengewichtet), ist ohne Phasenwechsel erhalten und geht linear in die Dichte ein. Ein- und Ausgabe in den gewohnten Größen:

- Wasserbeladung x = q/(1 − q) (g/kg trockene Luft), q = x/(1 + x);
- Dampfdruck p_v = q·p/(ε + (1 − ε)·q), umgekehrt q = ε·p_v/(p − (1 − ε)·p_v), x = ε·p_v/(p − p_v); ε = M_w/M_d = 0,62198; Gesamtdruck p (Standard 101 325 Pa, als Szenenwert für Höhenlagen);
- relative Feuchte φ = p_v/p_s(T);
- Dichte feuchter Luft ρ = (p − p_v)/(R_d·T) + p_v/(R_v·T), R_d = 287,055, R_v = 461,523 J/(kg·K);
- absolute Feuchte ρ_v = p_v/(R_v·T).

Die relative Feuchte ist keine Transportgröße (sie hängt von T ab) und wird nur angezeigt.

### 3.2 Sättigungsdampfdruck und Taupunkt (Magnus)

p_s(t) = C·exp(A·t/(B + t)), t in °C, über Wasser:

| Satz | A | B in °C | C in Pa | Bereich, Fehler | Beleg |
|---|---|---|---|---|---|
| Alduchov & Eskridge 1996 (**empfohlen**) | 17,625 | 243,04 | 610,94 | −40…+50 °C, rel. Fehler < 0,4 % | Lawrence 2005 (dort A₁, B₁, C₁); Wikipedia „Vapour pressure of water“ (Gl. 21 der Arbeit). Originalarbeit nur als Scan ohne Text → **Original nicht gelesen** |
| Sonntag 1990 | 17,62 | 243,12 | 611,2 | −45…+60 °C, Taupunkt ±0,35 K | Wikipedia „Dew point“ |
| ISO 13788 (über Wasser) | 17,269 | 237,3 | 610,5 | – | Werte aus dem Gedächtnis, **nicht verifiziert**; nicht verwenden, bevor die Norm vorliegt |

Eigene Prüfung des empfohlenen Satzes gegen die Sättigungsgleichung von Wagner & Pruß (IAPWS-95): −20 °C +0,14 %, −10 °C +0,08 %, 0 °C −0,05 %, 2 °C −0,07 %, 10 °C −0,17 %, 20 °C −0,25 %, 30 °C −0,24 %, 40 °C −0,14 %, 50 °C +0,07 %. Unter 0 °C ist die Vergleichsgleichung extrapoliert (unterkühltes Wasser).

Taupunkt (Umkehrung): γ = ln(p_v/C), T_d = B·γ/(A − γ). Angezeigt wird der Taupunkt über Wasser, auch unter 0 °C (Reifpunkt über Eis liegt etwas höher; Eis-Koeffizienten **nicht verifiziert**, nicht nötig).

### 3.3 Transportgleichung

Mit konstanter Dichte (Boussinesq) in Flussform:

∂q/∂t + ∇·(u q) = ∇·(D ∇q), in Festkörpern kein q, an Wänden kein Fluss.

- Diffusionskoeffizient Wasserdampf in Luft: 0,219 cm²/s (0 °C), 0,242 cm²/s (20 °C), 0,399 cm²/s (100 °C) nach Engineering ToolBox; 0,260 cm²/s bei 25 °C nach Incropera (über Wikipedia „Mass diffusivity“). Die Quellen streuen um etwa 5 %. Form nach Massman 1998: D = D₀·(T/273,15 K)^1,81·(p₀/p); der Wert D₀ = 0,2178 cm²/s für H₂O ist **nicht verifiziert**. Marrero & Mason 1972 und VDI-Wärmeatlas **nicht eingesehen**.
- **Festlegung:** D = 2,4·10⁻⁵ m²/s konstant, als Szenenwert überschreibbar. Zwischen 2 und 21 °C ändert sich D um etwa 10 %; das spielt keine Rolle, weil der Transport advektiv ist (Péclet-Zahl u·H/D ≈ 2·10⁴; Diffusionslänge √(4Dt) nach 60 s = 7,6 cm, nach 600 s = 24 cm).
- Kennzahlen mit Luft bei 20 °C (ν = 1,51·10⁻⁵, α = 2,12·10⁻⁵ m²/s): Sc = ν/D = 0,62, Le = α/D = 0,88.
- Ränder: Wand/Gleitwand flussfrei; Einlass und Rückströmung am Auslass mit q der Umgebung (Stufe 1) bzw. dem Randzustand (c1/c2); Ausströmen mit dem Zellwert. Kein Diffusionsfluss über Gebietsränder. Feuchtequellen (Personen, Kochen) sind nicht Teil dieser Aufarbeitung.

### 3.4 Auftrieb durch Feuchte

Aus ρ = p/(R_d·T_v) mit der virtuellen Temperatur T_v = T·(1 + (1/ε − 1)·q) folgt linearisiert

b = g·[β·(T − T_b) + β_q·(q − q_b)], β_q = 1/ε − 1 = 0,608,

mit q_b = spezifische Feuchte der Umgebung. Zahlen für 21 °C/50 % gegen 2 °C/80 %:

- Δq = 4,181 g/kg → β_q·Δq = 2,54·10⁻³, gegenüber β·ΔT = 0,0648: die Feuchte erhöht den Auftrieb um 3,9 % (entspricht +0,75 K), die Geschwindigkeiten um knapp 2 %. T_v: 295,52 K innen, 275,73 K außen.
- Das ist so groß wie der Boussinesq-Fehler selbst. Mitnehmen (ein Zusatzterm, kostet nichts), aber in der Doku als kleine Korrektur führen. Bei gleicher Temperatur und verschiedener Feuchte ist es der einzige Antrieb (feuchte Luft ist leichter).
- Mit Le ≠ 1 können T- und q-Anteil auseinanderdiffundieren (Doppeldiffusion). Im Prototyp erzeugt eine auftriebsneutrale Schichtung (warm-trocken gegen kalt-feucht, Le = 0,88) Geschwindigkeiten von 1,5 % der Einzelskala – vernachlässigbar, aber kein Fehler.

### 3.5 Einfluss auf Stoffwerte

Für 21 °C/50 % gegenüber trockener Luft: ρ −0,46 %, c_p +0,65 % (c_p,Dampf ≈ 1860 J/(kg·K)), ρc_p +0,19 %. Wärmeleitfähigkeit und Viskosität ändern sich bei diesen Beladungen um weniger als 1 % (Größenordnung nach Tsilingiris 2008, **nicht verifiziert**). **Festlegung:** Stoffwerte der Luft bleiben unabhängig von der Feuchte; die Feuchte wirkt nur über den Auftrieb.

## 4. Kondensation

- **Empfehlung: nur anzeigen.** Die rel. Feuchte wird ungekappt gerechnet und angezeigt (φ > 100 % bleibt sichtbar). Zwei Markierungen: (1) Übersättigung in der Luft („Nebel möglich“), (2) Tauwasser-Risiko an Oberflächen: Fluidzelle an einem Körper, dessen Randtemperatur unter dem Taupunkt der angrenzenden Luft liegt. Dazu der Hinweis „Kondensation wird nicht gerechnet“.
- Echte Kondensation braucht Sättigungsabgleich (nichtlinear), flüssiges Wasser als zweite Größe, Tauwasserfilm an Wänden und latente Wärme. 1 g/kg Kondensat erwärmt die Luft um L/c_p ≈ 2,5 K – das ist kein kleiner Effekt, und er wäre ohne die anderen Teile falsch bilanziert. Phasenwechsel ist Nicht-Ziel und bleibt es.
- **Nebel beim Mischen** (zwei ungesättigte Luftmassen können übersättigt mischen, weil p_s(T) gekrümmt ist): Auf der Mischgeraden von 21 °C/50 % und 2 °C/80 % liegt das Maximum bei φ = 80 % (reine Außenluft) – kein Nebel. Grenzwerte der Innenfeuchte bei 21 °C, ab der die Mischgerade 100 % überschreitet: außen 2 °C/80 % → 85,8 %; 2 °C/100 % → 66,8 %; 0 °C/90 % → 76,1 %; −5 °C/80 % → 68,4 %; −10 °C/90 % → 51,2 %. Bei Frost oder Nebel draußen kommt der Fall also vor (z. B. −10 °C/90 % mit 22 °C/60 %: φ bis 112 %, Überschuss 0,4 g/kg); dann zeigt Heat2D die Übersättigung, rechnet sie aber nicht ab.
- Größenordnung Tauwasser an einer kalten Scheibe (Raum 21 °C/50 %, Taupunkt 10,2 °C, h_c = 3 W/(m²K) angenommen, Lewis-Analogie h_m = h_c/(ρc_p·Le^(2/3)) = 2,7 mm/s): Oberfläche 7 °C → 14 g/(m²h), latent 9 W/m² gegenüber 42 W/m² fühlbar; 5 °C → 23 g/(m²h), 16 W/m². Die vernachlässigte latente Wärme an der Scheibe liegt also bei 20–35 % des fühlbaren Wärmestroms, sobald Tauwasser fällt. Das gehört in die Grenzen (8).

## 5. Numerik

### 5.1 Schema

Gleicher Baustein wie für die Temperatur (Task_14, 3.1/3.2), als allgemeiner Skalarschritt:

- Zustand in Differenzform w = q − q_b je Zelle (f64-Referenz darf absolut rechnen, GPU in Differenzform).
- Rate: V_eff·dw/dt = −Σ F_f·w_f + Σ D·θ_f·A_f·(w_N − w_P)/d. F_f sind die **divergenzfreien Flächenflüsse nach der Projektion** (dieselben wie für T: `advectiveFaceFlux` in `src/sim/ref/convection.ts`, GPU-Puffer `FL`/`faceFluxes` in `src/sim/gpu/convection.ts`), w_f mit MUSCL + van-Leer-Begrenzer stromauf, am Gebietsrand einströmend w_in, ausströmend w_P. θ_f ist der offene Flächenanteil der Strömung (`thetaU`/`thetaV`).
- Zeit: Heun (SSP-RK2) mit demselben Δt und demselben eingefrorenen F wie die Temperatur.
- Auftrieb: `addBuoyancyForces` bzw. Pass `force_buoy` bekommt den Zusatzterm g·β_q·w.

Unterschied zur Temperatur: T lebt in jeder Zelle (Fluid und Festkörper teilen sich eine Temperatur, Kapazität = ganze Zelle). q lebt nur im Fluid.

### 5.2 Angeschnittene Zellen (Vorschlag, im Task zu prüfen)

Die Kapazität einer Zelle für q wäre das Fluidvolumen ε·V. Ist ε klein und eine Fläche weit offen, verletzt der explizite Schritt die Schranke. **Vorschlag:** ε_eff = max(ε, θ_W, θ_E, θ_S, θ_N). Dann gilt Σ Ausstrom·Δt/(ε_eff·V) ≤ dieselbe CFL-Schranke wie in vollen Zellen, und die Diffusionsschranke Δt ≤ h²/(4D) bleibt. Erhalten wird M = ρ·Σ ε_eff·V·q (exakt, Flussform); die Luftmenge an schrägen Wänden wird höchstens um Bruchteile einer Zellschicht überschätzt. Für achsparallele Wände auf Gitterlinien ist ε_eff = ε. Zellen ohne offene Fläche führen kein q und werden in Ansichten ausgespart.

### 5.3 Schranken, Erhaltung, Zeitschritt

- **Erhaltung:** Flussform, jede Fläche gibt ab, was die Nachbarzelle bekommt → exakt bis Rundung. Prototyp (f64): relativer Massenfehler 2·10⁻¹⁶ … 5·10⁻¹⁵ über 3500–4200 Schritte.
- **Schranken:** MUSCL/van Leer + Heun erzeugt keine neuen Extrema (Prototyp: Skalar in [0, 1 + 8·10⁻¹⁵] im Lock-Exchange; q in [q_a − 1,1·10⁻¹⁴, q_i + 5·10⁻¹⁶] kg/kg im Fenster-Prototyp über 60 000–73 000 Schritte, das sind höchstens 3·10⁻¹² der Spanne). Voraussetzung ist ein quellenfreies F. Mit dem Restfehler der f32-Projektion ändert die Flussform ein gleichförmiges Feld um −q·δ; die Differenzform macht daraus exakt 0 (w ≡ 0 bleibt 0) und hält den Fehler sonst bei δ·Δq.
- **Zeitschritt:** keine neue Grenze in der Praxis. CFL wie bisher (½ bzw. 0,3). Diffusion: Δt ≤ 0,8·h²/(4D); weil D > α_Luft, ist das 14 % schärfer als die Leitungsgrenze der Luft, aber um Größenordnungen über dem CFL-Schritt (h = 12,5 mm: h²/(4D) = 1,6 s gegen 6 ms bei 1 m/s). In `coupledTimeStep` als weiteres Minimum aufnehmen, damit ruhende Fälle stimmen.
- **GPU:** je Skalar zwei f32-Felder (Wert und Stufe), 8 B je Zelle (1024²: 8,4 MB); zwei zusätzliche Rechenpässe je Teilschritt (je Heun-Stufe einer). Der bestehende Pass `advect` belegt schon 7 Speicherpuffer (Grenze 8 je Stufe), deshalb ein **eigener Pass** `scalar` mit `FL`, Geometrie (θ, ε_eff), w, Stufe, Ausgabe. Für den Auftrieb entweder w an `force_buoy` binden oder vorab einen Auftriebspuffer b = β·θ + β_q·w schreiben (hält die Bindungszahl klein). Mehraufwand je Teilschritt geschätzt unter 10 % je Skalar (**nicht gemessen**; der Druck-Mehrgitterzyklus dominiert).
- f32 ohne Kompensation: Rundung ≈ 6·10⁻⁸·Δq je Addition; über 10⁵ Schritte bleibt die Bilanz unter 10⁻⁴ relativ (Abschätzung, im GPU-Test messen).
- **f64-Referenz:** neues Modul `src/sim/ref/scalar.ts` (Rate, Heun-Schritt, Masse), in `stepCoupled` eingehängt; sie ist das Orakel für den GPU-Pass.
- **Festkörper:** undurchlässig, keine Sorption, kein Feuchtespeicher in Baustoffen.

## 6. Darstellung und Messung

- **Feldansichten** (`ViewField` in `src/render/view-settings.ts`): rel. Feuchte (%), absolute Feuchte x (g/kg), Taupunkt (°C), Markierung (0…1). Abgeleitete Größen rechnet der Fragment-Shader aus T und q (Magnus). Festkörper bleiben in Materialfarbe. Sequenzielle Skala; für φ feste Grenzen 0…100 % mit Kennzeichnung über 100 %.
- **Sensoren** (`src/core/scene/types.ts`, `src/sim/sensors/program.ts`, `src/sim/gpu/sensors.wgsl`):
  - Hygrometer (Punkt): φ, dazu x und Taupunkt als Nebenwerte;
  - Flächenmittel (`areaMean`) mit wählbarer Größe: T (wie bisher), x, Markierung; für x zusätzlich die Wasserdampfmasse der Fläche in kg/m;
  - Volumenstrom durch eine Linie: Q⁺ = ∫max(u·n, 0) ds und Q⁻ (m²/s je Meter Tiefe). An einer Fensteröffnung ist Q⁺ = Q⁻ der Austauschstrom; Luftwechsel n = Q⁺/A_Raum.
- **Luftaustausch**: Flächenmittel der Markierung über den Raum = Anteil der alten Raumluft; 1 − c̄ ist der ausgetauschte Anteil. Das ist das robuste Maß (unabhängig von Wärmeabgabe der Wände und von gleicher Feuchte innen/außen).
- **Wasserbilanz** (neben der Energiebilanz, `src/sim/balance.ts`): gespeicherte Dampfmasse M_w = ρ₀·Σ ε_eff·V·q, Zu-/Abfluss über offene Ränder Σ F·q_f, Rest. Hinweis in der Anzeige: gerechnet mit der Bezugsdichte ρ₀ (kalte Außenluft ist real 7 % dichter).
- **Tracer**: die Markierung ist der Tracer. Die vorhandenen Partikel/Stromlinien (`src/render/flow-overlay.ts`) bleiben die qualitative Anzeige.

## 7. Testorakel

Reihenfolge = empfohlene TDD-Reihenfolge. „Prototyp“ = unabhängiger numpy-Löser (11). Laufzeiten f64 auf dem Entwicklungsrechner.

### 7.1 Diffusion: diskrete Eigenform (schärfster Test)

Geschlossener Kasten L = 0,2 m, 32 × 4 Zellen, u = 0, D = 2,42·10⁻⁵ m²/s, w₀ = cos(πx/L) an den Zellmitten, Δt = 0,2·h²/D, 100 Heun-Schritte. Die Kosinusform ist Eigenvektor des Fünf-Punkte-Operators mit flussfreien Rändern: λ_h = (4D/h²)·sin²(πh/(2L)), Faktor je Schritt g = 1 − z + z²/2, z = λ_h·Δt.
Sollwert Amplitude nach 100 Schritten: g¹⁰⁰ = 0,824802913556624 (Prototyp 0,824802913556623). Toleranz 10⁻¹² (reine Rundung). Zum Vergleich kontinuierlich exp(−Dπ²t/L²) = 0,824675 (Schemafehler 1,5·10⁻⁴). Laufzeit < 0,1 s.

### 7.2 Diffusion: Sprung und zweites Moment

- Sprung: Kasten L = 0,2 m, links 1, rechts 0, t = 20 s. Exakt (Kosinusreihe, hier gleich der erf-Lösung, weil √(4Dt) = 4,4 cm ≪ L/2): c(x) = ½ − ½·erf((x − L/2)/(2√(Dt))) → c(0,05) = 0,945979, c(0,08) = 0,739831, c(0,09) = 0,626051, c(0,10) = 0,5, c(0,11) = 0,373949, c(0,12) = 0,260169, c(0,15) = 0,054021. Vergleich mit dem Zellmittel der Reihe: Prototyp max. Fehler 1,7·10⁻³ (32 Zellen), 4,3·10⁻⁴ (64), 1,1·10⁻⁴ (128) → Ordnung 2. Toleranz 10⁻³ bei 64 Zellen (Faktor 2,3 Reserve), Ordnung > 1,8. Masse 10⁻¹³.
- Zweites Moment: 128², Kasten 0,4 m, Gauß σ₀ = 2 cm in der Mitte, 400 Schritte (t = 32,28 s). Für den Fünf-Punkte-Operator gilt exakt d/dt Σ r²c = 4D·Σ c, solange am Rand nichts ankommt. Sollwert Zuwachs von ⟨r²⟩ gleich 4Dt; Prototyp Verhältnis 0,999968 (der Rest ist der Randwert 1,6·10⁻⁵). Toleranz 10⁻⁴. Spitzenwert-Soll σ₀²/(σ₀² + 2Dt) = 0,20382 (Prototyp 0,20377), Toleranz 10⁻³.

### 7.3 Advektion: Schranken, Erhaltung, Ordnung

Kanal mit Gleitwänden, Einlass U, Auslass (Strömung exakt gleichförmig), D = 0, CFL ½:

- Gauß σ = 8h über den Weg 10σ: L1-Fehler 3,6 %, Spitze 0,952; σ = 16h: 1,06 %, Spitze 0,982 (Prototyp, 1D, Ordnung 1,75). Toleranzen: L1 < 5 % bzw. < 1,5 %; Schwerpunkt auf 0,05h (gemessen 0,02h bzw. 0,008h).
- Kasten (Breite 16h): kein Über- oder Unterschwingen (max ≤ 1, min ≥ −10⁻¹²).
- Zustrom: Kanal mit w = 0, Einlass w_in = 1: M(t) = U·H·w_in·t, bis die Front den Auslass erreicht. Toleranz 10⁻¹² (f64, die Flüsse heben sich paarweise auf).
- Laufzeit je < 1 s.

### 7.4 Erhaltung und Gleichförmigkeit in echter Strömung

- Geschlossener Kasten mit Konvektion (z. B. de-Vahl-Davis-Fall aus Task_14) und Feuchtesprung: M_w konstant auf 10⁻¹² (f64), Extrema des Anfangsfelds werden nicht überschritten (10⁻¹²).
- Gleichförmige Feuchte in derselben Strömung bleibt gleichförmig: max|w| = 0 exakt (Differenzform), auch auf der GPU.
- Schräge Wand (angeschnittene Zellen): Schranken und Erhaltung bezüglich ε_eff auf 10⁻¹²; prüft die Regel aus 5.2.

### 7.5 Feuchteformeln

Empfohlener Magnus-Satz, p = 101 325 Pa, ε = 0,62198. Unabhängiges Orakel für p_s: Wagner & Pruß (IAPWS-95): 0 °C 611,213 Pa; 2 °C 705,969; 10 °C 1228,11; 20 °C 2339,19; 21 °C 2488,10; 22 °C 2645,22 (Gegenprobe Tabelle in Wikipedia: 20 °C 2339,32 Pa; 10 °C 1228,20). Toleranz 0,3 % für −20…+50 °C.

| Zustand | p_s in Pa | p_v in Pa | x in g/kg | q in g/kg | Taupunkt in °C | ρ in kg/m³ |
|---|---|---|---|---|---|---|
| 21 °C / 50 % | 2481,89 | 1240,94 | 7,712 | 7,653 | 10,18 (IAPWS-Umkehrung 10,19; Sonntag 10,18) | 1,1944 |
| 22 °C / 50 % | 2638,55 | 1319,28 | 8,205 | 8,138 | 11,10 | – |
| 20 °C / 50 % | – | – | 7,245 | – | 9,26 | – |
| 21 °C / 60 % | – | – | 9,277 | – | 12,94 | – |
| 21 °C / 40 % | – | – | 6,154 | – | 6,88 | – |
| 2 °C / 80 % | 705,46 | 564,37 | 3,484 | 3,472 | −1,09 (IAPWS −1,08) | 1,2802 |
| 2 °C / 100 % | 705,46 | 705,46 | 4,361 | – | 2,00 | – |
| 0 °C / 80 % | – | – | 3,015 | – | −3,04 | – |
| −5 °C / 80 % | – | – | 2,079 | – | −7,92 | – |

Toleranzen: x, q, p_v auf 10⁻³ relativ gegen die Tabelle (gleiche Formel, prüft Umrechnung und Einheiten), Taupunkt ±0,05 K; gegen IAPWS ±0,1 K. Rundreise φ → q → φ auf 10⁻¹².

Mischgerade (prüft die abgeleiteten Ansichten): Anteil f Außenluft (2 °C/80 %) in Raumluft (21 °C/50 %), T und q linear:

| f | T in °C | q in g/kg | φ in % | Taupunkt in °C | φ nach Erwärmen auf 21 °C in % |
|---|---|---|---|---|---|
| 0,25 | 16,25 | 6,608 | 58,2 | 8,01 | 43,2 |
| 0,5 | 11,5 | 5,562 | 66,7 | 5,51 | 36,4 |
| 0,8 | 5,8 | 4,308 | 76,0 | 1,89 | 28,2 |
| 1 | 2 | 3,472 | 80,0 | −1,09 | 22,7 |

### 7.6 Lock-Exchange (Schwerestrom) – der Benchmark für getrennte Luftmassen

Quelle: Härtel, Meiburg & Necker (2000), 2D-DNS, Gr = (u_b·h/ν)², u_b = √(g′h), h = halbe Kanalhöhe, Sc = 1, Gebiet 30h × 2h, Fluid in Ruhe, Trennfläche in der Mitte. Frontgeschwindigkeit Fr = u_f/u_b:

| Gr | Haftwände | Gleitwände | Gitter der DNS |
|---|---|---|---|
| 1,25·10⁶ | 0,574 | ≈ 20 % schneller | 768 × 91 |
| 2·10⁷ | – | 0,689 | – |
| 4·10⁸ | 0,637 | 0,691 | – |
| 2·10⁹ | 0,651 | 0,691 | 8192 × 1200 |

Einordnung: reibungsfrei nach Benjamin (1968) Fr = 1/√2 = 0,707 (in voller Höhe H = 2h: 0,5); Birman et al. (2005) finden mit Gleitwänden bei Re_H = 4000 die leichte Front „knapp unter 0,5“ und ab dort kaum noch Re-Abhängigkeit; 3D-DNS bei Gr = 1,5·10⁶ stimmt nach Härtel eng mit 2D überein; Rotunno et al. (2011): 2D und 3D liefern ähnliche Frontgeschwindigkeiten; Experimente streuen 5–10 %.

Aufbau als Szene: Gebiet 2,25 m × 0,15 m (h = 0,075 m), alle Strömungsränder `wall`, thermisch adiabat, Hintergrund T_b = 2 °C, Fluid-Form (gleicher Schlüssel) über die linke Hälfte mit 21 °C. Fluid „Luft, Pr = 1“: ρ = 1,2, μ = 1,8·10⁻⁵, c_p = 1005, k = μ·c_p = 0,01809, β = Gr·ν²/(g·h³·ΔT) = 3,578·10⁻³ 1/K (→ g′ = 0,667 m/s², u_b = 0,2236 m/s, Zeiteinheit h/u_b = 0,335 s). Laufzeit 16 Zeiteinheiten (5,4 s simuliert), CFL 0,3. Front = äußerste Spalte mit T > T_b + ΔT/2; Fr = Steigung von x_f/h über t·u_b/h im Fenster 5…15.

| Löser | Gitter | Fr (Fenster 5…15) | Abweichung | Schritte, Laufzeit |
|---|---|---|---|---|
| **Heat2D f64** (`stepCoupled`) | 240 × 16 | 0,596 (8…14: 0,582) | +3,8 % | 390, 2,9 s |
| **Heat2D f64** | 480 × 32 | 0,565 (8…14: 0,565) | −1,6 % | 908, 26 s |
| Prototyp, Haftwände | 480 × 32 | 0,567 | −1,2 % | 9 s |
| Prototyp, Haftwände | 960 × 64 | 0,570 | −0,6 % | 67 s |
| Prototyp, Gleitwände | 960 × 64 | 0,677 | −1,7 % gegen 0,689 | – |
| Prototyp, Haftwände, Sc = 0,71 | 960 × 64 | 0,566 | −1,4 % | 105 s |
| Prototyp, Gr = 4·10⁸, Haftwände | 960 × 64 | 0,655 | +2,8 % gegen 0,637 | 106 s |
| Prototyp, Gr = 4·10⁸, Gleitwände | 960 × 64 | 0,683 | −1,2 % gegen 0,691 | 118 s |

Toleranzen (Vorschlag): f64 240 × 16 ±6 % (schneller Test), f64 480 × 32 ±4 % (als langsamer Test), GPU 960 × 64 ±3 %. Begründung: Gitterstreuung 0,5 % zwischen 16 und 32 Zellen je h im Prototyp, Fensterwahl ±1,3 %, Pr-Einfluss −1 %, scharfer statt erf-förmiger Anfangssprung vernachlässigbar ab t > 5. Zusätzlich im selben Lauf: T in [T_kalt, T_warm] auf 10⁻⁹ K, Energie auf 10⁻¹⁰ relativ (gemessen 10⁻¹² K, 10⁻¹³).

Was in 2D bei erreichbaren Gittern geht: Gr = 1,25·10⁶ ist laminar und mit 16–32 Zellen je h aufgelöst (scharfes Orakel). Gr = 4·10⁸ ist mit 32 Zellen je h weit unteraufgelöst (die DNS brauchte ein Vielfaches), die Frontgeschwindigkeit stimmt trotzdem auf 3 %, weil sie hydraulisch bestimmt ist und MUSCL die Kleinskalen dämpft. Ein Fenster mit 1,2 m Höhe hat Gr_h ≈ 6·10⁸ (h = 0,6 m): Frontgeschwindigkeiten und Austauschstrom sind also glaubwürdig, Mischung und Wirbelbild nicht (8). Feste Sollwerte für Mischungsmaße aus der Literatur gibt es für diesen Zweck nicht.

Mit Feuchte: derselbe Lauf mit q statt T als Antrieb (7.7) und als gemischter Fall.

**Erreicht (Task_59, 2026-12-16, unveränderter Löser, Szenenpfad):** f64 240 × 16 Fr = 0,5927 (+3,3 %, 392 Schritte, ≈ 2,6 s), f64 480 × 32 Fr = 0,5661 (−1,4 %, 909 Schritte, ≈ 22 s), GPU 240 × 16 Fr = 0,5937 (GPU ↔ f64 0,2 %), GPU 960 × 64 Fr = 0,5630 (−1,9 %, ≈ 8 s). T-Schranken und Energie wie oben eingehalten. Mittellinie im f64-Lauf 240 × 16: q* = Q⁺/√(g′H³) = 0,239 für t* ∈ [2, 4] (H = Kanalhöhe 2h, Band 7.8), |Q_netto|/Q⁺ ≤ 4·10⁻¹⁶.

### 7.7 Auftrieb durch Feuchte: Gleichwertigkeit

Lock-Exchange wie 7.6, drei Läufe mit D = α: (1) nur ΔT, (2) nur Δq mit β_q·Δq = β·ΔT, (3) je zur Hälfte. Der Auftrieb b gehorcht in allen drei derselben diskreten Gleichung (Begrenzer ist skalierungs- und verschiebungsinvariant) → Geschwindigkeitsfelder gleich. Prototyp: max. Unterschied 2,7·10⁻¹⁵ (bei max|u| = 0,92). Toleranz 10⁻¹⁰. Gegenprobe: warm-trocken gegen kalt-feucht mit β·ΔT = −β_q·Δq bleibt in Ruhe (Prototyp max|u| = 3·10⁻¹⁵; Toleranz 10⁻¹²). Laufzeit wie 7.6 (kleines Gitter genügt).

Analytischer Zusatz ohne Lauf: `addBuoyancyForces` mit ΔT = 0, Δq = 4,181 g/kg → b = 9,80665·0,608·4,181·10⁻³ = 0,02493 m/s².

### 7.8 Öffnungsformel – nur Plausibilitätsband

- Theorie: Die Öffnung wirkt als hydraulische Kontrolle, jede Schicht füllt die halbe Höhe, U = 0,5·√(g′H) → q = 0,25·√(g′H³) je Meter Tiefe (Linden & Simpson 1985; Davies & Linden); Experiment 0,47 statt 0,5 → 0,235. Bernoulli-Form (Brown & Solvason 1962, **Original nicht gelesen**, zitiert bei Davies & Linden): neutrale Ebene in H/2, u(z) = √(2g′z), q = C_d·∫₀^{H/2}√(2g′z) dz = (C_d/3)·√(g′H³); mit C_d ≈ 0,6 → 0,2. Shin, Dalziel & Linden (2004) nur in der Zusammenfassung gelesen (energieerhaltende Theorie, Dissipation senkt die Geschwindigkeit um wenige Prozent). Linden (1999, Annu. Rev.) **nicht zugänglich**.
- Prototyp, Lock-Exchange Gr = 1,25·10⁶, Volumenstrom durch die Mitte: q/√(g′H³) = 0,23–0,24 (Haftwände, t = 2…4), 0,245 (Gleitwände); danach fällt er durch Reibung auf 0,15–0,20 (Re ≈ 700). Tür 2 m im Fenster-Prototyp (9), bezogen auf das anfängliche g′₀: 0,20 nach 2 s, 0,30 nach 5 s, 0,24 nach 10 s. Fenster 1,2 m mit Brüstung (Gitter 5 cm / 2,5 cm): 0,24 / 0,25 nach 2 s, 0,31 / 0,32 nach 5 s, 0,15 / 0,16 nach 10 s; bezogen auf das jeweils aktuelle g′ der Raumluft im Mittel über 5…30 s 0,21 / 0,23.
- **Urteil:** kein Orakel mit enger Toleranz (C_d ist empirisch, die Formel gilt für den quasistationären Austausch zwischen großen Reservoiren, der Raum ist klein und schichtet sich). Als Plausibilitätsband im Galerie-Test geeignet: Anfangsaustausch 0,15 ≤ q/√(g′₀H³) ≤ 0,33.

### 7.9 GPU gegen f64

Lock-Exchange 240 × 16 mit T und q (verschiedene Anfangsfelder, D ≠ α), gleiche Δt, 40 Teilschritte: w, T und u innerhalb 10⁻⁴ der Spannen (Konvention aus Task_14, Orakel 9). Bilanz M_w auf der GPU über 10⁴ Schritte < 10⁻⁴ relativ; gleichförmiges q bleibt bitgleich.

**Erreicht (Task_60):** GPU ↔ f64 nach 40 Teilschritten T 1,1·10⁻⁷, u 2,0·10⁻⁷, w₁ 2,0·10⁻⁷, w₂ 3,7·10⁻⁷ der Spannen; Menge über 10⁴ Teilschritte −1,7·10⁻⁷ relativ. Voraussetzung: Druck wie Modus „Genau“ – mit tol 10⁻⁷ und 30 Mehrgitter-Iterationen (Einstellung aus Task_14) wird die f32-Projektion am scharfen Lock-Exchange-Sprung instabil (Divergenzrest größer als U·h, T weicht schon ohne Skalar um 1,7 K ab). Die ε_eff-Regel aus 5.2 hält an der schrägen Wand Menge (10⁻¹²) und Schranken. **GPU-Mehraufwand** (Lock-Exchange, CFL 0,3, Modus „Genau“, je Teilschritt): 480 × 32 ohne 2,06/1,97 ms, mit 1,99/1,95 ms; 960 × 64 ohne 2,21/2,16 ms, mit 2,17/2,16 ms – unter der Messstreuung, der Teilschritt wird von der Druckprojektion bestimmt.

## 8. Grenzen und Nicht-Ziele

- Kein Phasenwechsel: keine Kondensation, kein Verdunsten, keine latente Wärme, kein Nebel, kein Reif. Übersättigung und Tauwasser-Risiko werden nur markiert (4).
- Keine Sorption und kein Feuchtetransport in Baustoffen, keine Feuchtequellen (Stufe 1).
- Kein Turbulenzmodell, 2D: Ein Raum liegt bei Gr ≈ 10⁹…10¹⁰. Belastbar sind Frontgeschwindigkeit und Austauschstrom in der ersten Phase (7.6, 7.8) und alle Bilanzen; nicht belastbar sind Mischung, Schichtdicke, Wirbelbild und damit die späte Phase (letzte 20 %).
- 2D heißt: Fenster über die ganze Raumtiefe. Zeiten skalieren mit Raumtiefe/Fensterbreite (1 m breites Fenster in 4 m tiefem Raum: etwa Faktor 4). Ein Kippfenster ist ein 3D-Problem und nicht darstellbar. Querlüften durch zwei Öffnungen geht nur in der Schnittebene.
- Kein Wind, kein Winddruck (ein `inlet` mit Geschwindigkeit ist nur ein grober Ersatz).
- Boussinesq: ΔT bis etwa 30 K; Dichte konstant (Volumen- statt Massenbilanz, Fehler ≈ β·ΔT/2 ≈ 3 %).
- Gesamtdruck konstant (Szenenwert), keine Höhenabhängigkeit im Gebiet.
- Stoffwerte der Luft unabhängig von der Feuchte; keine Wirkung der Feuchte auf die Strahlung.
- CPU-Modus: wie die Konvektion nur auf der GPU bzw. kopflos über den f64-Löser.

`Roadmap/README.md` nennt „Feuchte- und Skalartransport“ unter den Nicht-Zielen; der Eintrag muss mit dem Task fallen. „Phasenwechsel“, „Turbulenzmodelle“ und „Bauphysik-Auswertungen“ bleiben.

## 9. Galerie-Beispiel „Stoßlüften im Winter“

Vorschlag für den Aufbau (alle Kanten auf Gitterlinien bei 384 × 192 und 512 × 256):

- Gebiet 6,4 m × 3,2 m. Außenzone x = 0…2,1 m über die ganze Höhe; Außenwand x = 2,1…2,4 m (0,3 m); Raum x = 2,4…6,4 m, y = 0,2…2,7 m (4 m × 2,5 m); Boden 0,2 m und Decke 0,5 m als Körper über Wand und Raum.
- Fensteröffnung in der Außenwand, y = 1,1…2,3 m (Brüstung 0,9 m, Höhe 1,2 m).
- Umgebung 2 °C / 80 %; Luftmasse „Raumluft“ 21 °C / 50 %, markiert; Bauteile Anfangstemperatur 21 °C.
- Strömungsränder: West und Nord `outlet` (nur die Außenzone ist dort offen), Süd und Ost `wall`. Thermisch adiabat.
- Sensoren: Flächenmittel Markierung und Feuchte im Raum, Volumenstrom-Linie in der Öffnung, Hygrometer und Thermometer in Raummitte und in Bodennähe.
- Gitter 384 × 192 (h = 16,7 mm) als Standard, 512 × 256 (h = 12,5 mm) für „Genau“.

Laufzeit (Schätzung aus den Durchsätzen in `docs/architecture.md` und max. Geschwindigkeit 1,6 m/s im Prototyp): Δt ≈ 3–5 ms, 300–380 Teilschritte/s → etwa 1–2 s simulierte Zeit je Sekunde; 5 Minuten Lüften in 3–5 Minuten.

Erwartete Ergebnisse. Die Zahlen stammen aus dem Prototyp (Raum und Öffnung wie oben, Außenzone 3 m mit Deckel und Dämpfungszone, adiabate Wände, Gitter 5 cm und 2,5 cm) und sind **Richtwerte**, keine Sollwerte:

| Größe | Erwartung |
|---|---|
| Kaltluft fällt von der Brüstung und läuft am Boden entlang | max. Geschwindigkeit ≈ 1,6 m/s (Freifall über 1,5…2,1 m: √(2g′z) = 1,4…1,7 m/s); Gegenwand nach 10–15 s erreicht |
| Austauschstrom am Anfang | 0,25–0,35 m²/s in den ersten 5 s (0,24–0,32·√(g′₀H³) mit g′₀ = 0,66 m/s², √(g′₀H³) = 1,07 m²/s), danach 0,05–0,15 m²/s |
| Anteil Außenluft im Raum, frühe Phase (beide Gitter gleich auf 3 %) | 2 % nach 2 s, 10 % nach 5 s, 21 % nach 10 s, 38–39 % nach 20 s |
| Anteil Außenluft im Raum, späte Phase (Gitter 5 cm / 2,5 cm) | 50 % nach 51 / 45 s, 63 % nach 104 / 78 s, 80 % nach 242 / 156 s, nach 5 min 84 / 88 %; 90 % nach 491 s (nur 5 cm gerechnet) |
| Schichtung | nach 5 min unten 3,5–3,7 °C, unter der Decke 9,6 °C (5 cm) bzw. 5,4 °C (2,5 cm); die 0,4 m über der Fensteroberkante (16 % des Volumens) tauschen am langsamsten, wie schnell, hängt vom Gitter ab |
| Feuchte | rel. Feuchte der Mischluft bleibt unter 80 % (kein Nebel); nach 80 % Austausch und Wiedererwärmung auf 21 °C: 28 % (vollständiger Austausch: 22,7 %) |
| Vergleich Tür (Öffnung 0…2 m) | 50 % nach 12 s, 90 % nach 23 s |

Einordnung: Das gut gemischte Ein-Zonen-Modell mit q = k·√(g′H³), k = 0,2…0,25, ergibt Δ/Δ₀ = (1 + t/(2τ))⁻² mit τ = V/q₀ = 37–47 s, also 50 % nach 31–39 s und 90 % nach 160–200 s. Der Prototyp ist am Ende langsamer (80 % erst nach 156–242 s), weil sich der Raum schichtet. Übertragen auf ein 1 m breites Fenster in einem 4 m tiefen Raum (Faktor 4): 50 % nach etwa 3 min, 80 % nach 10–16 min – in der Größenordnung der üblichen Empfehlung „5–10 Minuten Stoßlüften“. Lehrpunkte des Beispiels: kalte Luft ist trocken (80 % bei 2 °C werden 23 % bei 21 °C); die Wände bleiben warm; der Austausch ist am Anfang am stärksten.

Die beiden Gitter bestätigen die Einordnung aus 8: Bis etwa 40 % Austausch (erste 20 s) stimmen sie auf 3 % überein, danach laufen die Zeiten um 15–35 % auseinander (feineres Gitter mischt schneller durch). Ein Test des Beispiels darf deshalb nur die frühe Phase und die Bilanzen eng prüfen.

Im Task zu prüfen: Empfindlichkeit auf die Breite der Außenzone (Kriterium: Anfangsaustausch ändert sich um weniger als 5 % bei doppelter Breite) und auf das Gitter (384 × 192 gegen 512 × 256, Kriterium: Außenluftanteil nach 20 s auf 5 %).

**Erreicht (Task_62, 2026-12-16, GPU, Modus „Genau“, Szene `stosslueften-winter.json`, Außenzone 2,1 m mit `outlet` West/Nord):** Außenluftanteil im Raum 22,5 % nach 10 s, 45,2 % nach 20 s (384 × 192) bzw. 47,3 % (512 × 256, Gitterkriterium 5 % erfüllt); Austauschstrom q⁺/√(g′₀H³) im Mittel über 1…5 s 0,253, größter Wert in den ersten 5 s 0,284 (√(g′₀H³) = 1,07 m²/s mit virtueller Temperatur); doppelte Außenzone (4,2 m) ändert das Mittel um −1,1 % (Kriterium < 5 %). Rel. Feuchte der Mischluft höchstens 64 % (kein Nebel), Feuchtefeld in den Schranken. Der Anteil nach 20 s liegt über dem Prototyp (38–39 %, Außenzone 3 m mit Deckel und Dämpfungszone, Gitter 5/2,5 cm); Testband nach dem ersten Lauf 35–52 %, nach 10 s 15–27 %. **Fehler gefunden und behoben:** der GPU-Skalar las im MUSCL-Begrenzer für Zellen ohne Fluid den Platzhalter −1e30 statt 0 (f64) – an der Ecke des Fenstersturzes fiel die Markierung auf −1,5; seither Wert 0 wie in der Referenz, Schranken auf 10⁻⁴ (f32) eingehalten (`tests/browser/sim/gpu/stosslueften.test.ts`).

**Erreicht (Task_63, 2026-12-16, c1):** Einströmzustand je Seite (`temperature`, `humidity` an `inlet`/`outlet`), Einströmwert als Zahl oder je Seite in f64 und GPU (Temperatur, Skalare, Sensor-Enthalpie); der Auftriebsbezug bleibt T_b. f64-Kanal mit Einlass 20 °C bei T_b = 0 °C: Randposten 10⁻¹², stationäre Austrittstemperatur T_ein + P/(ρc_p ΣF) auf 10⁻⁹, Skalar-Zustrom 10⁻¹²; GPU ↔ f64 auf 10⁻⁴ der Spannen. Ohne Werte je Seite bitgleich. Nebenbefund: der Szenen-Tab verwarf beim Ändern eines Strömungsrands `flow.humidity`/`fluid`/`tracer` (behoben).

## 10. Umsetzungsvorschlag

Empfehlung: **vier Tasks**, in dieser Reihenfolge; jeder ist für sich lieferbar.

1. **Luftmassen und Schwerestrom-Benchmark** (klein bis mittel, kein neuer Löser): Werkzeug „Luftmasse“, Hinweis bei ruhender Fluid-Form, Lock-Exchange als Test (7.6) für f64 und GPU, Volumenstrom-Liniensensor, Prüfung „Fenster öffnet bei laufender Rechnung“. Liefert den Kern des Nutzerwunsches für trockene Luft.
2. **Skalartransport mit Markierung** (groß): f64-Modul, GPU-Pass, Rasterfeld, Ansicht „Markierung“, Flächenmittel der Markierung, Orakel 7.1–7.4, 7.9.
3. **Luftfeuchte** (mittel bis groß): Feuchteformeln, Eingabe φ (Umgebung, Luftmasse, Einlass c1), Auftriebsterm, Ansichten φ/x/Taupunkt, Hygrometer, Wasserbilanz, Übersättigungs- und Tauwasser-Markierung, Orakel 7.5, 7.7; `Roadmap/README.md` Nicht-Ziele anpassen.
4. **Galerie-Beispiel „Stoßlüften im Winter“** mit Lektion, Nutzerhandbuch, Plausibilitätsband 7.8 (klein bis mittel).

Später, nur bei Bedarf: Reservoir am Auslass mit hydrostatischem Randdruck (c2); Feuchtequellen; eigenes Objekt „Anfangsbereich“ (b).

Betroffene Dateien (Tests jeweils zuerst):

- Task 1: `tests/unit/sim/ref/lock-exchange.test.ts` (neu), `tests/browser/sim/gpu/` (GPU-Lauf), `src/ui/editor/controller.ts` + `src/ui/components/ToolBar.svelte` + `Inspector.svelte` (Werkzeug, Hinweis), `src/core/scene/create.ts`, `src/core/scene/types.ts` + `validate.ts` + `sensors.ts`, `src/sim/sensors/program.ts` + `src/sim/gpu/sensors.wgsl` (Volumenstrom), `src/api/catalog.ts`, `src/ui/i18n/*.ts`, `docs/scene-format.md`, `docs/user-guide.md`, `docs/testing.md`.
- Task 2: `src/sim/ref/scalar.ts` (neu) + `src/sim/ref/convection.ts` (`stepCoupled`, `coupledTimeStep`), `src/sim/raster/fields.ts` + `shapes.ts` + `raster-cpu.ts` + `raster-gpu.ts`/`raster.wgsl` (Anfangsfeld, ε_eff), `src/sim/raster/region.ts` (`rasterKey`), `src/sim/gpu/convection.ts` + `convection.wgsl` (Pass `scalar`), `src/ui/sim-runtime.ts` (Anfangsfeld, Reset, Verlauf), `src/render/view-settings.ts` + Renderer/Legende, `src/sim/sensors/*`, `src/core/scene/types.ts` + `validate.ts`, `docs/architecture.md`.
- Task 3: `src/core/units/` oder `src/sim/humidity.ts` (neu, Feuchteformeln), `src/sim/ref/convection.ts` (`addBuoyancyForces`) + `convection.wgsl` (`force_buoy`), `src/core/scene/types.ts` + `validate.ts`, Inspector (Umgebungsfeuchte, Luftmasse, Einlass), Ansichten/Legende, Hygrometer, `src/sim/balance.ts` (Wasserbilanz), Bericht (`src/report/`), `docs/scene-format.md`, `docs/user-guide.md`, `Roadmap/README.md`.
- Task 4: `src/core/scene/examples/stosslueften-winter.json` (neu), `src/gallery/examples.ts`, E2E/Galerie-Tests, `docs/user-guide.md`.

## 11. Nachweise

- **Prototyp** (nicht im Repository): eigener numpy-Löser in f64, MAC-Gitter, Impuls in Flussform mit MUSCL/van Leer, Heun mit Projektion in jeder Stufe (Poisson über DCT, mit Hindernissen über dünnbesetzte LU), Skalar in Flussform mit demselben Begrenzer und Heun. Unabhängig vom Heat2D-Code geschrieben.
- **Heat2D-Läufe** in 1.1 und 7.6: der unveränderte Quelltext, aufgerufen aus einer Testdatei außerhalb des Repositorys (eigene Vitest-Konfiguration).
- **Fenster-Prototyp**: Kasten 7,3 m × 2,5 m, Haftwände, Außenzone x < 3 m (für x < 1,5 m Relaxation auf den Außenzustand, τ = 1 s), Wand 0,3 m, Öffnung y = 0,9…2,1 m, ν = 1,51·10⁻⁵, α = 2,12·10⁻⁵, D = 2,42·10⁻⁵ m²/s, β = 1/293,15 K, β_q = 0,608, CFL 0,3.
- Feuchtewerte: Formeln aus 3.1/3.2, Wagner-Pruß-Koeffizienten aus dem Gedächtnis, Ergebnis gegen die Tabelle in Wikipedia auf 0,006 % bestätigt (20 °C).

## Quellen

Gelesen und Zahlen bestätigt:

- Härtel, C., Meiburg, E., Necker, F. (2000): Analysis and direct numerical simulation of the flow at a gravity-current head. Part 1. J. Fluid Mech. 418, 189–212. https://sites.me.ucsb.edu/~meiburg/pubs/Haertel_et_al_2000.pdf
- Birman, V. K., Martin, J. E., Meiburg, E. (2005): The non-Boussinesq lock-exchange problem. Part 2. High-resolution simulations. J. Fluid Mech. 537, 125–144. https://sites.me.ucsb.edu/~meiburg/pubs/Birman_et_al_2005.pdf
- Rotunno, R., Klemp, J. B., Bryan, G. H., Muraki, D. J. (2011): Models of non-Boussinesq lock-exchange flow. J. Fluid Mech. 675, 1–26. https://www2.mmm.ucar.edu/people/rotunno/Papers/Rotunno+2011_JFM.pdf
- Linden, P. F., Simpson, J. E. (1985): Buoyancy driven flow through an open door. Air Infiltration Review 6(4). https://www.aivc.org/sites/default/files/airbase_1979.pdf
- Davies, G. M. J., Linden, P. F.: Doorway-Austausch mit Gegenwind (zitiert Benjamin, Lane-Serff et al., Brown & Solvason). https://aivc.org/sites/default/files/airbase_6342.pdf
- Lawrence, M. G. (2005): The relationship between relative humidity and the dewpoint temperature in moist air. Bull. Amer. Meteor. Soc. 86, 225–233. https://inspectapedia.com/Environment/Dew-Point-Calculation-Lawrence.pdf
- Wikipedia: „Vapour pressure of water“ https://en.wikipedia.org/wiki/Vapour_pressure_of_water, „Dew point“ https://en.wikipedia.org/wiki/Dew_point, „Mass diffusivity“ https://en.wikipedia.org/wiki/Mass_diffusivity
- Engineering ToolBox: Air – diffusion coefficients of gases. https://www.engineeringtoolbox.com/air-diffusion-coefficient-gas-mixture-temperature-d_2010.html

Nur Zusammenfassung gelesen oder über Zweitquelle zitiert:

- Shin, J. O., Dalziel, S. B., Linden, P. F. (2004): Gravity currents produced by lock exchange. J. Fluid Mech. 521, 1–34. https://www.cambridge.org/core/journals/journal-of-fluid-mechanics/article/gravity-currents-produced-by-lock-exchange/3B431E47B2F0508F7798BE183D3AABD0
- Benjamin, T. B. (1968): Gravity currents and related phenomena. J. Fluid Mech. 31, 209–248 (über Härtel und Birman).
- Alduchov, O. A., Eskridge, R. E. (1996): Improved Magnus form approximation of saturation vapor pressure. J. Appl. Meteor. 35, 601–609. https://www.osti.gov/biblio/548871 (Scan ohne Textebene; Koeffizienten über Lawrence und Wikipedia).
- Brown, W. G., Solvason, K. R. (1962): Natural convection through rectangular openings in partitions. Int. J. Heat Mass Transfer 5, 859–868 (über Davies & Linden).

Nicht verifiziert (nicht zugänglich oder nicht eingesehen):

- Linden, P. F. (1999): The fluid mechanics of natural ventilation. Annu. Rev. Fluid Mech. 31, 201–238.
- Massman, W. J. (1998): A review of the molecular diffusivities of H₂O, CO₂, … in air, O₂ and N₂ near STP. Atmos. Environ. 32, 1111–1127. DOI 10.1016/S1352-2310(97)00391-9 (Form bestätigt, H₂O-Konstante nicht).
- Marrero, T. R., Mason, E. A. (1972): Gaseous diffusion coefficients. J. Phys. Chem. Ref. Data 1, 3–118; VDI-Wärmeatlas.
- Tsilingiris, P. T. (2008): Thermophysical and transport properties of humid air at temperature range between 0 and 100 °C. Energy Convers. Manage. 49, 1098–1110.
- ISO 13788 (Magnus-Koeffizienten der Norm); Wagner, W., Pruß, A. (2002), IAPWS-95 (Koeffizienten aus dem Gedächtnis, Ergebnis geprüft).
