# Task_84: Feste Skalen an Varianten vererben, Ergebnisse aller Größen, Vergleichsansicht mit fester Skala

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_84.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Varianten eines Projekts lassen sich **mit denselben festen Farbskalen** direkt vergleichen: Eine neu angelegte Variante übernimmt die festen Skalen (Task_83) der Ausgangsvariante – auch leere Varianten und erzeugte Schnitte; die Skalen lassen sich mit einem Klick auf alle Varianten übertragen. Die Vergleichsansicht (`CompareDialog`) zeigt die Feldbilder **wahlweise für jede Größe** (nicht nur Temperatur) und nutzt eine feste Skala, wenn eine gesetzt ist, sonst den gemeinsamen Auto-Bereich. Auftrag des Nutzers (2026-12-18): „Wird in einem Projekt eine zweite Variante angelegt, übernimmt sie die festen Skalen … Vergleichsansicht nutzt sie ebenfalls.“

## Kontext & Abhängigkeiten

- Hängt ab von **Task_83** (Skalen je Größe in der Szene) – dessen „Erkenntnisse für Folge-Agenten“ lesen.
- `addCase` (`src/core/project/project.ts`): kopiert die Szene (`structuredClone`) – feste Skalen kommen dann schon mit; auch bei `empty` (`emptyScene` behält `colorScales`, geprüft in Task_83 – nur noch mit Test absichern), **nicht** bei vorgegebener Szene (`opts.scene`, Schnitte Task_53). Projektformat: `docs/project-format.md` (Version 1).
- Aus Task_83: Skalenmodell `src/core/scene/color-scales.ts` (`colorScaleOf`, `withColorScale`), Änderung über `updateScene { colorScales }` bzw. `view.set { scales }`; `shownScale`/`resolveVisual(…, scales)` in `src/render/view-settings.ts`, Anzeigeeinheit `src/ui/scale-display.ts`. `diffScenes` und `sceneFingerprint` ignorieren `colorScales`.
- Ergebnisse je Variante (`src/core/project/results.ts`, Sammeln in `src/api/case-results.ts`): heute nur `temperature`-Feld (≤ 128 Zellen, Float32 Base64) + `image`. Budget `RESULT_BUDGET_BYTES` = 512 KiB je Ergebnis (Test `tests/unit/api/case-results-api.test.ts`).
- Vergleichsansicht: `src/ui/components/CompareDialog.svelte`, `src/ui/compare-view.ts` (`commonRange`, `fieldPixels`, `diffPixels`), Bericht-Bilder `src/report/compare/figures.ts` (nutzen dieselben Pixel).

## Umfang

1. **Vererbung:** `addCase` übernimmt die festen Skalen der Quelle auch bei `empty` und bei vorgegebener Szene (wenn diese keine eigenen hat). Neue Projektoperation + API-Kommando, z. B. `case.applyColorScales { from?, to?: "all" | ids[] }` („Skalen auf alle Varianten übertragen“), mit Verlaufsschritt; UI-Eintrag in der Variantenleiste bzw. im Legenden-Popover („Für alle Varianten übernehmen“, nur im Projekt sichtbar).
2. **Ergebnisse weiterer Größen:** `CaseResult` um optionale reduzierte Felder für die übrigen Anzeigegrößen erweitern (mindestens Geschwindigkeit |u| und Wirbelstärke bei Strömung, Energie; Feuchte/Markierung wenn aktiv), gleiches Format wie `temperature` (Entscheidung per Delegation: gemeinsame Map `fields: { speed?, vorticity?, energy?, … }`, ältere Ergebnisse ohne Felder bleiben gültig, Vergleich fällt dann auf „kein Bild“ zurück). Budget prüfen und einhalten (ggf. Felder gröber), `docs/project-format.md` aktualisieren; Fingerabdruck/Status unverändert.
3. **Vergleichsansicht:** Auswahl der Größe (Segment/Select wie in der Ansicht), Bilder je Variante in dieser Größe; Skala: feste Skala der Größe, wenn **alle** gezeigten Varianten dieselbe haben bzw. die der Bezugsvariante (Entscheidung per Delegation, festhalten), sonst gemeinsamer Auto-Bereich; Legende zeigt Einheit und „fest/auto“. Differenzbild für die gewählte Größe. Hinweis, wenn Varianten unterschiedliche feste Skalen haben.
4. **Doku:** `docs/project-format.md` (Vererbung, neue Ergebnisfelder, neues Kommando), `docs/api.md` (generiert), `docs/user-guide.md`, `docs/design.md` falls neues UI-Muster, `CHANGELOG.md`.

## Tests

- Unit: `addCase` (Kopie, `empty`, vorgegebene Szene) übernimmt Skalen; `case.applyColorScales` (alle / Auswahl, Undo); Ergebnis mit zusätzlichen Feldern bleibt unter Budget, alte Ergebnisse ohne Felder laden; `commonRange`/Skalenwahl für feste vs. auto vs. gemischte Skalen; Feldpixel für Geschwindigkeit/Wirbelstärke.
- Browser: Vergleichsansicht mit zwei Varianten, Größe umschalten, feste Skala angezeigt.
- Task-Testbefehl: bei Bearbeitung konkretisieren.

## Entscheidungen per Delegation

_(beim Bearbeiten ausfüllen)_

## Offene Fragen

_(keine; Empfehlungen umsetzen und hier festhalten)_

## Erkenntnisse für Folge-Agenten

_(beim Abschluss ausfüllen)_
