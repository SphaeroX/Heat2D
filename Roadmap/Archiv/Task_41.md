# Task_41: Wolken, Bäume und bewegte Verschattung

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_41.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Objekte, die nur die Sonne abschatten (Durchlässigkeit 0…1) und sich über die Zeit bewegen können – Vorlagen Wolke und Baum.

## Kontext & Abhängigkeiten

- **Voraussetzung:** Task_40 archiviert.
- **Herkunft:** Funktionsabgleich mit Energy2D (Task_28), Aufarbeitung [`docs/research/Task_28-energy2d-funktionsabgleich.md`](../../docs/research/Task_28-energy2d-funktionsabgleich.md), Lücken L13, L14. Lizenzgrenze: kein Energy2D-Quelltext, keine Energy2D-Beispieldateien – nur aus öffentlichen Beschreibungen ableiten, eigene Gleichungen mit Quelle.
- Sonnenlöser Task_17; Bilder/Clipart aus Task_34.
- **Design:** Neue Bedienelemente zuerst im Artefakt `docs/design/haupt-editor.html` (wörtlicher CSS-Block, per Test geprüft) und in `docs/design.md` ergänzen; Gestaltungswerte nur aus Tokens, Feld-Overlays achromatisch. Design-Entscheidungen sind an den Agenten delegiert (Nutzer, 2026-12-03); Abnahme mit der Durchsicht am Ende.

## Umfang

**Gehört dazu:**

- Objektart „Verschatter“ (nimmt nicht an Leitung/Strömung teil), gleichförmige Bewegung mit Wiedereintritt am Rand.
- Vorlagen Wolke und Baum mit eigenen Grafiken.
- Inspector, API, Szenenformat.

**Gehört nicht dazu:**

- Wetter- oder Wolkenphysik.

## Research vorab

- **Erledigt:** [`docs/research/Task_41-verschatter.md`](../../docs/research/Task_41-verschatter.md) – Entscheidung per Delegation: eigene Liste `sunShades`, nur Direktstrahl, Bildzeit ≤ Zellweite/v.

## Umsetzungsschritte

1. Kern (TDD).
2. Sonnenlöser-Erweiterung.
3. Oberfläche, Doku.

## Tests

Alle Tests dieses Tasks werden permanent in `tests/` im Hauptverzeichnis des Projekts abgelegt (siehe `AGENTS.md`).

- f64: Schattenlänge gegen Geometrie, Verlauf der absorbierten Leistung beim Durchzug (Zeitpunkte analytisch), Durchlässigkeit skaliert linear.

## Akzeptanzkriterien

Der Task gilt erst als fertig, wenn alle Punkte erfüllt und durch Tests oder einen konkreten Befehl belegt sind:

- Alle Tests grün; Physik-Tests prüfen gegen analytische Lösungen, Benchmarks oder den f64-Referenzlöser, nie gegen die eigene GPU-Ausgabe.
- Verschatter wirken nur auf die Sonne und bewegen sich wie vorgegeben.
- Bestehende Szenen und Benchmarks bleiben mit den Standardwerten bitgleich (Format v1 ohne Versionssprung, neue Felder optional).
- `docs/` aktuell (mindestens `docs/scene-format.md`, `docs/user-guide.md`); Abgleich der betroffenen Oberflächenteile mit dem Design-Artefakt per Screenshot.

## Offene Fragen / Annahmen

- Entscheidung per Delegation (F10): umgesetzt, da billig.

## Notizen zu diesem Task

Taskspezifische Informationen während der Arbeit hier festhalten. Taskübergreifendes gehört in `Roadmap/README.md`.

- 2026-12-03: Angelegt von Task_28 (Nutzer: Empfehlungen der Research übernehmen, Design delegiert, ohne Rückfragen durcharbeiten).
- 2026-12-04: Umgesetzt: `src/core/scene/shades.ts`, Format/Kommandos (`addShade`, `deleteShade`, `updateShade`), Abschwächung in `src/sim/sun/beam.ts` (Cyrus-Beck, Streifengrenzen, Posten `shaded`), `shadeStateKey`/`sunFrameLimit` in `src/sim/dynamics.ts`, beide Laufzeiten, `shade.*`, `ShadePanel.svelte`, Einfügen Wolke/Baum, Feldgrafik. Erster Screenshot: Fläche unsichtbar (Halo-Farbe) → Kernfarbe mit kleiner Deckkraft; Vorlage Wolke 1 m/s bremste den Zeitraffer → 1 % der Gebietsbreite je s.

## Abschluss-Checkliste

Reihenfolge und Details stehen in `AGENTS.md`, Abschnitt "Abschluss- und Archivierungs-Workflow".

- [x] Falls vorhanden: "Research vorab" abgeschlossen und verlinkt
- [x] Alle Akzeptanzkriterien erfüllt, Tests liegen permanent in `tests/` und laufen grün
- [x] Abschnitt "Erkenntnisse für Folge-Agenten" unten ausgefüllt
- [x] Folge-Tasks und `Roadmap/README.md` geprüft und bei Bedarf angepasst
- [x] Datei ohne `RUN_` nach `Roadmap/Archiv/` verschoben

## Erkenntnisse für Folge-Agenten

- **Umgesetzt (und Abweichungen vom Plan):** Verschatter mit τ, Bewegung mit Wiedereintritt, Vorlagen Wolke/Baum mit eigenen Grafiken, Inspector (Szenen-Tab), API, Format. Abweichung: keine eigene Bildgrafik aus Task_34, sondern achromatische Feldgrafik; Baumstamm nur gezeichnet.
- **Learnings & Stolpersteine:** Jeder Verschatter darf je Gerade nur einmal zählen (Strecke vor dem Gebiet und im Gebiet sind eine Gerade). Overlay-Halo ist auf dunklem Feld unsichtbar – Fläche in Kernfarbe. Bildgrenze kürzt auch den einzelnen Löserschritt (RKL2 → explizit), daher langsame Vorlage.
- **Wichtige Entscheidungen und ihre Gründe:** Eigene Liste statt Formrolle (keine Rasterung, außerhalb des Gebiets möglich); Genauigkeit vor Tempo (Bildgrenze Zellweite/v); diffuse Reflexion ignoriert Verschatter (Aufwand, kleiner Effekt).
- **Auswirkungen auf Folge-Tasks:** Task_43 (Verlauf Stufe 2): Sonnenablage hängt jetzt von der Zeit ab (Verschatter) – beim Zurückspulen über `shadesAt(doc, t)` neu rechnen (Schlüssel `shadeStateKey`). Zeitgemitteltes Schattenbild als mögliche Erweiterung.
- **Hinweise zu Tests und Befehlen:** `npx vitest run tests/unit/sim/sun tests/unit/sim/shade-dynamics.test.ts tests/unit/core/scene/shades.test.ts tests/unit/api/shades-api.test.ts`; E2E `npx playwright test tests/e2e/shades.spec.ts --project=app`.
