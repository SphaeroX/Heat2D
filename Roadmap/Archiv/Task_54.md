# Task_54: Vergleichsbericht über mehrere Varianten

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_54.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Der Vergleich der Varianten lässt sich als **Bericht** exportieren (PDF, HTML, Markdown-ZIP): Übersicht mit Rangfolge und Vergleichstabelle, je Variante Feldbild, Kennwerte und Änderungen gegenüber dem Ursprung, dazu Differenzfelder und gemeinsame Sensorgraphen. Auftrag des Nutzers (2026-12-11): „… miteinander vergleichen kann und auch als Bericht exportieren kann.“

## Kontext & Abhängigkeiten

- **Task_29:** Berichte (`src/report/`: `model.ts`, `build.ts`, `sections/`, `format/`, `texts/`; `src/api/report.ts`, `ReportDialog.svelte`, `report-figures.ts`, `report-save.ts`); Muster `docs/design/bericht.html`; Grundsatz „gleiche Eingabe → gleiche Bytes“, offline, DE/EN, A4/Letter. Erkenntnisse von Task_29 lesen.
- **Task_50–53:** Varianten, Diff (`case.diff`), Ergebnisse und Vergleichstabelle (`CaseResult`, `case.compare`), Herkunft aus 3D-Schnitten (`origin`). Erkenntnisse lesen.
- **Stand aus Task_52 (Schnittstellen):** `src/core/project/results.ts` (`CaseResult` mit `settings`, `time`, `steady`, `backend`, `grid`, `field`, `bodies`, `sensors[].series`, `balance`, `accuracy`, `metrics`, `image` = PNG-Base64 ≤ 256 px mit eigenem Bereich, `temperature` = Float32-Base64 ≤ 128 Zellen; `resultStatus`, `runSettingsOf`, `resultField`), `src/core/project/compare.ts` (`compareTable(entries, { reference, ids, directions })` → Zeilen mit Schlüssel `field.max`, `body.<id>.max`, `sensor.<id>` …, Zellen `{ value, delta, rel, best }`; `sortCases`; `compareCsv` mit Beschriftung/Einheit/Umrechnung von außen), `src/core/project/field.ts` (`differenceField`). Richtungen und Bezug liegen im Projekt (`project.compare`). Feldbilder mit **gemeinsamer** Skala zeichnet die UI aus `temperature` (`src/ui/compare-view.ts`: `commonRange`, `fieldPixels`, `diffPixels` mit `DIFF_COLORMAP`), PNG ohne DOM: `src/render/png.ts` (`encodePng`). Sensorkurven-Modell `sensorCurves` (Strichmuster aus `REPORT_THEME.dash`).
  - Änderungsliste (Stand Task_51): `diffScenes(base, target)` (`src/core/project/diff.ts`) und `changeRows(diff, { t, locale, units, base, target })` (`src/ui/editor/change-list.ts`, kein DOM) liefern die Einträge als fertige DE/EN-Textzeilen in Anzeigeeinheiten – im Bericht wiederverwenden statt neu formatieren.
  - Stand Task_53 (Herkunft 3D-Schnitt): `cases[i].origin` mit `kind: "mesh-slice"` ist streng typisiert (`MeshSliceOrigin` in `src/core/project/slice-origin.ts`, Prüfung `isMeshSliceOrigin`): `model { name, checksum }`, `axis`, `position` (in **Modelleinheiten**), `unit` (m je Modelleinheit), `matrix` (Abbildung Ebene → Szene, je Achse gleich), `shapes` (IDs der Schnittkörper). Anzeigetext wie in der Leiste über `sliceCaseName(axis, position, unitLabel, locale)` (`src/core/project/mesh-slices.ts`); das Kürzel der Modelleinheit aus `unit` ableiten (0,001 → mm, 0,01 → cm, 1 → m, 0,0254 → in). Eingebettete Modelle `project.models` (Base64, bis 8 MiB) gehören **nicht** in Bericht/Anhang-Größenschätzungen außer der Projektdatei selbst.
  - Stand Task_50: Projektdaten für den Bericht aus `project.get` (serialisiertes Projekt) bzw. `ProjectSession.project`; Varianten-Notiz `note` ist Freitext (mehrzeilig).
- **Design:** per Delegation; Muster im Berichts-Artefakt ergänzen, Druckwerte wie in Task_29, Ampel/„bester Wert“ als Form + Text, Graph mit Strichmustern.

## Umfang

**Gehört dazu:**

- **Berichtsmodell „Vergleich“ (Kern, ohne DOM):** Eingabe = Projekt, gewählte Varianten, Bezugsvariante, Zielgröße(n) mit Richtung (aus der Vergleichstabelle von Task_52), Optionen. Abschnitte:
  1. Titel, Projekt, Datum, Lauf-Einstellungen (stationär/Dauer, Modus, Backend, Gitter je Variante).
  2. **Übersicht:** Rangfolge nach der Zielgröße, Vergleichstabelle mit Δ absolut/relativ zur Bezugsvariante, bester Wert markiert.
  3. **Je Variante:** Name, Notiz, Herkunft (Ursprungsvariante bzw. 3D-Schnitt mit Achse/Position), Änderungsliste gegenüber dem Ursprung (Task_51), Feldbild mit **gemeinsamer Farbskala**, Kennwerte, Energiebilanz, Genauigkeitsampel, Pflichthinweise/Warnungen.
  4. **Differenzfelder** gegen die Bezugsvariante (wo zulässig), **Sensorgraphen** je Sensor über alle Varianten.
  5. Annahmen und Grenzen, Notizen, Anhang: Projektdatei, Vergleichstabelle als CSV.
- **Veraltete oder fehlende Ergebnisse:** Der Bericht weist sie je Variante aus; Dialog bietet „Fehlende jetzt rechnen“ an. Keine Werte aus veralteten Ergebnissen ohne Kennzeichnung.
- **Formate:** PDF (Projektdatei und CSV als Anhang), HTML (eine Datei), Markdown-ZIP – über die vorhandenen Format-Schreiber; Kurzbericht (nur Übersicht) / Vollständig; DE/EN; A4/Letter; reproduzierbare Bytes.
- **Dialog:** im Berichtsdialog Umschalter „Diese Variante | Vergleich“ (nur bei mehr als einer Variante), Auswahl der Varianten, Bezugsvariante, Zielgröße; Vorschau wie bisher. Zusätzlich Einstieg aus der Vergleichsansicht („Als Bericht exportieren“).
- **API/MCP:** `report.compare` (analog `report.create`, Dateien als MCP-Ressource).
- **Doku:** `docs/architecture.md`, `docs/user-guide.md` (+ `.en`), `docs/design.md` (+ Muster), `docs/testing.md`, `docs/api.md`, Changelog.

**Gehört nicht dazu:**

- Optimierer-Protokoll im Bericht (kommt mit Task_55), frei gestaltbare Berichtsvorlagen.

## Research vorab

- Keine eigene Recherche nötig. Orakel der Werte: wie Task_52 (analytische ebene Wand, f64-Referenzlöser) und Task_29 (ISO 10211 Fall 1).

## Umsetzungsschritte

1. Berichtsmodell „Vergleich“ (TDD) auf Basis von `CaseResult` und Diff.
2. Abschnitte und Texte DE/EN, Format-Schreiber anbinden, reproduzierbare Bytes.
3. Design-Muster, Dialog, Einstieg aus der Vergleichsansicht.
4. API/MCP, Doku, Browser-/E2E-Tests.

## Tests

- **Unit (Modell/Formate):** Rangfolge und Δ-Werte stimmen mit von Hand gerechneten Werten; Bezugsvariante wählbar; veraltetes Ergebnis wird ausgewiesen; gleiche Eingabe → gleiche Bytes (PDF, HTML, ZIP); DE/EN vollständig (kein fehlender Text, Glyphen-Test wie in Task_29); Kurzbericht enthält nur die Übersicht.
- **Werte:** zwei Varianten der ebenen Wand (k₁, 2k₁): Bericht nennt Wärmestromverhältnis 2 innerhalb der Toleranz und das analytische Δ; Werte im Bericht = Werte aus `case.compare`.
- **Browser:** PDF wird erzeugt, enthält Anhänge (Projektdatei, CSV); HTML-Vorschau im `iframe` mit leerem `sandbox`.
- **API:** `report.compare` Schema und Fehlerfälle (weniger als zwei Varianten, unbekannte Variante).
- **E2E:** zwei Varianten rechnen, Bericht „Vergleich“ öffnen, PDF speichern.
- Bestehende Berichtstests bleiben unverändert grün (Einzelbericht bytegleich wie zuvor).

## Entscheidungen per Delegation

- **Ein Modell für beide Berichte:** Der Vergleich nutzt dasselbe `ReportModel` (neu `kind: "compare"`, Abschnitts-IDs `ReportSectionId` inkl. `case-<id>`) und dieselben Format-Schreiber. `Cell` bekam optional `key`, `mark: "best"` und `level`; die Schreiber zeichnen sie nur, wenn gesetzt, Vergleichs-CSS nur bei `kind: "compare"` → Einzelbericht bytegleich (Prüfsummen-Test gegen den Stand vor Task_54).
- **Zielgröße = eine Zeile von `compareTable`** (Schlüssel wie `case.compare`) mit Richtung min/max; ohne Zielgröße keine Rangfolge (Hinweistext). Die Richtung der Zielgröße überschreibt die gespeicherte Zeilenrichtung nur im Bericht (für „bester“). Rang = 1 + Zahl besserer Werte (Gleichstand gleicher Rang), Varianten ohne Wert zuletzt mit „–“.
- **Zahlen wie die Vergleichsansicht:** Temperaturen in der Anzeigeeinheit mit 2 Nachkommastellen, Δ-Temperaturen in K (°F bei °F), Leistungen in W/m, Δ relativ mit 1 Nachkommastelle und Vorzeichen; `si` jeder Zelle = Wert aus `compareTable` (SI).
- **Breite Tabellen:** höchstens 5 Variantenspalten je Tabelle (`CASES_PER_TABLE`), weitere als Folgetabellen `compare-2`, `compare-delta-2` …; Werte- und Δ-Tabelle getrennt.
- **Markierungen:** „★ bester“ fett (HTML/Markdown), im PDF Vektorstern + fettes „bester“ (Roboto hat kein ★, ▲ – geprüft per Skript gegen die cmap); Status/Ampel in Tabellenzellen als Form + Text (●/▲/○ bzw. Vektorform wie Task_29).
- **Änderungsliste:** über `ApiHost.describeChanges` injiziert (App: `changeRows` von Task_51 in der Berichtssprache), weil `src/report` `src/ui` nicht importieren darf; ohne Host (kopflos) Kurzform „Name: Art der Änderung“.
- **Bilder:** aus `CaseResult.temperature` (≤ 128 Zellen) mit gemeinsamer Skala der Ansicht bzw. `DIFF_COLORMAP` ±größte Abweichung, ganzzahlig auf ≤ 384 px vergrößert (nächster Nachbar), PNG ohne DOM → auch kopflos und in `report.compare` vorhanden. Die reinen Bildfunktionen zogen von `src/ui/compare-view.ts` nach `src/report/compare/view.ts` (UI reicht weiter); der Bericht darf dafür `src/render/` importieren.
- **Vorlagen:** „Nur Übersicht“ = Kopf + Übersicht + Notizen; „Vollständig“ = alle acht Abschnitte. Pflichthinweise (2D, veraltet, nicht gerechnet, Ampel prüfen/unzuverlässig) immer im Warnkasten.
- **Anhang:** Projektdatei (`<Projekt>.heat2d-project.json`, wie gespeichert, inkl. eingebetteter Modelle) und `<Projekt>-vergleich.csv` (EN `-comparison.csv`) in Anzeigeeinheiten wie der CSV-Knopf der Vergleichsansicht. Prüfsumme im Kopf = SHA-256 der Projektdatei.
- **Dialog:** `.segmented` „Diese Variante | Vergleich“ nur ab zwei Varianten; Vergleichs-Vorlage/Abschnitte/Titel werden nicht in `heat2d.report` gemerkt (nur Sprache, Papier, Format, Autor wie bisher). Neue Momentaufnahme nur bei geänderter Auswahl, Bezug oder Ergebnisstand; „Fehlende jetzt rechnen“ ruft `case.run` mit den Ids ohne aktuelles Ergebnis. „Als Bericht exportieren“ in der Vergleichsansicht übernimmt die Sortierzeile als Zielgröße.
- **API-Fehler (`rejected`):** weniger als zwei Varianten, unbekannte/doppelte Variante, Bezug nicht unter den gewählten, unbekannte Zielgröße (bekannt = Zeile der Tabelle oder aus den Szenen ableitbar: `field.*`, `balance.*`, `body.<id>.*`, `sensor.<id>`). Nicht gerechnete Varianten sind kein Fehler, sondern Warnung im Bericht.

## Offene Fragen

- (keine)

## Erkenntnisse für Folge-Agenten

- **Dateien:** `src/report/compare/` (`model.ts`, `build.ts` mit `compareContext`/`compareAttachments`/`buildCompareReport`, `sections.ts`, `rows.ts`, `figures.ts`, `graph.ts`, `view.ts`), `src/api/report-compare.ts` (`resolveSelection`, `compareReportInputFromHost`, `createCompareReport`), Katalog `report.compare`, `ApiHost.describeChanges`, `projectChecksum` in `src/report/file-name.ts`, `verdictRow`/`levelKey` exportiert aus `src/report/sections/accuracy.ts`. UI: `ReportDialog.svelte` (Props `compare: CompareSource | null`, `initialMode`), `CompareDialog.svelte` (Prop `onReport`).
- **Neuer Abschnitt (Task_55 „Optimierung“):** ID in `COMPARE_SECTION_IDS` (vor `assumptions`) und ggf. in `COMPARE_TEMPLATES.full`, Text `report.cmpSection.<id>` (UI) und Titel im Berichtskatalog `cmp.*`, Eingabefeld in `CompareReportInput` (z. B. `optimization: OptimizationLog | null`, in `compareReportInputFromHost` füllen), Erzeuger in `make` von `buildCompareReport`. Verlaufsgraph wie `graph.ts` (nur SVG-Attribute, keine CSS-Variablen). Neue Ausgabezeichen gegen `tests/unit/report/glyphs.test.ts` prüfen (Roboto ohne ★ ▲ ◆ ✓ ↑ ↓).
- **Einzelbericht bytegleich:** `tests/unit/report/single-bytes.test.ts` hält SHA-256 von HTML/ZIP/PDF-Definition fest. Jede Änderung an Format-Schreibern muss für Einzelberichte ohne neue Zellfelder identisch ausgeben; Fixture nur bewusst mit `HEAT2D_WRITE_FIXTURE=1` erneuern (erzeugt wurde sie in einer Kopie des Stands vor Task_54).
- **NBSP:** Zahlen-Einheit-Trenner ist U+00A0; in Python-Heredocs nie ein wörtliches NBSP schreiben (wurde zu Leerzeichen) – `"\u00a0"` verwenden.
- **Testhelfer:** `tests/unit/report/compare-helpers.ts` (drei Varianten A/B/C mit erfundenen, aber konsistenten `CaseResult`, Optionen `stale`/`missing`) ist ohne `node:fs` und daher auch in Browser-Tests nutzbar; `tests/unit/report/helpers.ts` ist es nicht.
- **Kopfloser Host:** Name der ersten Variante ist „A“ (nicht der Szenenname); `report.compare` liefert dort Bilder (PNG über CompressionStream), aber kein PDF (`unavailable`).
- **Svelte-Warnung** `state_proxy_equality_mismatch` in `tests/e2e/report.spec.ts` gibt es schon im committeten Stand (geprüft im Worktree), nicht von Task_54.
