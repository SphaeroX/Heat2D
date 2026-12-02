# Code-Styling und Formatierung

> Wann lesen: vor dem Schreiben, Ändern oder Formatieren von Code.

## Werkzeuge

- Formatter und Linter: Biome – `npm run format`, `npm run lint`. Konfiguration in `biome.json` ist maßgeblich.
- Typprüfung inkl. Svelte: `npm run check` (svelte-check). Biome prüft Svelte-Dateien nur teilweise; `check` ist deshalb Pflicht.

## Verbindlich

- Physikalische Größen intern immer in SI-Basiseinheiten (m, s, K, W, kg, J). Umrechnung nur an der UI-Grenze über das Einheitenmodul.
- Variablen mit physikalischer Bedeutung tragen die Einheit im Doc-Kommentar, wenn sie nicht offensichtlich ist (`/** W/(m·K) */ k`).
- Keine Gestaltungswerte (Farben, Abstände, Schriftgrößen) im Code außerhalb der zentralen Token-Datei.
- Alle sichtbaren Texte über i18n-Schlüssel, nie fest im Markup.
- WGSL: ein Kernel pro Datei oder klar getrennte Entry-Points; Workgroup-Größe als Konstante oben in der Datei.

## Empfehlung

- Reine Funktionen im Kern; Seiteneffekte (GPU, DOM) an den Rändern.
- Kurze Kommentare nur dort, wo Numerik oder Physik nicht selbsterklärend ist, mit Quellenverweis (`docs/research/…`).

---
Pflege: Bei Änderungen an Stil- oder Tool-Regeln diese Datei sofort aktualisieren.
