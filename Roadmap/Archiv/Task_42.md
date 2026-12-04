# Task_42: Lektionen, Ansicht per API und Kleinigkeiten

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_42.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Folgen von Szenen mit Erklärtext (Lektionen); Ansicht steuerbar wie in den Energy2D-Skripten; „Alles verschieben/skalieren“, Graustufen-Farbskala, Anzeigeeinheit °F.

## Kontext & Abhängigkeiten

- **Voraussetzung:** Task_41 archiviert.
- **Herkunft:** Funktionsabgleich mit Energy2D (Task_28), Aufarbeitung [`docs/research/Task_28-energy2d-funktionsabgleich.md`](../../docs/research/Task_28-energy2d-funktionsabgleich.md), Lücken L26, L31–L33. Lizenzgrenze: kein Energy2D-Quelltext, keine Energy2D-Beispieldateien – nur aus öffentlichen Beschreibungen ableiten, eigene Gleichungen mit Quelle.
- Galerie (Task_21), Einbettung (Task_20), Ansichtseinstellungen `src/ui/view-settings.ts`, API `src/api/catalog.ts`, Einheiten `src/core/units/`.
- **Design:** Neue Bedienelemente zuerst im Artefakt `docs/design/haupt-editor.html` (wörtlicher CSS-Block, per Test geprüft) und in `docs/design.md` ergänzen; Gestaltungswerte nur aus Tokens, Feld-Overlays achromatisch. Design-Entscheidungen sind an den Agenten delegiert (Nutzer, 2026-12-03); Abnahme mit der Durchsicht am Ende.

## Umfang

**Gehört dazu:**

- Kommandos `view.get`/`view.set` (Feld, Farbskala, Bereich, Overlays), optional Ansicht in der Szene bzw. im Teilen-Link.
- Szenenfolge mit Text je Schritt (vor/zurück) für Galerie und Einbettung.
- „Alles verschieben/skalieren“ (ein Kommando).
- Graustufen-Farbskala; Temperatureinheit °F.

**Gehört nicht dazu:**

- Lernplattform, Nutzerkonten.

## Umsetzungsschritte

1. Kern (TDD).
2. Oberfläche (Design zuerst), API.
3. Doku.

## Tests

Alle Tests dieses Tasks werden permanent in `tests/` im Hauptverzeichnis des Projekts abgelegt (siehe `AGENTS.md`).

- Unit: °F-Umrechnung, Graustufen monoton in L*, Skalieren aller Formen erhält Flächenverhältnisse, `view.set` Schema.
- Browser/E2E: Lektion vor/zurück, Ansicht per API.

## Akzeptanzkriterien

Der Task gilt erst als fertig, wenn alle Punkte erfüllt und durch Tests oder einen konkreten Befehl belegt sind:

- Alle Tests grün; Physik-Tests prüfen gegen analytische Lösungen, Benchmarks oder den f64-Referenzlöser, nie gegen die eigene GPU-Ausgabe.
- Lektionen spielbar; Ansicht per API setzbar; Kleinigkeiten vorhanden.
- Bestehende Szenen und Benchmarks bleiben mit den Standardwerten bitgleich (Format v1 ohne Versionssprung, neue Felder optional).
- `docs/` aktuell (mindestens `docs/api.md`, `docs/user-guide.md`, `docs/scene-format.md`); Abgleich der betroffenen Oberflächenteile mit dem Design-Artefakt per Screenshot.

## Offene Fragen / Annahmen

- Entscheidung per Delegation (F10): L32 umgesetzt, da billig.
- Research vorab: [`docs/research/Task_42-lektionen-ansicht.md`](../../docs/research/Task_42-lektionen-ansicht.md).

## Notizen zu diesem Task

Taskspezifische Informationen während der Arbeit hier festhalten. Taskübergreifendes gehört in `Roadmap/README.md`.

- 2026-12-03: Angelegt von Task_28 (Nutzer: Empfehlungen der Research übernehmen, Design delegiert, ohne Rückfragen durcharbeiten).
- 2026-12-04: Umgesetzt. Ansicht nicht in Szene/Teilen-Link (Option „optional“ nicht genutzt), stattdessen Ansicht je Lektionsschritt. Bestehender Test „bietet genau inferno, viridis, cividis und Wärmebild“ bleibt unverändert: Graustufen ist eine eigene unbunte Liste `MONO_COLORMAP_NAMES`, das Dropdown zeigt `FIELD_COLORMAP_NAMES`.

## Abschluss-Checkliste

Reihenfolge und Details stehen in `AGENTS.md`, Abschnitt "Abschluss- und Archivierungs-Workflow".

- [x] Falls vorhanden: "Research vorab" abgeschlossen und verlinkt
- [x] Alle Akzeptanzkriterien erfüllt, Tests liegen permanent in `tests/` und laufen grün
- [x] Abschnitt "Erkenntnisse für Folge-Agenten" unten ausgefüllt
- [x] Folge-Tasks und `Roadmap/README.md` geprüft und bei Bedarf angepasst
- [x] Datei ohne `RUN_` nach `Roadmap/Archiv/` verschoben

## Erkenntnisse für Folge-Agenten

- **Umgesetzt (und Abweichungen vom Plan):** `view.get`/`view.set` (Feld, Farbskala, Bereich, Isothermen + Abstand, Pfeile, Overlays, Temperatureinheit), `scene.transformAll` + Dialog im Menü Bearbeiten, Graustufen-Farbskala, °F, zwei Lektionen mit Galerie-Reiter, Lektionsleiste und `?lesson=<id>&step=<n>` (auch Einbettung). Abweichung: Ansicht nicht in der Szene bzw. im Teilen-Link (war optional), Lektionen als Code statt Szenenformat.
- **Learnings & Stolpersteine:** Die API darf nicht aus `src/ui/` importieren → `view-settings.ts` nach `src/render/` verschoben (Weiterleitung bleibt). °F braucht beim Isothermen-Shader nur offsetK = 255,372… und stepK = Δ/1,8; `legendModel`/`isoLevels` rechnen intern um, Aufrufer geben weiter K. Neue Host-Methoden müssen auch in `tests/unit/api/fake-host.ts` (sonst scheitert der Katalogtest „jedes Beispiel gelingt“).
- **Wichtige Entscheidungen und ihre Gründe:** Graustufen als eigene unbunte Liste (bestehender Farbskalen-Test unverändert); °F nur Anzeige (Format und API bleiben K); „Alles verschieben/skalieren“ als Stapel aus vorhandenen Update-Kommandos (Undo bitgleich, keine neue Kommandoart), Gebiet/Gitter/Leistungen/Partikeldurchmesser bleiben; Lektionen nur mit CPU-tauglichen Beispielen.
- **Auswirkungen auf Folge-Tasks:** Task_43 (Verlauf Stufe 2) unberührt. Eigene Lektionen oder ein Ansichtsfeld in der Szene wären spätere Erweiterungen.
- **Hinweise zu Tests und Befehlen:** `npx vitest run tests/unit/core/units/fahrenheit.test.ts tests/unit/render/greyscale.test.ts tests/unit/core/scene/transform-all.test.ts tests/unit/api/view-api.test.ts tests/unit/gallery/lessons.test.ts`; API-Doku neu mit `HEAT2D_WRITE_DOCS=1 npx vitest run tests/unit/api/`; E2E `npx playwright test tests/e2e/lessons.spec.ts --project=app`.
