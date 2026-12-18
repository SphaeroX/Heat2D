# Task_85: Variantenbericht mit Bildvergleich und Auswahl, was verglichen wird

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_85.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Der Variantenbericht („Als Bericht exportieren“ aus dem Vergleich) zeigt neben den Werten **Feldbilder des Endzustands jeder Variante nebeneinander**, für die gewählten Größen (Temperatur, Geschwindigkeit, Wirbelstärke, Energie …), mit gemeinsamer bzw. fester Skala (Task_83/84) und Farbskala-Legende je Größe. Vor dem Export (und in der Vergleichsansicht) lässt sich festlegen, **welche Größen/Bilder, Sensoren und Kennwerte** verglichen werden. Auftrag des Nutzers (2026-12-18): „Bericht mit Bildvergleich … Auswählen, was verglichen wird.“

## Kontext & Abhängigkeiten

- Hängt ab von **Task_83** und **Task_84** (Skalen je Größe, Ergebnisfelder weiterer Größen, Skalenwahl im Vergleich) – deren Erkenntnisse lesen.
- Aus Task_84 (fertig): Ergebnisfelder weiterer Größen `CaseResult.fields` (energy, speed, vorticity, marker, humidity, mixingRatio, dewPoint; SI, NaN = kein Fluid; nur mit WebGPU, CPU-Modus nur Temperatur), Zugriff `resultGrid(result, größe)`; Skalenwahl `compareScale(cases[{ id, grid, scales }], field, reference)` (alle gleich fest → fest; sonst feste des Bezugs + `mixed`; sonst Auto, |u| ab 0, ω symmetrisch) und Farbskala `compareColormap` in `src/report/compare/view.ts` – im Bericht dieselben Funktionen nutzen, damit Bericht und Vergleichsansicht gleich skalieren. Feste Skalen je Variante: `project.cases[i].scene.colorScales`. Die Größe der Vergleichsansicht (`compare-field`) ist bisher lokaler Zustand – hier entscheiden, ob die Auswahl gemerkt wird. „Fehlende Ergebnisfelder → Hinweis statt Bild“: Text `res.noField` gibt es schon.
- Aus Task_83: gerundete Achsen-/Grenzwerte mit `formatAxisRange` (`src/core/format/number.ts`), Einheit und Umrechnung der Skalengrenzen je Größe mit `scaleDisplay` (`src/ui/scale-display.ts`, rein – für Legenden im Bericht nutzbar).
- Heute: Vergleichsbericht `src/report/compare/` (`build.ts`, `sections.ts`, `figures.ts` – Feldbild je Variante nur Temperatur mit gemeinsamer Skala + Differenzfeld, `rows.ts`, `graph.ts`), Optionen `src/report/options.ts`, Dialog `src/ui/components/ReportDialog.svelte`, Aufruf aus `CompareDialog.svelte`; API/MCP `report-compare` (Test `report-compare-mcp`). Vergleichstabelle `compareTable(entries, { reference?, ids?, directions? })` in `src/core/project/compare.ts`.

## Umfang

1. **Auswahlmodell (rein):** Vergleichsoptionen z. B. `{ cases?: ids[], fields: ScaledField[], images: { field: boolean; difference: boolean }, sensors?: ids[] | "all", rows?: Gruppen (field/body/sensor/balance/metric) }` mit Standard = heutiges Verhalten (bestehende Berichtstests bleiben grün). Validierung; Übergabe an `compareTable` (Zeilen filtern) und an die Bilderzeugung.
2. **Bilder:** je gewählter Größe ein Abschnitt mit den Feldbildern aller gewählten Varianten nebeneinander (Raster, Variantenname darunter), gemeinsame/feste Skala und Legende (Einheit, Grenzen, „fest/auto“), optional Differenzbilder gegen den Bezug. PNG ohne DOM wie bisher (`encodePng`, `upscale`), HTML- und ggf. PDF/Druck-Ausgabe prüfen (Seitenumbrüche, nicht zu breit bei vielen Varianten: umbrechen).
3. **Oberfläche:** im Berichtsdialog des Vergleichs (bzw. `CompareDialog`) Auswahl per Checkboxen: Varianten, Größen (nur die mit Ergebnisfeldern, wie `fieldOptions` in `CompareDialog.svelte`), Differenzbilder, Sensoren, Kennwert-Gruppen; Auswahl im Projekt merken (Entscheidung per Delegation: Projektfeld vs. Browser-Einstellung; festhalten). Vergleichsansicht nutzt dieselbe Sensor-/Größenauswahl für Tabelle und Kurven.
4. **API/MCP:** `report-compare` (und ggf. `compare.table`) nehmen die Auswahl als optionale Parameter; Katalog, `docs/api.md`.
5. **Doku:** `docs/user-guide.md`, `docs/project-format.md` (falls Auswahl im Projekt gespeichert), `docs/design.md` (Auswahlmuster), `CHANGELOG.md`.

## Tests

- Unit: Standardoptionen = bisheriger Bericht (bestehende Tests unverändert grün); Auswahl filtert Zeilen/Sensoren/Varianten; Bildabschnitt je Größe mit fester Skala (Grenzen in Legende = feste Skala), gemeinsame Auto-Skala sonst; fehlende Ergebnisfelder → Hinweis statt Bild; API-Parameter validiert.
- Browser: Auswahl im Dialog wirkt auf die Vorschau/den erzeugten Bericht.
- Task-Testbefehl: bei Bearbeitung konkretisieren.

## Entscheidungen per Delegation

_(beim Bearbeiten ausfüllen)_

## Offene Fragen

_(keine; Empfehlungen umsetzen und hier festhalten)_

## Erkenntnisse für Folge-Agenten

_(beim Abschluss ausfüllen)_
