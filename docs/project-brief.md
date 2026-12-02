# Projektbild

> Wann lesen: wenn Ziel, Umfang oder Abgrenzung des Projekts unklar sind.

Ziel, Zielgruppe, Funktionen und Nicht-Ziele werden an einer Stelle gepflegt: [Roadmap/README.md](../Roadmap/README.md), Abschnitt "Projektziel". Hintergrund und Begründungen: `reports/Energy2D Nachfolger Recherche und Plan.md`.

## Kurzfassung

Heat2D ist ein interaktiver 2D-Sandkasten für Wärmeleitung, Konvektion und Strahlung im Stil von Energy2D, GPU-beschleunigt (WebGPU), in SI-Einheiten und gegen Normfälle und Benchmarks verifiziert. Zielgruppe: allgemein (Schule bis Ingenieur-Abschätzung).

## Rahmenbedingungen

- Plattformen: Browser (Desktop, Tablet/Touch), PWA, Windows-Desktop über Tauri 2; CPU-Fallback ohne WebGPU.
- Sprachen der Oberfläche: Deutsch und Englisch; dunkles und helles Theme.
- Kein eigenes Backend; Teilen per URL-Fragment. MCP-Anbindung lokal.
- Lizenz: MIT. Dokumentationssprache: Deutsch.

## Offene Entscheidungen

- Hosting-Anbieter und Windows-Signaturweg (Task_22).

---
Pflege: Bei Änderungen an Zielen oder Umfang diese Datei aktualisieren.
