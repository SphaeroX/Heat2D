# Task_83: Feste Farbskala je Anzeigegröße, gespeichert in der Szene

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_83.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Für **jede anzeigbare Größe** (Temperatur, Energie, Geschwindigkeit |u|, Wirbelstärke, Feuchte-Ansichten, Markierung, Druck falls vorhanden – alle Werte von `ViewField` mit Farbskala) lässt sich der Farbskalenbereich **automatisch oder fest (Min/Max)** einstellen. Bedienung: Klick auf die Farbskala-Legende rechts neben dem Feld (heute „|u| m/s auto“) öffnet ein kleines Popover mit „Automatisch / Fest“, Min- und Max-Eingabe in der Anzeigeeinheit, „Aktuellen Bereich übernehmen“. Die Einstellung gilt **je Größe** und wird **mit der Szene gespeichert** (und damit mit jeder Projektvariante). Auftrag des Nutzers (2026-12-18): „Feste Farbskala für jede Anzeigegröße … wird mit der Szene/dem Projekt gespeichert.“

## Kontext & Abhängigkeiten

- **Heute:** `src/render/view-settings.ts` hat **eine** feste Spanne `rangeMode`/`fixedMin`/`fixedMax` (in K, wirkt nur auf die Temperatur; `resolveVisual` nimmt für Geschwindigkeit/Wirbelstärke/Energie/Feuchte eigene Auto-Bereiche in `speedRange`). Gespeichert als Browser-Einstellung (`heat2d.view`, localStorage), **nicht** in der Szene. Klick auf die Legende ruft `toggleRangeFixed()` in `src/ui/App.svelte` (friert den aktuellen Bereich ein bzw. schaltet zurück auf auto); `ViewOptions.svelte` hat Schalter Auto/Fest. Legende: `src/ui/components/Legend.svelte`. API: `view.get`/`view.set` (`src/api/view.ts`, Katalog `src/api/catalog.ts`, `range: "auto" | {min,max}`).
- Szene: `docs/scene-format.md` (Version 1; optionale Felder ohne Versionssprung sind üblich). Fingerabdruck der Ergebnisse (`sceneFingerprint`, `docs/project-format.md`) schließt Darstellungsfelder aus – die neue Skaleneinstellung ist ein Darstellungsfeld und **darf den Fingerabdruck nicht ändern** (sonst würden Ergebnisse durch Skalenänderung veraltet).
- Design: `docs/design.md` (Tokens, Popover-/Menü-Muster, Touch/Fokus). Neues Muster vorher in `docs/design.md` (und ggf. `docs/design/`) beschreiben; Design-Entscheidungen per Delegation (Empfehlung umsetzen, im Task festhalten).

## Umfang

1. **Modell (rein, `src/core/` bzw. `src/render/`):** Typ für Skaleneinstellung je Größe, z. B. `ColorScales = Partial<Record<ScaledField, { min: number; max: number }>>` in **SI-Einheiten der Größe** (K, J/m³, m/s, 1/s, 0…1, Pa …); fehlender Eintrag = automatisch. Validierung (endlich, max > min), Normalisierung. `resolveVisual` nimmt die feste Spanne der **aktuell angezeigten** Größe; Temperatur wie bisher, alle anderen Größen über `speedRange` bzw. ihr Pendant. Bei Wirbelstärke (symmetrisch) feste Min/Max frei, nicht erzwungen symmetrisch.
2. **Szene:** optionales Feld (Vorschlag `scene.view.colorScales` bzw. nach Prüfung passender Name), ohne Versionssprung, in Laden/Speichern/Validierung (`src/core/scene/…`), Teilen-Links, Undo/Redo (Änderung als Szenenänderung mit Verlaufsschritt), Projektvarianten übernehmen es automatisch über die Szenenkopie. Fingerabdruck ignoriert das Feld (Test!).
3. **Migration der Browser-Einstellung:** bisherige `rangeMode: "fixed"` (nur Temperatur) – Entscheidung per Delegation: entweder einmalig in die Temperatur-Skala der geöffneten Szene übernehmen oder als Browser-Standard verwerfen; Empfehlung dokumentieren. `view.set { range }` wirkt künftig auf die aktuell angezeigte Größe (bzw. neuer Parameter `field`), `view.get` meldet die Skala der angezeigten Größe und alle festen Skalen; Katalog + `docs/api.md` (generiert) aktualisieren, bestehende API-Tests bleiben grün.
4. **Oberfläche:** Klick auf die Legende öffnet das Popover (statt sofort einzufrieren): Auto/Fest, Min/Max in Anzeigeeinheit (`display-units.ts`, °C/°F/K usw.), Übernehmen des aktuellen Bereichs, Zurücksetzen; Tastatur (Enter übernimmt, Esc schließt), Fokus-Rückgabe, Touch-Ziele. Legende zeigt „fest“ statt „auto“ und die festen Grenzen. `ViewOptions.svelte` an die neue Logik anbinden (gleiche Funktion, je Größe). i18n de/en.
5. **Achsbeschriftungen der Sensorkurven runden** (Fund des Nutzers in der Vergleichsansicht: „0,128455892205238“): gemeinsame Formatierung mit sinnvollen signifikanten Stellen für Achsen-Ticks in `CompareDialog`/Sensorkurven (`src/ui/compare-view.ts`, `src/report/compare/graph.ts`, `src/report/graph-svg.ts` – wo die Ticks entstehen). Test zuerst (reproduziert die ungerundete Zahl).
6. **Doku:** `docs/scene-format.md` (neues Feld), `docs/design.md` (Popover), `docs/user-guide.md`, `docs/api.md` (generiert), `docs/architecture.md` falls Schichten berührt, `CHANGELOG.md` (Unreleased).

## Tests

- Unit: Validierung/Normalisierung der Skalen; `resolveVisual` nutzt feste Spanne je Größe (Temperatur, Geschwindigkeit, Wirbelstärke, Energie, Feuchte) und automatisch ohne Eintrag; Szene laden/speichern rundet nichts weg, ungültige Werte mit Pfad abgelehnt; Fingerabdruck unverändert bei Skalenänderung; `view.set`/`view.get` je Größe; Tick-Formatierung (z. B. 0.128455892205238 → „0,128“ bzw. passend zur Tick-Schrittweite).
- Browser (Vitest browser): Klick auf Legende öffnet Popover, Fest + Min/Max eingeben → Legende zeigt Werte, Wechsel der Anzeigegröße zeigt deren eigene Einstellung, Undo stellt zurück.
- E2E (Playwright, optional ein Test): Szene speichern und neu laden behält feste Skala.
- Task-Testbefehl: wird bei Bearbeitung konkretisiert (z. B. `npx vitest run tests/unit/render/view-settings.test.ts tests/unit/core/scene/<neu> tests/unit/api/view.test.ts && npx vitest run --project browser tests/browser/ui/<neu>.test.ts`).

## Entscheidungen per Delegation

_(beim Bearbeiten ausfüllen)_

## Offene Fragen

_(keine; Empfehlungen umsetzen und hier festhalten)_

## Erkenntnisse für Folge-Agenten

_(beim Abschluss ausfüllen)_
