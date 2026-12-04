# Task_29: Berichte erstellen und exportieren

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_29.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Aus einer Simulation lässt sich mit wenigen Klicks ein **Bericht** erstellen und exportieren, der das Ergebnis nachvollziehbar dokumentiert: Szene und Annahmen, Materialien mit Quellen, Randbedingungen, Einstellungen, Ergebnisbilder, Sensorverläufe, Energiebilanz, Genauigkeitsampel und Kennzahlen – also genau das, was Heat2D gegenüber Energy2D auszeichnet (belastbare, belegte Zahlen). Der Bericht entsteht vollständig lokal (Browser, PWA offline, Desktop), ist in DE/EN verfügbar und lässt sich als PDF und weiteren Formaten speichern.

## Kontext & Abhängigkeiten

- **Voraussetzung:** Task_28 archiviert.
- **Relevantes Vorwissen:**
  - **Export (Task_20):** PNG mit Legende (`field-image.ts`, längere Seite 1024 px + Legendenstreifen), Video (WebCodecs → WebM), Sensor-CSV, Feldexport CSV/VTK, Teilen-Link; Download-Helfer `src/ui/download.ts`; Desktop speichert über die File System Access API von WebView2 (Task_22). Bausteine für Bilder und Daten sind also da.
  - **Messwerte (Task_09/14):** Sensorverlauf `runtime.log` mit CSV-Export, Graph `SensorGraph.svelte` (`src/ui/measure/graph.ts`), Energiebilanz (zugeführt/abgeführt/gespeichert, Bilanzfehler), Genauigkeitsampel mit Kriterien (`accuracyVerdict`), Kennzahlen Ra/Re/Pr/Nu/Regime und Boussinesq-Warnung (`MeasurePanel.svelte`).
  - **Materialien (Task_08):** Bibliothek mit Quelle je Wert (`src/core/materials/`, `docs/materials.md`); `matchLibrary` erkennt Bibliotheksmaterialien → Quellen können in den Bericht.
  - **Validierung (Task_21):** Validierungsfälle mit Soll/Ist (`src/validation/`) – optionaler Abschnitt „Belastbarkeit“ mit Verweis auf die Validierungsgalerie bzw. Ergebnis auf diesem Gerät.
  - **Kommando-API/MCP (Task_18/19):** Bericht auch per API erzeugbar (KI-Clients können damit Ergebnisse dokumentieren).
  - **Folge-Features:** Materialfarben/Texturen (Task_25) und Zurückspulen (Task_26) – Bilder zu mehreren Zeitpunkten aus dem Verlaufspuffer, falls vorhanden; Textbeschriftungen aus Task_28-Folge-Tasks.
  - **Design:** Berichtsdialog und Berichtslayout sind nicht entworfen → zuerst im Artefakt (`docs/design/haupt-editor.html` bzw. eigenes Berichtsmuster unter `docs/design/`) ergänzen und abnehmen lassen. Abgenommenes Design: `Roadmap/README.md`, Abschnitt "Design-Referenz", und `docs/design.md`; Gestaltungswerte nur aus den zentralen Tokens (Druckvariante hell).

## Umfang

**Gehört dazu:**

- **Berichtsdialog** (Datei → Bericht erstellen): Titel, Autor, Datum, Freitext-Notizen/Fazit, Sprache DE/EN, Auswahl der Abschnitte, Vorschau.
- **Abschnitte** (einzeln abwählbar):
  1. Kopf: Titel, Datum, App-Version, Rechenwerk (GPU/CPU, Gerät), Modus (Interaktiv/Genau), Teilen-Link/QR zur Szene.
  2. Szene: Gebiet, Gitter, Tiefe, Ränder je Seite, Physik (Strömung, Strahlung, Sonne, Thermostate), Zeit-Betriebsart, simulierte Zeit.
  3. Körper: Tabelle (Name, Form, Größe/Lage, Material, Rolle mit Leistung/Temperatur).
  4. Materialien: Kennwerte mit Einheiten und **Quellen** (Bibliothek) bzw. Kennzeichnung „eigenes Material“.
  5. Ergebnisbilder: Feld mit Legende (Temperatur, ggf. Geschwindigkeit/Wirbelstärke), mit Overlays wie eingestellt; optional mehrere Zeitpunkte.
  6. Sensoren: Tabelle der aktuellen/Mittel-/Extremwerte und Graphen der Verläufe.
  7. Energiebilanz und Genauigkeitsampel mit Kriterien und Bewertung; Kennzahlen (Ra, Re, Nu, Regime) und Warnungen (z. B. Boussinesq, Leitungs-Zeitraffer ohne Konvektion aus Task_24).
  8. Annahmen und Grenzen: 2D-Schnitt (W/m je Meter Tiefe), Modellgrenzen aus `docs/user-guide.md`; optional Verweis auf die Validierungsgalerie.
  9. Anhang: Szenendatei (JSON) eingebettet bzw. als Anlage, Sensordaten als CSV.
- **Formate:** PDF (Hauptformat, selbst erzeugt, druckfertig A4/Letter), HTML (eigenständige Datei mit eingebetteten Bildern), Markdown + Bilder als ZIP; DOCX optional (Entscheidung im Design-Schritt). Bibliotheken und Begründung: „Research vorab“.
- **Vorlagen:** mindestens „Kurzbericht“ (1–2 Seiten) und „Vollständig“; eigene Abschnittsauswahl merkt sich die App (Browser-Einstellung).
- **Kommando-API/MCP:** `report.create` (Abschnitte, Format, Sprache) → Datei/Daten; `docs/api.md` neu erzeugen.
- i18n DE/EN, Kurzanleitung, Doku (`docs/architecture.md`: Berichtsmodul; `docs/user-guide.md`).

**Gehört nicht dazu:**

- Normkonforme Nachweise (z. B. Wärmebrückennachweis nach DIN 4108 Bbl. 2, f_Rsi, Ψ-Werte) – Bauphysik-Auswertungen sind Nicht-Ziel v1; ggf. eigener Folge-Task.
- Serverseitige Erzeugung oder Cloud-Ablage.
- Vergleichsberichte mehrerer Varianten/Parameterstudien (Folge-Task, kann auf diesem Berichtsmodell aufbauen).

## Research vorab

**Vorab erledigt am 2026-12-03** (vom Nutzer am 2026-12-03 ausdrücklich beauftragt, vor dem Start des Tasks). Aufarbeitung: [`docs/research/Task_29-berichte.md`](../../docs/research/Task_29-berichte.md). Sie ist vor dem ersten Code vollständig zu lesen. **Beim Start auf Aktualität prüfen** (Abschnitt 9 der Aufarbeitung: Paketversionen und Changelogs, Lizenztext der Schrift, Stand der Tasks 24–28) und Abweichungen in den Notizen dieses Tasks festhalten. Bei der Recherche wurde nichts installiert und nichts ausprobiert; alles dort als „ungeprüft“ Markierte klärt der Durchstich (Umsetzungsschritt 2).

- **Geklärte Fragen (Ergebnis in Kurzform):**
  1. **PDF-Bibliothek:** Empfehlung `pdfmake` 0.3.x (MIT; 0.3.15 vom 2026-11-20; `pdfmake.min.js` ≈ 881 kB, Roboto-VFS ≈ 855 kB), dynamisch geladen. Deklarative Dokumentdefinition (passt zu „Berichtsmodell → Formatierer“), Tabellen mit wiederholtem Kopf und Seitenumbruch, Kopf-/Fußzeile mit Seitenzahl, SVG als Vektor, eingebettete Dateien (Szene im PDF), Schrift als Teilmenge eingebettet. Rückfallebene: jsPDF 4.2.1 + jspdf-autotable + svg2pdf.js (ohne Dateianhang). Verworfen: pdf-lib (seit 2021 ohne Release, kein Layout), Typst-WASM (Compiler 28 MB > 12-MB-Grenze des Offline-Caches), html2canvas-Wege (gerasterter Text), mupdf (AGPL), @react-pdf (React).
  2. **Druck-CSS + `window.print()`** nicht als Hauptweg: nicht reproduzierbar, nur mit Druckdialog (nicht per API/MCP, nicht bis zur Datei testbar), auf dem Desktop reicht Tauri nur an den Dialog durch; der HTML-Bericht bekommt trotzdem ein Druck-Stylesheet.
  3. **Schrift:** Die App nutzt Systemschrift ohne Webfont; das PDF braucht eine eigene, frei lizenzierte Schrift. Start mit Roboto (liegt pdfmake bei), Ausweichschrift Noto Sans (OFL-1.1). **Glyphenabdeckung ungeprüft** (kritisch: U+202F aus `formatNumberLocale`, hochgestellte Ziffern und ⁻ aus `formatScientific`) → erster Test.
  4. **Weitere Pakete:** `fflate` 0.8.3 (MIT) für die ZIP; `docx` 9.16.2 (MIT) nur falls DOCX gewünscht; `pdfjs-dist` 6.5.438 (Apache-2.0) nur als devDependency für Textextraktion und Anhang-Rundreise; `uqr` 0.1.3 (MIT) nur falls QR außerhalb des PDF.
  5. **Architektur:** neues Modul `src/report/` ohne DOM (Modell, Abschnitte, Textkatalog DE/EN, Formatierer HTML/Markdown-ZIP/PDF); DOM-freie Formatierer der App nach `src/core/format/` verschieben (unter `src/ui/` nur weiterreichen), damit Bericht, API und Oberfläche dieselben Funktionen nutzen und `src/api/` nicht von `src/ui/` abhängt; Bilder als Eingabe des Modells (nur im Browser), Graph als SVG-Text aus `buildGraph`; Vorschau = HTML-Formatierer im `iframe`.
  6. **Gliederung** aus ISO 10211:2017 Abschnitt 14 (Eingabedaten, Ausgabedaten, Fehlerabschätzung; nur Inhaltsverzeichnis eingesehen), der JFE-Richtlinie zur numerischen Genauigkeit/Celik et al. 2008 und den Berichtsgeneratoren von COMSOL/Fusion: Eingaben mit Herkunft, Diskretisierung und Löser, Ergebnisse mit Einheiten, Fehler-/Konvergenzangabe, Annahmen und Grenzen, Daten zum Nachrechnen (Tabelle in Abschnitt 3.2 der Aufarbeitung).
  7. **Testorakel:** Durchstich-PDF mit Sonderzeichen, Textextraktion und Anhang-Rundreise; ISO 10211 Fall 1/2 als unabhängiges Orakel für die Zahlen im Modell; Identität der Texte mit den App-Formatierern; analytisches Orakel für Sensor-Mittelwerte (Abschnitt 7).
- **Vorgegebene Quellen:** in der Aufarbeitung, Abschnitt 10 (npm-Registry, pdfmake-Doku, Microsoft/Tauri zum Drucken, ISO-Katalog, ASME, COMSOL).
- **Freigabe durch den Nutzer vor der Umsetzung:** ja für die offenen Fragen unten (Formate, Logo, Größe der App, QR, MCP-Weg); die Bibliothekswahl selbst nur melden, wenn der Durchstich von der Empfehlung abweicht.

## Umsetzungsschritte

Reihenfolge ist verbindlich; jeder Schritt beginnt mit dem genannten roten Test (TDD). Dateinamen sind Vorschläge aus der Aufarbeitung (Abschnitt 4.1) und folgen `docs/conventions.md`.

1. **Offene Fragen klären** (Abschnitt „Offene Fragen“), dann **Design:** eigenes Muster `docs/design/bericht.html` (Berichtsdialog mit Vorschau; Berichtslayout A4/Letter hell: Kopf mit Metadaten, Fußzeile mit Seitenzahl, Tabellen, Bild mit Legende, Graph mit Strichmustern, Ampel als Form + Text), Werte in `docs/design.md` (neuer Abschnitt „Berichte (Task_29)“ mit Druckwerten in pt/mm), `Roadmap/README.md` „Design-Referenz“; abnehmen lassen. Eckwerte als Vorschlag: Aufarbeitung Abschnitt 6.
2. **Durchstich PDF (Entscheidungstor, vor allem anderen Code):** `npm install pdfmake@<exakte Version>` und `npm install -D pdfjs-dist @types/pdfmake`. Roter Test `tests/browser/report/pdf-spike.test.ts` nach Aufarbeitung 7.1 (Sonderzeichen inkl. U+202F und ⁻⁶, Tabelle über zwei Seiten mit wiederholtem Kopf, SVG, eingebettete Datei; Textextraktion und `getAttachments()` mit pdfjs). Dazu `tests/unit/report/glyphs.test.ts` (Aufarbeitung 7.2: jeder ausgebbare Codepunkt hat eine Glyphe). Besteht Roboto nicht → Noto Sans; besteht pdfmake nicht → jsPDF-Kombination. Entscheidung, gemessene Chunk-Größe und Erzeugungszeit in die Notizen; `docs/architecture.md` (Tech-Stack) und `npm run licenses` (Schrift ggf. von Hand ergänzen, Skript prüfen).
3. **Formatierer verschieben (Refactoring ohne Verhaltensänderung):** `src/core/format/number.ts` (aus `src/ui/i18n/format.ts`), `src/core/format/measure.ts` (aus `src/ui/measure/format.ts`), Graph-Modell `buildGraph` nach `src/core/format/graph.ts` o. ä.; die alten Dateien reichen nur weiter. Roter Test `tests/unit/core/format/reexport.test.ts`: die Exporte unter `src/ui/…` sind dieselben Funktionsobjekte (`toBe`). Bestehende Tests bleiben unverändert und grün.
4. **Sensorstatistik:** `src/sim/sensors/stats.ts` – `sensorStatistics(log, id, [t0, t1])` → zeitgewichtetes Mittel (Trapez), Minimum/Maximum mit Zeitpunkt, Stichprobenzahl; `NaN`-Lücken unterbrechen. Test `tests/unit/sim/sensors/stats.test.ts` gegen analytische Orakel (lineare Rampe mit unregelmäßigen Zeiten → exakt (a + b)/2; stückweise konstant; unverändert nach Halbierung des `SensorLog`).
5. **Berichtsmodell (kein DOM):** `src/report/model.ts` (Typen `ReportModel`, `ReportSection`, `Block`, `Cell { text, si?, unit? }`, `SECTION_IDS`, `TEMPLATES` Kurzbericht/Vollständig), `options.ts` (`ReportOptions`, Browser-Einstellung `heat2d.report`), `texts/de.ts` + `texts/en.ts`, `sections/*.ts` (je Abschnitt eine reine Funktion: `head`, `scene`, `bodies`, `materials`, `figures`, `sensors`, `accuracy`, `assumptions`, `notes`, `appendix`), `build.ts` (`buildReport(input, options)`). Reihenfolge der Tests in `tests/unit/report/`: `texts.test.ts` (gleiche Schlüssel DE/EN; Ampel-, Regime-, Randtyp-Bezeichnungen gleich denen in `src/ui/i18n`) → `model-scene.test.ts` (Gebiet, Gitter, Δx/Δy, Ränder, Körper, Rollen) → `model-materials.test.ts` (Quelle je Wert über `matchLibrary`/`LIBRARY.sources`; geändertes Material = „eigenes Material“) → `model-values.test.ts` (ISO 10211 Fall 1 und 2 auf dem `HeadlessHost` nach „Stationär lösen“: `Cell.si` innerhalb der Normtoleranz an `src/validation/references.ts`; `Cell.text` = `formatSensorValue`/`formatPower`/`formatPercent`; Einheitenwechsel K und W bei Tiefe 0,5 m) → `model-accuracy.test.ts` (Bilanz, Ampel je Kriterium mit Schwelle des Modus, Kennzahlen aus `flowNumbers`, Warnungen; Pflichtwarnungen auch im Kurzbericht) → `model-sections.test.ts` (Abschnittswahl, Vorlagen, EN ohne deutschen Katalogtext, Prüfsumme der Szene). Werte ausschließlich über die vorhandenen Funktionen (Aufarbeitung Abschnitt 5).
6. **Graph als SVG:** `src/report/graph-svg.ts` (`sensorGraphSvg` aus `GraphModel`: nur Attribute, keine Klassen/CSS-Variablen), Druckwerte in `src/report/theme.ts` (Test gegen die abgenommenen Werte in `docs/design.md`, Muster des Token-Tests). Test `tests/unit/report/graph-svg.test.ts`: Punkte = `buildGraph`-Punkte, Achsenbeschriftung mit Einheit, wohlgeformtes XML, kein `var(`/`class=`.
7. **Formatierer HTML und Markdown-ZIP:** `src/report/format/html.ts` (`reportHtml`, eigenständig, Druck-CSS, Szene als JSON-Block), `format/markdown.ts` (`reportMarkdownFiles`, `reportZip` mit `fflate`), `file-name.ts`. Tests `tests/unit/report/format-html.test.ts`, `format-markdown.test.ts` nach Aufarbeitung 7.4 (keine externen Ressourcen, Maskierung von `<script>` und `|`, alle Verweise im Archiv vorhanden, Rundreise der Szene über `parseScene`, CSV = `sensorCsv`).
8. **Formatierer PDF:** `src/report/format/pdf.ts` – `reportPdfDefinition(model)` (rein, Unit-Test auf Struktur: `headerRows`, Fußzeile, `files`, Metadaten mit `creationDate = input.now`) und `renderPdf(definition)` (dynamischer Import). Browser-Test `tests/browser/report/pdf.test.ts`: `%PDF-`, Seitenzahl, Textextraktion aller Abschnittstitel, Sensornamen mit Wert und Sonderzeichen (nach Normalisierung des Leerraums), Anhang-Rundreise der Szene, zweimal gleiche Eingabe → gleiche Bytes (sonst Rückfall laut Aufarbeitung 7.4 und Vermerk). Schrift offline verfügbar machen (`vfs_fonts` oder `ttf` in die Workbox-`globPatterns`).
9. **Bilder:** `src/ui/report-figures.ts` (Feld + Legende über `fieldPngWithLegend` mit hellem Stil aus `theme.ts`, Momentaufnahme mit eingefrorener Statistik). Browser-Test: PNG im Bericht pixelgleich zum PNG-Export bei gleichem Stil; Stichprobenfarbe = `colorAt`.
10. **API/MCP:** `ApiHost.reportInput?()` (`App.svelte` und `HeadlessHost`, dort ohne Bilder), Kommando `report.create` in `src/api/catalog.ts` (Parameter und Rückgabe: Aufarbeitung 4.5; Beispiel `{ format: "json", template: "short" }`), Dateiergebnis in `src/mcp/tools.ts`, `docs/api.md` neu erzeugen. Tests `tests/unit/api/report.test.ts` (Modell = `buildReport` mit derselben Eingabe; `html`/`markdown` auf dem `HeadlessHost`; unbekannter Abschnitt → `invalid_params`), `tests/unit/mcp/` (Dateiergebnis → MCP-Inhalt).
11. **Dialog und Speichern:** `ReportDialog.svelte` (Datei → Bericht erstellen …: Titel, Autor, Datum, Notizen, Sprache, Papier, Vorlage, Abschnitte, Format, Vorschau als `iframe srcdoc` mit `sandbox`, Dateigröße), `src/ui/report-save.ts` (File System Access API, sonst `downloadBlob`; Muster `scene-file.ts`), i18n-Schlüssel `report.*` in `de.ts`/`en.ts`, Einstellung `heat2d.report`. Der Dialog ruft `report.create` über die API (keine zweite Erzeugung). Browser-Test `tests/browser/ui/report.test.ts`, Unit-Test `tests/unit/ui/report-save.test.ts` (Muster `scene-file.test.ts`).
12. **E2E und Abschluss:** `tests/e2e/report.spec.ts` (Dialog, Abschnitte wählen, PDF und HTML speichern, Texte der Sensorliste/Bilanz im DOM = Zellen im HTML-Bericht, Screenshot der Vorschau nach `docs/screens/`), `tests/e2e/pwa/` um „offline PDF und HTML erzeugen“ erweitern; Desktop von Hand prüfen (Speicherdialog in WebView2) und vermerken. Doku: `docs/architecture.md` (Berichtsmodul, Datenfluss, Tech-Stack), `docs/user-guide.md` + `.en.md`, `docs/design.md`, `docs/testing.md`, `docs/api.md`, `THIRD_PARTY_LICENSES.md`, `CHANGELOG`.
13. **Nur falls beschlossen:** DOCX-Formatierer `src/report/format/docx.ts` (`docx`, dynamisch geladen) mit Test über `unzipSync` (`word/document.xml` enthält die Texte, `word/media/` die Bilder).

## Tests

Alle Tests dieses Tasks werden permanent in `tests/` im Hauptverzeichnis des Projekts abgelegt (siehe `AGENTS.md`). Orakel und Begründungen: Aufarbeitung Abschnitt 7.

- **Unit (Durchstich/Schrift):** `tests/unit/report/glyphs.test.ts` – alle Zeichen aus beiden Textkatalogen, den Einheiten (`UNITS`), den Formatierern (U+00A0, U+202F, U+2212, ·, ×, hochgestellte Ziffern, ⁻) und den Bibliotheksnamen haben eine Glyphe in der eingebetteten Schrift.
- **Unit (Sensorstatistik):** `tests/unit/sim/sensors/stats.test.ts` – analytische Orakel (Rampe, stückweise konstant, Lücken, Halbierung des Verlaufs).
- **Unit (Berichtsmodell):** `tests/unit/report/model-*.test.ts` – ISO 10211 Fall 1 nach „Stationär lösen“ auf dem `HeadlessHost`: Körper, Materialien mit Quellen, Ränder, Gitter; Thermometerwerte (`Cell.si`) innerhalb ±0,1 K an `CASE1_REF`, Fall 2 Wärmestrom 9,5 ± 0,1 W/m (unabhängiges Orakel, nicht die eigene Anzeige); `Cell.text` gleich der Ausgabe der App-Formatierer (dieselben Funktionsobjekte, `reexport.test.ts`); Einheitenwechsel ändert Text, nicht `si`; abgewählte Abschnitte fehlen, Pflichtwarnungen bleiben; DE/EN gleiche Schlüssel, EN-Modell ohne deutschen Katalogtext; gleiche Eingabe → gleiches Modell.
- **Unit (Formate):** HTML eigenständig (kein `src`/`href`/`url(` auf `http(s)` außer sichtbaren Links, kein Skript außer dem JSON-Block, Bilder nur `data:`), Maskierung von `<script>`/`|` in Namen und Notizen; Markdown-ZIP enthält jede referenzierte Datei, Tabellen spaltenrein, CSV = `sensorCsv`; eingebettete Szenendatei lädt in **allen** Formaten mit `parseScene` wieder zur selben Szene (Rundreise); `reportPdfDefinition` mit `headerRows`, Fußzeile, Anhängen, Metadaten.
- **Browser:** `pdf-spike.test.ts` und `pdf.test.ts` – PDF gültig (`%PDF-`, `%%EOF`, Seitenzahl > 0 und = Rückgabe), Textextraktion (pdfjs) enthält Titel, Abschnittstitel, Sensornamen mit Wert und Sonderzeichen (λ, ρ, Δ, ², ³, ⁻⁶, Umlaute), Tabellenkopf auf jeder Seite, Anhang-Rundreise der Szene, Reproduzierbarkeit bei festem Datum; Bild des Felds pixelgleich zum PNG-Export bei gleichem Stil; Nutzertext mit nicht abgedeckten Zeichen (z. B. CJK) führt nicht zum Abbruch; Dialog (`tests/browser/ui/report.test.ts`): Abschnittswahl wirkt in der Vorschau, Einstellung wird gemerkt.
- **API/MCP:** `report.create` (`json`) liefert dasselbe Berichtsmodell wie `buildReport` mit der Eingabe des Dialogs; `html`/`markdown` laufen kopflos (ohne Bilder, mit Hinweis im Abschnitt); ungültige Parameter → `invalid_params` mit Pfad; Dateiergebnis wird im MCP-Server nicht als Base64-Text in den Kontext geschrieben.
- **E2E:** Dialog öffnen, Abschnitte wählen, PDF und HTML speichern (Browser und PWA offline); Zahlen der Sensorliste und Bilanz im DOM gleich denen im HTML-Bericht; Screenshot der Vorschau für den Design-Abgleich.
- **Manuell (vermerken):** Speichern auf dem Desktop (WebView2-Dateidialog), Ausdruck einer Seite auf A4 (Ränder, Lesbarkeit in Graustufen), PDF in Acrobat/Edge/Firefox öffnen und Anhang herausziehen.

## Akzeptanzkriterien

Der Task gilt erst als fertig, wenn alle Punkte erfüllt und durch Tests oder einen konkreten Befehl belegt sind:

- Alle Tests grün.
- Bericht lässt sich in der App und per API erzeugen und als PDF, HTML und Markdown(-ZIP) speichern, offline und auf dem Desktop.
- Alle Zahlen im Bericht stimmen mit der App überein und tragen Einheiten; Materialwerte tragen ihre Quelle.
- Genauigkeitsampel, Bilanz und Modellgrenzen sind im Bericht ausgewiesen.
- `docs/api.md`, `docs/architecture.md`, `docs/user-guide.md`, `docs/design.md`, `THIRD_PARTY_LICENSES.md` aktualisiert.
- Abgleich mit dem abgenommenen Entwurf: Die betroffenen Oberflächenteile wurden im Browser gegen das Design-Artefakt geprüft (Screenshot), Abweichungen sind keine oder im Artefakt nachgezogen und abgenommen.

## Offene Fragen / Annahmen

Die Empfehlungen stammen aus dem Vorab-Research; **entschieden ist nichts** – vor Schritt 1 mit dem Nutzer klären.

1. **Offen – Formate:** Welche Formate außer PDF sind wichtig – DOCX (bearbeitbar), HTML, Markdown? *Empfehlung:* PDF + HTML + Markdown-ZIP; DOCX nicht in diesem Task. Begründung: DOCX kostet einen vierten Formatierer samt Tests und ≈ 0,3–1 MB weiteren Code (`docx` 9.16.2, MIT); der Bedarf „bearbeitbar“ ist mit Markdown-ZIP (in Word/Pandoc/Wiki weiterverwendbar) und HTML weitgehend gedeckt. Das Berichtsmodell macht DOCX später zu einer rein additiven Ergänzung (Schritt 13).
2. **Offen – Logo:** Firmen-/Eigenlogo im Kopf ermöglichen? *Empfehlung:* ja, schlicht – ein optionales PNG/SVG im Dialog, gespeichert in der Browser-Einstellung, nicht in der Szene; ohne Logo erscheint das Heat2D-Logo klein in der Fußzeile. Technisch geringer Aufwand; ob es zum „Sandkasten“-Charakter passt, ist eine Produktfrage.
3. **Offen – Größe der App:** Jede PDF-Lösung mit eingebetteter Schrift vergrößert die Auslieferung von derzeit ≈ 1,4 MB um ≈ 1,2–1,7 MB (unkomprimiert; nur beim Erzeugen geladen, aber im Offline-Cache der PWA). *Empfehlung:* akzeptieren, mit nur zwei Schriftschnitten (Regular, Medium) am unteren Ende halten. Alternative ohne Mehrgröße wäre „nur HTML + Drucken“ – dann aber kein PDF per API/MCP und kein reproduzierbares Layout.
4. **Offen – Pflichtangaben:** Dürfen Genauigkeitswarnungen und der Hinweis „2D-Schnitt, Werte je Meter Tiefe“ abgewählt werden? *Empfehlung:* nein – sie erscheinen in jeder Vorlage, sobald die Ampel nicht „gut“ ist bzw. immer (ein Satz). Begründung: Der Wert des Berichts ist die Nachvollziehbarkeit; ein Bericht ohne seine Einschränkungen widerspricht dem Projektziel.
5. **Offen – Bilder mit Overlays:** Der Task-Text nennt „mit Overlays wie eingestellt“ und Geschwindigkeit/Wirbelstärke; heute liefert `readField` nur die Temperatur und der PNG-Export hat keine Isothermen/Pfeile/Tracer (Grenze aus Task_20). *Empfehlung:* in diesem Task Temperaturfeld mit Legende und klarer Bildunterschrift; Offscreen-Rendering der Overlays und weiterer Felder als eigener Folge-Task (betrifft dann auch PNG- und Videoexport). Begründung: eigener Render-Pfad auf GPU und CPU, unabhängig vom Berichtsmodul.
6. **Offen – Bericht per MCP:** Wie soll ein KI-Client die Datei erhalten? *Empfehlung:* `report.create` liefert Daten; für KI-Clients sind `markdown` (Text + Bilder) und `json` (Modell) der Hauptweg, PDF/HTML/ZIP kommen als MCP-`resource` und optional per `download: true` als Download in der App. Kein Schreiben auf einen vom Modell genannten Pfad (Sicherheit). Ungeprüft ist, welche Clients `resource`-Blobs ablegen können.
7. **Offen – QR-Code:** *Empfehlung:* nur zeigen, wenn der Teilen-Link ≤ ≈ 1 200 Zeichen hat (QR fasst höchstens 2 953 Bytes, gedruckt lesbar deutlich weniger), sonst Hinweis „Szene liegt dem Bericht bei“; der Link selbst steht als Text im Bericht. Alternative: QR ganz weglassen (ein Paket weniger für HTML/Markdown).
8. **Offen – Papierformat:** *Empfehlung:* A4 als Standard in beiden Sprachen, Letter wählbar und gemerkt (EN heißt nicht US).
9. **Offen – Gitterstudie:** Die Vorbilder (ISO 10211, JFE-Richtlinie) verlangen für belastbare Aussagen mehr als ein Gitter. *Empfehlung:* in diesem Task nur ausweisen („Ergebnis auf einem Gitter“, Empfehlung zur Wiederholung mit doppelter Auflösung); eine automatische Gitterstudie mit Vergleichstabelle als möglicher Folge-Task zusammen mit den Vergleichsberichten.
- Annahme: Der Bericht dokumentiert den aktuellen Zustand als eine eingefrorene Momentaufnahme; mehrere Zeitpunkte nur, wenn der Verlaufspuffer (Task_26) vorhanden ist (das Modell sieht eine Liste von Bildern mit Zeit vor).
- Annahme: Kein normkonformer Nachweis; der Bericht behauptet keine Konformität zu ISO 10211 (Normtext nicht eingesehen, Bauphysik-Auswertungen sind Nicht-Ziel).
- Annahme: Notizen/Fazit sind reiner Text (kein Markdown/HTML), alle Namen aus der Szene werden in jedem Format maskiert.

## Notizen zu diesem Task

> **Hinweis aus Task_24:** `sim.status.warnings` (`runtimeWarnings` in `src/sim/modes.ts`) meldet Einschränkungen des Ergebnisses maschinenlesbar, z. B. `convectionOff` (Leitungs-Zeitraffer mit Strömung). Berichte sollen diese Warnungen sichtbar übernehmen.

Taskspezifische Informationen während der Arbeit hier festhalten. Taskübergreifendes gehört in `Roadmap/README.md`.

- **2026-12-03, Vorab-Research:** Aufarbeitung `docs/research/Task_29-berichte.md` erstellt; Abschnitte „Research vorab“, „Umsetzungsschritte“, „Tests“ und „Offene Fragen“ konkretisiert. Kein Code, keine Installation. Risiken: Aufarbeitung Abschnitt 8 (Glyphenabdeckung, pdfmake-Bündel mit Vite, App-Größe, Schrift im Offline-Cache, konsistente Momentaufnahme, Maskierung von Nutzertexten).
- **2026-12-03, Start – Entscheidungen per Delegation** (Nutzer: Empfehlungen übernehmen, Design selbst entscheiden, ohne Rückfragen): (1) Formate PDF + HTML + Markdown-ZIP, **kein DOCX**; (2) optionales Logo im Kopf (Browser-Einstellung, nicht in der Szene); (3) App-Größe akzeptiert; (4) Pflichtwarnungen und der 2D-Satz nicht abwählbar; (5) nur Temperaturfeld mit Legende und Bildunterschrift „ohne Overlays“ – Offscreen-Overlays als möglicher Folge-Task; (6) `report.create` liefert Daten, MCP: Dateien als `resource`, Markdown/JSON als Hauptweg für KI, `download: true` in der App; (7) QR nur im PDF (pdfmake-`qr`) bei Link ≤ 1 200 Zeichen, sonst Hinweis – kein `uqr`; (8) A4 Standard, Letter wählbar; (9) nur Hinweis „ein Gitter“. Aktualität geprüft: pdfmake 0.3.15 (MIT), fflate 0.8.3, pdfjs-dist 6.5.438, @types/pdfmake 0.3.5 – wie in der Aufarbeitung.
- **Stolpersteine aus dem Lesen des Codes:** `src/api/` darf nicht aus `src/ui/` importieren (Formatierer deshalb verschieben); `showSaveFilePicker` braucht eine Nutzeraktion (API-Aufrufe liefern Daten oder laden herunter); Workbox cacht keine `.ttf`; `HeadlessHost` hat keinen Bildexport; Mittel-/Extremwerte der Sensoren gibt es in der App bisher nicht (neue Funktion mit eigenem Orakel); „Stationär lösen“-Ergebnis (`SteadyResult`) wird derzeit nicht aufbewahrt – für den Kopf des Berichts in `App.svelte` bis zur nächsten Zeit-/Szenenänderung merken.

## Abschluss-Checkliste

Reihenfolge und Details stehen in `AGENTS.md`, Abschnitt "Abschluss- und Archivierungs-Workflow".

- [x] Falls vorhanden: "Research vorab" abgeschlossen und verlinkt (vorab am 2026-12-03 erstellt; beim Start auf Aktualität geprüft und Durchstich bestanden)
- [x] Alle Akzeptanzkriterien erfüllt, Tests liegen permanent in `tests/` und laufen grün
- [x] Abschnitt "Erkenntnisse für Folge-Agenten" unten ausgefüllt
- [x] Folge-Tasks und `Roadmap/README.md` geprüft und bei Bedarf angepasst
- [x] Datei ohne `RUN_` nach `Roadmap/Archiv/` verschoben

## Erkenntnisse für Folge-Agenten

- **Umgesetzt (und Abweichungen vom Plan):** Alle Schritte 1–12, kein DOCX (Entscheidung 1). Berichtsmodell `src/report/` (Texte, Abschnitte, `buildReport`), Formatierer HTML/Markdown-ZIP/PDF, Sensorstatistik `src/sim/sensors/stats.ts`, Formatierer nach `src/core/format/` verschoben, `buildGraph` nach `src/sim/sensors/graph.ts`, Kommando `report.create`, MCP-Ressourcen, Dialog `ReportDialog.svelte`, `report-save.ts`, `report-figures.ts`. Abweichungen: Statt `ApiHost.reportInput?()` gibt es `reportExtras?()` (Bilder, Link, letztes Stationär-Ergebnis) + `reportPdf?()` + `download?()`; die Eingabe baut `reportInputFromHost` in `src/api/report.ts` für App und Kopflos gleich. Der Dialog ruft nicht das Kommando selbst, sondern dieselben Funktionen (`reportInputFromHost`, `renderReport`) – eine Erzeugung, ohne Umweg über JSON. Design-Muster als eigenes `docs/design/bericht.html` (nicht im Haupt-Editor).
- **Learnings & Stolpersteine:** Roboto (pdfmake) hat kein „→“ – über `PDF_CHAR_MAP` ersetzt (U+202F → U+00A0 ebenso), auch in SVG-Strings. Der eigene cmap-Leser im Glyphentest ist schneller und genauer als pdfjs-Textvergleich. Die Roboto in pdfmake steht unter **SIL OFL 1.1** (nicht Apache) – Hinweis in `THIRD_PARTY_LICENSES.md`. Heredocs zerstören Backslashes in Regex-Tests (`String.raw` bzw. Edit-Werkzeug). Workbox cacht `.ttf` erst nach Ergänzung der `globPatterns`. `showSaveFilePicker` nur mit Nutzeraktion – API-Aufrufe laden herunter.
- **Wichtige Entscheidungen und ihre Gründe:** siehe Notiz „Start – Entscheidungen per Delegation“. Zusätzlich: einziger Zeitstempel `input.now` (PDF-`creationDate`, ZIP-`mtime`) → reproduzierbare Bytes; Vorschau als `iframe srcdoc` mit leerem `sandbox` (Nutzertexte können kein Skript ausführen); Logo nur als PNG.
- **Auswirkungen auf Folge-Tasks:** Task_33 (Ansichten) und ein möglicher Offscreen-Overlay-Task können Bilder mit Overlays über `reportExtras().figures` einspeisen; neue Sensortypen (Task_37) erscheinen automatisch, wenn `currentValue`/`sensorCsv` sie kennen. Neue Warnungen aus `runtimeWarnings` erscheinen als Pflichthinweise. Gemessen: Chunk `pdfmake` 0,83 MB + 2 × 0,16 MB Schrift (nur beim Erzeugen geladen), Beispiel-PDF 43 kB in ≈ 0,3 s.
- **Hinweise zu Tests und Befehlen:** `npx vitest run tests/unit/report` (Modell, Formate, Glyphen), `timeout 300 npx vitest run --project browser tests/browser/report tests/browser/ui/report.test.ts`, `npx playwright test tests/e2e/report.spec.ts --project=app`, `npx playwright test tests/e2e/pwa/offline.spec.ts --project=pwa`. **Manuell offen (Nutzer):** Speichern in der Desktop-App (WebView2-Dateidialog), Ausdruck A4 in Graustufen, PDF in Acrobat/Edge/Firefox öffnen und Anhang herausziehen.
