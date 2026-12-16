# Task_62: Galerie-Beispiel „Stoßlüften im Winter“

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_62.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Ein fertiges Galerie-Beispiel mit Lektion, das den Nutzerwunsch zeigt: Raum 4 m × 2,5 m mit 21 °C / 50 % (markierte Luftmasse), Fenster 1,2 m hoch in der Außenwand, außen 2 °C / 80 %. Sichtbar: Kaltluft fällt von der Brüstung, Austauschstrom, Anteil Außenluft über die Zeit, Feuchte der Mischluft, warme Wände.

## Kontext & Abhängigkeiten

- **Voraussetzung:** Task_61 archiviert.

## Umfang

- `src/core/scene/examples/stosslueften-winter.json` nach Aufarbeitung 9 (Gebiet 6,4 × 3,2 m, Außenzone 2,1 m, Wand 0,3 m, Öffnung y = 1,1…2,3 m, Ränder West/Nord `outlet`, Süd/Ost `wall`, Gitter 384 × 192 bzw. 512 × 256 für „Genau“), Sensoren (Markierung/Feuchte im Raum, Volumenstrom-Linie, Hygrometer/Thermometer), Eintrag in `src/gallery/examples.ts`, Lektion (`src/gallery/lessons.ts`) mit Erklärung der Regime-Anzeige „turbulent – 2D nicht repräsentativ“ und der Grenzen.
- Empfindlichkeit prüfen: Breite der Außenzone (doppelte Breite → Anfangsaustausch < 5 % Änderung), Gitter (384 × 192 gegen 512 × 256: Außenluftanteil nach 20 s auf 5 %).
- E2E-/Galerie-Tests anpassen (Kartenzahl), Kurzanleitung DE/EN.

## Research vorab

Erledigt: [`docs/research/Task_59-luftaustausch-feuchte.md`](../../docs/research/Task_59-luftaustausch-feuchte.md), Abschnitte 7.8, 8, 9.

## Tests

- Beispiel lädt, validiert, läuft ohne NaN; Bilanzen (Energie, Wasser, Markierung) innerhalb der Ampelschwellen.
- Frühe Phase (GPU): Außenluftanteil nach 10 s im Band 15–27 %, nach 20 s 33–45 % (Richtwerte Prototyp 21 % / 38–39 %, Band begründen und nach dem ersten Lauf festlegen); Austauschstrom im Plausibilitätsband 0,15 ≤ q/√(g′₀H³) ≤ 0,33 in den ersten 5 s.
- Feuchte: φ der Mischluft ≤ 80 % + Toleranz (kein Nebel).

## Akzeptanzkriterien

- Beispiel in Galerie und Lektion, Tests grün, Doku aktualisiert; erreichte Werte in der Aufarbeitung (Abschnitt 9) eingetragen.

## Notizen zu diesem Task

- **Entscheidung per Delegation (2026-12-16):** keine Lektion – Lektionen dürfen nur Beispiele ohne WebGPU-Pflicht enthalten (Task_42, `tests/unit/gallery/lessons.test.ts`). Erklärung der Regime-Anzeige „turbulent – 2D nicht repräsentativ“ und der Grenzen steht im Galerietext.
- Bänder nach dem ersten Lauf festgelegt (Auftrag des Tasks): 10 s 15–27 % (erreicht 22,5 %), 20 s 35–52 % (erreicht 45,2 %, 512 × 256: 47,3 %). Abweichung zum Prototyp (38–39 %) durch andere Außenzone (3 m mit Deckel und Dämpfung) und gröbere Gitter.
- Kartenzahl in `tests/e2e/gallery.spec.ts` 19 → 20 (Auftrag des Tasks).

## Abschluss-Checkliste

- [x] "Research vorab" geprüft und verlinkt
- [x] Alle Akzeptanzkriterien erfüllt, Tests permanent in `tests/` und grün (voller Lauf: nur die bekannten Fehlschläge in `history.test.ts`)
- [x] "Erkenntnisse für Folge-Agenten" ausgefüllt
- [x] Folge-Tasks und `Roadmap/README.md` geprüft und angepasst
- [x] Datei ohne `RUN_` nach `Roadmap/Archiv/` verschoben

## Erkenntnisse für Folge-Agenten

- Kopfloser GPU-Lauf des Beispiels: `src/validation/airing.ts` (`runAiringGpu`, `airingScene(extra)` für eine breitere Außenzone). Auswertung über Zellmittel im Raum, Zustrom an der u-Fläche in Wandmitte.
- **Fehler aus Task_60 gefunden und behoben:** `scalar.wgsl` las im MUSCL-Begrenzer für Zellen ohne Fluid den Platzhalter −1e30; das treibt den van-Leer-Begrenzer an die TVD-Grenze, an der Sturzecke fiel die Markierung auf −1,5 (f64-Referenz liest 0 und blieb in [0, 1]). Jetzt `wn()` mit 0 wie f64. Reproduzierender Test 128 × 64 in `tests/browser/sim/gpu/stosslueften.test.ts`. Die Task_60-Tests hatten keine Festkörperecken mit starker Strömung.
- Erreicht: Austauschstrom q⁺/√(g′₀H³) 0,253 (Mittel 1…5 s), Spitze 0,284; doppelte Außenzone −1,1 %; φ der Mischluft ≤ 64 %; Ampel im Galerie-Browsertest ohne Warnung. Laufzeit der GPU-Tests ≈ 3 min.

