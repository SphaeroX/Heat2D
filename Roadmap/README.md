# Heat2D – Roadmap

Projektübergreifendes Gedächtnis. Agenten lesen diese Datei vor jedem Task und aktualisieren sie, wenn sich etwas ergibt, das über einen einzelnen Task hinausgeht. Regeln für die Arbeit: [AGENTS.md](AGENTS.md).

## Projektziel

Heat2D ist ein interaktiver 2D-Sandkasten für Wärmeleitung, Konvektion und Wärmestrahlung im Stil von Energy2D – aber auf der GPU (WebGPU/WGSL) mit wählbarer hoher Auflösung, durchgängig in SI-Einheiten und mit Lösern, die gegen Normfälle (ISO 10211) und veröffentlichte Benchmarks verifiziert sind. Die Roadmap reicht bis zur Version 1.0. Grundlage aller Entscheidungen ist der Recherchebericht [`reports/Energy2D Nachfolger Recherche und Plan.md`](../reports/Energy2D%20Nachfolger%20Recherche%20und%20Plan.md) mit den Notizen unter `research_notes/`.

**Was die Software tut:** Nutzer zeichnen Körper (Rechteck, Ellipse, Polygon) auf ein Simulationsfeld, weisen ihnen Materialien, Wärmequellen oder feste Temperaturen zu und sehen – während die Simulation weiterläuft – Temperaturfeld, Strömung und Wärmeströme live. Sensoren (Thermometer, Wärmestromsensor, Anemometer) speisen Live-Graphen; eine Energiebilanz- und Genauigkeitsanzeige macht sichtbar, wie belastbar das Ergebnis ist. Es gibt zwei Genauigkeitsmodi („Interaktiv" ≈ 5 %, „Genau" ≈ 1 % bei Benchmarks), einen Knopf „stationär lösen", drei Zeitraffer-Betriebsarten, eine Kommando-API mit Skriptkonsole, einen MCP-Server, über den KI-Modelle Szenen bauen und auswerten, Teilen per Link ohne Server, Einbetten per iframe, Export (PNG, Video, CSV) und eine in der App sichtbare Validierungsgalerie. Geräte ohne WebGPU erhalten einen CPU-Modus mit kleinem Gitter.

**Zielgruppe:** Allgemein – das „click'n'play"-Gefühl von Energy2D für Schule, Studium, Bastler und schnelle Ingenieur-Abschätzungen. Plattformen: Browser (Desktop, Tablet/Touch), installierbare Web-App (PWA) und Windows-Desktop über Tauri 2. Oberfläche auf Deutsch und Englisch, dunkles und helles Theme.

**Nicht-Ziele (für v1.0):** Phasenwechsel, Achsensymmetrie, Bauphysik-Auswertungen (Psi-/U-Wert, f_Rsi), Feuchte- und Skalartransport, Joule-Wärme, Turbulenzmodelle, Lattice-Boltzmann, große Temperaturdifferenzen jenseits Boussinesq, Cloud-Konten/-Galerie, eingebauter KI-Assistent, `.e2d`-Import, WebGL-2-Fallback. Dauerhaft außerhalb: kompressible Strömung, 3D-Turbulenz, Sieden, Verbrennungschemie, spektrale Monte-Carlo-Strahlung, neuronale Ersatzmodelle statt Löser. Es wird **kein Energy2D-Quelltext und keine Energy2D-Beispieldatei** übernommen (Lizenzlage ungeklärt); alles wird aus veröffentlichten Gleichungen neu implementiert.

## Aktueller Status

Stand: 2026-12-02 – Design-Tasks Task_01 und Task_02 erledigt (Abnahme per Delegation; finale Sichtprüfung durch den Nutzer steht aus). Nächster Task: Task_03.

| Task | Titel | Status |
|---|---|---|
| 01 | Design-System festlegen (Abnahme) | erledigt |
| 02 | Haupt-Editor entwerfen (Abnahme) | erledigt |
| 03 | Durchstich: WebGPU-Gerüst | offen |
| 04 | f64-Referenzlöser Wärmeleitung (Research) | offen |
| 05 | GPU-Wärmeleitung mit RKL2 (Research) | offen |
| 06 | Szenenmodell und Rasterung | offen |
| 07 | Editor: Zeichnen und Bearbeiten live | offen |
| 08 | Materialbibliothek und Einheiten | offen |
| 09 | Sensoren, Graphen und Energiebilanz | offen |
| 10 | Visualisierung Wärme | offen |
| 11 | Mehrgitterlöser und „stationär lösen" (Research) | offen |
| 12 | CPU-Fallback-Modus (Meilenstein Leitungs-MVP) | offen |
| 13 | Strömung: Projektion auf versetztem Gitter (Research) | offen |
| 14 | Konvektion mit konjugierter Wärmeübertragung (Research) | offen |
| 15 | Strömungsvisualisierung und Zeitraffer | offen |
| 16 | Flächenstrahlung (Research) | offen |
| 17 | Sonne und Thermostat (Research) | offen |
| 18 | Kommando-API und Skriptkonsole | offen |
| 19 | MCP-Server für KI-Modelle | offen |
| 20 | Teilen, Einbetten, Export | offen |
| 21 | Beispiel- und Validierungsgalerie | offen |
| 22 | Desktop-Paket und Release v1.0 | offen |

Status ist `offen`, `läuft` (Datei trägt das Präfix `RUN_`) oder `erledigt` (Datei liegt in `Archiv/`). Die Tabelle wird beim Archivieren eines Tasks aktualisiert.

## Design-Referenz

Verbindlich für alle Oberflächen-Tasks (Regeln: [AGENTS.md](AGENTS.md), Abschnitt "Design-Abnahme"). Die abgenommenen Werte stehen in `docs/design.md`.

- **Design-System:** [`docs/design/design-system.html`](../docs/design/design-system.html), Stand 2026-12-02, Werte in [`docs/design.md`](../docs/design.md). **Abnahme per Delegation; finale Sichtprüfung durch den Nutzer steht aus.** Der Nutzer hat am 2026-12-02 alle Entscheidungen an den Agenten delegiert („Du darfst die Entscheidungen etc. selber treffen.“) und schaut sich alles am Ende an – Änderungen danach sind möglich und werden zuerst in der HTML-Datei und `docs/design.md` nachgezogen.
- **Kern-Screens:** Haupt-Editor [`docs/design/haupt-editor.html`](../docs/design/haupt-editor.html), Stand 2026-12-02 (Desktop 1440 × 900 befüllt/leer/hell/Englisch mit Warnung, Tablet quer 1180 × 820, Tablet hoch 820 × 1180); Maße und Breakpoints in [`docs/design.md`](../docs/design.md), Abschnitt "Haupt-Editor". **Abnahme per Delegation; finale Sichtprüfung durch den Nutzer steht aus** (Zustimmung des Nutzers vom 2026-12-02: „Du darfst die Entscheidungen etc. selber treffen.“; er sieht sich alles am Ende an).

## Taskübergreifende Entwicklungsinfos

Globale Informationen, Architekturentscheidungen und Wissen, das für das gesamte Projekt gilt. Wird laufend ergänzt; jeden Eintrag mit dem Task kennzeichnen, aus dem er stammt.

- **[Roadmap] Tech-Stack:** TypeScript, WebGPU mit direkt geschriebenem WGSL (keine höheren GPU-Frameworks wie Taichi/TypeGPU als Fundament), Web-Oberfläche; Tauri 2 als Windows-Hülle. Kein WebGL-2-Pfad. Details zu Paketmanager, Framework und Testing-Suite legt die Projekt-Initialisierung fest (`docs/`).
- **[Roadmap] Lizenz:** Open Source, MIT oder Apache-2.0 (genaue Wahl bei der Projekt-Initialisierung).
- **[Roadmap] Architektur-Schichten (aus dem Bericht):** Kern (Dokumentmodell, Materialien, Randbedingungen, Einheiten, Serialisierung) → Simulation (Löserschnittstelle mit GPU-Löser in WGSL und CPU-Referenzlöser in f64) → Visualisierung → Oberfläche. Kern und Simulation haben keine Abhängigkeit zu DOM/Oberfläche, damit sie ohne Fenster testbar bleiben.
- **[Roadmap] Numerik-Leitlinien:** Finite Volumen in Flussform, zellzentriert; versetztes (MAC-)Gitter für Strömung; harmonisches Mittel der Leitfähigkeit an Flächen; Körper als Abstandsfelder mit Teilzellen-Volumen- und Flächenanteilen; float32 auf der GPU in Differenzform (T − T_ref, Druckzuwachs), paarweise Reduktionen, Solver-Toleranz 1e-4…1e-5 relativ; jedes Gleichungssystem wird auf Toleranz gelöst, nie mit fester kleiner Iterationszahl (Kernfehler von Energy2D).
- **[Roadmap] Vorhandene Recherche zuerst:** Bericht unter `reports/` und Notizen unter `research_notes/Energy2D Nachfolger Recherche und Plan/` sind die Wissensbasis des Projekts. Research-Schritte in Tasks bauen darauf auf, schließen nur Lücken und prüfen dort als ungeprüft markierte Werte; sie recherchieren nicht von vorn.
- **[Roadmap] Verifikation:** Der f64-Referenzlöser (Task_04) ist das Testorakel für alle GPU-Löser. Benchmarks mit Sollwerten stehen im Bericht, Abschnitt "Verifikation und Validierung mit Sollwerten".

- **[Task_01] Design-Leitregeln:** UI neutralgrau, ein blauer Akzent; alle Overlays auf dem Simulationsfeld achromatisch (weiß + 1 px schwarzer Halo), Wert-Chips auf dem Feld immer dunkel; Semantikfarben (ok/warn/error, Serien) nie als Fläche auf dem Feld; Ampel immer Form + Text; Messwerte mit Einheit und Tabellenziffern; Touch-Dichte über `[data-density="touch"]`/`pointer: coarse` (Ziele ≥ 44 px). Standard-Farbskala Temperatur: inferno, Geschwindigkeit: viridis; kein Jet/Turbo.
- **[Task_01] Design-Dateien statt Claude-Artefakt:** Design liegt als eigenständige HTML-Dateien unter `docs/design/` im Repo (versioniert, offline). Erweiterungen des Designs (neue Ansichten vor Task_08/18/21 usw.) dort ergänzen und `docs/design.md` synchron halten.
- **[Task_02] Editor-Aufteilung:** Kopfleiste (Zeit, Stationär lösen, Modus, Ampel) immer sichtbar; Werkzeuge links, Inspector rechts (Tabs Objekt/Szene), Sensoren + Graph + Energiebilanz unten, Statusleiste mit Gitter, Δt, Schritte/s, GPU/CPU. Tablet: Rail bzw. Bottom-Sheet und Dock. Neue Ansichten (Materialbibliothek, Konsole, Export, Galerie) vor ihrem Task in `docs/design/` ergänzen.

## Auffälligkeiten & Details

Dinge, die global noch zu beachten sind: Besonderheiten, bekannte Einschränkungen, kleinere Details. Wird laufend ergänzt.

- **[Roadmap] GPU-Tests:** Headless Chrome deaktiviert die GPU standardmäßig und fällt auf Software-Renderer zurück; GPU-Tests müssen das berücksichtigen (Software-Adapter in CI, gelegentliche Läufe auf echter Hardware).
- **[Roadmap] Readback ist asynchron** (`mapAsync`); Sensorwerte laufen ein bis drei Bilder nach. Nie pro Teilschritt zurücklesen.
- **[Roadmap] Geräteverlust** (device lost) muss überall behandelt werden: Ressourcen neu erzeugen.
- **[Roadmap] Ungeprüfte Sollwerte:** Geometrie und Materialdaten der ISO-10211-Fälle, de-Vahl-Davis-Geschwindigkeitsmaxima und Gray/Giorgini-Grenzen stammen nur aus dem Gedächtnis der Rechercheure und sind in den Research-Schritten an Primärquellen zu prüfen.
- **[Roadmap] Mehrere CPU-Threads im Browser** brauchen COOP/COEP-Header (GitHub Pages kann sie nicht setzen); der CPU-Fallback ist deshalb einsträngig (ein Worker) auszulegen.
