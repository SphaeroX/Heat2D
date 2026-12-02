# Vergleichbare Tools, Feature-Katalog und UX-Muster für einen Energy2D-Nachfolger (Stand: 2. Dezember 2026)

Hinweise zur Lesart:
- Sprache: Deutsch mit englischen Fachbegriffen. Jede Tatsachenbehauptung trägt einen Link. Wo eine Angabe nur aus einem Such-Snippet stammt (Seite nicht selbst geöffnet), steht "(Snippet)".
- Aufwands- und Nutzen-Tags im Feature-Katalog sind eigene Schätzungen (keine Quellenangaben) und unter "Inferences" als solche ausgewiesen.
- Nicht verifizierbare Punkte stehen unter "Gaps".

---

## 1. Direkte und angrenzende Wettbewerber: Was bieten sie, wo verfehlen sie die "sofortige, verspielte Echtzeit-Sandbox"?

### Takeaway
Es gibt kein einziges Produkt, das Energy2Ds Kombination (Zeichnen + sofortige transiente Konduktion/Konvektion/Strahlung + Sensoren, kostenlos) mit echten Ingenieur-Auswertungen (Psi-Wert, fRsi, W/m, Rth) und GPU-Echtzeit verbindet: Bauphysik-Tools sind stationär/normorientiert und Windows-Desktop, Echtzeit-GPU-Tools (Ansys Discovery) sind 3D, teuer und hardwaregebunden, Lern-Sandboxes rechnen keine realen Einheiten. Wichtigster Befund für die Positionierung: Charles Xie hat Energy2D selbst als "Energy2D 2.0" (cloud-native Web-App mit "agentic AI", 300+ Beispielen, Publish/Share) neu aufgelegt; der Java-Code gilt als nicht mehr gepflegt.

### Cited Findings

#### 1a. Energy2D selbst und direkte Nachfolger/Klone

- **Energy2D 2.0 (Web)**: Die Projektseite des Institute for Future Intelligence (IFI) beschreibt Energy2D als im Browser laufendes Multiphysik-Programm mit "Launch app" auf energy2d.intofuture.org; die Desktop-Version (.jar) ist als "Legacy desktop version" verlinkt. — [intofuture.org/energy2d.html](https://intofuture.org/energy2d.html)
- Physikumfang laut Seite: Wärmeübertragung, Phasenwechsel, chemische Reaktion, Fluiddynamik, Elektromagnetismus, Optik, Wellenmechanik, Partikeldynamik, Mehrkörperdynamik und deren Kopplung in 2D. — [intofuture.org/energy2d.html](https://intofuture.org/energy2d.html)
- "Agentic AI inside": die eingebaute KI kann "playful simulations" erzeugen oder Lernaktivitäten entwerfen; Galerie mit "300+ examples"; Arbeiten können veröffentlicht und geteilt werden; es gibt Tutorial, Script-Dokumentation, Beispiel-Aktivität und eine Galerie veröffentlichter Aktivitäten. — [intofuture.org/energy2d.html](https://intofuture.org/energy2d.html)
- Beispiele werden über Permalinks der Form `energy2d.intofuture.org/view/<ID>` geteilt (z. B. Rayleigh-Bénard, Kármán-Wirbelstraße, Joule heating, Peltier/Seebeck/Thomson, Material- und geometrische Wärmebrücke, Solar-Aufwindkraftwerk). — [intofuture.org/energy2d.html](https://intofuture.org/energy2d.html)
- Energy2D wurde laut IFI bis Dezember 2025 in "more than 100 peer-reviewed papers" verwendet; Förderung über NSF-Grants #2105695 und #2131097. — [intofuture.org/energy2d.html](https://intofuture.org/energy2d.html)
- Das alte Java-Repository (jetzt `Institute-for-Future-Intelligence/multiphysics`) erklärt: Produkt "has been superseded by Energy2D 2.0, a modern cloud-native version", "the Java code is no longer maintained"; 70 Stars, 31 Forks, 9 offene Issues, LGPL-3.0; README listet 103 Publikationen (eine von 2026: Zhou et al., Education for Chemical Engineers). — [github.com/Institute-for-Future-Intelligence/multiphysics](https://github.com/Institute-for-Future-Intelligence/multiphysics)
- Ob der Quellcode der Web-Version 2.0 offen ist, sagt die Repo-Seite nicht. — [github.com/Institute-for-Future-Intelligence/multiphysics](https://github.com/Institute-for-Future-Intelligence/multiphysics)
- Genauigkeits-Selbsteinschätzung des Originals: bei Konvektion und Strahlung seien Ergebnisse "qualitativ" zu werten (Snippet; Originalseite nicht einzeln geöffnet). — [energy.concord.org/energy2d](https://energy.concord.org/energy2d/)
- Ältere JS-Portierung (Concord "Lab"-Framework): die JavaScript-Implementierung unterstützt "over 100 different models" der Java-Version (Snippet); Demo mit 100x100-Gitter auf HTML5-Canvas. — [lab.concord.org](https://lab.concord.org/doc/models/energy2d/index.html); [stepheneb.github.io/energy2d-js](https://stepheneb.github.io/energy2d-js/model2d-demo.html)
- Nutzerurteile (OSArch-Forum, 2021–2023): "a teaching tool not usable for actual work" (Max, Aug 2023); "Fun program to play with" (duncan, Okt 2023); Linux-Installation scheiterte mit Java `UnsatisfiedLinkError`; Wunsch nach "a new, user-friendly Energy2D". — [community.osarch.org](https://community.osarch.org/discussion/comment/5752/)
- **Polymère (AHI)** — Web/WebGPU, 3D: Browser-Bauphysik-Engine mit D3Q19-Lattice-Boltzmann in WGSL, Conjugate Heat Transfer für Auftrieb, thermischer Komfort (PMV/PPD nach ISO 7730), Akustik (3D-FDTD), IFC-Import mit GPU-Voxelisierung, laut Autor "60fps on mid-range GPUs"; vorgestellt am 19.02.2026 von einem 16-jährigen Entwickler; erklärtermaßen nur für frühe Entwurfsphasen, kein Ersatz für OpenFOAM/EnergyPlus; Lizenz und Preis nicht genannt. — [discourse.mcneel.com](https://discourse.mcneel.com/t/real-time-webgpu-cfd-thermal-simulator-feedback-wanted/216120)
- Im Ladybug-Forum gab es bis 20.02.2026 kein inhaltliches Praktiker-Feedback zu Polymère, nur einen Hinweis, dass die Links (Umlaut-Domain) nicht erreichbar waren. — [discourse.ladybug.tools](https://discourse.ladybug.tools/t/webgpu-lattice-boltzmann-cfd-thermal-early-design-need-feedback/40005)
- **Circuit Nova** — Web/WebGPU, 2D-PCB: Studierendenprojekt (Dez 2025; Hendrych, Ghrist, Ding), WebGPU/WGSL/TypeScript, stationäre Wärmeleitung per Monte-Carlo "Walk on Stars", KiCad-`.kicad_pcb`-Import/-Export, Randbedingungstypen und -werte änderbar, Layer-Auswahl, Live-FPS; Einschränkungen: Materialeigenschaften noch nicht modelliert, Geometrie nur Segmente/Kreise. — [CircuitNova-Projektseite](https://siwel-cg.github.io/siwel.cg_websiteV1/projects/CircuitNova.html); Code: [github.com/JohnnySIST/CIS5650-Final-Project](https://github.com/JohnnySIST/CIS5650-Final-Project)
- Circuit Nova begründet den Bedarf so: Open-Source-Optionen seien begrenzt und erforderten eine Kette KiCad → Salome → Elmer → ParaView; die meisten PCB-Tools böten wenig bis kein thermisches Feedback beim Editieren. — [CircuitNova-Projektseite](https://siwel-cg.github.io/siwel.cg_websiteV1/projects/CircuitNova.html)
- **hotstuff / theleo.zone/thermal-model** — Web, 0D-Netzwerk: freies MIT-lizenziertes Knoten-Wärmenetzwerk-Tool (früher thermalmodel.com), positioniert "zwischen Überschlagsrechnung und teuren Simulationstools"; 19 Stars. — [github.com/robinovitch61/hotstuff](https://github.com/robinovitch61/hotstuff)
- **heat-eq (USC ANRG)**: interaktiver Browser-Visualizer der Wärmeleitungsgleichung in 1D/2D, explizites Euler-FD, keine Abhängigkeiten (Snippet). — [github.com/ANRGUSC/heat-eq](https://github.com/ANRGUSC/heat-eq)
- **Browser-LBM-Windkanäle 2025/26** (alle Hobby-/Studierendenprojekte): AeroDyn 2D (D2Q9, NACA 0012, Anstellwinkel/Re/Einlassgeschwindigkeit einstellbar; periodische Ränder verursachen Blockagefehler) — [thekayrasari.github.io](https://thekayrasari.github.io/projects/cfd/); WindSim CFD Lab (3D-LBM per WebGPU-Compute, 64^3-Gitter, "no cloud service, paywall, or installation") — [berrf35.github.io](https://berrf35.github.io/Windsim/cfd.html); Lattice (C++/TypeScript-Windkanal, Drag/Lift) — [fluid-sim-frontend.vercel.app/docs](https://fluid-sim-frontend.vercel.app/docs) (alle Snippet)
- **Celeris-WebGPU**: Open-Source-WebGPU-Löser für Boussinesq-Wellen (Küsteningenieurwesen), kein Wärmetransport (Snippet). — [github.com/cwedk/celeris](https://github.com/cwedk/celeris)

#### 1b. Strukturierter Vergleich (verifizierte Angaben)

| Tool | Zweck / Physik | 2D/3D | Interaktiv / Echtzeit | Plattform | Preis / Lizenz | Stärken | Schwächen ggü. "Sandbox" | Gepflegt? |
|---|---|---|---|---|---|---|---|---|
| **Energy2D 2.0** | Multiphysik-Lern- und Experimentier-Sandbox inkl. KI-Generierung | 2D | ja, im Browser | Web | laut Testimonials frei; Preis-/Kontomodell nicht genannt | 300+ Beispiele, Share-Links, Skripting, KI | Genauigkeit "qualitativ" bei Konvektion/Strahlung; keine Norm-Auswertungen genannt | ja (IFI, NSF-gefördert) — [Quelle](https://intofuture.org/energy2d.html) |
| **Energy2D 1.x (Java)** | Konduktion/Konvektion/Strahlung + Partikel | 2D | ja | Desktop-JAR | LGPL-3.0 | bekannt, 100+ Paper | Java, nicht mehr gepflegt | nein — [Quelle](https://github.com/Institute-for-Future-Intelligence/multiphysics) |
| **LBNL THERM 8.x** | stationäre 2D-FEM-Wärmeleitung für Fenster/Wärmebrücken; 8.1-Beta: transiente Feuchte/Wärme | 2D | nein (Zeichnen → Rechnen) | Windows | kostenlos (GBA: "free price point") | Referenztool, Normbezug Fensterindustrie | "clunky drawing tool", DXF-Underlay-Probleme, UI-Modernisierung mangels Budget nicht absehbar | ja; 8.1.30 Beta vom 13.08.2025 — [Quelle](https://windows.lbl.gov/window-81-therm-81-beta-releases); [GBA](https://www.greenbuildingadvisor.com/question/input-on-thermal-simulation-software); [Forum](https://groups.google.com/g/lbnl-therm/c/1BxS-1BeSws) |
| **HTflux** | 2D-Wärme- und Wasserdampftransport, Psi/U/fRsi-Werkzeuge, Glaser 2D, transient (PRO) | 2D | teil-interaktiv ("matrix solver that supports real-time geometry optimization") | Windows-PC (Installer; OS nicht explizit genannt) | Standard 467 EUR/Jahr, PRO 577 EUR/Jahr (netto); Uni-Lizenz gratis; 30 Tage Test | DXF-Import mit Layer→Material-Wizard, PDF-Reports, Online-Materialdatenbank, Video-Export | keine Strömung/CFD, kein Web, Abo | ja — [Start](https://www.htflux.com/en/); [Features](https://www.htflux.com/en/features/); [Preise](https://www.htflux.com/en/downloads/) |
| **HEAT2 (Blocon)** | 2D transient + stationär, FD, bis 6,25 Mio. Knoten | 2D | nein | Windows | Preis auf separater Seite (nicht erhoben); Floating-Lizenzen; freie Light-Demo | validiert nach EN ISO 10211 und 10077-2; Import DWG/DXF/SVG/JPG/PNG; Klimadaten TRNSYS/DOE/METEONORM/TMY2 | klassische Desktop-UI, kein CFD | ja; v10.2 vom 21.03.2024 — [Quelle](https://buildingphysics.com/heat2-3/) |
| **WUFI 2D (Fraunhofer IBP)** | 2D transient hygrothermisch | 2D (+radialsymmetrisch) | nein (Filme als Ergebnis) | Desktop | 1- oder 5-Jahres-Lizenz; Preise auf separater Seite | ~600 Materialien, Klimadaten ~149 Orte, UI in 10 Sprachen | Expertenwerkzeug, Seminar empfohlen | ja — [Quelle](https://wufi.de/en/software/wufi-2d/) |
| **DELPHIN (TU Dresden IBK)** | hygrothermische Simulation von Konstruktionen/Details | 1D/2D | nein | Desktop | Preis nicht gefunden | Forschungstiefe | Expertenwerkzeug | ja (Institutsseite) — [Quelle](https://tu-dresden.de/bu/architektur/ibk/software) |
| **ubakus / u-wert.net** | Online-U-Wert-Rechner, Feuchte-/Hitzeschutz, 2D-FE für inhomogene Schichten | Schichtaufbau (2D-FE intern) | ja (Web, sofort) | Web | Basis gratis; Plus ab 3,84 EUR, PDF 7,13 EUR, Profi 9,33 EUR netto/Monat; gewerblich nur mit Bezahloption | sehr niedrige Einstiegshürde, DIN-Bezug (ISO 6946, DIN 4108-3/-4) | keine freie Detailgeometrie; Feuchte nur Diffusion (Forumskritik: nicht für Innendämmung) | ja — [Preise](https://ubakus.de/en/abo/?type=Pdf); [EU-Plattform](https://build-up.ec.europa.eu/de/node/69386); [Forum](https://www.hausbau-forum.de/category/U/ubakus/) |
| **flixo** | 2D-Wärmebrücken, Fensterrahmen-U-Werte, frei gestaltbare Berichte | 2D | nein | Windows | Preise nicht öffentlich gefunden; Varianten Frame/Energy/Pro, Pro "expensive" | Berichte, Fenster-Workflows | "learning curve"; Psi-Werte nicht in der günstigen Frame-Variante (Stand 2018) | ja (Anbieter Infomind) — [PHA](https://passivehouseaccelerator.com/articles/flixo-a-learning-curve-worth-navigating); [baubook](https://www.baubook.info/en/tools/calculation-programmes/flixo) |
| **FEMM 4.2** | stationäre Wärmeleitung (plus Magnetik/Elektrostatik) | 2D/axisymmetrisch | nein | Windows | frei | robust, Lua-Skripting, kombinierte Strahlungs-/Konvektionsrandbedingung (Build 22.10.2023) | nur stationär, Alt-UI | sporadisch; letzter Build 22.10.2023 — [Download](https://femm.info/wiki/Download); [Heat-Flow-Tutorial](https://femm.info/wiki/HeatFlowTutorial) |
| **Agros2D / Agros Suite** | hp-FEM-Multiphysik (Wärme koppelbar mit Magnetfeld, Strukturmechanik) | 2D | nein | Desktop | GPL | adaptive hp-FEM, Kopplungen | Forschungs-UI | laut Wikipedia 4.0 vom 06.06.2025 — [Wikipedia](https://en.wikipedia.org/wiki/Agros2D) |
| **QuickField** | 2D-FEM (EM, Wärme, Spannung) | 2D (3D begrenzt) | nein | Windows | Student Edition gratis, auf 255 Knoten begrenzt; Version 7.0 | voll funktionsfähig bis auf Netzgröße | 255 Knoten reichen oft nicht für gute Netze | ja — [Student Edition](https://quickfield.com/free_soft.htm); [FAQ](https://quickfield.com/faq.htm) |
| **PICLS / PICLS Lite (Cradle/Hexagon)** | Echtzeit-PCB-Thermik in 2D-Oberfläche | 2D-Bedienung (Lagenaufbau) | ja: Bauteil verschieben → Temperatur sofort | Windows | PICLS Lite kostenlos; Vollversion kommerziell | Pre-/Postprozessor in einer 2D-Oberfläche; IDF 3.0, Gerber, Bohrdaten; Export nach scSTREAM/HeatDesigner | nur PCB, keine freie Geometrie/Strömung | ja — [Hexagon](https://hexagon.com/resources/resource-library/forms/picls-lite-free-download) (Snippet); [Cradle TH](https://cradle.co.th/picls-cradle-cfd) (Snippet) |
| **TRM (ADAM Research)** | PCB-Temperatur aus Strömen und Bauteilverlusten (elektro-thermisch) | 3D-Lagenmodell | nein | Windows, integriert in Pulsonix/eCADSTAR | Preis nur auf Anfrage | Gerber/Bohr-/Netzlisten-Import; Hersteller nennt ±5 % ggü. Thermokamera | nur PCB, kostenpflichtig | ja — [engineering.com](https://www.engineering.com/pulsonix-integrates-with-adam-researchs-trm-for-pcb-design/); [iconnect007](https://iconnect007.com/article/124774/combatting-thermal-challenges-with-trm-software/124777/pcb) (Snippets) |
| **KiCad Copper Thermal / KiCad Thermal Sim** | Temperaturanstieg von Leiterbahnen/Vias/Zonen aus RMS-Strömen; Heatmap im Board | 2D-Lagen | nein (Plugin-Lauf) | KiCad 10 | Open Source | CI-Kommando als Pass/Fail-Check | keine gekoppelte Strom-/Wärmelösung; jung (Thermal Sim: 1 Star, 16 Issues) | neu — [KiCad-Forum](https://forum.kicad.info/t/new-plugin-kicad-copper-thermal/72454); [poealex](https://awesome.ecosyste.ms/projects/github.com%2Fpoealex%2Fkicad_thermal_sim) (Snippets) |
| **Ansys Discovery 2026 R1** | GPU-"live solver": Struktur, Strömung, Thermik, CHT, Topologieoptimierung | 3D | ja: Geometrie ändern → Ergebnis sofort | Windows + dedizierte GPU | kein Listenpreis; Capterra nennt ab 3.000 USD/Jahr (unbestätigt); 30 Tage Test; in Ansys Student enthalten | Stand der Technik für "instant"; 2026 R1: CHT + Joule heating, Fluid Virtual Walls, Sensitivitätsanalyse, 3D-Response-Surface, One-Click-Optimierung, neue Dark/Light-Themes | 3D-CAD-Workflow, teuer, "high-end hardware", kein Web | ja — [Produktseite](https://ansys.synopsys.com/products/3d-design/ansys-discovery); [2026 R1](https://ansys.synopsys.com/blog/whats-new-ansys-discovery-2026-r1); [Capterra](https://www.capterra.com/p/245795/Ansys-Discovery/) |
| **COMSOL 6.4** | allgemeine Multiphysik-FEM, Application Builder/Compiler für Apps | 1D–3D | nein (Apps als vereinfachte Frontends) | Desktop/Server | kommerziell (Preis nicht erhoben) | 18.11.2025: NVIDIA-cuDSS-GPU-Direktlöser ("5x or greater" laut Hersteller), Chatbot-Fenster mit GPT-5/Claude/Gemini/DeepSeek | kein Echtzeit-Sandbox-Charakter | ja — [Release 6.4](https://comsol.com/release/6.4); [engineering.com](https://www.engineering.com/the-4-biggest-updates-in-comsol-multiphysics-6-4/) (Snippets) |
| **SimScale** | Cloud-CAE (CFD, CHT, FEA, EM) mit KI-Agent | 3D | nein (Cloud-Jobs), aber Agent automatisiert Setup | Web | Community-Plan gratis (bis 3000 Kernstunden, 10 Simulationen; GPU-/LBM-Löser nicht enthalten); Bezahlpläne "Request pricing" | seit 18.08.2026 KI-Agent auch für Community; API + MCP; >900.000 Nutzer | kein Echtzeit, 3D-CAD nötig | ja — [Autumn 2026](https://www.simscale.com/blog/whats-new-simscale-autumn-2026/); [Pricing](https://www.simscale.com/product/pricing/) (Snippet) |
| **The Powder Toy** | Falling-Sand-Sandbox mit Luftdruck/-geschwindigkeit, Wärme, Gravitation | 2D | ja, Echtzeit | Windows/Linux/macOS/Android, Steam | GPL-3.0, gratis | 5,4k Stars, Lua-API, Community-Saves mit Online-Upload; v99: verbesserte Wärmekonvektion bei "ambient heat" | keine realen Einheiten/Geometrie, Spielphysik | ja; 100.0.399 (Juni 2026) — [GitHub](https://github.com/The-Powder-Toy/The-Powder-Toy); [Steam-Patchnote](https://steamdb.info/patchnotes/16846910) (Snippet); [PortableApps](https://portableapps.com/node/81936) (Snippet) |
| **Sandspiel** | Falling-Sand im Browser mit Windsimulation, eigener Elemente-Editor | 2D | ja | Web (Rust→WASM + WebGL) | Open Source | Teilen von Kreationen, sofort spielbar | Spielphysik | Projekt von 2018/19 — [Making Sandspiel](https://maxbittker.com/making-sandspiel) (Snippet) |
| **Algodoo** | 2D-Mechanik-Sandbox (Zeichnen → Physik) | 2D | ja | Windows/macOS | gratis; v2.2.4 | Vorbild für "zeichnen und sofort spielen" | keine Wärme-/Strömungsfelder; Mobile eingestellt | geringe Aktivität — [Wikipedia](https://en.wikipedia.org/wiki/Algodoo) (Snippet) |
| **Physion** | 2D-Mechanik-Sandbox | 2D | ja | Web (Windows-Build nicht mehr gepflegt) | gratis | Algodoo-Alternative im Browser | keine Thermik | unklar — [tryengineering.org](https://tryengineering.org/tryengineering-community-resources/physion-free-physics-simulation-software) (Snippet) |
| **Falstad-Applets** | Ripple Tank, 2D-Elektrostatik, Gasmoleküle, Wärmekraftmaschine; "Thermal Camera Pictures" (keine Simulation) | 2D/3D | ja | Web (Java → überwiegend JavaScript) | gratis | sofortige, minimalistische Applets; CircuitJS per iframe einbettbar, Schaltung als URL-Parameter | kein Wärmeleitungs-/Strömungs-Applet in der Liste | ja — [falstad.com](https://www.falstad.com/mathphysics.html); [CircuitJS README](https://github.com/pfalstad/circuitjs1/blob/master/README.md) (Snippet) |
| **PhET** | kuratierte Einzel-Sims (u. a. "Energy Forms and Changes") | 2D | ja | Web (HTML5), App | Website gratis; kommerzielle Nutzung lizenzpflichtig | forschungsbasiertes Design, Übersetzungen | keine freie Modellierung/Geometrie | ja — [PhET Research](https://phet.colorado.edu/en/research); [Licensing](https://phet.colorado.edu/en/licensing/html) |
| **Wind Tunnel (Algorizk)** | Hindernisse zeichnen, Strömung beobachten | 2D | ja | iOS | Free/4,99 USD; "CFD powered by NUMECA" 9,99 EUR | Touch-Zeichnen | rein qualitativ; letzte Aktualisierung 2017 | kaum — [App Store](https://apps.apple.com/app/id381971296); [UT-Guide](https://utw11237.utweb.utexas.edu/?p=938) (Snippets) |
| **Flow Illustrator (Imperial College)** | Bild eines Körpers hochladen → Film der Umströmung; Standalone-Variante zeigt Strömung in Echtzeit | 2D | Server: nein; Standalone: ja | Web / Desktop | gratis | "Bild als Geometrie" | Status unklar, Warteschlange | unklar — [Imperial](https://www.imperial.ac.uk/aeronautics/fluiddynamics/FI/InteractiveFlowIllustrator.htm) (Snippet) |
| **Diabatix ColdStream** | Browser-Plattform für generatives Kühlkörperdesign (Topologieoptimierung) | 3D | nein (Cloud-Jobs) | Web | SourceForge nennt ab 4.000 EUR/Monat (unbestätigt) | Hersteller: bis 30 % bessere Kühlleistung | Enterprise-Preis | ja — [SourceForge](https://www.sourceforge.net/software/product/Diabatix-ColdStream); [engineering.com](https://www.engineering.com/?p=21425) (Snippets) |
| **ToffeeX** | physikgetriebene Topologieoptimierung Thermo-Fluid, Plug-in für Ansys Discovery | 3D | nein | Cloud/Plug-in | kein Preis gefunden | Cold-Plate-Fallstudie (Hersteller) | Enterprise | ja — [Ansys Developer](https://developer.ansys.com/app/toffeex/toffeex-discovery-plug/1-07) (Snippet) |

#### 1c. Echtzeit-/KI-beschleunigte Simulation 2024–2026 (Markttrend)

- Ansys Discovery bewirbt einen GPU-"live solver" mit "instantaneous results"; Live-Geometrieänderungen mit sofortigem Ergebnis-Feedback und schnelle Parameterstudien. — [Ansys Discovery](https://ansys.synopsys.com/products/3d-design/ansys-discovery)
- Discovery 2026 R1 (Blog vom 20.03.2026): CHT mit Joule-Erwärmung (Busbars, Sicherungen, Leiterbahnen; freie und erzwungene Konvektion), "Fluid virtual walls" zur GPU-Speicherersparnis, Sensitivitätsmatrix, 3D-Response-Surface, One-Click-Optimierung, überarbeitete Dark-/Light-Themes, Ein-Klick-Übergabe an Icepak/Mechanical. — [Ansys-Blog](https://ansys.synopsys.com/blog/whats-new-ansys-discovery-2026-r1)
- Der Discovery-Solver läuft nun auch auf AMD-Radeon-Karten (ROCm/HIP) (Snippet). — [AMD Case Study](https://www.amd.com/en/resources/case-studies/ansys.html)
- Nutzerkritik an Discovery: hoher Preis ("more than doubled" beim Wechsel von Discovery Ultimate), "high-end hardware requirements" (Snippets). — [Ansys-Forum](https://innovationspace.ansys.com/forum/forums/topic/about-subscription-fee); [Capterra AU](https://www.capterra.com.au/reviews/210124/ansys-discovery)
- NVIDIA "Omniverse Blueprint for real-time CAE digital twins": Referenz-Workflow aus CUDA-X-Lösern, PhysicsNeMo-Surrogaten (DoMINO-Modell als NIM) und Omniverse-Rendering; Ansys und Luminary Cloud als erste Anwender (Snippet). — [NVIDIA News](https://nvidianews.nvidia.com/news/nvidia-announces-omniverse-real-time-physics-digital-twins-with-industry-software-leaders); [NVIDIA Developer Blog](https://developer.nvidia.com/blog/rapidly-create-real-time-physics-digital-twins-with-nvidia-omniverse-blueprints)
- Luminary Cloud: 72 Mio. USD Series B (Sept 2025) für "Physics AI" (Snippet). — [SiliconANGLE](https://siliconangle.com/2025/09/15/luminary-cloud-raises-72m-advance-ai-driven-physical-product-design/)
- Navier AI: laut CB Insights 5,6 Mio. USD Seed am 15.12.2025 (Y Combinator u. a.) (Snippet, Aggregator). — [CB Insights](https://www.cbinsights.com/company/navier-ai/financials)
- PhysicsX: Quellenlage widersprüchlich — CB Insights nennt Series B-II 20 Mio. USD (19.11.2025), SiliconANGLE eine 300-Mio.-USD-Runde (08.06.2026), ein Futurum-Artikel nennt im Text 32 Mio. USD; nicht gegen Primärquelle geprüft. — [CB Insights](https://www.cbinsights.com/company/physicsx/financials); [Futurum](https://futurumgroup.com/insights/physicsx-secures-300m-to-propel-ai-driven-industrial-engineering-forward/)
- SimScale: KI-Agent liest/ändert Netz-Einstellungen, orchestriert Netzunabhängigkeitsstudien, extrahiert Ergebniswerte (z. B. Maximaltemperatur auf einer Fläche), ist per API und MCP ansprechbar; "Physics AI" kann auf Fremddaten (VTK, MED, XDMF) trainiert werden. — [SimScale Autumn 2026](https://www.simscale.com/blog/whats-new-simscale-autumn-2026/)
- SimScale veröffentlichte bereits 2018 einen GPU-LBM-Löser (Pacefish) im Web-Workflow, aber cloud-gehostet (Snippet). — [Digital Engineering](https://www.digitalengineering247.com/article/simscale-releases-a-gpu-based-lattice-boltzmann-solver/cfd)

### Inferences
- Der wichtigste "Wettbewerber" ist Energy2D 2.0 selbst: Web, KI-Generierung, Galerie und Share-Links sind dort bereits vorhanden. Ein Nachfolgeprojekt kann sich daher nicht über "läuft im Browser + KI" differenzieren, sondern über (a) GPU-Performance/Auflösung, (b) quantitative Belastbarkeit mit realen Einheiten und Validierungsfällen, (c) Ingenieur-Auswertungen (Bauphysik, Elektronik), (d) Offline-/Desktop-Fähigkeit und offene Lizenz, (e) deutschsprachige Norm-Workflows.
- Die Tools zerfallen in drei Lager, zwischen denen eine Lücke klafft: (1) verspielte Sandboxes ohne reale Einheiten (Powder Toy, Sandspiel, Wind-Tunnel-Apps), (2) normorientierte stationäre 2D-Wärmebrückenprogramme mit schwerfälliger Bedienung (THERM, flixo, HEAT2, HTflux), (3) teure 3D-Echtzeit-GPU-Werkzeuge (Discovery). Ein 2D-Tool mit Discovery-artiger Sofortrückmeldung, aber THERM-artigen Auswertungen existiert in den Funden nicht.
- Die 2025/26 aufgetauchten WebGPU-Projekte (Polymère, Circuit Nova, WindSim, AeroDyn) sind durchweg Einzel-/Studierendenprojekte ohne erkennbare Nutzerbasis oder Validierung; technisch zeigen sie aber, dass LBM/CHT per WebGPU-Compute im Browser mit interaktiven Bildraten machbar ist.
- PICLS belegt, dass "Bauteil verschieben → Temperatur ändert sich sofort" in 2D für Elektronik-Designer ein eigenständiges Verkaufsargument ist; ein freies, geometrisch offenes Pendant fehlt (Circuit Nova ist ein Prototyp ohne Materialmodell).

### Gaps
- Nicht recherchiert bzw. nicht verifiziert (kein belastbarer Quellenabruf in dieser Runde): AnTherm, Psi-Therm, Dämmwerk, TRISCO/BISCO (Physibel), Mirage, Frame Simulator, Solido, Elmer GUI, FreeFEM, Autodesk CFD, SOLIDWORKS Flow Simulation, Simcenter, SimFlow, CONSELF, AirShaper, nTop, Altair SimLab/Inspire, Dassault-Instant-Tools, Neural Concept, oPhysics, myPhysicsLab, SimPHY, Interactive Thermodynamics, Vizimag, FlowSquare, Noita. Für AnTherm/Psi-Therm/Dämmwerk und flixo wurden keine öffentlichen Preise gefunden ([Suche ohne Preistreffer, z. B. baulinks 2012 zu Psi-Therm](https://www.baulinks.de/bausoftware/2012/0014.php4)).
- Energy2D 2.0: Konto-Pflicht, Preismodell, Technologie (WebGL/WebGPU/Backend), Open-Source-Status, Mehrsprachigkeit und Funktionsumfang der "agentic AI" sind auf den abrufbaren Seiten nicht dokumentiert (die App-Seite ist eine SPA und lieferte nur den Titel "Energy2D: Creating Your Own Computational Experiments": [energy2d.intofuture.org](https://energy2d.intofuture.org/)). Das sollte vor der Positionierung manuell geprüft werden.
- Ansys Discovery: kein offizieller Preis; die 3.000 USD/Jahr stammen von einem Aggregator. Details zum "Explore"-Modus wurden nur indirekt über eine Hilfeseite bestätigt, die "Explore stage" und "Refine stage using the LiveGX solver" nennt ([Ansys Help v261](https://ansyshelp.ansys.com/public/views/secured/corp/v261/en/installation/win_addlprereqs.html), Snippet).
- PICLS: Hexagon-Seite war nicht direkt abrufbar (HTTP 403); Angaben stammen aus Such-Snippets. Preis der Vollversion unbekannt.
- THERM: ob nach der 8.1.30-Beta (13.08.2025) eine stabile 8.1 erschienen ist, wurde nicht bestätigt.
- HTflux: Versionsnummer, Betriebssystem und UI-Sprachen stehen nicht auf den abgerufenen Seiten.
- Keine verlässlichen Reddit-Threads (r/CFD, r/buildingscience, r/AskEngineers) gefunden; die Websuche lieferte keine Reddit-Treffer.

---

## 2. Welche Features und Ideen lohnen die Übernahme? (Feature-Katalog mit Nutzen, Aufwand, Präzedenz)

### Takeaway
Die höchste Differenzierung bei vertretbarem Aufwand liegt in der Kombination "Energy2D-Sofortigkeit + HTflux/HEAT2-Auswertungen": DXF/Bild-Import mit Material-Zuordnung, durchsuchbare Materialbibliothek, Psi/U/fRsi-Werkzeuge, Wärmestrom-Integration über Linien, Report/CSV/Video-Export und Share-Links. KI-Modellerzeugung, Skripting-API und Parameterstudien sind 2026 bei Energy2D 2.0, SimScale, COMSOL und Discovery bereits Standard-Erwartung, nicht mehr Alleinstellungsmerkmal.

### Cited Findings

Legende: Nutzen = H/M/L je Zielgruppe (S = Schule/Studium, B = Bauphysik, E = Elektronik/Maker, I = Ingenieure allgemein). Aufwand = S (Tage), M (1–3 Wochen), L (1–2 Monate), XL (> 2 Monate). Nutzen/Aufwand sind eigene Schätzungen; die Präzedenz-Spalte ist belegt.

#### 2a. Modellierung

| Feature | Nutzen | Aufwand | Präzedenz / Quelle |
|---|---|---|---|
| Objekte direkt im Spielfeld greifen und ziehen; Werkzeugkasten per Drag statt Modus-Umschaltung | H (alle) | M | PhET-Interviews: alle Studierenden klickten zuerst das Objekt im Spielfeld an; modusbasierte Erstversion von CCK konnte keiner von vier bedienen — [PhET Part II](https://phet.colorado.edu/publications/archive/PhET%20Interview%20Paper%20Part%20II.htm) |
| Vertex-Editing (Eckpunkte verschieben) | H (B, I) | M | HTflux: "vertex-moving for geometry editing" — [HTflux Features](https://www.htflux.com/en/features/) |
| DXF-Import mit Layer→Material-Wizard | H (B) | L | HTflux: DXF aus AutoCAD/ArchiCAD/SketchUp, Wizard weist Materialien nach Layernamen zu — [HTflux Features](https://www.htflux.com/en/features/) |
| Robuster DXF-Import (alle DXF-Versionen, Polylinien/Layer, Zoom) | H (B) | L | THERM-Nutzer: Underlay "totally messed up", gelöschte CAD-Teile erscheinen weiter, Workaround "als AutoCAD R12 speichern" — [LBNL-THERM-Gruppe](https://groups.google.com/g/LBNL-THERM/c/t565R_sRYsI) (Snippet) |
| Import von DWG/SVG/Bitmap (JPG/PNG/BMP) als Geometrie bzw. Unterlage | M–H (B, S) | M (SVG/Bild), XL (DWG) | HEAT2 importiert DWG, DXF, SVG, PLT, JPG, BMP, PNG — [HEAT2](https://buildingphysics.com/heat2-3/) |
| "Bild als Geometrie" (Foto/Skizze hochladen → Körper) | M (S, E) | M | Flow Illustrator: Bild eines Körpers hochladen → Strömungsfilm — [Imperial](https://www.imperial.ac.uk/aeronautics/fluiddynamics/FI/InteractiveFlowIllustrator.htm) (Snippet) |
| Durchsuchbare, erweiterbare Online-Materialdatenbank; eigene Materialien | H (alle) | M | HTflux: online, synchronisiert, erweiterbar — [HTflux Features](https://www.htflux.com/en/features/); WUFI 2D: ~600 Materialien, mehrsprachig, benutzerdefinierbar — [WUFI 2D](https://wufi.de/en/software/wufi-2d/) |
| Norm-Materialkennwerte (DIN 4108-4, DIN EN ISO 10456) | H (B, DACH) | M (Datenpflege, Lizenzfragen) | ubakus PDF-Plan nennt Materialien aus DIN 4108-4 und ISO 10456 — [ubakus](https://ubakus.de/en/abo/?type=Pdf) |
| Temperaturabhängige Materialeigenschaften | M (I, E) | M | SimScale Herbst 2026: temperaturabhängige Materialeigenschaften (Marc) — [SimScale](https://www.simscale.com/blog/whats-new-simscale-autumn-2026/) |
| Parametrische Maße / Parameter als Variablen | M (I) | L | Discovery: "rapid parametric studies"; automatische Maße in Skizzen (2026 R1) — [Ansys-Blog](https://ansys.synopsys.com/blog/whats-new-ansys-discovery-2026-r1) |
| Verglasungs-/Isolierglas-Assistent (Glas, Gas, Beschichtung, Abstandhalter nach EN 673) | M (B) | M | HTflux Glazing/IGU-Tool — [HTflux Features](https://www.htflux.com/en/features/) |
| KiCad-PCB-Import (Kupferlagen als Geometrie) | H (E) | L | Circuit Nova: `.kicad_pcb` Import/Export — [CircuitNova](https://siwel-cg.github.io/siwel.cg_websiteV1/projects/CircuitNova.html); PICLS: IDF 3.0, Gerber, Bohrdaten — [Hexagon](https://hexagon.com/resources/resource-library/forms/picls-lite-free-download) (Snippet) |
| IFC-Import (Schnitt aus BIM) | L–M (B) | XL | Polymère: IFC → GPU-Voxelisierung — [McNeel-Forum](https://discourse.mcneel.com/t/real-time-webgpu-cfd-thermal-simulator-feedback-wanted/216120) |
| Vorlagen-/Beispielgalerie (kuratiert, thematisch) | H (S, alle) | M (Inhalte) | Energy2D 2.0: "300+ examples" — [IFI](https://intofuture.org/energy2d.html); Powder Toy: tausende Community-Saves — [GitHub](https://github.com/The-Powder-Toy/The-Powder-Toy) |
| Eigener "Element/Material-Editor" für spielerische Erweiterung | L–M (S) | M | Sandspiel: Custom element maker — [Wikipedia Falling-sand](https://en.wikipedia.org/wiki/Falling-sand_game) (Snippet) |

#### 2b. Randbedingungen und Geräte

| Feature | Nutzen | Aufwand | Präzedenz / Quelle |
|---|---|---|---|
| Wärmequellen/-senken per Klick (Fußboden-, Wand-, Scheibenheizung) | H (B, S) | S | HTflux: "Heat sources/sinks ... in a few clicks" (PRO) — [HTflux Features](https://www.htflux.com/en/features/) |
| Zeitprofile für Randtemperaturen (synthetisch oder Tabelle) | H (B, I) | M | HTflux transient: "synthetic or table-based temperature profiles" — [HTflux Features](https://www.htflux.com/en/features/) |
| Klimadaten-Import (TRNSYS, DOE, METEONORM, TMY2; analog EPW/DWD-TRY) | M–H (B) | M | HEAT2 importiert Klimadaten aus TRNSYS, DOE, METEONORM, TMY2 — [HEAT2](https://buildingphysics.com/heat2-3/); WUFI 2D: Klimadaten für ~149 Orte — [WUFI 2D](https://wufi.de/en/software/wufi-2d/) |
| Kombinierte Konvektions-/Strahlungs-/Fluss-Randbedingung | M (I) | S–M | FEMM-Build 22.10.2023 — [FEMM](https://femm.info/wiki/Download) (Snippet) |
| Joule-Erwärmung aus Stromdichte (Busbars, Leiterbahnen, Sicherungen) | H (E) | L | Discovery 2026 R1: CHT + Joule heating — [Ansys-Blog](https://ansys.synopsys.com/blog/whats-new-ansys-discovery-2026-r1); Energy2D-2.0-Beispiel "Joule heating" — [IFI](https://intofuture.org/energy2d.html); KiCad Copper Thermal (RMS-Ströme → Temperaturanstieg) — [KiCad-Forum](https://forum.kicad.info/t/new-plugin-kicad-copper-thermal/72454) |
| Thermoelektrik (Peltier/Seebeck/Thomson) | M (E, S) | L | Energy2D-2.0-Beispiele — [IFI](https://intofuture.org/energy2d.html) |
| "Virtuelle Wand" (ideal leitend/ideal isolierend, ohne dünne Zellen) | M (I, E) | M | Discovery 2026 R1 "Fluid virtual walls" — [Ansys-Blog](https://ansys.synopsys.com/blog/whats-new-ansys-discovery-2026-r1) |
| Sonne/Solarstrahlung, konzentrierende Optik | M (S, B) | L | Energy2D-2.0-Beispiele "Concentrated solar power", "Solar updraft tower" — [IFI](https://intofuture.org/energy2d.html) |
| Bewegte/rotierende Körper, Mehrkörper-Mechanik gekoppelt mit Wärme (Reibungs-, Stoßerwärmung) | M (S) | XL | Energy2D-2.0-Beispiele "Friction heating", "Collision heating", Mechanismen — [IFI](https://intofuture.org/energy2d.html) |

#### 2c. Messen und Auswerten

| Feature | Nutzen | Aufwand | Präzedenz / Quelle |
|---|---|---|---|
| Psi-Wert-Werkzeug "mit wenigen Klicks" | H (B) | M | HTflux Psi-value tool — [HTflux Features](https://www.htflux.com/en/features/) |
| U-/R-Wert-Werkzeug für homogene und inhomogene Aufbauten | H (B) | M | HTflux — [HTflux Features](https://www.htflux.com/en/features/); ubakus (ISO 6946) — [ubakus](https://ubakus.de/en/abo/?type=Pdf) |
| fRsi / minimale Oberflächentemperatur, Temperatur-Extrema | H (B) | S–M | HTflux: Mess- und Report-Tools für Wärmestrom, U, Psi, fRsi, Temperatur-Extrema — [HTflux](https://www.htflux.com/en/) |
| Tauwasser-/Kondensationsanalyse auf 2D-Geometrie (Glaser 2D) | H (B) | L | HTflux GLASER 2D — [HTflux](https://www.htflux.com/en/) |
| Klimarechner (Taupunkt, Dampfdruck, rel. Feuchte) als Mini-Tool | M (B, S) | S | HTflux "Climate calculator" — [HTflux Features](https://www.htflux.com/en/features/) |
| Validierungsfälle nach EN ISO 10211 (Anhang A) und EN ISO 10077-2 mitliefern | H (B; Glaubwürdigkeit) | M | HEAT2 (10211:2007 beide 2D-Fälle, alle 10 Fälle 10077-2) — [HEAT2](https://buildingphysics.com/heat2-3/); HTflux validiert nach 10077-2 und 10211 — [HTflux](https://www.htflux.com/en/) |
| Zeitreihen von Wärmestrom und Temperatur | H (alle) | S–M | HTflux transient: zeitabhängiger Wärmestrom und Temperatur — [HTflux Features](https://www.htflux.com/en/features/) |
| Thermische Speicherfähigkeit / Wärmekapazitäts-Auswertung | M (B) | M | HTflux PRO: "thermal-mass calculation" — [HTflux Downloads](https://www.htflux.com/en/downloads/) |
| Ergebnis-Abfrage in natürlicher Sprache ("max. Temperatur auf Fläche X") | M (I, S) | M | SimScale-Agent liest Ergebnisdateien und liefert z. B. Maximaltemperatur auf einer Fläche — [SimScale](https://www.simscale.com/blog/whats-new-simscale-autumn-2026/) |
| Sensitivitätsanalyse, Response-Surface, One-Click-Optimierung | M–H (I) | L | Discovery 2026 R1 — [Ansys-Blog](https://ansys.synopsys.com/blog/whats-new-ansys-discovery-2026-r1) |
| Automatische Netz-/Gitterunabhängigkeitsstudie | M (I) | M | SimScale-Agent orchestriert Mesh-Independence-Studie — [SimScale](https://www.simscale.com/blog/whats-new-simscale-autumn-2026/) |
| PDF-Report (Ansichten, Material- und Randbedingungstabellen, Projekt-/Kundendaten) | H (B) | M | HTflux Reports — [HTflux Features](https://www.htflux.com/en/features/); flixo "frei gestaltbare Berichte" — [baubook](https://www.baubook.info/en/tools/calculation-programmes/flixo) (Snippet) |
| Export: Bilder in wählbarer Auflösung, hochauflösendes Video | H (alle) | S–M | HTflux Bild-/Videoexport — [HTflux Features](https://www.htflux.com/en/features/) |
| Export: Diagrammdaten als Text/Excel/HTML/XML | M (I) | S | HEAT2 — [HEAT2](https://buildingphysics.com/heat2-3/) |
| Export: VTK für ParaView | L–M (I) | S | SimScale Physics AI akzeptiert VTK/MED/XDMF (Format-Präzedenz) — [SimScale](https://www.simscale.com/blog/whats-new-simscale-autumn-2026/) |
| Pass/Fail-Check im CI (thermische Regel als Test) | M (E) | M | KiCad Copper Thermal: CI-Kommando als Pass/Fail — [KiCad-Forum](https://forum.kicad.info/t/new-plugin-kicad-copper-thermal/72454) (Snippet) |
| Thermischer Komfort (PMV/PPD nach ISO 7730) | M (B) | M | Polymère — [McNeel-Forum](https://discourse.mcneel.com/t/real-time-webgpu-cfd-thermal-simulator-feedback-wanted/216120) |
| Übergabe an "große" Werkzeuge (Export Setup/Ergebnis) | L–M (I) | M | Discovery → Icepak/Mechanical; PICLS → scSTREAM/HeatDesigner — [Ansys-Blog](https://ansys.synopsys.com/blog/whats-new-ansys-discovery-2026-r1); [Hexagon](https://hexagon.com/resources/resource-library/forms/picls-lite-free-download) (Snippet) |

#### 2d. Visualisierung

| Feature | Nutzen | Aufwand | Präzedenz / Quelle |
|---|---|---|---|
| Ansichten Material / Temperatur / Wärmestrom / Feuchte / Dampfstrom umschaltbar | H (alle) | M | HTflux result views — [HTflux](https://www.htflux.com/en/) |
| Isothermen, Wärmestrom-Pfeilfelder, Netz-/Randbedingungsanzeige | H (alle) | S–M | HEAT2 Post-Processing — [HEAT2](https://buildingphysics.com/heat2-3/) |
| Leicht umschaltbare Mehrfachdarstellungen (z. B. Feld vs. Teilchen/Tracer) | H (S) | M | PhET: Umschalten Photon-/Strahlansicht half beim Verknüpfen — [PhET Part I](https://phet.colorado.edu/publications/archive/PhET%20interview%20Paper%20Part%20I.htm) |
| Legende auf sichtbare Teile skalieren; eigene Farben für Out-of-Range | M (I) | S | SimScale Herbst 2026 — [SimScale](https://www.simscale.com/blog/whats-new-simscale-autumn-2026/) |
| IR-Kamera-Look / Vergleich mit echten Thermografien | M–H (S, B) | S (Colormap), M (Overlay) | Energy2D-README: "Comparison with infrared imaging" — [GitHub](https://github.com/Institute-for-Future-Intelligence/multiphysics); Falstad "Thermal Camera Pictures" — [falstad.com](https://www.falstad.com/mathphysics.html); FLIR-Unterrichtsexperimente (Metall vs. Holz, Reibung, Becher/Isolierung) — [FLIR Magazine Aug 2026](https://magazine.flir.com/innovate-and-inspire/august2026en/thermal-imaging-in-the-classroom) |
| Kontrastreiche Dark-/Light-Themes | M (alle) | S | Discovery 2026 R1 — [Ansys-Blog](https://ansys.synopsys.com/blog/whats-new-ansys-discovery-2026-r1) |
| "WUFI-Filme": animierte zeitliche/räumliche Ergebnisse | M (B) | S | WUFI 2D — [WUFI 2D](https://wufi.de/en/software/wufi-2d/) |
| Druck-/Geschwindigkeitsfeld, Auftrieb/Drag-Kennwerte | M (S, I) | M | Powder Toy simuliert Luftdruck und -geschwindigkeit — [GitHub](https://github.com/The-Powder-Toy/The-Powder-Toy); Lattice meldet Drag/Lift — [Lattice Docs](https://fluid-sim-frontend.vercel.app/docs) (Snippet) |

#### 2e. Lernen und Teilen

| Feature | Nutzen | Aufwand | Präzedenz / Quelle |
|---|---|---|---|
| Share-by-Link (Permalink je Modell) | H (alle) | M (Backend) bzw. S (Zustand in URL) | Energy2D 2.0 `view/<ID>` — [IFI](https://intofuture.org/energy2d.html); CircuitJS: komprimierter Zustand als URL-Parameter — [Obsidian-CircuitJS](https://community.obsidian.md/plugins/obsidian-circuitjs) (Snippet) |
| Einbetten per iframe (Websites, LMS/Moodle) | H (S) | S | CircuitJS-README: iframe mit Vollbild-Version als `src` — [GitHub](https://github.com/pfalstad/circuitjs1/blob/master/README.md) (Snippet) |
| Veröffentlichte Lern-"Aktivitäten" (Simulation + Fragen) und Aktivitäten-Galerie | H (S) | L | Energy2D 2.0: Sample activity, Published activities — [IFI](https://intofuture.org/energy2d.html) |
| KI-Entwurf von Lernaktivitäten | M (S, Lehrkräfte) | M | Energy2D 2.0 "draft learning activities" — [IFI](https://intofuture.org/energy2d.html) |
| Community-Upload und -Browser | M (S, Maker) | L | Powder Toy: Saves hochladen/browsen (Konto nötig) — [GitHub](https://github.com/The-Powder-Toy/The-Powder-Toy) |
| Anpassbare/konfigurierbare Sim-Varianten für Lehrkräfte, Integration, Assessment | M (S) | L | PhET-iO: "Customize, Integrate, Assess" — [PhET-iO](https://phet-io.colorado.edu/) |
| Läuft ohne Installation auf Chromebooks | H (S) | (Architekturentscheidung) | PhET: Chromebooks unterstützen kein Java; 57 Java-Sims mussten per CheerpJ browserfähig gemacht werden — [PhET Help](https://phet.colorado.edu/en/help-center/running-sims/chromebook); [CheerpJ](https://cheerpj.com/cheerpj-brings-phets-free-education-java-simulations-to-the-web/) (Snippets) |
| Mehrsprachige UI (DE/EN, weitere) | H (DACH, international) | M | WUFI 2D: UI in zehn Sprachen, Materialdatenbank mehrsprachig — [WUFI 2D](https://wufi.de/en/software/wufi-2d/); HTflux-Website DE/EN — [HTflux](https://www.htflux.com/en/) |
| Hausaufgaben-/Kursmaterial: Simulation prüft Annahmen von Handrechnungen | M (S, Hochschule) | S (Inhalte) | Utah State: Heat-Transfer-Hausaufgaben mit Energy2D — [USU OER](https://digitalcommons.usu.edu/oer_course/3) (Snippet) |

#### 2f. Automatisierung und KI

| Feature | Nutzen | Aufwand | Präzedenz / Quelle |
|---|---|---|---|
| Modell per natürlicher Sprache erzeugen | M–H (S, Einsteiger) | L | Energy2D 2.0 "generate playful simulations" — [IFI](https://intofuture.org/energy2d.html); SimScale-Agent (seit 18.08.2026 für alle Community-Nutzer) — [SimScale Press](https://www.simscale.com/press/engineering-ai-agent-open-to-community/) (Snippet) |
| Chatbot mit wählbarem LLM (BYO-Key: GPT, Claude, Gemini, DeepSeek, OpenAI-kompatibel), zuerst Handbuch konsultieren | M (alle) | M | COMSOL 6.4 Chatbot-Fenster — [engineering.com](https://www.engineering.com/the-4-biggest-updates-in-comsol-multiphysics-6-4/) (Snippet) |
| Agent-Zugriff über API und MCP | M (I, Entwickler) | M | SimScale: Agent per API und MCP — [SimScale](https://www.simscale.com/blog/whats-new-simscale-autumn-2026/) |
| Skript-API | H (I, Hochschule) | M–L | Energy2D 2.0 Script documentation — [IFI](https://intofuture.org/energy2d.html); Powder Toy Lua-API — [GitHub](https://github.com/The-Powder-Toy/The-Powder-Toy) |
| Rechenkern als eigenständiges Paket (Headless, in jeder JS-Umgebung nutzbar) | M (Entwickler) | M | hotstuff: Kern-Mathematik als Paket `hotstuff-network` — [GitHub](https://github.com/robinovitch61/hotstuff) |
| Stabiles, rückwärtskompatibles Modellformat | H (alle) | S (Disziplin) | hotstuff: Modellformat soll rückwärtskompatibel bleiben — [GitHub](https://github.com/robinovitch61/hotstuff); THERM 8.1: neues THMZ-Format (gezippte XML-Bibliotheken) — [LBNL](https://windows.lbl.gov/window-81-therm-81-beta-releases) |
| Topologieoptimierung / generatives Kühlkörper-Design | M (E, I) – "Wow"-Faktor | XL | Diabatix ColdStream (Browser), ToffeeX; Discovery "real-time topology optimization" — [Diabatix](https://www.diabatix.com/technology/topology-optimization) (Snippet); [Ansys Discovery](https://ansys.synopsys.com/products/3d-design/ansys-discovery) |
| KI-Surrogat für Sofortvorhersage | L (für 2D; GPU-Löser ist ohnehin schnell) | XL | NVIDIA Blueprint/PhysicsNeMo; SimScale Physics AI — [NVIDIA](https://developer.nvidia.com/blog/rapidly-create-real-time-physics-digital-twins-with-nvidia-omniverse-blueprints); [SimScale](https://www.simscale.com/blog/whats-new-simscale-autumn-2026/) |

#### 2g. Erweiterte Physik

| Feature | Nutzen | Aufwand | Präzedenz / Quelle |
|---|---|---|---|
| Phasenwechsel (Schmelzen/Erstarren, PCM) | M–H (S, I) | L | Energy2D-2.0-Beispiele "Phase change", "Ice melting in water" — [IFI](https://intofuture.org/energy2d.html) |
| Transiente Feuchte + Wärme | H (B) | XL | THERM 8.1.30 Beta: "Transient moisture and thermal modeling" — [LBNL](https://windows.lbl.gov/window-81-therm-81-beta-releases); WUFI 2D — [WUFI 2D](https://wufi.de/en/software/wufi-2d/) |
| Dampfdiffusion stationär (Glaser 2D) als Einstieg | H (B) | L | HTflux — [HTflux](https://www.htflux.com/en/) |
| Achsensymmetrie / radialsymmetrische Quellen (Quasi-3D) | M (I, B) | M | WUFI 2D: radialsymmetrische Linienquellen → 3D-Ergebnisse — [WUFI 2D](https://wufi.de/en/software/wufi-2d/) |
| Thermo-mechanische Kopplung (Wärmedehnung/-spannung) | L–M (I) | XL | Agros2D: Strukturmechanik koppelbar mit Wärme — [Wikipedia](https://en.wikipedia.org/wiki/Agros2D) (Snippet); Discovery → Mechanical — [Ansys-Blog](https://ansys.synopsys.com/blog/whats-new-ansys-discovery-2026-r1) |
| Induktionserwärmung (Magnetfeld + Wärme) | L (I) | XL | Agros2D — [Wikipedia](https://en.wikipedia.org/wiki/Agros2D) (Snippet) |
| Chemische Reaktion/Verbrennung, Ionentransport, MHD | L–M (S) | XL | Energy2D-2.0-Beispiele — [IFI](https://intofuture.org/energy2d.html) |
| Raumakustik als Zusatzphysik | L | XL | Polymère (3D-FDTD) — [McNeel-Forum](https://discourse.mcneel.com/t/real-time-webgpu-cfd-thermal-simulator-feedback-wanted/216120) |

### Inferences
- "Must-have"-Kern für Akzeptanz jenseits der Schule (aus HTflux/HEAT2/THERM abgeleitet): reale Einheiten und Maße, Materialbibliothek, DXF/Bild-Unterlage, Linien-Wärmestrom (W/m), U/Psi/fRsi, Stationär-Löser, Report/Export. Diese Features sind einzeln nur S–L, liefern aber zusammen den Schritt vom "teaching tool not usable for actual work" zum Arbeitswerkzeug.
- Ein robuster DXF-Import ist ein überproportional wirksames Differenzierungsmerkmal, weil genau dort der kostenlose Platzhirsch THERM seit über zehn Jahren dokumentierte Schmerzen verursacht und LBNL keine UI-Modernisierung finanzieren kann.
- KI-Features sollten als "BYO-Key"-Chat mit Werkzeugzugriff auf dieselbe Skript-API gebaut werden (ein Mechanismus für Skripting, Agent, MCP und Natural-Language-Modellbau), statt als separate Funktion; das entspricht dem Muster bei COMSOL (wählbares LLM) und SimScale (API + MCP).
- Für die Bauphysik ist "Glaser 2D zuerst, volle Hygrothermik später" ein sinnvoller Stufenplan: HTflux verkauft genau diese Zwischenstufe erfolgreich, während volle transiente Feuchte (WUFI 2D, Delphin, THERM-8.1-Beta) Expertenwerkzeuge mit Schulungsbedarf sind.
- Topologieoptimierung in 2D wäre ein starker Demo-/Marketing-Effekt (Enterprise-Tools kosten laut Aggregator vierstellig pro Monat), ist aber kein Kernbedarf der Zielgruppen und sollte als späte Ausbaustufe geplant werden.
- Kein belegter Präzedenzfall wurde gefunden für: A/B-Split-Screen-Vergleich zweier Varianten, AR-Overlay, Mehrbenutzer-Klassenraum-Sessions, Live-Sensor-Kopplung, Wärmepumpen-/COP-Bausteine, Ventilator-/Thermostat-/PID-Bausteine in den Wettbewerbs-Tools (Energy2Ds eigene Thermostate/Lüfter deckt die Energy2D-Inventur der anderen Rechercheure ab). Diese Ideen bleiben plausibel, sind hier aber nicht quellengestützt.

### Gaps
- Für Schlierenansicht, Nusselt-Zahl-Auswertung, Wärmewiderstand von Kühlkörpern (Rth), Unsicherheits-/Monte-Carlo-Analyse, DWD-TRY/EPW-Import im Speziellen, GEG-/DIN-4108-Beiblatt-2-Gleichwertigkeitsnachweis-Workflow und AR wurden keine konkreten Präzedenz-Quellen abgerufen.
- Welche Energy2D-Beispiele "am beliebtesten" sind, ist nicht belegt; die IFI-Seite hebt ca. 40 Beispiele hervor (u. a. Konduktion/Konvektion/Strahlung, Rayleigh-Bénard, Kármán-Wirbelstraße, Wärmebrücken), nennt aber keine Nutzungszahlen ([IFI](https://intofuture.org/energy2d.html)).
- PhET-iO-Details (Datenlogging, Presets, PhET Studio, LMS) standen nicht auf der abgerufenen Teaser-Seite ([phet-io.colorado.edu](https://phet-io.colorado.edu/)).
- HTflux: Ob Hohlraum-Strahlungsmodelle (EN ISO 10077-2-Lufträume) und Bild-/PDF-Import vorhanden sind, steht nicht auf den abgerufenen Seiten.

---

## 3. Nutzerbedürfnisse, Schmerzpunkte und Lernwirksamkeit: Was wollen Lehrkräfte, Studierende und Praktiker?

### Takeaway
Praktiker wollen ein kostenloses bzw. günstiges, benutzerfreundliches Werkzeug, das für echte Projekte taugt (nicht nur Lehre); ihre Hauptschmerzen sind Preis, Lernkurve und Geometrie-Import. Für die Lehre zeigt die Forschung: Simulationen wirken im Mittel positiv, und zwar vor allem durch Interaktivität mit sofortiger Rückmeldung, implizite Führung durch Affordanzen/Constraints, minimale Texte und Realweltbezug; Achtung: Lernende vertrauen Simulationen fast blind, falsche Defaults erzeugen falsches Wissen.

### Cited Findings

#### 3a. Praktiker (Bauphysik, Elektronik, Ingenieure)
- OSArch (2021–2023): Gesucht werden freie Alternativen zu THERM und HEAT2/HEAT3; kommerzielle 2D/3D-Wärmebrückentools seien "surprisingly expensive"; OpenFOAM (chtMultiRegionFoam) könne THERM ersetzen, "but lacks interface". — [community.osarch.org](https://community.osarch.org/discussion/comment/5752/)
- OSArch: Energy2D sei für Detailstudien, nicht für ganze Gebäude geeignet; ein Nutzer schlägt vor, "a new, user-friendly Energy2D" zu unterstützen. — [community.osarch.org](https://community.osarch.org/discussion/comment/5752/)
- GreenBuildingAdvisor (08.12.2021): Frage nach Software für Wärmebrücken, fRsi und U-Werte (HTflux im Test); Experten-Antwort: THERM — "Can't go wrong with the free price point", "Bit of learning curve but not too bad". — [GBA](https://www.greenbuildingadvisor.com/question/input-on-thermal-simulation-software)
- THERM-Nutzerforum (Threads 2014–2026): wiederkehrende DXF-Underlay-Fehler, "Polygons cannot overlap"-Meldungen, Zoom-Probleme, stundenlange erfolglose Versuche; ein Maintainer räumt ein, dass eine UI-Modernisierung von Geld abhängt, das "in the near future" nicht absehbar ist. — [LBNL-THERM Google Group](https://groups.google.com/g/lbnl-therm/c/1BxS-1BeSws) (Snippet)
- flixo: Praxisbericht betitelt "A Learning Curve Worth Navigating"; Psi-Wert-Berechnung fehlt in der günstigeren Frame-Variante (Stand 2018). — [Passive House Accelerator](https://passivehouseaccelerator.com/articles/flixo-a-learning-curve-worth-navigating) (Snippet)
- ubakus: Forenwarnung, die Feuchteschutzberechnung berücksichtige per 2D-FE nur Diffusion (keine Konvektion, kein Kapillartransport) und sei für Innendämmungs-Nachweise nicht geeignet. — [hausbau-forum.de](https://www.hausbau-forum.de/category/U/ubakus/) (Snippet)
- Energy2D-Nutzerstimmen (IFI-Seite): "It is indeed an excellent tool for simplified 2D problems" (Kanada); "It's incredibly easy to handle compared to the 3D programs" (Ungarn); "I never thought FEM could be that fun" (USA); zugleich Hinweise auf Schwierigkeiten, "exact numerical matches" mit der Realität zu erzielen. — [intofuture.org/energy2d.html](https://intofuture.org/energy2d.html)
- Elektronik: Open-Source-Workflow für PCB-Thermik erfordert viele Schritte über getrennte Tools; FE-Löser seien genau, aber langsam und unterstützten keine Layout-Anpassungen im laufenden Betrieb. — [CircuitNova](https://siwel-cg.github.io/siwel.cg_websiteV1/projects/CircuitNova.html)
- Elektronik: Im AllAboutCircuits-Forum wird nach einem Open-Source-Löser für Joule-Erwärmung in Bauteilen, Stromschienen und PCBs gefragt (Snippet, Antworten nicht gesichtet). — [forum.allaboutcircuits.com](https://forum.allaboutcircuits.com/threads/opensource-solver-for-simulating-joules-heating-in-components-bus-bars-pcb.199375/)
- Ingenieure: hotstuff positioniert sich ausdrücklich in der Lücke zwischen schnellen Überschlagsrechnungen und teuren Simulationstools. — [github.com/robinovitch61/hotstuff](https://github.com/robinovitch61/hotstuff)
- Echtzeit-Tools: Discovery-Rezensenten loben "fast, live" Frühphasen-Simulation, bemängeln aber Hardwareanforderungen und Preis (Snippets, kleine Stichprobe: Capterra zeigt 17 Reviews). — [Capterra AU](https://www.capterra.com.au/reviews/210124/ansys-discovery); [Capterra](https://www.capterra.com/p/245795/Ansys-Discovery/)
- Qualitative Apps reichen Lehrenden an Hochschulen nicht: die Wind-Tunnel-App liefere "ONLY qualitative descriptions", ohne präzise quantitative Daten. — [UT-Guide](https://utw11237.utweb.utexas.edu/?p=938) (Snippet)

#### 3b. Lehrkräfte und Lernende; Bildungsforschung
- SRI-Metaanalyse (D'Angelo et al. 2014, K–12-STEM): über 55 Studien (1991–2012) im Mittel positiver Effekt von Simulationen auf Science Achievement; für Inquiry-/Reasoning-Fähigkeiten moderater, statistisch nicht signifikanter Vorteil (g+ = 0,26, p = 0,17); Simulationen mit zusätzlichen Unterstützungen (dynamische Repräsentationen, Feedback) schnitten besser ab als unveränderte. — [SRI Full Report](https://www.sri.com/publication/education-learning-pubs/stem-and-computer-science-pubs/simulations-for-stem-learning-systematic-review-and-meta-analysis-full-report/) (Snippet); [Illinois-Abstract](https://experts.illinois.edu/en/publications/systematic-review-and-meta-analysis-of-stem-simulations/) (Snippet)
- PhET "implicit scaffolding": Führung über Affordanzen, Constraints, Cueing und Feedback, sodass Lernende produktive Erkundungspfade finden, ohne sich geführt zu fühlen; Tabs gliedern Komplexität und lockern Constraints schrittweise. — [Podolefsky et al., arXiv 1306.6544](https://arxiv.org/pdf/1306.6544) (Snippet)
- PhET-Research-Seite: Designprinzipien beruhen auf Lernforschung und Think-aloud-Interviews (typisch 4–6 pro Simulation); Sims seien für konzeptuelles Verständnis wirksamer als reale Geräte, decken aber Laborfertigkeiten nicht ab; Studierende spielen kaum von sich aus mit Sims, wenn keine direkte Motivation (z. B. Note) besteht. — [PhET Research](https://phet.colorado.edu/en/research)
- Adams et al. 2008, Teil I (Engagement und Lernen):
  - Interaktivität schlägt Animation: bloßes Zuschauen erzeugt selten neue Fragen. — [PhET Part I](https://phet.colorado.edu/publications/archive/PhET%20interview%20Paper%20Part%20I.htm)
  - Sofortige Reaktion auf eigene Eingaben löst Fragen und eigenständiges Experimentieren aus. — [PhET Part I](https://phet.colorado.edu/publications/archive/PhET%20interview%20Paper%20Part%20I.htm)
  - Lernenden Kontrolle über Parameter geben, die sie für relevant halten, auch wenn sie es nicht sind (Überraschung = Lernen). — [PhET Part I](https://phet.colorado.edu/publications/archive/PhET%20interview%20Paper%20Part%20I.htm)
  - Ausgegraute Controls aus nicht-physikalischen Gründen frustrieren und suggerieren falsche Bedeutung; lieber ausblenden. — [PhET Part I](https://phet.colorado.edu/publications/archive/PhET%20interview%20Paper%20Part%20I.htm)
  - "Spaß" hilft nur, wenn er an die Physik gekoppelt ist; cartoonhafte, spielartige Sims ziehen an, arbeitsblattartige schrecken ab. — [PhET Part I](https://phet.colorado.edu/publications/archive/PhET%20interview%20Paper%20Part%20I.htm)
  - Realweltbezug erhöht das Engagement. — [PhET Part I](https://phet.colorado.edu/publications/archive/PhET%20interview%20Paper%20Part%20I.htm)
  - Vertrauensfalle: Einsteiger vertrauten Ergebnissen selbst bei angekündigten Bugs; ein unpassender Default (Masse in Energy Skate Park) ließ korrekte Vorhersagen von 91 % auf 17 % fallen. — [PhET Part I](https://phet.colorado.edu/publications/archive/PhET%20interview%20Paper%20Part%20I.htm)
- Geräte-Realität: Chromebooks unterstützen kein Java; PhET musste 57 Java-Sims per CheerpJ browserfähig machen; Google stellt Chrome Packaged Apps ein, Anbieter (z. B. VEX) migrieren auf Web-Versionen. — [PhET Help](https://phet.colorado.edu/en/help-center/running-sims/chromebook); [CheerpJ](https://cheerpj.com/cheerpj-brings-phets-free-education-java-simulations-to-the-web/); [VEX](https://news.vex.com/2024/09/06/transitioning-from-app-based-vexcode-to-web-based-on-chromebook/) (Snippets)
- Energy2D in der Lehre: Compadre empfiehlt für algebra-basierte Einführungskurse nur den Wärmetransport-Teil, die Strömungs- und Randbedingungs-Abschnitte eher für calculus-basierte AP-Physik. — [Compadre](https://www.compadre.org/portal/items/detail.cfm?ID=11904) (Snippet)
- Energy2D in der Hochschullehre: virtuelle Wärmeübertragungs-Praktika (Transportphänomene) während COVID-19 an der Universidad Autónoma de Guadalajara (2024, spanisch); Utah State nutzt Energy2D-Hausaufgaben, um Annahmen und Grenzen gängiger Wärmeübertragungsmodelle zu prüfen. — [DOI 10.61865/j.cyfsld.2024.7yte-dg8s](https://doi.org/10.61865/j.cyfsld.2024.7yte-dg8s) (Snippet); [USU OER](https://digitalcommons.usu.edu/oer_course/3) (Snippet)
- Thermografie im Unterricht: FLIR beschreibt (Aug 2026) Experimente Metall vs. Holzlöffel, Reibung/Eis, Becher/Kleidung/Isolierung und die Anbindung an Elektro-, HLK-/Gebäude- und Instandhaltungs-Ausbildung. — [FLIR Magazine](https://magazine.flir.com/innovate-and-inspire/august2026en/thermal-imaging-in-the-classroom)
- Energy2Ds Projektseite vergleicht Simulationen mit Infrarotaufnahmen eines Modellhauses; die vorhergesagten thermischen Muster stimmen "roughly" überein (Snippet). — [energy.concord.org/energy2d](https://energy.concord.org/energy2d/)

### Inferences
- Die PhET-Vertrauensfalle (91 % → 17 %) ist für einen "buggy" empfundenen Vorgänger das zentrale Qualitätsargument: Ein Nachfolger braucht sichtbare Plausibilitätsanzeigen (Energiebilanz-Residuum, Stabilitäts-/Auflösungswarnung, "qualitativ/quantitativ"-Ampel) und physikalisch sinnvolle Defaults, sonst lehrt er Falsches überzeugend.
- Für Schulen ist "läuft ohne Installation im Browser, auch auf schwachen Chromebooks" faktisch Pflicht; ein reiner GPU-Desktop-Client schließt diese Gruppe aus. Sinnvoll ist daher ein Web-First-Ansatz mit automatischem Fallback auf geringere Auflösung/CPU.
- Praktiker bewerten nach drei Kriterien: Preis ("free price point"), Zeit bis zum ersten Ergebnis (Lernkurve, Import) und Belastbarkeit (Normvalidierung). Energy2D erfüllt nur das erste und zweite; THERM das erste und dritte; HTflux das zweite und dritte.
- Da Studierende Sims ohne äußeren Anlass kaum nutzen, sind Lehrer-Werkzeuge (fertige Aktivitäten, Aufgaben mit Vorhersagefragen, Einbettung ins LMS) für die Verbreitung wichtiger als zusätzliche Physik.

### Gaps
- Keine direkten Reddit-Belege (r/CFD, r/Physics, r/buildingscience, r/AskEngineers) gefunden; die Praktikerstimmen stammen aus OSArch, GBA, Google Groups und deutschen Bauforen.
- Kein Volltextzugriff auf Xie 2012 (The Physics Teacher 50(4), 237–240) und auf die Podolefsky-Arbeit (PDF nicht maschinenlesbar, RSC-Seite HTTP 403); Aussagen dazu stammen aus Snippets bzw. der PhET-Research-Seite.
- Keine Studie mit gemessenen Lernzuwächsen (Prä-/Post-Test) speziell für Energy2D gefunden; die Guadalajara-Arbeit wurde nicht im Volltext gesichtet.
- Bedürfnisse deutschsprachiger Lehrkräfte (Lehrplanbezug Wärmelehre, LEIFIphysik-Umfeld) und von Energieberatern (GEG-Nachweise, Wärmebrückenzuschlag) wurden nicht gezielt erhoben.

---

## 4. UX-Muster: Was gilt als Stand der Technik für interaktive Simulationswerkzeuge?

### Takeaway
Stand der Technik ist "Direktmanipulation mit sofortiger physikalischer Antwort": Objekte im Spielfeld greifen, jede Änderung wirkt ohne "Solve"-Klick (Discovery, PICLS, PhET), Pre- und Postprocessing in einer Ansicht, wenige gruppierte Controls, minimale Texte, ruhiger Startzustand. Ergänzt wird das 2026 durch Agent-/Chat-Bedienung, Share-Links und Galerie als Einstieg.

### Cited Findings
- **Sofort-Ergebnis statt Solve-Zyklus**: Discovery gibt bei Geometrieänderungen unmittelbares Ergebnis-Feedback ("instantaneous results"). — [Ansys Discovery](https://ansys.synopsys.com/products/3d-design/ansys-discovery)
- **Verschieben → Temperatur aktualisiert sich**: PICLS als "easy to use, real-time" PCB-Thermik; Designer sehen Temperaturänderungen sofort, wenn sie Bauteile verschieben (Snippet). — [Hexagon PICLS](https://hexagon.com/resources/resource-library/forms/picls-lite-free-download)
- **Pre- und Postprozessor in einer 2D-Oberfläche**: PICLS vereint Modell-Einstellungen und Ergebnisanzeige in einem Interface (Snippet). — [Hexagon Case Study](https://hexagon.com/resources/resource-library/forms/picls-development-background-case-study-en)
- **Kein Wechsel zwischen Präprozessor, Löser und Postprozessor**: so wirbt auch Energy2D 2.0. — [intofuture.org/energy2d.html](https://intofuture.org/energy2d.html)
- **Direktmanipulation**: Objekte im Spielfeld müssen direkt ziehbar sein; Controls am oder neben dem Objekt, das sie beeinflussen, werden schnell gefunden. — [PhET Part II](https://phet.colorado.edu/publications/archive/PhET%20Interview%20Paper%20Part%20II.htm)
- **Slider + Zahlenfeld**: Slider fördern Erkundung, getippte Werte braucht man für exakte Aufgaben. — [PhET Part II](https://phet.colorado.edu/publications/archive/PhET%20Interview%20Paper%20Part%20II.htm)
- **Radio-Buttons für exklusive Wahl, Vorsicht bei Checkboxen**: Lernende schalten Checkboxen an, aber selten wieder aus. — [PhET Part II](https://phet.colorado.edu/publications/archive/PhET%20Interview%20Paper%20Part%20II.htm)
- **Layout**: dominantes Spielfeld links, Control-Panel rechts mit abgesetzter Hintergrundfarbe; höchstens etwa drei Gruppen mit je drei ähnlichen Controls, Fortgeschrittenes hinter "Advanced"; Play/Pause/Step unten am Spielfeld. — [PhET Part II](https://phet.colorado.edu/publications/archive/PhET%20Interview%20Paper%20Part%20II.htm)
- **Tabs groß und auffällig**: weniger als jeder zehnte Studierende klickte auf standardmäßig aussehende Tabs. — [PhET Part II](https://phet.colorado.edu/publications/archive/PhET%20Interview%20Paper%20Part%20II.htm)
- **Ruhiger Startzustand**: mit wenig oder keiner Bewegung starten; Lernende bauen Komplexität selbst auf; "wiggle-me"-Hinweis nur bei Bedarf und nach der ersten Interaktion ausblenden. — [PhET Part II](https://phet.colorado.edu/publications/archive/PhET%20Interview%20Paper%20Part%20II.htm)
- **Extremwerte sinnvoll beantworten**: Lernende testen Grenzen; eine physikalisch plausible Reaktion ("lid flies off") befriedigt, darf aber nicht ablenken. — [PhET Part II](https://phet.colorado.edu/publications/archive/PhET%20Interview%20Paper%20Part%20II.htm)
- **Jedes visuelle Detail wird als bedeutsam gelesen**: ein einzelner Extra-Pixel erzeugte eine Asymmetrie, die Studierende physikalisch zu erklären versuchten; Farbcodierung muss konsistent sein. — [PhET Part II](https://phet.colorado.edu/publications/archive/PhET%20Interview%20Paper%20Part%20II.htm)
- **Hilfe nur auf Anforderung, kurz, am Element**: automatisch erscheinende Hilfe wird wie ein Befehl befolgt; ausführliche Referenzhilfe nutzte in einem Jahr nur ein Interviewter. — [PhET Part II](https://phet.colorado.edu/publications/archive/PhET%20Interview%20Paper%20Part%20II.htm)
- **Text minimal**: Labels aus ein bis drei Wörtern am Control; keine Abkürzungen; kein Instruktionstext im Spielfeld. — [PhET Part II](https://phet.colorado.edu/publications/archive/PhET%20Interview%20Paper%20Part%20II.htm)
- **Werkzeuge konsistent**: Sonden, Stoppuhr, Lineal, Maßband sollen sich überall gleich verhalten; Diagramme brauchen kurze, klare Titel (3 von 4 verstanden einen Streifenschreiber erst mit Titel). — [PhET Part II](https://phet.colorado.edu/publications/archive/PhET%20Interview%20Paper%20Part%20II.htm)
- **Mit Novizen testen**: drei Usability-Stufen (nicht intuitiv / halb-intuitiv nach Demo / intuitiv ohne Anleitung); Experten übersehen irreführende Hinweise. — [PhET Part II](https://phet.colorado.edu/publications/archive/PhET%20Interview%20Paper%20Part%20II.htm)
- **Produktive Constraints**: Aktionen ermöglichen, die dem Lernen dienen, und verwirrende oder frustrierende Aktionen einschränken (Tür-Analogie). — [arXiv 1306.6544](https://arxiv.org/pdf/1306.6544) (Snippet)
- **Wizard für Import**: DXF-Layer → Material-Zuordnung per Assistent. — [HTflux Features](https://www.htflux.com/en/features/)
- **Auswertung "mit wenigen Mausklicks"**: Psi-Wert-Tool als geführtes Mess-Werkzeug statt Tabellenrechnung. — [HTflux Features](https://www.htflux.com/en/features/)
- **Agent als Bedienebene**: Setup in natürlicher Sprache mit Review vor dem Start; mehrere Agent-Konversationen parallel im selben Projekt; Screenshot passend zu einem Referenzbild. — [SimScale Autumn 2026](https://www.simscale.com/blog/whats-new-simscale-autumn-2026/); [SimScale Docs](https://www.simscale.com/docs/the-simscale-agent/) (Snippet)
- **Entscheidungsunterstützung statt Rohdaten**: Discovery zeigt, ob ein Näherungsmodell gut genug ist oder mehr Stützstellen braucht ("model decision support"). — [Ansys-Blog](https://ansys.synopsys.com/blog/whats-new-ansys-discovery-2026-r1)
- **Tastatur-Schnellumschalter für Physikmodi**: Powder Toy schaltet z. B. Gravitationsmodi (W) und Newtonsche Gravitation (N) per Taste. — [GitHub](https://github.com/The-Powder-Toy/The-Powder-Toy)
- **Live-FPS und Pause-Schalter sichtbar**: Circuit Nova zeigt FPS, bietet Pause, Zoom/Pan. — [CircuitNova](https://siwel-cg.github.io/siwel.cg_websiteV1/projects/CircuitNova.html)
- **Galerie als Startseite und Permalinks**: Energy2D 2.0 führt über Galerie, Tutorial und teilbare View-Links ein. — [intofuture.org/energy2d.html](https://intofuture.org/energy2d.html)

### Inferences
- Für einen GPU-Nachfolger ergibt sich als Leit-UX: "Die Simulation läuft immer" (kein Solve-Button für den transienten Modus), ergänzt um einen expliziten "Stationär lösen"-Knopf für Ingenieur-Auswertungen; beide Bedienmodi sind bei den Vorbildern getrennt etabliert (Discovery/PICLS vs. THERM/HTflux).
- Zwei Oberflächen-Ebenen sind nötig, um Schule und Praxis zugleich zu bedienen: ein reduzierter "Sandbox"-Modus nach PhET-Regeln (max. ca. 3x3 Controls, ruhiger Start) und ein "Pro"-Panel hinter "Erweitert" mit Einheiten, Materialtabellen, Auswertungen.
- Die PhET-Regel "jedes Detail wird als bedeutsam gelesen" spricht gegen dekorative Effekte in der Feldvisualisierung (z. B. Glow, Rauschen) und für wahrnehmungslineare Colormaps mit Einheiten-Legende.
- Novizentests mit 4–6 Personen pro Iteration (PhET-Praxis) sind ein billiger, belegter Qualitätshebel und sollten in den Projektplan.

### Gaps
- Keine herstellerunabhängige UX-Studie zu Ingenieur-Simulationswerkzeugen (Discovery, COMSOL-Apps) gefunden; die Belege sind Herstellerangaben plus PhET-Forschung (Bildungskontext, 2008–2014).
- Touch-/Tablet-spezifische Muster und Barrierefreiheit (Screenreader, Tastaturbedienung, farbfehlsichtige Colormaps) wurden nicht quellengestützt recherchiert.
- Ob Energy2D 2.0 einen sichtbaren Solve-Zyklus, Undo/Redo, Raster/Snapping und Einheiteneingabe bietet, konnte mangels Zugriff auf die App nicht geprüft werden.

---

## 5. Positionierung: Welche Nischen sind unterversorgt, welche Zielgruppen und Finanzierungsmodelle gibt es?

### Takeaway
Unterversorgt sind (a) ein freies, sofort reagierendes 2D-CHT-Werkzeug mit realen Einheiten und belastbaren Auswertungen, (b) ein niedrigschwelliger deutschsprachiger Wärmebrücken-Schnellcheck zwischen ubakus (nur Schichtaufbau) und HTflux/flixo (Abo, Desktop), (c) freie Elektronik-Kühlungs-Skizzen mit freier Geometrie. Finanzierungs-Präzedenzen reichen von reiner Grant-Finanzierung (Energy2D, THERM; fragil) über Freemium-Abos im einstelligen Euro-Bereich (ubakus) und Jahreslizenzen um 470–580 EUR mit Gratis-Uni-Lizenz (HTflux) bis zu B2B-Lizenzierung (PhET-iO).

### Cited Findings
- **Nische Bauphysik-Schnellcheck**: ubakus bietet ein kostenloses Basiskonto und Bezahlstufen ab 3,84 EUR netto/Monat; gewerbliche Nutzung nur mit Plus/PDF/Profi; die abgerufene Tarifseite erwähnt weder freie 2D-Wärmebrückengeometrie noch DXF. — [ubakus](https://ubakus.de/en/abo/?type=Pdf)
- HTflux kostet 467 EUR/Jahr (Standard) bzw. 577 EUR/Jahr (PRO, mit transient, Wärmequellen, Isolierglas-Tool, Speicherfähigkeit), netto; Universitätslizenz kostenlos; 30 Tage voll funktionsfähiger Test, auch kommerziell nutzbar. — [HTflux Downloads](https://www.htflux.com/en/downloads/)
- WUFI 2D wird als 1-Jahres- oder 5-Jahres-Lizenz verkauft; Universitäten haben eigene Konditionen; Seminarbesuch wird empfohlen. — [WUFI 2D](https://wufi.de/en/software/wufi-2d/)
- THERM ist kostenlos, aber seine UI-Modernisierung ist nach Maintainer-Aussage nicht finanziert. — [LBNL-THERM Google Group](https://groups.google.com/g/lbnl-therm/c/1BxS-1BeSws) (Snippet)
- Eine Suche nach kostenlosen Online-Psi-Wert-Rechnern nach DIN EN ISO 10211 ergab keine allgemeine freie Browser-Anwendung, nur herstellerspezifische Kataloge/Rechner (Schöck-Balkonanschlüsse 2014, Kalksandstein-Wärmebrückenkatalog). — [baulinks (Schöck)](https://www.baulinks.de/webplugin/2014/2033.php4); [BauNetz Wissen (KS-Tool)](https://www.baunetzwissen.de/mauerwerk/tipps/planungshilfen/online-tool-fuer-den-waermebrueckennachweis-7117425) (Snippets)
- Ein Psi-Wert-Rechner von Kornicki berechnet Psi nur aus U-Werten, Längen und einem L2D aus einer separaten 2D-Simulation (z. B. AnTherm), nach EN ISO 10211. — [Kornicki](https://kornicki.hosting236209.a152b.netcup.net/en/psi-value-calculator/)
- **Nische Elektronik**: PICLS Lite ist kostenlos und "incredibly simple to use" (Hersteller), aber auf Leiterplatten beschränkt (Snippet). — [Hexagon](https://hexagon.com/resources/resource-library/forms/picls-lite-free-download)
- Open-Source-KiCad-Plugins schätzen nur den Temperaturanstieg aus vorgegebenen Strömen, ohne gekoppelte elektrisch-thermische Lösung (Snippet). — [KiCad-Forum](https://forum.kicad.info/t/new-plugin-kicad-copper-thermal/72454)
- **Nische Bildung**: QuickFields kostenlose Student Edition ist auf 255 Knoten begrenzt, was laut FAQ oft kein gutes Netz erlaubt. — [QuickField FAQ](https://quickfield.com/faq.htm) (Snippet)
- SimScale-Community-Plan: gratis "for testing & learning" mit bis zu 3000 Kernstunden und 10 Simulationen; GPU-Löser inkl. LBM nicht enthalten. — [SimScale Pricing](https://www.simscale.com/product/pricing/) (Snippet); [SimScale Autumn 2026](https://www.simscale.com/blog/whats-new-simscale-autumn-2026/)
- Ansys Discovery ist im kostenlosen Ansys-Student-Bundle enthalten; 30-Tage-Test auf Anfrage. — [Ansys Discovery](https://ansys.synopsys.com/products/3d-design/ansys-discovery)
- **Finanzierungs-Präzedenzen**:
  - Energy2D: NSF-Grants #2105695 und #2131097. — [intofuture.org/energy2d.html](https://intofuture.org/energy2d.html)
  - PhET: Website gratis; kommerzielle Nutzung erfordert Lizenz der University of Colorado Boulder; Projekt benötigt laufend Spenden, Sponsoring und Grants. — [PhET Licensing](https://phet.colorado.edu/en/licensing/html) (Snippet)
  - PhET-iO: evaluative Erstjahreslizenz 10.000 USD, danach kommerzielle Lizenz als Pro-Schüler-Royalty. — [PhET-iO Partnerships](https://phet-io.colorado.edu/partnerships) (Snippet)
  - PhET Impact Report 2025: Arbeit an diversifizierter Finanzierung (Philanthropie + Erlöse), Lizenzpartner-Netzwerk um knapp 50 % gewachsen, "fragility of relying on any single funding source". — [PhET Impact Report 2025](https://phet.colorado.edu/publications/PhET_Impact_Report_2025.pdf) (Snippet)
  - Nicht verifiziert: ein LinkedIn-Beitrag nennt 85 % Grant-/Spendenanteil an einem 4-Mio.-USD-Jahresbudget und die Beendigung eines 1,5-Mio.-USD-NSF-Grants. — [LinkedIn](https://it.linkedin.com/in/contesilvia) (Snippet, unbestätigt)
  - Open Source + Steam: The Powder Toy ist GPL-3.0 und zusätzlich auf Steam gelistet. — [GitHub](https://github.com/The-Powder-Toy/The-Powder-Toy); [Steam](https://store.steampowered.com/app/1148350/The_Powder_Toy/) (Snippet)
  - MIT-lizenziertes Einzelprojekt ohne Werbung/Tracking: hotstuff. — [GitHub](https://github.com/robinovitch61/hotstuff)
  - Freemium-Cloud: SimScale (>900.000 Nutzer, Gratis-Plan als Trichter, KI-Credits als Kontingent). — [SimScale Autumn 2026](https://www.simscale.com/blog/whats-new-simscale-autumn-2026/)
  - Enterprise-SaaS für Optimierung: Diabatix ColdStream laut SourceForge ab 4.000 EUR/Monat (unbestätigt). — [SourceForge](https://www.sourceforge.net/software/product/Diabatix-ColdStream) (Snippet)
- Marktsignal: Der Polymère-Autor fragt explizit, ob es im konzeptionellen Entwurf Platz für "ultra-fast, lower-fidelity WebGPU solvers" gibt und ob eine Standalone-Web-App oder eine Rhino/Grasshopper-Anbindung sinnvoller wäre; Antworten blieben bis 20.02.2026 aus. — [Ladybug-Forum](https://discourse.ladybug.tools/t/webgpu-lattice-boltzmann-cfd-thermal-early-design-need-feedback/40005); [McNeel-Forum](https://discourse.mcneel.com/t/real-time-webgpu-cfd-thermal-simulator-feedback-wanted/216120)

### Inferences
- **Zielgruppen und Must-haves (abgeleitet):**
  - Schule/Studium: Browser ohne Installation, Galerie, Aktivitäten/Share-Links, deutsche UI, ruhiger Sandbox-Modus, sichtbare Plausibilität. Zahlungsbereitschaft gering → kostenlos.
  - Bauphysik/Energieberatung (DACH): DXF/Bild-Import, Materialbibliothek mit Normwerten, Stationär-Löser, Psi/U/fRsi, Kondensationsindikator, PDF-Report, ISO-10211-Validierungsfälle. Referenzpreisanker: ubakus 4–11 EUR/Monat, HTflux 467–577 EUR/Jahr.
  - Elektronik/Maker: Joule-Erwärmung, Kühlkörper-/Lüfter-Skizzen, KiCad-Import, Rth-Auswertung, Offline-Desktop-Build.
  - Ingenieure allgemein/Hochschule: Skript-API, Parameterstudien, CSV/VTK-Export, reproduzierbares Dateiformat.
- **Plausibles Modell**: Open-Source-Kern (Löser + Sandbox, kostenlos, auch für Lehre) plus optionale Pro-Stufe für Berichts-/Norm-Workflows und Cloud-Funktionen (Share-Speicher, KI-Kontingent) — das kombiniert die belegten Muster von ubakus (Freemium, gewerbliche Nutzung kostenpflichtig), HTflux (Gratis-Uni-Lizenz) und SimScale (KI-Credits). Reine Grant-Finanzierung ist nach PhET- und THERM-Erfahrung fragil.
- **Abgrenzung zu Energy2D 2.0** sollte explizit sein: "quantitativ belastbar, GPU-schnell, offline-fähig, offen, mit Bauphysik-/Elektronik-Auswertungen und deutscher UI" statt "noch eine Multiphysik-Lern-Sandbox mit KI". Energy2D 2.0 geht in die Breite (Optik, Mechanik, Chemie); ein Nachfolger kann in die Tiefe der Wärme-/Strömungsanwendung gehen.
- Der größte Positionierungs-Hebel im DACH-Raum ist vermutlich der freie, normnahe Wärmebrücken-Schnellcheck im Browser, weil die Suche dafür kein allgemeines kostenloses Angebot zutage förderte; die rechtliche Verwertbarkeit für Nachweise (GEG/DIN 4108 Beiblatt 2) müsste aber separat geklärt werden.

### Gaps
- Marktgrößen, Nutzerzahlen (außer SimScale >900.000) und Zahlungsbereitschaft je Zielgruppe wurden nicht erhoben.
- Preise für flixo, AnTherm, Psi-Therm, HEAT2, WUFI 2D, DELPHIN, PICLS (Vollversion), TRM und COMSOL wurden nicht gefunden; Discovery- und ColdStream-Preise stammen nur von Aggregatoren.
- Lizenz- und Geschäftsmodell von Energy2D 2.0 und Polymère sind unbekannt.
- Normative Anforderungen an Software für Wärmebrückennachweise in Deutschland/Österreich/Schweiz (z. B. Validierungspflicht nach DIN EN ISO 10211, Anerkennung durch KfW/BAFA/Passivhaus Institut) wurden nicht recherchiert.
- Fördermöglichkeiten im deutschsprachigen Raum (z. B. Prototype Fund, Stiftungen, Bildungsförderung) wurden nicht recherchiert.
