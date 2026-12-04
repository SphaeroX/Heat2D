# Task_28 – Funktionsabgleich mit Energy2D: Lückenliste und Vorschlag für Folge-Tasks

Stand: 2026-12-03. Aufarbeitung zu [`Roadmap/Tasks/Task_28.md`](../../Roadmap/Tasks/Task_28.md). **Freigabe durch den Nutzer steht aus** – erst danach werden Folge-Tasks angelegt.

> **Stand 2026-12-03:** Freigegeben per Delegation (Nutzer: Empfehlungen übernehmen). Folge-Tasks angelegt als Task_32 (A) bis Task_42 (K); Entscheidungen F1–F10 in `Roadmap/Archiv/Task_28.md`.

## 1. Ergebnis in Kürze

- Verglichen wurde das **klassische Energy2D** (Java-Programm von energy.concord.org) mit Heat2D 1.0 (Stand `main`, 2026-12-03).
- **33 Lücken** (L01–L33): 25 fehlen ganz, 8 sind teilweise vorhanden. Dazu 4 Funktionen, die schon in Task_23/25/27/30 geplant sind, 7 bewusste Abweichungen und 4 von Energy2D nur angekündigte Funktionen (Nutzerentscheidung).
- Die größten Lücken: **einstellbare Schwerkraft** (L01/L02, vom Nutzer bestätigt), **massebehaftete Partikel** mit Stößen, Quellen und Thermophorese (L03–L08), **spiegelnde Optik und Heliostaten** (L11/L12), **Berühren zum Heizen** (L15), **Beschriftungen und Bilder im Feld** (L28–L30), **Wärmeverlust in die Tiefe** (L10) und mehrere **Ansichten** (Energiefeld, Wärmestromlinien, Lineale/Raster, Sonnenstrahlen; L19–L27).
- Vorschlag: **11 Folge-Tasks** (Abschnitt 6), davon 6 mit „Research vorab“.
- Kernfunktionen von Energy2D (Leitung, Konvektion, Flächenstrahlung, Sonne mit Schatten, Thermostat, Ventilator, drei Sensorarten mit Graph, Isothermen, Stromlinien, Wärmestrompfeile, Skripte mit periodischen Aufgaben, Undo/Redo, Beispielsammlung) sind in Heat2D vorhanden, meist genauer und mit mehr Einstellungen (Abschnitt 4).

## 2. Vorgehen, Quellen und Lizenzgrenze

- **Lizenzgrenze eingehalten:** In diesem Task wurde kein Energy2D-Quelltext und keine `.e2d`-Datei gelesen oder übernommen. Funktionen sind aus öffentlichen Seiten, Blogbeiträgen des Autors und Modellnamen abgeleitet.
- **Belegstufen in den Tabellen:**
  - **[W]** öffentliche Webseite, Handbuch oder Blog (Link in der Zeile).
  - **[BA]** nur über die vorhandene Bestandsaufnahme im Repo belegt ([`energy2d_bestandsaufnahme.md`](../../research_notes/Energy2D%20Nachfolger%20Recherche%20und%20Plan/energy2d_bestandsaufnahme.md), Abschnitt 1 und 2). Diese Einträge stammen dort aus einer früheren Sichtung des Quelltexts. Für sie gilt: Es wird nur die **Existenz der Funktion** übernommen, die Umsetzung entsteht aus eigenen Gleichungen und Quellen. Wer einen solchen Punkt umsetzt, sucht im „Research vorab“ zuerst eine Lehrbuch- oder Veröffentlichungsquelle.
- **Heat2D-Status** wurde im Code geprüft (`src/`), nicht aus der Dokumentation übernommen. Codebeleg je Zeile.
- **Grenzen der Recherche:**
  - Das Handbuch von Energy2D ist unfertig („Under Construction“). Es nennt 13 Module ohne Beschreibung; die Skriptseite listet nur Befehlsnamen.
  - Die Modellseiten enthalten fast nur die Auswahlfelder der Einbettung (Farbskala, Ansichten). Die Funktion eines Modells ist dann aus Titel und Blogbeitrag abgeleitet.
  - Der Artikel Xie 2012 (The Physics Teacher 50(4), 237–240) liegt hinter einer Bezahlschranke; nur Kurzbeschreibungen wurden gelesen.
  - Die Seiten von Energy2D 2.0 (`energy2d.intofuture.org/tutorial`, `/script-doc`) liefern dem Abruf keinen Text (im Browser erzeugt). Energy2D 2.0 ist deshalb **nicht** Teil des Abgleichs (Frage F1).
  - Clipart, Wolken, Bäume und Lineale sind auf den Beispielbildern `showcase3–8.png` sichtbar (Sichtung beim Anlegen des Tasks), aber auf keiner Textseite beschrieben.

### Quellen

| Kürzel | Quelle |
|---|---|
| Start | <https://energy.concord.org/energy2d/index.html> |
| Modelle | <https://energy.concord.org/energy2d/models.html> (95 Modelle + Themenseiten) |
| Arbeiten | <https://energy.concord.org/energy2d/papers.html> (66 Arbeiten, Bilder `showcase3–8.png`) |
| Über | <https://energy.concord.org/energy2d/about.html> |
| Handbuch | <https://energy.concord.org/energy2d/manual/index.html> |
| Skripte | <https://energy.concord.org/energy2d/manual/scripts.html> |
| Verknüpfen | <https://energy.concord.org/energy2d/linktest.html> |
| Algorithmen | Xie, „Numerical algorithms for simulating three modes of heat transfer“: <https://medium.com/@charlesxie/numerical-algorithms-for-simulating-three-modes-of-heat-transfer-e65fca9baf50>, gleicher Text unter <https://intofuture.org/energy2d-equations.html> |
| Partikel | Xie, „Coupled Fluid-Particle Dynamics“: <https://intofuture.org/energy2d-particle-dynamics.html> |
| Blog 2011-11 | „Rainbow, iron, and gray“: <https://molecularworkbench.blogspot.com/2011/11/rainbow-iron-and-gray.html> |
| Blog 2012-07a | „Two Interactive Features Added to Energy2D“ (Wärmetropfer, Feldableser): <https://molecularworkbench.blogspot.com/2012/07/two-interactive-features-added-to.html> |
| Blog 2012-07b | „Thermostats in Energy2D“: <https://molecularworkbench.blogspot.com/2012/07/thermostats-in-energy2d.html> |
| Blog 2014-05 | „Temperature change may not represent heat transfer; heat flux does“ (Energiefeld): <https://molecularworkbench.blogspot.com/2014/05/temperature-change-may-not-represent.html> |
| Blog 2014-06a | „Towards a multiphysics Energy2D“ (Partikel): <https://molecularworkbench.blogspot.com/2014/06/the-first-step-towards-multiphysics.html> |
| Blog 2014-06b | „Simulating thermal radiation with Energy2D“: <https://molecularworkbench.blogspot.com/2014/06/simulating-thermal-radiation-with.html> |
| Blog 2014-07 | „Scanning radiation flux with moving sensors“: <https://molecularworkbench.blogspot.com/2014/07/scanning-radiation-flux-with-moving.html> |
| Blog 2014-08a | „Using fans to create fluid flows“: <https://molecularworkbench.blogspot.com/2014/08/using-fans-to-create-fluid-flows-in.html> |
| Blog 2014-08b | „Using particle feeders in Energy2D for advection simulations“: <https://molecularworkbench.blogspot.com/2014/08/using-particle-feeders-in-energy2d-for.html> |
| Blog 2015-03 | „Modeling solar thermal power using heliostats“: <https://molecularworkbench.blogspot.com/2015/03/modeling-solar-thermal-power-using.html> |
| Xie 2012 | C. Xie, „Interactive Heat Transfer Simulations for Everyone“, The Physics Teacher 50(4), 237–240 (2012), DOI 10.1119/1.3694080 (nur Kurzfassung gelesen) |
| BA | Bestandsaufnahme im Repo (siehe oben) |

Modellseiten werden als `Modell: name.html` zitiert; die Adresse ist `https://energy.concord.org/energy2d/name.html`.

## 3. Lückenliste

Spalten: **Nutzen** (für Schule, Studium, Abschätzung), **Aufwand** S ≈ bis 2 Tage, M ≈ bis 1 Woche, L ≈ mehr, **Risiko** für Physik/Numerik, **Research** = „Research vorab“ nötig.

### 3.1 Physik

| Nr. | Funktion in Energy2D | Beleg | Heat2D-Status (Codebeleg) | Nutzen | Aufwand | Risiko | Research | Abhängigkeiten |
|---|---|---|---|---|---|---|---|---|
| L01 | Schwerkraft einstellbar (Betrag, aus) | [BA] Modellgröße „gravitational acceleration“, Skriptschlüssel | **fehlt.** `GRAVITY = 9.80665` fest in `src/sim/ref/convection.ts:21`, wirkt nur in −y (`addBuoyancy`, Zeile 55–66); gleiche Konstante in `src/sim/regime.ts:53` (Ra) und `src/ui/sim-runtime.ts:663` (`gBeta`). Richtung kennt Energy2D nicht – das ist der Zusatzwunsch des Nutzers. | hoch | M | mittel: Auftrieb auch auf u-Flächen, Ra und Regime mit \|g\|, „oben/unten“ in Kennzahlen und Beschleunigungskriterium | ja (klein) | Szenenformat, API, CPU/GPU-Kernel, Kennzahlen |
| L02 | Radiale („zentrische“) Schwerkraft | [W] Modell: `mantle.html` (Mantelkonvektion); [BA] „gravity type uniform/centric“ | **fehlt** (wie L01) | mittel | M | mittel–hoch: Auftriebsfeld g(r)·β·ΔT muss mit dem Druckgradienten im Ruhezustand verträglich sein, sonst Scheinströmung; Benchmark für Ringspalt nötig | ja | L01 |
| L03 | Massebehaftete Partikel: Schwerkraft, Widerstand zur Strömung, Auftrieb nach Dichte, Stöße untereinander und mit Körpern, Elastizität je Körper | [W] Modelle `particles.html`, `collision.html`, `compare-elasticity.html`; Blog 2014-06a; Partikel | **fehlt.** Es gibt nur masselose Tracer als Darstellung (`src/render/flow-overlay.ts`, `TRACER_COUNT`), keine Partikel im Szenenmodell (`src/core/scene/types.ts`) | hoch | L | hoch: eigene Zeitintegration, Stoßerkennung gegen Abstandsfelder, Stabilität bei steifem Widerstand | ja | Schwerkraft L01; CPU-Modus |
| L04 | Partikelquellen („Feeder“) mit Rate und Partikelart | [W] Blog 2014-08b; Modell `advect.html` | **fehlt** | mittel | S–M | gering | nein | L03 |
| L05 | Rückwirkung der Partikel auf das Fluid (Impuls, Wärme; „Fireballs“ mit Wärmespur) | [W] Blog 2014-06a; Partikel; Modell `fireballs.html` | **fehlt** | mittel | M | hoch: Impuls- und Energieerhaltung zwischen Partikel und Gitter | ja | L03 |
| L06 | Inelastische Stöße erwärmen den getroffenen Körper | [W] Modell `inelastic-collision.html`; Partikel (10 kg, 1 m/s → 5 J) | **fehlt** | mittel | S | mittel: Energiebilanz braucht den Posten „mechanische Arbeit“ | ja (mit L03) | L03, `src/sim/balance.ts` |
| L07 | Thermophorese (Kraft entlang −∇T, trennt Partikelarten) | [W] Modell `thermophoresis.html`; Blog 2014-06a | **fehlt** | niedrig–mittel | S | mittel: Koeffizient braucht eine belegte Formel (z. B. Talbot et al. 1980) | ja | L03 |
| L08 | Partikel mit vorgegebener Linear- oder Drehgeschwindigkeit, die Sensoren tragen („Radar“) | [W] Blog 2014-07 | **teilweise.** Sensoren lassen sich per Skript in simulierter Zeit versetzen (`sensor.update` + `heat.every`, `src/api/catalog.ts`); kein mitbewegter Sensor im Modell | niedrig | M | gering | nein | L03 |
| L09 | Temperaturabhängige Heizleistung (Thermistor, PTC/NTC) | [W] Modell `thermistors.html`; [BA] Temperaturkoeffizient und Bezugstemperatur | **fehlt.** `Role` „heater“ hat nur `power` und `thermostat` (`types.ts`) | mittel | S | gering–mittel: NTC kann thermisch durchgehen; implizite Schritte und „stationär lösen“ müssen die Abhängigkeit kennen | ja (klein, Orakel: Einknoten-Gleichung) | Leitung CPU/GPU |
| L10 | Wärmeverlust in die Tiefe (z-Richtung), wahlweise nur im Fluid | [BA] „z heat diffusivity“, Skriptschlüssel | **fehlt** (grep `zLoss` leer); `scene.depth` rechnet nur Anzeigen um | mittel–hoch (dünne Platten, Leiterplatten, Vergleich mit Wärmebild) | S–M | mittel: als Wärmeübergang h an Vorder- und Rückseite formulieren (Rippengleichung), nicht als „Diffusivität“; Bilanzposten | ja (Orakel: Rippe mit cosh-Lösung) | Bilanz, Szenenformat |
| L11 | Spiegelnde Reflexion von Sonnenlicht (Strahlenoptik) | [W] Modelle `ray-tracing.html`, `solar-oven.html`, `natural-daylighting.html`; [BA] Reflexionsgrad je Körper | **fehlt.** Sonne mit Schatten, Glas und **diffuser** Reflexion (`src/sim/sun/`); `docs/user-guide.md` nennt „keine spiegelnden Flächen“ als Grenze | hoch für Solarthemen | L | hoch: Mehrfachreflexion, Bilanz gitterunabhängig halten, gekrümmte Spiegel (Task_23) | ja | Task_17-Löser, Task_23 |
| L12 | Heliostaten: Spiegel auf Ziel gerichtet oder der Sonne nachgeführt; Variante Photovoltaik | [W] Blog 2015-03; Modell `solar-thermal-power-plant.html` | **fehlt** | mittel | M | mittel | ja (mit L11) | L11, Tagesgang (vorhanden) |
| L13 | Wolken, die sich bewegen und verschatten | [BA]; Bild `showcase8.png` (Arbeiten) | **teilweise.** Jeder Körper wirft Schatten (Task_17); es gibt kein Wolkenobjekt und keine Bewegung über die Zeit | niedrig–mittel | M | gering | nein | bewegte Objekte, L30 |
| L14 | Bäume als Sonnenhindernis | [BA]; Bild `showcase4.png` (Arbeiten) | **teilweise.** Als gewöhnlicher Körper baubar; kein Baumobjekt, kein Bild | niedrig | S | gering | nein | L30 |
| L15 | Wärmetropfer: Klicken, Ziehen oder Berühren heizt, mit Umschalt kühlt – bei laufender Simulation | [W] Modelle `touch.html`, `touch-convect.html`; Blog 2012-07a | **fehlt.** Kein solches Werkzeug in `src/ui/editor/` (Werkzeuge V, R, E, P, H, Z, S) | hoch (Lehre, Touch) | S–M | gering: Eintrag muss in die Energiebilanz | nein | Bilanz, CPU/GPU |
| L16 | Randtemperatur als Profil entlang einer Seite | [BA] „ComplexDirichlet“ | **fehlt.** `BoundarySpec` hat einen Wert je Seite (`types.ts`) | niedrig | S | gering | nein | Szenenformat |
| L17 | Wärmestromsensor misst Leitung, Konvektion und Strahlung | [W] Blog 2014-07 | **teilweise.** Sensor „heatFlux“ summiert die Flächenflüsse der Leitung (`src/sim/sensors/program.ts`, kein Advektions- oder Strahlungsanteil) | mittel | M | mittel: Enthalpiestrom braucht Bezugstemperatur; Strahlung nur an Oberflächen definiert | nein (Orakel: Bilanz) | Task_14, Task_16 |

### 3.2 Darstellung

| Nr. | Funktion in Energy2D | Beleg | Heat2D-Status (Codebeleg) | Nutzen | Aufwand | Risiko | Research | Abhängigkeiten |
|---|---|---|---|---|---|---|---|---|
| L18 | Energiefeld (Wärmeenergiedichte) neben dem Temperaturfeld | [W] Blog 2014-05 | **fehlt.** `ViewField = "temperature" \| "speed" \| "vorticity"` (`src/ui/view-settings.ts`) | mittel | S | gering | nein | Legende |
| L19 | Wärmestromlinien | [W] Skripte `heat_flux_line` | **fehlt.** Nur Wärmestrompfeile (`src/render/overlay.ts`) | niedrig–mittel | M | gering: bei Quellen ist der Wärmestrom nicht divergenzfrei, Linien daher durch Verfolgen statt Stromfunktion | nein | Overlay |
| L20 | Geschwindigkeitspfeile | [W] Skripte `velocity`; Modellseiten „Velocities“ | **fehlt.** Tracer und Stromlinien (`flow-overlay.ts`), keine Pfeile | niedrig | S | gering | nein | Overlay |
| L21 | Feldableser unter dem Zeiger: Temperatur, Wärmeenergie, Geschwindigkeit, Wärmestrom | [W] Blog 2012-07a; Verknüpfen | **teilweise.** Statusleiste zeigt x, y und T (`StatusBar.svelte`, `pointer`, `pointerT`; `runtime.setPointer`) | niedrig | S | gering | nein | – |
| L22 | Lineale mit Randmarken in m, Raster ein/aus, Rasterweite | [W] Skripte `ruler`, `grid`, `grid_size` | **fehlt** (grep `ruler\|gridLines` leer). Fang am Raster beim Zeichnen ist vorhanden (`src/ui/editor/controller.ts`, `snapStep`) | mittel | S | gering | nein | Design |
| L23 | Sichtfaktorlinien zwischen Strahlungsflächen | [W] Blog 2014-06b; [BA] „View Factor Lines“ | **fehlt.** Statusleiste nennt nur die Zahl der Flächen (`status.radiation`) | niedrig | S–M | gering | nein | Task_16-Daten |
| L24 | Sichtbare Sonnenstrahlen | [W] Modell `solar-cycles-shadow.html` („sun beams“); Bild `showcase8.png` | **fehlt.** Nur Statusleiste (`status.sun`); kein Strahlen-Overlay in `src/render/` | mittel | S–M | gering | nein | Task_17-Daten |
| L25 | Graph über dem Feld; Achsenbeschriftung und y-Bereich einstellbar | [W] Skripte `graph`, `graph_xlabel`, `graph_ylabel` | **teilweise.** `SensorGraph.svelte` im Messbereich mit Zeitbereich, zwei Achsen, CSV | niedrig | S | gering | nein | Design |
| L26 | Graustufen-Farbskala; Fahrenheit | [W] Blog 2011-11; [BA] Fahrenheit | **teilweise.** Vier Skalen ohne Grau (`src/render/colormap.ts`); `TempUnit = "°C" \| "K"` (`src/render/scale.ts`) | niedrig | S | gering | nein | Einheitenmodul |
| L27 | Uhr im Feld | [W] Skripte `clock` | **teilweise.** Zeit steht in der Kopfleiste; in Bild- und Videoexport prüfen | niedrig | S | gering | nein | Task_29 |
| L28 | Freie Textfelder im Feld | [W] Handbuch „Annotations“; Bilder `showcase4/6/7.png` | **fehlt.** Kein Textobjekt im Szenenmodell | hoch (Lehre, Berichte) | M | keins | nein | Szenenformat, Task_29 |
| L29 | Beschriftung an Körpern (Name, auch laufende Werte wie Temperatur) | [W] Skripte `label`; Bild `showcase6.png` | **fehlt.** Namen stehen nur in Liste und Inspector (`FieldView.svelte` zeichnet keinen Namen) | mittel | S–M | keins | nein | L28 |
| L30 | Bilder im Feld (Clipart, Hintergrundbild, z. B. Wärmebild zum Vergleich) | [BA] Bildobjekte; Bild `showcase4.png`; Arbeiten (Vergleich mit Infrarotbildern) | **fehlt** | mittel | M | keins; Bildlizenzen und Größe im Teilen-Link beachten | nein | Szenenformat, Teilen (Task_20) |

### 3.3 Bedienung und Steuerung

| Nr. | Funktion in Energy2D | Beleg | Heat2D-Status (Codebeleg) | Nutzen | Aufwand | Risiko | Research | Abhängigkeiten |
|---|---|---|---|---|---|---|---|---|
| L31 | Verknüpfte Simulationen: vorige/nächste, Folge zu einem Thema | [W] Verknüpfen | **fehlt.** Galerie vorhanden (`GalleryDialog.svelte`), keine Folge mit Erklärtext | mittel | M | keins | nein | L28, Einbettung |
| L32 | Alles verschieben, alles skalieren | [BA] Menü „Translate All / Scale All“ | **fehlt** | niedrig | S | gering | nein | Mehrfachauswahl |
| L33 | Ansichtsoptionen per Skript setzen (Isothermen, Stromlinien, Farbskala, Bereich) | [W] Skripte (20 Ansichtsbefehle) | **fehlt.** API hat nur `view.image`; Ansicht ist Browser-Einstellung `heat2d.view` | mittel (MCP, Lektionen, Einbettung) | S–M | keins | nein | `src/api/catalog.ts` |

## 4. Vorhanden in Heat2D (kein Handlungsbedarf)

| Funktion in Energy2D | Beleg | Heat2D (Codebeleg) |
|---|---|---|
| Wärmeleitung in gemischten Stoffen, Quellen, feste Temperatur | Algorithmen | `src/sim/ref/`, `GpuHeatSolver`; Rollen `heater`, `fixed` |
| Konvektion mit Boussinesq-Auftrieb, ein Fluid | Algorithmen | `src/sim/ref/convection.ts`, `GpuConvection` |
| Flächenstrahlung mit Sichtfaktoren, auch konkave Formen | Algorithmen; Blog 2014-06b | `src/sim/radiation/` |
| Sonne mit Winkel, Tagesgang, Schatten, Durchlässigkeit | Modelle `solar-cycles.html`, `skylight.html`, `projection-effect.html` | `SunSettings` (`types.ts`), `src/sim/sun/` |
| Optische Eigenschaften je Stoff (Absorption, Transmission, Emission) | Skripte | `Material.emissivity`, `solarAbsorptance`, `solarTransmittance` |
| Thermostat (Zweipunkt), Heizen und Kühlen | Blog 2012-07b; Modelle `thermostat2.html`, `thermostat-cooling.html` | `Thermostat` mit `onOff` und zusätzlich `pi`; Kühlen über Vorzeichen (`src/sim/thermostat.ts`) |
| Ventilator, mehrere, Infiltration durch Öffnungen | Blog 2014-08a; Modelle `infiltration.html`, `forced-convection4.html` | Rolle `fan`, in Heat2D drehbar (Energy2D: nur vier Richtungen) |
| Körper mit Windgeschwindigkeit | Skripte `wind_speed`, `wind_angle` | Rolle `fan`; Austrittsfläche folgt in Task_30 |
| Ränder: feste Temperatur, Wärmestrom, gemischt | Algorithmen; Modell `boundary.html` | `BoundarySpec` adiabat, dirichlet, neumann, robin |
| Strömungsränder offen/geschlossen | Blog 2014-08b („open mass boundary“) | `FlowBoundary` wall, slip, inlet, outlet |
| Thermometer, Anemometer, Wärmestromsensor, Graph, Datenexport | Über („virtual sensors“); Skripte | `Sensor` (vier Arten), `SensorGraph.svelte`, CSV |
| Isothermen, Stromlinien, Wärmestrompfeile, Farbskala mit festen Grenzen | Skripte | `ViewSettings` |
| Start, Stopp, Reset, Schrittfolgen; periodische Aufgaben; Skriptkonsole | Skripte; Handbuch „Task management“, „Script console“ | `sim.*`, `heat.every`, Skriptkonsole (`src/api/`) |
| Skript setzt Körpereigenschaften, lädt Modelle, entfernt Objekte | Skripte | `shape.*`, `scene.load`, `material.*` |
| Undo/Redo, Kopieren, Bild kopieren/exportieren, Fang am Raster | BA | `SceneHistory`, PNG-Export, `snapStep` |
| Vorlagen, Beispielsammlung | Handbuch „Templates“; Modelle | Galerie mit 12 Beispielen (`src/gallery/examples.ts`) |
| Einbetten mit Steuerleiste | Verknüpfen | iframe-Einbettung mit Zeitsteuerung (`embedOptionsFromUrl`) |
| Schritt per Hand, Gitter wählbar, Materialbibliothek, Energiebilanz | – (fehlt in Energy2D) | Heat2D geht hier über Energy2D hinaus |

Die 95 Modelle der Sammlung lassen sich mit dem heutigen Heat2D zum größeren Teil nachbauen (Leitung, Konvektion, Strahlung, Sonne, Thermostat). Nicht nachbaubar sind die Modelle mit Partikeln (`particles`, `collision`, `inelastic-collision`, `compare-elasticity`, `fireballs`, `thermophoresis`, `advect`, teils `frigate`), mit Spiegeln (`ray-tracing`, `solar-oven`, `solar-thermal-power-plant`), mit radialer Schwerkraft (`mantle`), mit Thermistoren (`thermistors`) und mit Wärmetropfer (`touch`, `touch-convect`).

## 5. Schon geplant, bewusst anders, nur angekündigt

### 5.1 Schon in der Roadmap (nicht doppelt anlegen)

| Funktion in Energy2D | Beleg | Task |
|---|---|---|
| Ring, Freiform („Blob“), konkave Formen | Modelle `radiation-ring.html`, `concave.html`; Partikel | Task_23 |
| Füllmuster und Farben der Körper | Bilder `showcase4/5.png`; Skripte `color`, `filled` | Task_25 |
| Körper nicht verschiebbar („draggable“), alles sperren | Skripte `draggable`; BA | Task_27 |
| Blasrichtung eines Körpers | Skripte `wind_angle` | Task_30 |

### 5.2 Bewusst nicht übernommen

| Funktion in Energy2D | Beleg | Begründung |
|---|---|---|
| Wahl der Auftriebsnäherung (Mittel über alles oder über die Spalte) | Algorithmen („column-averaged temperature“); BA | Heat2D nutzt eine feste Bezugstemperatur T_b (Task_14). Das ist die übliche Boussinesq-Form und Grundlage der geprüften Benchmarks. Ein gleitendes Mittel ändert das Ergebnis ohne physikalischen Grund. |
| Zahl, Geschwindigkeit und Aussendetakt der Sonnen-„Photonen“ | BA | Heat2D rechnet die Direktstrahlung als Bündel mit exakter Bilanz, nicht mit Teilchen. Für die Anzeige siehe L24. |
| Zeitschritt von Hand | Skripte `set timestep` | Heat2D wählt den Schritt aus Stabilitätsgrenzen und Modus; ein zu großer Schritt war eine Fehlerquelle in Energy2D. |
| Regenbogen-Farbskala | Blog 2011-11 | Designregel aus Task_01 (kein Jet/Turbo). |
| Sensor mit 1-, 5- oder 9-Punkt-Mittel | BA | Bereichsmittel-Sensor deckt das genauer ab. |
| Durchsicht-Ansicht („see-through“) | Skripte | Heat2D zeigt das Feld immer in den Körpern; wird mit Task_25 als Deckkraft der Materialdarstellung behandelt. |
| Java-Applet, „Als Applet speichern“ | BA | Technik tot; ersetzt durch Link und iframe. |

### 5.3 Von Energy2D nur angekündigt oder Nicht-Ziel (Nutzerentscheidung, Abschnitt 7)

| Punkt | Beleg | Stand Heat2D |
|---|---|---|
| Phasenwechsel (Stefan-Bedingung) | Start („underway“) | Nicht-Ziel v1.0 |
| Chemische Reaktionen | Start („underway“) | Verbrennungschemie dauerhaft außerhalb |
| Mehrere Fluide (Luft und Wasser) | Start („working to support“) | ein Fluid je Szene (`sceneFluid`) |
| Import von `.e2d`-Dateien | – | Nicht-Ziel v1.0, Lizenzlage ungeklärt |

### 5.4 Bedarfe aus den 66 Forschungsarbeiten (über Energy2D hinaus)

| Bedarf | Beispiele (Arbeiten) | Heat2D |
|---|---|---|
| Parameterstudien, Optimierung | Pllana 2019 (Schaltschrank), Rainforth 2016 | vorhanden über Kommando-API, MCP und `src/api/headless-host.ts` |
| Regelung von außen (Lernverfahren) | Mukk 2020 | vorhanden über API/MCP; keine eigene Schnittstelle nötig |
| Vergleich mit Infrarotbildern | Oss 2020, Gupta 2017 | fehlt → L30 (Bild als Hintergrund) |
| Zeitlich veränderliche Leistung | Copaci 2019 (Formgedächtnis-Aktoren) | teilweise: per Skript `heat.every` + `shape.update`; kein Zeitprofil in der Szene → Vorschlag in Task D |
| Thermoelektrik (Peltier, Seebeck) | Karthikeyan 2020, Punin 2019 | Joule-Wärme ist Nicht-Ziel |
| Solarkamine, Trockner, Destillen | Yilmaz 2019, Tesfaye 2018 | Solarkamin vorhanden; Verdunstung fehlt in beiden Programmen |
| Gebäude, Stadtklima | Wonorahardjo 2019/2020 | vorhanden; Wolken/Bäume siehe L13/L14 |

## 6. Vorschlag: Bündelung in Folge-Tasks

Nummern sind vorläufig (angehängt hinter Task_31). Reihenfolge nach Nutzen und Abhängigkeit: zuerst der bestätigte Nutzerwunsch und billige, sichtbare Gewinne, dann die großen Physikblöcke.

| Task | Titel | Lücken | Research | Aufwand |
|---|---|---|---|---|
| A (32) | Schwerkraft einstellbar | L01, L02 | ja | M–L |
| B (33) | Ansichten ergänzen | L18–L24 | nein | M |
| C (34) | Beschriftungen und Bilder im Feld | L28–L30, L25, L27 | nein | M–L |
| D (35) | Wärmetropfer und veränderliche Quellen | L15, L09, Zeitprofil | ja (klein) | M |
| E (36) | Wärmeverlust in die Tiefe und Randprofile | L10, L16 | ja | M |
| F (37) | Wärmestromsensor für alle Übertragungsarten | L17 | nein | M |
| G (38) | Partikel I: Bewegung, Stöße, Quellen | L03, L04, L08 | ja | L |
| H (39) | Partikel II: Kopplung mit Wärme und Fluid | L05, L06, L07 | ja | M–L |
| I (40) | Spiegelnde Reflexion und Heliostaten | L11, L12 | ja | L |
| J (41) | Wolken, Bäume und bewegte Verschattung | L13, L14 | nein | M |
| K (42) | Lektionen, Ansicht per API, Kleinigkeiten | L31–L33, L26 | nein | M |

**A – Schwerkraft einstellbar.** Ziel: Die Szene bekommt eine Schwerkraft mit Betrag und Richtung (Voreinstellungen Erde, Mond, Mars, 0 g; Winkel frei), abschaltbar, dazu die Art „radial um einen Punkt“. Umfang: Szenenformat (`scene.gravity`, Migration, Standard = heutiges Verhalten bitgleich), Auftrieb auf u- und v-Flächen in f64-Referenz und WGSL, Kennzahlen Ra und Regime mit \|g\| und der Länge in Schwerkraftrichtung, Beschleunigungskriterium, Inspector, API, Pfeil im Feld. Research: verträgliche Diskretisierung des Auftriebs (Ruhezustand bleibt in Ruhe, auch bei schräger und radialer Schwerkraft), Orakel de Vahl Davis mit um 90° gedrehter Schwerkraft = gedrehte Szene, geneigter Hohlraum (veröffentlichte Nu-Werte), für radial ein Ringspalt-Benchmark (z. B. Kuehn & Goldstein 1976 ist waagrechte Schwerkraft – ein radialer Fall muss gesucht werden). Radial kann als zweite Stufe im selben Task laufen.

**B – Ansichten ergänzen.** Ziel: Alle Feldansichten von Energy2D sind verfügbar. Umfang: Feld „Wärmeenergie“ (ρc_p·(T − T_ref), J/m³ mit Legende), Wärmestromlinien, Geschwindigkeitspfeile, Feldableser mit Energie, Geschwindigkeit und Wärmestrom, Lineale mit Marken in Anzeigeeinheit, Raster ein/aus, Sichtfaktorlinien, Sonnenstrahlen mit Schattenkanten. Alles achromatisch nach den Designregeln aus Task_01; CPU-Modus je Ansicht umsetzen oder sichtbar abschalten. Kein Research; Tests als Golden-Image und gegen analytische Felder (Wärmestromlinien in der ebenen Wand sind Geraden).

**C – Beschriftungen und Bilder im Feld.** Ziel: Szenen erklären sich selbst. Umfang: Textfelder als Dokumentobjekte (Schrift, Größe, Lage, DE/EN je Text offen), Beschriftung an Körpern mit Platzhaltern für laufende Werte (Mitteltemperatur, Leistung), Bilder als Objekte (eigene Datei, Deckkraft, vor oder hinter dem Feld; Hintergrundbild zum Abgleich mit Wärmebildern), Graph wahlweise über dem Feld, Uhr im Export. Folgen für Teilen-Link (Größe), Bericht (Task_29) und Designabnahme. Vor diesem Task ist eine Designergänzung nötig.

**D – Wärmetropfer und veränderliche Quellen.** Ziel: Heizen und Kühlen durch Berühren bei laufender Simulation; Quellen, deren Leistung von Temperatur oder Zeit abhängt. Umfang: Werkzeug „Wärme“ (Radius, Leistung in W/m, Umschalt = kühlen, Touch), Eintrag in der Energiebilanz als eigener Posten, nicht in der Undo-Historie; Heizrolle mit Temperaturkoeffizient (PTC/NTC) und Bezugstemperatur; Zeitprofil der Leistung oder festen Temperatur (Stützstellen, periodisch). Research klein: Formel für den Thermistor mit Quelle, Orakel Einknoten-Gleichung; Verhalten in impliziten Schritten und bei „stationär lösen“.

**E – Wärmeverlust in die Tiefe und Randprofile.** Ziel: Dünne Bauteile verlieren Wärme über Vorder- und Rückseite, wie im echten Versuch. Umfang: je Szene oder je Material ein Wärmeübergang h_z und eine Umgebungstemperatur, Quellterm −2h_z(T − T_∞)/Tiefe in Leitung und Konvektion (CPU und GPU), eigener Bilanzposten, Hinweis im Inspector; Randtemperatur als Profil entlang einer Seite (Stützstellen). Research: Herleitung aus der Rippengleichung, Gültigkeitsgrenze (Biot-Zahl in der Tiefe klein), Orakel gerade Rippe mit analytischer Lösung, Zusammenspiel mit `scene.depth`.

**F – Wärmestromsensor für alle Übertragungsarten.** Ziel: Der Wärmestromsensor zeigt Leitung, Enthalpiestrom der Strömung und Strahlung getrennt und als Summe. Umfang: Sensorprogramm (f64 und WGSL) um Advektionsfluss aus dem Schema von Task_14 und um den Strahlungsfluss an Oberflächen (Task_16, Task_17) erweitern, Anzeige im Messbereich. Orakel: Energiebilanz eines Kontrollvolumens aus vier Sensorlinien, Poiseuille-Kanal mit bekanntem Enthalpiestrom.

**G – Partikel I: Bewegung, Stöße, Quellen.** Ziel: Körperchen mit Masse und Größe bewegen sich unter Schwerkraft, Auftrieb und Strömungswiderstand, stoßen an Körper und aneinander. Umfang: Partikel und Partikelquellen als Dokumentobjekte (Durchmesser, Dichte, Farbe, Anfangsgeschwindigkeit; Quelle mit Rate), Bewegungsgleichung mit Widerstandsgesetz (Stokes bzw. Schiller-Naumann), Stöße gegen die Abstandsfelder der Körper mit Stoßzahl je Material, Stöße untereinander, vorgegebene Linear- oder Drehbewegung, Sensoren an Partikeln, Darstellung, API. Research: Widerstandsgesetz und Gültigkeit, steife Zeitintegration (kleine Partikel), Stoßmodell, Orakel (Sinkgeschwindigkeit nach Stokes, schiefer Wurf, Stoß mit Stoßzahl e, Energie- und Impulserhaltung), Ort der Rechnung (GPU oder CPU), Verhalten im CPU-Modus. Einweg-Kopplung (Fluid → Partikel).

**H – Partikel II: Kopplung mit Wärme und Fluid.** Ziel: Partikel tauschen Impuls und Wärme mit dem Fluid, erwärmen Körper beim inelastischen Stoß und wandern im Temperaturgefälle. Umfang: Rückwirkung als Kraft- und Wärmequelle im Gitter (erhaltend), Partikeltemperatur mit Wärmeübergang (Nu-Korrelation für die Kugel), Stoßwärme als Quelle im Körper, Thermophorese mit belegtem Koeffizienten. Research: Verteilung der Quellen auf das Gitter, Bilanz mit mechanischer Energie, Orakel (Abkühlung einer Kugel im Strom, 10 kg bei 1 m/s → 5 J im Körper, Driftgeschwindigkeit der Thermophorese).

**I – Spiegelnde Reflexion und Heliostaten.** Ziel: Sonnenlicht wird an spiegelnden Flächen gerichtet reflektiert; Spiegel lassen sich auf ein Ziel richten oder der Sonne nachführen. Umfang: Materialwert „spiegelnder Anteil“ der solaren Reflexion, Strahlverfolgung mit Mehrfachreflexion im Sonnenlöser (Bilanz exakt wie in Task_17), Heliostat als Objekt (Ziel, Nachführung im Tagesgang), optional Variante Photovoltaik (entnommene Leistung als Bilanzposten). Research: Verfahren und Abbruch der Reflexionsfolge, Genauigkeit an gekrümmten Spiegeln, Orakel (ebener Spiegel: Bildquelle; Parabel: Konzentration im Brennpunkt; Bilanz), ob auch die langwellige Strahlung spiegelnd werden soll (Vorschlag: nein).

**J – Wolken, Bäume und bewegte Verschattung.** Ziel: Objekte, die nur die Sonne abschatten und sich über die Zeit bewegen können. Umfang: Objektart „Verschatter“ (nimmt nicht an Leitung und Strömung teil, Durchlässigkeit 0…1), gleichförmige Bewegung mit Wiedereintritt am Rand, Vorlagen Wolke und Baum mit eigenen Bildern (aus Task C). Tests: Schattenlänge und zeitlicher Verlauf der absorbierten Leistung gegen Geometrie.

**K – Lektionen, Ansicht per API, Kleinigkeiten.** Ziel: Folgen von Szenen mit Erklärtext; Ansicht steuerbar wie in den Energy2D-Skripten. Umfang: Kommando `view.set`/`view.get` (Feld, Farbskala, Bereich, Overlays) und optional Ansicht in der Szene bzw. im Teilen-Link, Szenenfolge (vor/zurück, Text je Schritt) für Galerie und Einbettung, „Alles verschieben/skalieren“, Graustufen-Farbskala, Anzeigeeinheit °F.

## 7. Punkte für den Nutzer

Nicht-Ziele und Grundsatzfragen, die vor dem Anlegen der Tasks zu entscheiden sind:

- **F1 – Maßstab:** Gilt als „voller Funktionsumfang“ das klassische Energy2D (dieser Abgleich) oder auch Energy2D 2.0 im Browser? 2.0 bringt laut Bestandsaufnahme Phasenwechsel, Reaktionen, Elektrik, Starrkörpermechanik, Optik mit Brechung und über zehn weitere Sensoren – das berührt mehrere Nicht-Ziele und wäre ein eigener Abgleich.
- **F2 – Nur Angekündigtes:** Phasenwechsel, chemische Reaktionen und mehrere Fluide hat das klassische Energy2D nie geliefert. Vorschlag: nicht Teil der „vollen Funktionalität“; Nicht-Ziele bleiben.
- **F3 – `.e2d`-Import:** bleibt Nicht-Ziel? Vorschlag: ja (Lizenzlage, Format nur aus dem Quelltext bekannt).
- **F4 – Partikel:** Sollen Partikel auf das Fluid zurückwirken und Wärme tragen (Task H), oder genügt die Einweg-Kopplung aus Task G? H ist teuer und physikalisch heikel; Energy2D nennt den eigenen Stand „rudimentary“.
- **F5 – Spiegelung:** Nur für Sonnenlicht (Vorschlag) oder auch für die Wärmestrahlung zwischen Flächen? Das zweite sprengt das Radiositätsverfahren aus Task_16.
- **F6 – Photovoltaik am Heliostaten:** elektrische Leistung nur als entnommener Bilanzposten (Vorschlag) – oder weglassen, weil Elektrik Nicht-Ziel ist?
- **F7 – Radiale Schwerkraft:** im selben Task wie Betrag und Richtung (Vorschlag, zweite Stufe) oder eigener Task?
- **F8 – Bilder:** Eigene Bilder des Nutzers in der Szene vergrößern Datei und Teilen-Link. Vorschlag: Bilder nur in der Datei, im Link ein Hinweis; mitgelieferte Clipart wird selbst gezeichnet.
- **F9 – Reihenfolge:** Vorschlag A → B → C → D → E → F → G → H → I → J → K hinter Task_31. Sollen A (Schwerkraft) oder D (Wärmetropfer) vor Task_23–31 gezogen werden?
- **F10 – Belegstufe [BA]:** L10, L13, L14, L16 und L32 sind nur über die Bestandsaufnahme belegt. Sollen sie trotzdem umgesetzt werden (Vorschlag: L10 ja wegen des Nutzens; L16 und L32 nur, wenn billig)?

## 8. Prüfung der Zuordnung

Jede Lücke ist genau einem vorgeschlagenen Task zugeordnet:

| Task | Lücken |
|---|---|
| A | L01, L02 |
| B | L18, L19, L20, L21, L22, L23, L24 |
| C | L25, L27, L28, L29, L30 |
| D | L09, L15 |
| E | L10, L16 |
| F | L17 |
| G | L03, L04, L08 |
| H | L05, L06, L07 |
| I | L11, L12 |
| J | L13, L14 |
| K | L26, L31, L32, L33 |

Summe 33. Ohne Zuordnung bleibt keine Lücke; begründet abgelehnt sind die Punkte in 5.2, offen für den Nutzer die Punkte in 5.3.
