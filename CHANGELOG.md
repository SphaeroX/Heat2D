# Changelog

Format nach [Keep a Changelog](https://keepachangelog.com/de/1.1.0/), Versionen nach [Semantic Versioning](https://semver.org/lang/de/).

## [1.0.0] – 2026-12-03

Erste Version. Heat2D simuliert Wärmeübertragung in 2D-Schnitten auf der GPU und belegt seine Zahlen mit Benchmarks.

### Physik und Numerik

- **Wärmeleitung** auf der GPU (WebGPU/WGSL) mit expliziten und RKL2-Superschritten, impliziten Schritten und „Stationär lösen“ (Mehrgitter-PCG); f64-Referenzlöser als Testorakel und CPU-Modus.
- **Strömung** (inkompressible Projektion auf versetztem Gitter mit Flächenanteilen) und **Konvektion** (Boussinesq-Auftrieb, konjugierte Wärmeübertragung, Ventilatoren, Kennzahlen Ra/Re/Pr/Nu).
- **Wärmestrahlung** grau-diffus zwischen Oberflächen (Sichtfaktoren per Strahlen, Radiosität auf der GPU).
- **Sonne** (Stand aus Ort und Zeit oder Winkel, Schatten, Glas, Tagesgang) und **Thermostate** (Zweipunkt, PI).
- Energiebilanz und Genauigkeitsampel in jeder Szene.

### Bedienung

- Editor für Rechtecke, Ellipsen und Polygone mit Live-Rasterung während der Simulation; Maus, Stift, Touch, Tastatur; vier Layouts bis Tablet hoch.
- Materialbibliothek mit 69 Stoffen und Quelle je Wert; Szenentiefe, Ränder je Seite, Anzeigeeinheiten.
- Sensoren (Thermometer, Wärmestrom, Bereichsmittel, Anemometer), Live-Graph, CSV-Export.
- Farbskalen, Isothermen, Wärmestrompfeile, Tracer, Stromlinien, Zeitraffer bis ×1000.
- Kommando-API mit Skriptkonsole (JavaScript-Sandbox, Aufgaben in simulierter Zeit).
- KI-Verbindung über MCP (Claude Desktop/Code) nach Zustimmung in der App.
- Teilen per Link (Szene im URL-Fragment), iframe-Einbettung, Export als PNG, Video, CSV und VTK.
- Galerie mit 12 Beispielen und Validierungsgalerie mit 12 Benchmarks (ISO 10211, de Vahl Davis, Rayleigh-Bénard, Hohlraum, DFG-Zylinder, Sichtfaktoren).

### Auslieferung

- Installierbare Web-App (PWA, offline nach dem ersten Besuch) auf GitHub Pages.
- Windows-Desktop-App (Tauri 2, WebView2) mit Installer (NSIS/MSI, unsigniert).
- Oberfläche und Kurzanleitung auf Deutsch und Englisch.
