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
- Task-Testbefehl: `npx vitest run tests/unit/core/project/compare-choice.test.ts tests/unit/report/compare-images.test.ts tests/unit/api/report-compare-choice.test.ts tests/unit/api/api-doc.test.ts && npx vitest run --project browser tests/browser/ui/report-compare-choice.test.ts tests/browser/report/compare-images-pdf.test.ts`
- **Ergebnis (2026-12-18):** Unit 4 Dateien / 19 Tests grün, Browser 2 Dateien / 4 Tests grün. `npm run check` 0 Fehler; Biome (`--line-ending=lf`, alle geänderten/neuen .ts/.svelte) sauber. Zusätzlich gezielt mitgelaufen: Unit `tests/unit/report`, `core`, `api`, `mcp`, `ui`, `render` (241 Dateien / 1901 Tests grün, darunter `single-bytes`, `compare-model`, `compare-format`, `glyphs`, `texts`, `report-compare-api`, `report-optimize`), Browser `report-compare`, `compare-fields`, `compare-pdf`, `report`, `case-results`, `scale-popover` (alle grün), E2E `report-compare.spec.ts`, `case-results.spec.ts` (grün). Kein bestehender Test geändert. Gesamt-Suite nicht gelaufen (Auftrag: nur Task-Tests; fällig vor dem Push).

## Entscheidungen per Delegation

- **Auswahl gemerkt im Projekt** (`compare.choice`, neben `reference`/`directions`), nicht als Browser-Einstellung: Varianten- und Sensor-IDs gehören zum Projekt, die Auswahl reist mit der Datei und gilt für Dialog, Vergleichsansicht und API gleich. Modell `CompareChoice { cases?, fields?, sensors?, groups? }` (`src/core/project/compare-choice.ts`), jedes fehlende Feld = Standard (alle Varianten, `["temperature"]`, alle Sensoren, alle Gruppen) → ohne gespeicherte Auswahl bleibt alles wie bisher. Normalform (feste Reihenfolge, ohne Doppelte, leere Auswahl entfällt), strenge Prüfung mit Pfad beim Laden.
- **Kein eigener Schalter „Differenzbilder“:** dafür gibt es schon die Abschnittswahl „Differenzfelder“; die gewählten Größen gelten für Bildvergleich **und** Differenzfelder (Temperatur dort unverändert einzeln, weitere Größen als Raster). Leere Größenwahl = keine Bilder.
- **Neuer Abschnitt `images` („Bildvergleich“) nach der Übersicht**, in „Vollständig“, nicht im Kurzbericht; erscheint nur, wenn die Eingabe Bildsätze hat (`CompareReportInput.images`) – App und API liefern sie immer (Standard: Temperatur), reine Modell-Eingaben ohne Bildsätze bleiben unverändert (bestehende Tests). Das Feldbild im Variantenabschnitt bleibt (Detail je Variante, dasselbe PNG).
- **Skala im Bericht = Vergleichsansicht:** `compareFigures` nutzt jetzt `compareScale` (ohne feste Skalen identisch zu `commonRange`); weitere Größen `compareImageSets` mit `compareColormap`. Legende als SVG (Verlauf aus 64 Rechtecken statt Gradient, damit pdfmake/HTML/Markdown gleich zeigen), Grenzen über `formatAxisRange` + `scaleDisplay`; dafür `scaleDisplay`/`energyLegendUnit` nach `src/render/scale-display.ts` verschoben (Bericht darf `ui` nicht importieren), alte Pfade reichen weiter.
- **Bildraster** als neuer Block `figures`: HTML mit Inline-Stil (Flex, umbrechend, bis drei je Zeile – das Stylesheet des Einzelberichts bleibt bytegleich), PDF Zeilen zu drei Spalten (je Zeile unteilbar, Seitenumbruch zwischen Zeilen), Markdown Bilder in einer Zeile, Datei je Bildindex nur einmal.
- **Kennwert-Gruppen und Sensoren** filtern Vergleichstabellen, CSV-Anhang, Variantenabschnitt (Sensortabelle nur mit Gruppe `sensor`, Bilanz nur mit `balance`) und Sensorkurven (nur nach Sensoren); die **Rangfolge** nach der Zielgröße rechnet immer aus allen Zeilen (Zielgröße darf abgewählt sein). Zielgrößen-Liste im Dialog zeigt alle Zeilen.
- **Vergleichsansicht:** zwei `.ed-cmp-ctl`-Zeilen mit `.check` (Kennwerte, Sensoren) über der Tabelle, Änderung speichert über `case.setCompare`; erste gewählte Bildgröße ist Startwert des Selects „Größe“ (das Select selbst ändert die Auswahl nicht – sonst würde jedes Umschalten das Projekt ändern). Keine neue CSS, daher kein neuer Design-Block.
- **API:** `report.compare { fields, sensors, groups }` (gesetzte Felder ersetzen die gespeicherten; unbekannte Größe/Gruppe → `invalid_params` über das Schema, unbekannter Sensor → `rejected`), Standard-`ids` = gespeicherte `cases` (ab zwei bekannten), `case.compare { groups, sensors }` (Standard: gespeicherte Auswahl), `case.setCompare { choice }`.
- **Nebenbei behoben** (mit reproduzierendem Browser-Test): Die Vorschau des Vergleichsberichts brach ab, sobald eine Variante Szenenwerte (z. B. ein Material) gegenüber ihrer Vorlage geändert hatte – `cmpInput` war tief reaktiv (`$state`), `diffScenes` klont mit `structuredClone` (geht nicht mit Proxys); jetzt `$state.raw`.

## Offene Fragen

_(keine; Empfehlungen umsetzen und hier festhalten)_

## Erkenntnisse für Folge-Agenten

- **Dateien:** Auswahl `src/core/project/compare-choice.ts` (`CompareChoice`, `resolveChoice`, `decodeCompareChoice`/`CompareChoiceError`, `normalizeCompareChoice`, `chosenCaseIds`, `choiceTableFilter`, `ROW_GROUPS`); `compareTable(…, { groups?, sensors? })`; Bericht `src/report/compare/figures.ts` (`compareImageSets`, `CompareImageSet { field, colormap, scale, images, diff }`), `legend.ts` (`legendSvg`, `legendRange`), `sections.ts` (`imagesSection`, `diffGrid`), Block `figures` in `src/report/model.ts` und den drei Format-Schreibern; `CompareContext.rankTable` (ungefiltert) neben `table` (gefiltert) und `choice` (vervollständigt). API `effectiveChoice` in `src/api/report-compare.ts`.
- **Neue Blockart:** jede Erweiterung von `Block` braucht Fälle in `html.ts`, `markdown.ts`, `pdf.ts` (TypeScript erzwingt es). Für den Einzelbericht keine globale CSS ändern (`single-bytes`), Zusatzstil inline oder nur bei `kind: "compare"`.
- **Svelte:** Große, unveränderlich ersetzte Objekte (Momentaufnahmen mit Szenen) als `$state.raw` halten – tief reaktive Proxys lassen `structuredClone` scheitern (Fehler erst, wenn ein Codepfad klont, z. B. `diffSceneValues` bei geänderten Materialien).
- **Tests:** `tests/browser/ui/report-compare-choice.test.ts` montiert `ReportDialog` direkt mit `compare-helpers` (kein App-Start, < 1 s) und `CompareDialog` neu je Zustand (Props aus `.ts`-Tests sind nicht reaktiv). HTML-Tabellenzellen tragen keinen `data-key` – im HTML nach Beschriftungen suchen.
- **Grenze:** Größen ohne Ergebnisfeld (CPU-Modus, kopflos außer Energie) erscheinen als Hinweis; die gezeigten Bilder sind die gespeicherten, auf ≤ 128 Zellen gemittelten Felder.
