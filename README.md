<div align="center">

<img src="public/icons/icon-192.png" width="96" height="96" alt="Heat2D" />

# Heat2D

**Wärmeübertragung in 2D – interaktiv, auf der GPU und nachprüfbar.**

Wärmeleitung · Konvektion · Wärmestrahlung · Sonne · Thermostate – im Browser und als Windows-App.

[**▶ Heat2D im Browser starten**](https://sphaerox.github.io/Heat2D/) · [Kurzanleitung](docs/user-guide.md) · [Quick guide (EN)](docs/user-guide.en.md) · [Changelog](CHANGELOG.md)

[![CI](https://github.com/SphaeroX/Heat2D/actions/workflows/ci.yml/badge.svg)](https://github.com/SphaeroX/Heat2D/actions/workflows/ci.yml)
[![Pages](https://github.com/SphaeroX/Heat2D/actions/workflows/pages.yml/badge.svg)](https://sphaerox.github.io/Heat2D/)
[![Lizenz: MIT](https://img.shields.io/badge/Lizenz-MIT-blue.svg)](LICENSE)

![Heizkörper unter dem Fenster: Konvektion mit Stromlinien, Sensoren und Energiebilanz](docs/screens/hero-heizkoerper.png)

</div>

## Was ist Heat2D?

Heat2D ist ein Sandkasten für Wärmeübertragung im Stil von Energy2D – neu gebaut für WebGPU. Körper zeichnen, Materialien aus einer Bibliothek mit Quellen zuweisen, Heizungen, Sonne und Ventilatoren dazu – und zusehen, wie sich Temperatur und Strömung entwickeln, während man weiter bearbeitet. Der Unterschied: **Jede Zahl ist geprüft.** Alle Löser laufen gegen analytische Lösungen, einen unabhängigen f64-Referenzlöser und veröffentlichte Benchmarks; die App rechnet diese Benchmarks auf Knopfdruck auf deinem Gerät nach.

|                                                                     |                                                             |
| ------------------------------------------------------------------- | ----------------------------------------------------------- |
| ![Strahlungsschild](docs/screens/hero-strahlungsschild.png)         | ![Validierungsgalerie](docs/screens/task21-validierung.png) |
| **Wärmestrahlung:** blankes Aluminium als Strahlungsschild          | **Validierung** auf dem eigenen Gerät: Soll, Ist, Ampel     |
| ![Haus in der Sonne](docs/screens/task17-haus-sonne.png)            | ![Galerie](docs/screens/task21-galerie.png)                 |
| **Sonne und Thermostat:** Haus mit Tagesgang und geregelter Heizung | **Galerie** mit fünfzehn Beispielen                         |

## Funktionen

- **Physik:** Wärmeleitung (explizit, RKL2-Superschritte, implizit, „stationär lösen“ per Mehrgitter-PCG) · inkompressible Strömung und Konvektion (Boussinesq, konjugiert, Ventilatoren) · graue diffuse Wärmestrahlung mit Sichtfaktoren · Sonne aus Ort und Zeit mit Schatten und Glas · Zweipunkt- und PI-Thermostate.
- **Editor:** Rechtecke, Ellipsen, Polygone und Freiformen live bearbeiten, während die Simulation läuft · Körper aus SVG-Dateien importieren oder aus Bildern und Fotos nachzeichnen (Konturerkennung, Pinsel, Nachfahren) · Materialbibliothek mit 69 Stoffen und Quelle je Wert · Ränder je Seite · Varianten (A, B, C …) einer Szene in einer Projektdatei · Undo/Redo · Maus, Stift und Touch · Deutsch/Englisch, hell/dunkel.
- **Messen:** Thermometer, Wärmestromlinien, Bereichsmittel, Anemometer · Live-Graph und CSV · Energiebilanz und Genauigkeitsampel · Kennzahlen Ra, Re, Pr, Nu.
- **Darstellung:** vier Farbskalen, Isothermen, Wärmestrompfeile, Tracer, Stromlinien, Wirbelstärke · Zeitraffer bis ×1000.
- **Teilen:** Link mit der ganzen Szene im URL-Fragment (nichts wird hochgeladen) · iframe-Einbettung für Lernplattformen · Export als PNG, Video (WebM), CSV und VTK.
- **Automatisieren:** Kommando-API mit [Dokumentation](docs/api.md) · Skriptkonsole (JavaScript-Sandbox, Aufgaben in simulierter Zeit) · [KI-Verbindung über MCP](docs/mcp.md) für Claude Desktop/Code.
- **Überall:** installierbare PWA (offline nach dem ersten Besuch) · Windows-App (Tauri 2) · CPU-Modus ohne WebGPU (f64, kleinere Gitter).

## Validiert

| Benchmark                            | Kenngröße                                                 | Ergebnis                      |
| ------------------------------------ | --------------------------------------------------------- | ----------------------------- |
| ISO 10211 Fall 1 / Fall 2            | Temperaturen, Wärmestrom (Normtoleranz ±0,1 K / ±0,1 W/m) | 0,048 K · 0,039 K · 9,489 W/m |
| de Vahl Davis Ra = 10⁴ … 10⁶         | mittlere Nusselt-Zahl (Hortmann et al.)                   | +0,25 / +0,22 / +0,19 %       |
| Rayleigh-Bénard                      | Einsetzen der Konvektion bei Ra_c = 1707,76               | 1600 klingt ab, 1800 wächst   |
| Deckelgetriebener Hohlraum Re = 1000 | \|ψ\|min (Botella & Peyret)                               | −0,57 %                       |
| DFG-Zylinder 2D-2                    | Strouhal-Zahl, C_D,max (Schäfer & Turek)                  | +0,62 % · −2,08 %             |
| Sichtfaktoren                        | Hottels Crossed-String-Regel                              | < 1 %                         |

Modus „Genau“ auf der Entwicklungs-GPU; die Validierungsgalerie (Datei → Galerie und Validierung) zeigt die Werte auf deinem Gerät. Herleitungen und Quellen: [`docs/research/`](docs/research/).

## Installieren

- **Browser:** <https://sphaerox.github.io/Heat2D/> in Chrome oder Edge ab Version 113 öffnen; über das Installieren-Symbol der Adressleiste als App einrichten.
- **Windows:** Installer `Heat2D_1.3.0_x64-setup.exe` bzw. `.msi` von den [Releases](https://github.com/SphaeroX/Heat2D/releases) laden oder selbst bauen (`npm run tauri build`, siehe unten). Die Pakete sind nicht signiert; SmartScreen zeigt beim ersten Start eine Warnung. WebView2 wird bei Bedarf mitinstalliert.
- **Ohne WebGPU** startet Heat2D automatisch im CPU-Modus (Hinweis in der App).

## Entwickeln

Voraussetzungen: Node.js ≥ 24, npm; für die Desktop-App zusätzlich Rust (stable) und die [Tauri-Voraussetzungen](https://tauri.app/start/prerequisites/).

```bash
npm install
npm run dev            # http://localhost:5173 (CPU-Modus erzwingen: ?backend=cpu)
npm test               # Unit- und Browser-Tests (WebGPU über Playwright/Chromium)
npm run test:e2e       # Ende-zu-Ende-Tests
npm run build          # Web-App nach dist/ (PWA)
npm run build:mcp      # MCP-Server nach dist-mcp/
npm run tauri build    # Windows-Installer (NSIS/MSI)
npm run test:desktop   # Rauchtest der gebauten Desktop-App
```

Heat2D ist streng testgetrieben entwickelt: Regeln in [`AGENTS.md`](AGENTS.md), Architektur in [`docs/architecture.md`](docs/architecture.md), Teststrategie in [`docs/testing.md`](docs/testing.md), Designsystem in [`docs/design.md`](docs/design.md), Szenenformat in [`docs/scene-format.md`](docs/scene-format.md), Entwicklungsverlauf in [`Roadmap/`](Roadmap/README.md).

**Technik:** TypeScript 6 · Svelte 5 · Vite 8 · WebGPU/WGSL · Vitest + Playwright · Biome · Tauri 2 · MCP TypeScript SDK · Mediabunny.

## English

Heat2D is an interactive 2D heat-transfer sandbox in the spirit of Energy2D, rebuilt for WebGPU: draw bodies, assign materials from a sourced library, add heaters, sunlight and fans, and watch temperature and flow evolve while you keep editing. Every solver is verified against analytical solutions, an independent f64 reference solver and published benchmarks – and the app re-runs those benchmarks on your device. Try it at <https://sphaerox.github.io/Heat2D/>; see the [quick guide](docs/user-guide.en.md).

## Lizenz

MIT – siehe [`LICENSE`](LICENSE). Mitgelieferte Pakete Dritter: [`THIRD_PARTY_LICENSES.md`](THIRD_PARTY_LICENSES.md). Heat2D enthält keinen Quelltext und keine Beispieldateien von Energy2D.
