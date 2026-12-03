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
