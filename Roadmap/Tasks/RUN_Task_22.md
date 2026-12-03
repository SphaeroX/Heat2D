# Task_22: Desktop-Paket und Release v1.0

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_22.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Heat2D ist als installierbare, offline nutzbare Web-App (PWA) auf einem statischen Hoster und als Tauri-2-Windows-Anwendung ohne separat zu installierende Laufzeit auslieferbar. Release-Prozess, Lizenz, README und Nutzer-Doku sind fertig – Version 1.0.

## Kontext & Abhängigkeiten

- **Voraussetzung:** Task_21 archiviert.
- **Relevantes Vorwissen:** Bericht `reports/Energy2D Nachfolger Recherche und Plan.md`: Tauri 2/WebView2 (WebGPU in WebView2 noch durch Test zu bestätigen), Signaturoptionen (Microsoft Store/MSIX kostenlos, SignPath Foundation für Open Source, OV-Zertifikat), MCP-Brücke als Sidecar aus Task_19. Abgenommenes Design: `Roadmap/README.md`, Abschnitt "Design-Referenz", und `docs/design.md`; Gestaltungswerte nur aus den zentralen Tokens.

- **Aus Task_12 (CPU-Modus):** Der CPU-Worker ist ein eigener Chunk (`dist/assets/worker-*.js`) – im Service Worker der PWA mit vorhalten. COOP/COEP sind nicht nötig (ein Worker, kein SharedArrayBuffer). Erzwingen zum Prüfen: `?backend=cpu`; E2E `tests/e2e/cpu.spec.ts` entfernt `navigator.gpu` per `addInitScript`.

## Umfang

**Gehört dazu:**

- PWA: Manifest, Service Worker, Offline-Cache, Update-Hinweis.
- Statisches Hosting (z. B. GitHub Pages/Netlify/Cloudflare Pages) mit Build-Pipeline.
- Tauri-2-Projekt: Fenster, Dateizugriff (Öffnen/Speichern nativ), MCP-Sidecar, Installer (MSI/NSIS oder MSIX); Prüfung, dass WebGPU in WebView2 läuft (sonst CPU-Modus).
- Versionierung, Changelog, Lizenzdatei (MIT oder Apache-2.0 wie entschieden), Third-Party-Lizenzen.
- README und Nutzer-Doku (DE/EN): Funktionen, Grenzen (2D-Annahme, Regime), Validierung, Systemanforderungen.

**Gehört nicht dazu:**

- Code-Signatur-Kauf ohne Nutzerentscheidung (siehe offene Frage).
- macOS-/Linux-Desktop-Pakete (Browser deckt sie ab).

## Umsetzungsschritte

1. PWA-Konfiguration und Offline-Fähigkeit umsetzen.
2. Hosting-Pipeline einrichten (nach Freigabe durch den Nutzer – Veröffentlichung ist eine Außenwirkung).
3. Tauri-2-Hülle mit nativen Dateidialogen und MCP-Sidecar bauen; WebGPU in WebView2 prüfen.
4. Installer bauen und auf einem sauberen Windows 11 testen.
5. Lizenz, Changelog, README, Nutzer-Doku schreiben.
6. Release-Kandidat durch die vollständige Testsuite inklusive langsamer Benchmarks laufen lassen.

## Tests

Alle Tests dieses Tasks werden permanent in `tests/` im Hauptverzeichnis des Projekts abgelegt (siehe `AGENTS.md`).

- Service Worker: App lädt offline nach einmaligem Besuch (E2E).
- Tauri-Build: Smoke-Test startet die App und führt eine Simulation aus (CI oder dokumentierter manueller Test).
- Vollständige Testsuite inkl. Benchmarks grün auf dem Release-Kandidaten.

## Akzeptanzkriterien

Der Task gilt erst als fertig, wenn alle Punkte erfüllt und durch Tests oder einen konkreten Befehl belegt sind:

- Alle Tests grün.
- Installer läuft auf einem frischen Windows 11 ohne Zusatzinstallationen; GPU- oder CPU-Modus wird korrekt gewählt.
- README, Lizenz, Changelog und Nutzer-Doku liegen vor; der Nutzer hat das Release freigegeben.
- Abgleich mit dem abgenommenen Entwurf: Die betroffenen Oberflächenteile wurden im Browser gegen das Design-Artefakt geprüft (Screenshot), Abweichungen sind keine oder im Artefakt nachgezogen und abgenommen.

## Offene Fragen / Annahmen

- Hinweis Task_21: Die Validierungsgalerie (Datei → Galerie und Validierung → Schnelle Fälle) eignet sich als Abnahmetest der Release-Builds (WebGPU in WebView2).
- Hinweis Task_19: Der MCP-Server ist ein Node-Prozess (`dist-mcp/main.js`, Abhängigkeiten `@modelcontextprotocol/server`, `ws`); für den Desktop entweder als Sidecar (z. B. mit Node-SEA gebündelt) mitliefern oder Node voraussetzen. Tauri-Origins (`tauri://localhost`, `http(s)://tauri.localhost`) erlaubt die Brücke bereits.
- Offen: Signaturweg unter Windows (Store/MSIX, SignPath, OV-Zertifikat oder zunächst unsigniert) – Nutzer entscheidet.
- Offen: Hosting-Anbieter und Domain – Nutzer entscheidet.

## Notizen zu diesem Task

Taskspezifische Informationen während der Arbeit hier festhalten. Taskübergreifendes gehört in `Roadmap/README.md`.

- **Entscheidung des Nutzers (2026-12-03):** Hosting über GitHub Pages mit einem GitHub-Workflow, wenn alles fertig ist; verlinken und eine schöne README schreiben. Repository `SphaeroX/Heat2D` (öffentlich, für Pages im freien Plan nötig), Adresse <https://sphaerox.github.io/Heat2D/>.
- **Veröffentlicht (2026-12-03):** Repository <https://github.com/SphaeroX/Heat2D> (öffentlich, Themen gesetzt), Workflows CI und Pages grün, App live unter <https://sphaerox.github.io/Heat2D/> (geprüft: GPU-Modus, Simulation läuft, Service Worker aktiv, keine Konsolenfehler).
- **Signatur:** nicht entschieden → Installer unsigniert (SmartScreen-Warnung, in README und Kurzanleitung beschrieben). Offen für eine spätere Entscheidung (Store/MSIX, SignPath, OV-Zertifikat).
- **PWA:** `vite-plugin-pwa` 2.0 (Workbox), Vorab-Cache aller Build-Dateien (23 Einträge, ≈ 1,35 MB), `clientsClaim` für offline ab dem ersten Besuch, Update-Hinweis statt stillem Austausch. E2E-Projekt `pwa` gegen `vite preview` (offline neu laden, Galerie-Beispiel offline öffnen). Unterpfad `/Heat2D/` geprüft (App, Service-Worker-Scope, Strömungsszene ohne Fehler).
- **Desktop:** Tauri 2.13, Installer `Heat2D_1.0.0_x64-setup.exe` (NSIS, ≈ 4 MB, DE/EN) und `Heat2D_1.0.0_x64_en-US.msi` (≈ 5 MB), WebView2-Bootstrapper eingebettet. Rauchtest `npm run test:desktop`: Rechenwerk **gpu** (NVIDIA Lovelace) in WebView2 158, 130 Schritte, ISO 10211 Fall 1 max. 0,048 K. Dateidialoge über die File System Access API von WebView2 (keine Plugins nötig). MCP auf dem Desktop: eigener Node-Prozess (kein gebündelter Sidecar; Abweichung, dokumentiert in `docs/mcp.md`).
- **Nicht geprüft:** Installation auf einem frischen Windows 11 ohne Entwicklungswerkzeuge (keine saubere VM verfügbar) – der Installer bettet den WebView2-Bootstrapper ein, die App fällt ohne WebGPU auf den CPU-Modus zurück; Prüfung durch den Nutzer steht aus.
- **Befund beim Abgleich:** Ansicht-Leiste mit Feld-Umschalter (Strömung) ließ bei 1440 px die Farbskala-Auswahl unter die Schalter rutschen → dichte Variante (`ed-viewbar--dense`).
- **Lizenzen:** MIT (bestehende `LICENSE`), `THIRD_PARTY_LICENSES.md` generiert (10 npm-Pakete, 249 Crates; MPL-2.0: Mediabunny, Servo-Crates). `npm audit`: 4 moderate Befunde nur im Build-Werkzeug `workbox-build`.

## Abschluss-Checkliste

Reihenfolge und Details stehen in `AGENTS.md`, Abschnitt "Abschluss- und Archivierungs-Workflow".

- [ ] Falls vorhanden: "Research vorab" abgeschlossen und verlinkt
- [ ] Alle Akzeptanzkriterien erfüllt, Tests liegen permanent in `tests/` und laufen grün
- [ ] Abschnitt "Erkenntnisse für Folge-Agenten" unten ausgefüllt
- [ ] Folge-Tasks und `Roadmap/README.md` geprüft und bei Bedarf angepasst
- [ ] Datei ohne `RUN_` nach `Roadmap/Archiv/` verschoben

## Erkenntnisse für Folge-Agenten

<!-- ERKENNTNISSE-OFFEN: Vor der Archivierung ausfüllen und diese Zeile löschen. -->

**Stand vor der Archivierung (offen):** alle automatischen Tests grün (Suite, E2E 19/19 inkl. PWA, Desktop-Rauchtest). Offen sind nur Punkte, die der Nutzer erbringen muss: (1) Installer auf einem frischen Windows 11 ohne Zusatzinstallationen prüfen, (2) Release freigeben (Veröffentlichung auf GitHub Pages ist beauftragt), (3) Sichtprüfung der delegierten Design-Ergänzungen, (4) Signaturweg.

- **Umgesetzt (und Abweichungen vom Plan):** PWA (Manifest, Service Worker, Offline, Update-Hinweis), GitHub-Workflows (CI, Pages), Tauri-2-Hülle mit Installer und Rauchtest, Version 1.0.0, Changelog, README, Kurzanleitung DE/EN, Drittlizenzen. Abweichungen: MCP-Server auf dem Desktop als eigener Node-Prozess statt Sidecar; Dateizugriff über die File System Access API von WebView2 statt Tauri-Plugins; unsigniert.
- **Learnings & Stolpersteine:** (1) `vite-plugin-pwa` fügt den Manifest-Link selbst ein; ohne `clientsClaim` kontrolliert der erste Service Worker die offene Seite nicht (offline erst nach zweitem Besuch). (2) Das virtuelle Modul `virtual:pwa-register` existiert nur mit dem Plugin – im Vitest-Browserprojekt per Alias auf einen Stub, sonst scheitert der Import jeder Datei, die `App.svelte` lädt. (3) Git Bash wandelt Umgebungsvariablen wie `/Heat2D/` in Windows-Pfade um (`MSYS_NO_PATHCONV=1`); `vite preview` braucht denselben `HEAT2D_BASE` wie der Build. (4) Während `tauri build` läuft, nicht in `dist/` bauen – die Assets werden beim Rust-Kompilieren eingebettet. (5) Release-Builds haben kein Konsolenfenster: Rauchtest-Bericht in eine Datei statt nach stdout. (6) Zeitbenchmarks und knappe Standard-Timeouts (z. B. `two-bodies.test.ts`, 5 s) verfehlen unter Volllast gelegentlich – einzeln wiederholen.
- **Wichtige Entscheidungen und ihre Gründe:** GitHub Pages (Nutzer); Prompt-Update statt automatischem Austausch (laufende Szenen nicht verlieren); WebView2-Bootstrapper eingebettet (frisches Windows ohne Netzinstallation); kein Sidecar (Node-SEA-Bündelung wäre eigener Aufwand, MCP ist optional).
- **Auswirkungen auf Folge-Tasks:** Nach v1.0: Signatur, Desktop-Release-Workflow (Installer als GitHub-Release), gebündelter MCP-Sidecar, Offscreen-Export mit Overlays.
- **Hinweise zu Tests und Befehlen:** `npm run test:e2e` (Projekte `app` und `pwa`; das PWA-Projekt baut selbst), `npm run tauri build` und `npm run test:desktop`, `npm run licenses` nach Abhängigkeitsänderungen. Pages lokal prüfen: `HEAT2D_BASE=/Heat2D/ npm run build` und `HEAT2D_BASE=/Heat2D/ npx vite preview` (Git Bash: `MSYS_NO_PATHCONV=1`).
