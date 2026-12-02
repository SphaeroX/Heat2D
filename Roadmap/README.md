# Heat2D – Roadmap

Projektübergreifendes Gedächtnis. Agenten lesen diese Datei vor jedem Task und aktualisieren sie, wenn sich etwas ergibt, das über einen einzelnen Task hinausgeht. Regeln für die Arbeit: [AGENTS.md](AGENTS.md).

## Projektziel

Heat2D ist ein interaktiver 2D-Sandkasten für Wärmeleitung, Konvektion und Wärmestrahlung im Stil von Energy2D – aber auf der GPU (WebGPU/WGSL) mit wählbarer hoher Auflösung, durchgängig in SI-Einheiten und mit Lösern, die gegen Normfälle (ISO 10211) und veröffentlichte Benchmarks verifiziert sind. Die Roadmap reicht bis zur Version 1.0. Grundlage aller Entscheidungen ist der Recherchebericht [`reports/Energy2D Nachfolger Recherche und Plan.md`](../reports/Energy2D%20Nachfolger%20Recherche%20und%20Plan.md) mit den Notizen unter `research_notes/`.

**Was die Software tut:** Nutzer zeichnen Körper (Rechteck, Ellipse, Polygon) auf ein Simulationsfeld, weisen ihnen Materialien, Wärmequellen oder feste Temperaturen zu und sehen – während die Simulation weiterläuft – Temperaturfeld, Strömung und Wärmeströme live. Sensoren (Thermometer, Wärmestromsensor, Anemometer) speisen Live-Graphen; eine Energiebilanz- und Genauigkeitsanzeige macht sichtbar, wie belastbar das Ergebnis ist. Es gibt zwei Genauigkeitsmodi („Interaktiv" ≈ 5 %, „Genau" ≈ 1 % bei Benchmarks), einen Knopf „stationär lösen", drei Zeitraffer-Betriebsarten, eine Kommando-API mit Skriptkonsole, einen MCP-Server, über den KI-Modelle Szenen bauen und auswerten, Teilen per Link ohne Server, Einbetten per iframe, Export (PNG, Video, CSV) und eine in der App sichtbare Validierungsgalerie. Geräte ohne WebGPU erhalten einen CPU-Modus mit kleinem Gitter.

**Zielgruppe:** Allgemein – das „click'n'play"-Gefühl von Energy2D für Schule, Studium, Bastler und schnelle Ingenieur-Abschätzungen. Plattformen: Browser (Desktop, Tablet/Touch), installierbare Web-App (PWA) und Windows-Desktop über Tauri 2. Oberfläche auf Deutsch und Englisch, dunkles und helles Theme.

**Nicht-Ziele (für v1.0):** Phasenwechsel, Achsensymmetrie, Bauphysik-Auswertungen (Psi-/U-Wert, f_Rsi), Feuchte- und Skalartransport, Joule-Wärme, Turbulenzmodelle, Lattice-Boltzmann, große Temperaturdifferenzen jenseits Boussinesq, Cloud-Konten/-Galerie, eingebauter KI-Assistent, `.e2d`-Import, WebGL-2-Fallback. Dauerhaft außerhalb: kompressible Strömung, 3D-Turbulenz, Sieden, Verbrennungschemie, spektrale Monte-Carlo-Strahlung, neuronale Ersatzmodelle statt Löser. Es wird **kein Energy2D-Quelltext und keine Energy2D-Beispieldatei** übernommen (Lizenzlage ungeklärt); alles wird aus veröffentlichten Gleichungen neu implementiert.

## Aktueller Status

Stand: 2026-12-02 – Task_01 bis Task_05 erledigt (Design-Abnahme per Delegation; finale Sichtprüfung durch den Nutzer steht aus). Der f64-Referenzlöser (`src/sim/ref/`) ist gegen analytische Lösungen verifiziert; der GPU-Leitungslöser (`src/sim/gpu/heat-solver.ts`, explizit + RKL2, GPU-Energiebilanz) stimmt mit ihm auf < 1e-4·ΔT_max überein und läuft in der App mit einer Zwei-Materialien-Testszene. Nächster Task: Task_06.

| Task | Titel | Status |
|---|---|---|
| 01 | Design-System festlegen (Abnahme) | erledigt |
| 02 | Haupt-Editor entwerfen (Abnahme) | erledigt |
| 03 | Durchstich: WebGPU-Gerüst | erledigt |
| 04 | f64-Referenzlöser Wärmeleitung (Research) | erledigt |
| 05 | GPU-Wärmeleitung mit RKL2 (Research) | erledigt |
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
- **[Roadmap] Verifikation:** Der f64-Referenzlöser (Task_04, `src/sim/ref/`) ist das Testorakel für alle GPU-Löser. Benchmarks mit Sollwerten stehen im Bericht, Abschnitt "Verifikation und Validierung mit Sollwerten".

- **[Task_01] Design-Leitregeln:** UI neutralgrau, ein blauer Akzent; alle Overlays auf dem Simulationsfeld achromatisch (weiß + 1 px schwarzer Halo), Wert-Chips auf dem Feld immer dunkel; Semantikfarben (ok/warn/error, Serien) nie als Fläche auf dem Feld; Ampel immer Form + Text; Messwerte mit Einheit und Tabellenziffern; Touch-Dichte über `[data-density="touch"]`/`pointer: coarse` (Ziele ≥ 44 px). Standard-Farbskala Temperatur: inferno, Geschwindigkeit: viridis; kein Jet/Turbo.
- **[Task_01] Design-Dateien statt Claude-Artefakt:** Design liegt als eigenständige HTML-Dateien unter `docs/design/` im Repo (versioniert, offline). Erweiterungen des Designs (neue Ansichten vor Task_08/18/21 usw.) dort ergänzen und `docs/design.md` synchron halten.
- **[Task_02] Editor-Aufteilung:** Kopfleiste (Zeit, Stationär lösen, Modus, Ampel) immer sichtbar; Werkzeuge links, Inspector rechts (Tabs Objekt/Szene), Sensoren + Graph + Energiebilanz unten, Statusleiste mit Gitter, Δt, Schritte/s, GPU/CPU. Tablet: Rail bzw. Bottom-Sheet und Dock. Neue Ansichten (Materialbibliothek, Konsole, Export, Galerie) vor ihrem Task in `docs/design/` ergänzen.

- **[Task_03] Code-Struktur und Einstieg:** `src/main.ts` → `src/ui/App.svelte`; Schichten `src/sim/` (GPU-Kontext, Felder, WGSL), `src/render/` (Farbskalen, Render-Pass), `src/ui/` (Svelte, i18n, Theme, rAF-Laufzeit). Übersicht in `docs/architecture.md`, „Code-Struktur“.
- **[Task_03] Buffer-Layout (Entscheidung):** Felder als f32-**Storage-Buffer**, nicht Texturen; zeilenweise `j·nx + i`, ohne Halo, `j = 0` unten; Ping-Pong-Paar mit zwei festen Bind-Gruppen; ein Compute-Pass mit einem Dispatch je Teilschritt; Render-Pass liest den Storage-Buffer direkt. Grund: freie Indizierung, Reduktionen und weitere Felder im selben Schema; Texturfilter braucht der Löser nicht.
- **[Task_03] Geräteverlust:** `createGpuContext` (`src/sim/gpu/gpu-context.ts`) fragt nach `device.lost` neu Adapter + Device an und ruft `onRestored(device)`; jede GPU-Komponente baut ihre Ressourcen dort neu (Muster: `src/ui/sim-runtime.ts`). Der Simulationszustand geht dabei verloren.
- **[Task_03] Zentrale Tokens und i18n:** `src/ui/theme/tokens.css` ist die einzige Datei mit UI-Gestaltungswerten (wörtlich aus `docs/design.md`, per Test geprüft); `components.css`/`editor.css` sind wörtliche Design-Kopien; Feldfarbskalen in `src/render/colormap.ts`. Texte über `src/ui/i18n/` (Schlüssel in `de.ts`, Test erzwingt gleiche Schlüssel in `en.ts`), Zahlen über `format.ts` (DE `71,4 °C`, `2 380` mit U+202F).
- **[Task_03] Teilschrittraten (Platzhalter-Kernel, naiv explizit):** RTX 4080 Laptop GPU (`nvidia / lovelace`, Dawn/D3D12), 1000 Teilschritte je Übermittlung: **256² ≈ 446 000/s, 512² ≈ 279 000/s, 1024² ≈ 106 000/s**; bei 100 je Übermittlung 114 000 / 113 000 / 84 000/s (dispatch-gebunden, ~2 µs je Dispatch). In der App gilt Schritte/s ≤ Teilschritte je Bild × 60. SwiftShader (Software): 3 900 / 1 070 / 290/s. Tabelle und Messmethode: `docs/architecture.md`, „Messwerte Teilschrittrate“. Die Werte sind eine Obergrenze (zwei 4-MB-Buffer im L2-Cache); echte Löser liegen darunter.
- **[Task_04] Verbindliches Leitungsschema:** `docs/research/Task_04-referenzloeser-waermeleitung.md`, Abschnitt 3 – zellzentrierte FV, Index `j·nx + i` (j = 0 unten), Flächenleitwerte `gx[j·(nx−1)+i]`/`gy[j·nx+i]` harmonisch, Randflächen einheitlich als Tripel `Q_b = A(Tb − T_P) + B` (Dirichlet `A = 2k_Pℓ/Δ`, Robin `A = ℓ/(Δ/(2k_P) + 1/h)`, Neumann `B = q''_in·ℓ`), Körper fester Temperatur als Dirichlet-Zellen (Wert im Zellmittelpunkt). Alle integralen Größen pro Meter Tiefe (W/m, J/m). CPU- und GPU-Löser setzen genau dieses System um; Orakel ist `src/sim/ref/`.
- **[Task_04] Explizite Stabilitätsgrenze:** zellweise `Δt ≤ min Cap_p/D_p` (`maxStableDt`), nicht `ρc_pΔx²/(4k)` – an Dirichlet-Rändern bis Faktor 1,5 strenger (Ecke `/(6k)`), an Materialgrenzen anders. Gilt für jedes explizite Verfahren und die RKL2-Stufenwahl.
- **[Task_05] Löserschnittstelle:** `HeatSolver` (`src/sim/solver.ts`) mit `GpuHeatSolver` (WGSL, f32) und `RefHeatSolver` (f64, Orakel/CPU-Modus): `setProblem` (Feld bleibt bei gleichem Gitter), `setTemperature`, `setTimeStep(dt, "auto"|"explicit"|"rkl2")` → `StepPlan`, `step(n)`, async `readTemperature`/`readEnergy`. GPU zusätzlich `encodeSteps(encoder, n)` (Bildschleife), `requestDiagnostics()`/`latestEnergy()` (Bilanz ohne Readback je Schritt) und `FieldSource` für den Renderer. Aufarbeitung: `docs/research/Task_05-gpu-waermeleitung-rkl2.md`.
- **[Task_05] RKL2-Grenze:** `τ ≤ Δt_pos·(s²+s−2)/4` (≈ s²/4, nicht s²/2), `Δt_pos = maxStableDt` ist nach Gershgorin sicher; Stufen in Zuwachsform, exakte Bilanzgewichte β je Stufe. RKL2 ist bei Kupfer/Luft monoton; RKL1 unnötig.
- **[Task_05] f32-Regeln (gemessen):** Zustand θ = T − T_ref **mit Kompensationsterm** (TwoSum, eigener `lo`-Puffer) – ohne ihn 7·10⁻⁵ Energieverlust über 10⁵ explizite Schritte, mit ihm < 10⁻¹⁰. **FXC (Dawn/D3D12) optimiert `(a + b) − a` zu `b`** und tötet jede kompensierte Summation; Abhilfe: Faktor `one = 1` aus einem Uniform einmultiplizieren. Gilt für alle künftigen Kahan-/TwoSum-Stellen in WGSL (Task_09, 11, 14).
- **[Task_05] WebGPU-Limits:** Stufenkernel nutzt genau 8 Storage-Buffer (Mindestlimit `maxStorageBuffersPerShaderStage`); feste Zellen tragen ihren Bilanz-Akkumulator im ungenutzten `m0`-Eintrag. `cell` (16 B/Zelle) überschreitet ab ≈ 2900² das Mindestlimit `maxStorageBufferBindingSize` (128 MiB).
- **[Task_05] Durchsatz GPU-Leitung (RTX 4080 Laptop, Zwei-Materialien-Szene, ganze Messung in `docs/architecture.md`):** explizit 512² ≈ 84 000, 1024² ≈ 27 000, 2048² ≈ 2 000 Schritte/s (22 / 28 / 8 G Zell-Updates/s); RKL2 s = 10 (= 27·Δt_pos je Schritt): 5 800 / 2 000 / 263 Schritte/s → 321 / 28 / 0,9 s simulierte Zeit je s (explizit 172 / 14 / 0,25 s). SwiftShader (Software): 512² ≈ 75 Durchläufe/s (≈ 15× langsamer als der Platzhalter-Kernel, Ursache offen). Ab 2048² speicherbandbreitengebunden.
- **[Task_04] Implizite Löser (gemessen):** in Zuwachsform lösen (`Mδ = R(Tⁿ)`), Abbruch am normweisen Rückwärtsfehler `‖r‖/(‖b‖+‖diag(M)⊙x‖)`, globale Energie über Grobkorrektur entlang des Konstantvektors schließen. Ohne diese drei Punkte stagniert CG bzw. driftet die Energie schon in f64 (Details: Aufarbeitung Task_04, Abschnitt 5); auf der GPU in f32 erst recht.

## Auffälligkeiten & Details

Dinge, die global noch zu beachten sind: Besonderheiten, bekannte Einschränkungen, kleinere Details. Wird laufend ergänzt.

- **[Roadmap] GPU-Tests:** Headless Chrome deaktiviert die GPU standardmäßig und fällt auf Software-Renderer zurück; GPU-Tests müssen das berücksichtigen (Software-Adapter in CI, gelegentliche Läufe auf echter Hardware).
- **[Task_03] GPU-Test-Setup (funktionierende Konfiguration):** Playwright-Headless-Shell (Chromium 159). Windows-Standard = **echte GPU** mit `--enable-unsafe-webgpu --ignore-gpu-blocklist --use-angle=d3d11 --disable-dawn-features=use_dxc` (ohne `use_dxc`-Abschaltung scheitert `requestDevice`, weil der Shell `dxcompiler.dll` fehlt). `HEAT2D_WEBGPU=swiftshader` (und Nicht-Windows) = **Software-Adapter** mit `--use-webgpu-adapter=swiftshader --use-angle=swiftshader` (ohne das zweite Flag Geräteverlust beim Canvas). Beide Modi sind grün. Im Hardware-Testmodus fehlt `shader-f16` (FXC). Details: `docs/testing.md`.
- **[Task_03] Biome + Svelte:** Biome 2 sieht Nutzung im Svelte-Markup nicht → Override in `biome.json` (unused-Regeln für `*.svelte` aus); `npm run check` prüft dort. Die Design-CSS-Dateien in `src/ui/theme/` sind vom Formatter ausgenommen.
- **[Task_03] Node-Skripte unter Git-Bash:** Pfade nie als `/c/Users/...` an Node übergeben (wird zu `C:\c\Users\...`); Windows-Pfade `C:/Users/...` nutzen.
- **[Task_03] Offene Punkte zur Durchsicht durch den Nutzer:** Editor-Hülle nur im Desktop-Layout (Tablet folgt in Task_07); Zeitanzeige zeigt vorläufig Teilschritte statt simulierter Zeit; Inspector-Auswahlfelder sind native Selects. Alle Entscheidungen dieses Tasks per Delegation getroffen.
- **[Task_05] Offene Punkte zur Durchsicht durch den Nutzer:** Abweichung der RKL2-Grenze vom Task-Text (s²/4 statt s²/2, belegt); kompensierter f32-Zustand (zusätzlicher Puffer, ursprünglich nicht geplant); Testszene (Kupferstab in PVC, 0,5 m, Heizkörper 70 °C) und Superschritt 27·Δt_pos selbst gewählt; „Schritte je Bild“ ist jetzt ein Maximum, das ein 12-ms-Frame-Budget herunterregelt; Henning-Szenario mit eigenen Material-/Heizwerten (PDF nennt sie in der Zusammenfassung nicht). Alle Entscheidungen per Delegation.
- **[Task_04] Offene Punkte zur Durchsicht durch den Nutzer:** Abweichung von der Task-Formel für die explizite Stabilitätsgrenze (strengere zellweise Grenze); das Energy2D-Szenario „zwei Körper“ ist selbst gewählt (der IFI-Artikel nennt keine Materialien/Maße); Robin-Halbzellenform ist eigene Herleitung (keine FV-Primärquelle gefunden, durch exakten Wandtest und MMS-Ordnung 2 belegt). Alle Entscheidungen per Delegation.
- **[Roadmap] Readback ist asynchron** (`mapAsync`); Sensorwerte laufen ein bis drei Bilder nach. Nie pro Teilschritt zurücklesen.
- **[Roadmap] Geräteverlust** (device lost) muss überall behandelt werden: Ressourcen neu erzeugen.
- **[Roadmap] Ungeprüfte Sollwerte:** Geometrie und Materialdaten der ISO-10211-Fälle, de-Vahl-Davis-Geschwindigkeitsmaxima und Gray/Giorgini-Grenzen stammen nur aus dem Gedächtnis der Rechercheure und sind in den Research-Schritten an Primärquellen zu prüfen.
- **[Roadmap] Mehrere CPU-Threads im Browser** brauchen COOP/COEP-Header (GitHub Pages kann sie nicht setzen); der CPU-Fallback ist deshalb einsträngig (ein Worker) auszulegen.
