# Task_29 – Berichte erstellen und exportieren (PDF, HTML, Markdown-ZIP, optional DOCX) – Aufarbeitung

> Wann lesen: bevor du das Berichtsmodul (`src/report/`), das Kommando `report.create`, den Berichtsdialog oder eine PDF-/DOCX-Abhängigkeit anlegst oder änderst.

Stand: 2026-12-03 (Vorab-Research, vom Nutzer beauftragt). **Kein Code geschrieben, nichts installiert.** Paketversionen, Lizenzen und Größen stammen aus der npm-Registry (`npm view`) und jsDelivr am 2026-12-03; beim Start von Task_29 auf Aktualität prüfen (Abschnitt 9). Was nur aus Dokumentation oder Erinnerung stammt und nicht ausprobiert wurde, ist als **ungeprüft** markiert.

## 1. Ausgangslage im Code (geprüft durch Lesen)

| Baustein | Ort | Für den Bericht |
|---|---|---|
| Sensorwerte, Leistungen, Prozent als Text | `src/ui/measure/format.ts` (`formatSensorValue`, `formatPower`, `formatPercent`), `src/ui/i18n/format.ts` (`formatNumber`, `formatQuantity`, `formatSimTime`, `formatScientific`) | Genau diese Funktionen erzeugen die Zahlen der App. Sie sind DOM-frei, liegen aber unter `src/ui/`. |
| Einheiten | `src/core/units/units.ts` (`toUnit`, `formatNumberLocale`, `formatQuantityValue`), `src/ui/display-units.ts` (°C/K, W/m vs. W, Browser-Einstellung `heat2d.units`) | Anzeigeeinheiten des Berichts = Anzeigeeinheiten der App. |
| Energiebilanz, Ampel | `src/sim/balance.ts` (`summarizeBalance`, `accuracyVerdict`), `src/sim/metrics.ts` (`accuracyOf`, `flowNumbers`), `src/sim/modes.ts` | API (`balance.get`, `metrics.get`) und Oberfläche rufen dieselben Funktionen; der Bericht ebenso. |
| Kennzahlen | `src/sim/regime.ts` (`classifyRegime`, `nusselt`, Schwellen als Konstanten) | Ra, Re, Pr, Gr, Nu, Regime, Boussinesq-Warnung. |
| Materialquellen | `src/core/materials/library.ts` (`matchLibrary`, `LIBRARY.sources`, `ValueRef` je Wert: Quelle, Fundstelle, Originalangabe; `materialEmissivity`, `materialSolar`) | Quelle je Wert für Bibliotheksmaterialien; sonst „eigenes Material“. |
| Sensorverlauf | `src/sim/sensors/log.ts` (`SensorLog`, nicht äquidistant, halbiert beim Überlauf), `csv.ts` (`sensorCsv`) | CSV-Anhang; Mittel-/Extremwerte gibt es noch **nicht** (neu, Abschnitt 5.3). |
| Graph | `src/ui/measure/graph.ts` (`buildGraph` → `GraphModel` mit fertigen SVG-Punkten, Achsen 1-2-5), Darstellung `SensorGraph.svelte` | Dasselbe Modell lässt sich ohne DOM als SVG-Text ausgeben. |
| Feldbild | `src/ui/field-image.ts` (`fieldPng`, `fieldPngWithLegend`: OffscreenCanvas, Legende aus `legendModel`, Farben über `LegendStyle`), `Runtime.readField()` | Nur im Browser (OffscreenCanvas). Ohne Isothermen/Pfeile/Tracer, nur Temperatur (Grenze aus Task_20). |
| Szene einbetten | `src/core/scene/serialize.ts` (`serializeScene`, `parseScene`), `share.ts` (`shareUrl`, Grenze 32 000 Zeichen) | Anhang und Rundreise-Test. |
| Speichern | `src/ui/download.ts` (`downloadBlob`), `src/ui/scene-file.ts` (File System Access API mit Rückfall auf Download; auf dem Desktop WebView2) | Muster für „Bericht speichern“. |
| API/MCP | `src/api/catalog.ts` (einzige Quelle), `src/api/host.ts` (`ApiHost`, optionales `image?`), `src/api/headless-host.ts` (Node, ohne DOM), `src/mcp/tools.ts` (`toolResult`: Bilder als `image`, sonst JSON-Text) | `report.create` als Kommando; MCP braucht einen Weg für Dateien (Abschnitt 4.5). |
| Validierung | `src/validation/cases.ts` (`VALIDATION_CASES`, `judge`), `references.ts` (`SOURCES`) | Abschnitt „Belastbarkeit“ als Verweis; Ergebnisse auf dem Gerät werden derzeit nicht gespeichert. |
| Auslieferung | `vite.config.ts`: Workbox `globPatterns: **/*.{js,css,html,svg,png,json,wasm,webmanifest}`, höchstens 12 MB je Datei; `dist/` derzeit ≈ 1,4 MB | Neue Dateitypen (z. B. `ttf`) sind **nicht** im Offline-Cache, solange das Muster nicht erweitert wird. |

Folgerungen:

1. **Schriften:** Die App nutzt Systemschrift (`--font-ui`: Segoe UI …, kein Webfont, `docs/design.md`). Ein PDF muss seine Schrift einbetten; Segoe UI liegt weder als Datei vor noch dürfte sie eingebettet weitergegeben werden. Der Bericht braucht also eine eigene, frei lizenzierte Schrift mit λ, ρ, Δ, ², ³, ⁻, ⁰…⁹ hochgestellt, Umlauten, U+00A0, U+202F, echtem Minus (U+2212), ·, ×, ≈, ≤, ≥, °, „“.
2. **Schichten:** `src/api/` darf nicht von `src/ui/` abhängen (Task_18). Das Berichtsmodul muss ohne DOM in Node laufen (HeadlessHost, Unit-Tests) und trotzdem dieselben Formatierer wie die App verwenden → die DOM-freien Formatierer nach `src/core/format/` verschieben, unter `src/ui/…` nur noch weiterreichen (bestehende Tests bleiben unverändert grün).
3. **Bilder** entstehen nur im Browser; das Modell bekommt fertige Bilder als Eingabe (Abschnitt 4.2).

## 2. Bibliotheksvergleich PDF

Anforderungen: MIT/Apache/BSD-artige Lizenz, läuft vollständig im Browser und offline (PWA, Tauri/WebView2), Unicode mit eingebetteter Schrift (Teilmenge), Tabellen mit Seitenumbruch und wiederholtem Kopf, Kopf-/Fußzeile mit Seitenzahl, Vektorgrafik (Graph als SVG), PNG-Bilder, Dateianhang (Szenendatei im PDF), per Kommando ohne Nutzerdialog erzeugbar (API/MCP), im Test prüfbar.

| Kandidat | Version (Registry, 2026-12-03) | Lizenz | Größe | Unicode/Schrift | Tabellen, Umbruch | Vektor-SVG | Anhänge | Bewertung |
|---|---|---|---|---|---|---|---|---|
| **pdfmake** | 0.3.15 (2026-11-20), baut auf pdfkit 0.21 + fontkit 3 | MIT | `build/pdfmake.min.js` 880 700 B; `build/vfs_fonts.js` (Roboto 4 Schnitte, Base64) 854 773 B; Roboto-TTF je ≈ 157–163 kB | eigene TTF über VFS oder (seit 0.3.14) binär als `Uint8Array`/`ArrayBuffer`; pdfkit bettet Teilmengen ein | deklarativ: `headerRows` (Kopf wiederholt sich), `dontBreakRows`, `keepWithHeaderRows`, `pageBreak`, Kopf-/Fußzeile als Funktion (Seite x von y), Inhaltsverzeichnis, Lesezeichen | `svg`-Knoten (String oder `SVGElement`) über `@pdfmake/svg-to-pdfkit` | `files`/`attachments` (seit 0.3.0) | **Empfehlung.** Dokumentdefinition = reine Daten, passt 1:1 zu „Berichtsmodell → Formatierer“. Metadaten inkl. `creationDate` setzbar. Browser und Node mit derselben Promise-API (seit 0.3.0). |
| jsPDF (+ jspdf-autotable, svg2pdf.js) | 4.2.1 / 5.0.9 / 2.9.0 | MIT | `jspdf.es.min.js` 343 605 B, dazu Plugins und Schrift | eigene TTF (Base64 im VFS, Identity-H); kein Kerning | Tabellen nur über Plugin; Fließtext, Umbruch und Seitenlayout von Hand | über svg2pdf.js | keine dokumentierte API (ungeprüft) | Rückfallebene. Kleinerer Kern, aber drei Pakete und eigener Layoutcode; kein Anhang → Szene nur über HTML/ZIP. |
| pdf-lib (+ @pdf-lib/fontkit) | 1.17.1 (2021-11-06, seither kein Release; Snyk: „inactive“) | MIT | `pdf-lib.min.js` 525 099 B + fontkit | eigene TTF mit `subset: true` | keine – Zeilenumbruch, Tabellen, Seitenumbruch selbst bauen | nur `drawSvgPath` | `attach()` vorhanden | Verworfen: unbetreut, ganzer Satzspiegel wäre Eigenbau. Fork `@cantoo/pdf-lib` 2.11.1 lebt, ändert aber nichts am fehlenden Layout. |
| pdfkit direkt | 0.21.0 | MIT | Browser nur über eigenes Bündel | wie pdfmake | imperativ; Tabellen vorhanden, Layout von Hand | über svg-to-pdfkit | `file()` | Kein Vorteil gegenüber pdfmake, das es deklarativ kapselt. |
| Typst (WASM, `@myriaddreamin/typst.ts`) | 0.7.0 | Apache-2.0 | Compiler-WASM **28 325 178 B** (+ Renderer, + Schriften) | hervorragend | hervorragend | ja | – | Verworfen: 28 MB sprengen die 12-MB-Grenze des Offline-Caches und vervielfachen die App (`dist/` ≈ 1,4 MB). |
| @react-pdf/renderer | 4.9.2 | MIT | zieht React-Laufzeit nach | – | – | – | – | Verworfen: zweites UI-Framework. |
| mupdf.js | 1.28.6 | **AGPL-3.0** | 14 MB | – | – | – | – | Verworfen: Lizenz. |
| html2pdf.js / html2canvas | 0.14.0 / 1.4.1 | MIT | – | Text wird gerastert | – | nein (Pixel) | – | Verworfen: kein durchsuchbarer Text, keine Vektoren, Testorakel „Textextraktion“ unmöglich. |

### 2.1 Druck-CSS + `window.print()` – warum nicht als Hauptweg

- Ergebnis hängt vom Browser und vom Nutzer ab (Ränder, Kopf-/Fußzeilen des Browsers, Skalierung, Papierformat) → nicht reproduzierbar, Seitenzahl/Fußzeile nicht steuerbar.
- Braucht immer den Druckdialog und einen Klick: per Kommando-API/MCP nicht erzeugbar, im Test nicht bis zur Datei prüfbar (Playwright `page.pdf()` ist ein anderer Codepfad als der der App).
- Desktop: Tauri reicht `window.print()` nur an den Druckdialog durch (`plugin:webview|print`); WebView2 hätte `PrintToPdf`/`PrintToPdfStream` ohne Dialog, Tauri 2 stellt das aber nicht bereit – es wäre Rust-Code nur für Windows nötig, und Browser/PWA hätten weiter einen anderen Weg.
- Kein Dateianhang (Szene im PDF).
- **Nutzen trotzdem mitnehmen:** Der HTML-Bericht bekommt ein Druck-Stylesheet (`@page`, `break-inside: avoid`, Tabellenkopf als `thead`). Wer will, druckt die HTML-Datei aus dem Browser – ohne dass die App davon abhängt.

Quellen: [Microsoft, Printing from WebView2](https://learn.microsoft.com/en-us/microsoft-edge/webview2/how-to/print), [`CoreWebView2.PrintToPdfAsync`](https://learn.microsoft.com/en-us/dotnet/api/microsoft.web.webview2.core.corewebview2.printtopdfasync), [Tauri `print.js`](https://docs.rs/crate/tauri/2.10.3/source/src/webview/scripts/print.js).

### 2.2 Empfehlung PDF: pdfmake 0.3.x, dynamisch geladen

- Laden wie Mediabunny (Task_20) per `await import(...)` erst beim Erzeugen → Startzeit der App unverändert; der Chunk liegt als `.js` automatisch im Offline-Cache.
- **Schrift:** Start mit Roboto (liegt pdfmake bei; Lizenz in `THIRD_PARTY_LICENSES.md` aufnehmen – Roboto ist je nach Version Apache-2.0 oder OFL-1.1, beim Start am mitgelieferten Lizenztext prüfen). Zwei Wege:
  - einfach: `pdfmake/build/vfs_fonts` (≈ 855 kB JS, vier Schnitte) – automatisch im Offline-Cache;
  - schlank: nur Regular + Medium als `.ttf`-Asset (≈ 315 kB) per `fetch` → `ArrayBuffer` (binäre Schriftdefinition seit 0.3.14). **Dann `ttf` in die Workbox-`globPatterns` aufnehmen**, sonst schlägt PDF offline fehl (E2E offline deckt das auf).
- **Glyphenabdeckung ist ungeprüft** (keine Schriftdatei heruntergeladen). Erster roter Test des Tasks (Abschnitt 7.1) entscheidet: deckt Roboto nicht alle Zeichen (kritisch: U+202F als Tausendertrenner aus `formatNumberLocale`, hochgestellte ⁻⁰…⁹ aus `formatScientific`), dann Noto Sans (`@fontsource/noto-sans` 5.3.0, OFL-1.1; laut [fileformat.info](https://www.fileformat.info/info/unicode/char/202f/fontsupport.htm) mit U+202F) oder DejaVu Sans. Nicht im Formatierer Zeichen ersetzen, solange eine Schrift sie abdeckt – der Text soll dem der App entsprechen.
- **Kosten:** `dist/` wächst von ≈ 1,4 MB um ≈ 1,2–1,7 MB (unkomprimiert; Erstinstallation der PWA lädt sie mit). Das ist der Preis jeder Lösung mit eingebetteter Schrift (jsPDF + Plugins + Schrift ≈ 1 MB, pdf-lib + fontkit > 1 MB).
- Version exakt festnageln (0.x-Reihe, häufige Releases: 0.3.12 Bündel −20 %, 0.3.14 binäre Schriften, 0.3.15 neuer SVG-Fork). Typen: `@types/pdfmake` 0.3.5.

Quellen: [pdfmake-Doku 0.3](https://pdfmake.github.io/docs/0.3/document-definition-object/), [Tabellen](https://pdfmake.github.io/docs/0.3/document-definition-object/tables/), [SVG](https://pdfmake.github.io/docs/0.3/document-definition-object/svgs/), [Anhänge](https://pdfmake.github.io/docs/0.3/document-definition-object/attachments/), [Metadaten](https://pdfmake.github.io/docs/0.3/document-definition-object/document-medatadata/), [PDF/A](https://pdfmake.github.io/docs/0.3/document-definition-object/pdfa/), [Client-Seite](https://pdfmake.github.io/docs/0.3/getting-started/client-side/), [Changelog 0.3.15](https://cdn.jsdelivr.net/npm/pdfmake@0.3.15/CHANGELOG.md), [Dateigrößen](https://data.jsdelivr.com/v1/packages/npm/pdfmake@0.3.15?structure=flat); [pdf-lib bei Snyk](https://snyk.io/advisor/npm-package/pdf-lib); [Typst-Compiler-Dateien](https://data.jsdelivr.com/v1/packages/npm/@myriaddreamin/typst-ts-web-compiler@0.7.0?structure=flat); [jsPDF-Dateien](https://data.jsdelivr.com/v1/packages/npm/jspdf@4.2.1?structure=flat).

### 2.3 Weitere Pakete

| Zweck | Empfehlung | Version, Lizenz | Anmerkung |
|---|---|---|---|
| ZIP (Markdown + Bilder) | `fflate` (`zipSync`, im Test `unzipSync`) | 0.8.3, MIT, ohne Abhängigkeiten | Läuft in Browser und Node synchron; ist ohnehin Abhängigkeit von pdfkit und docx. Alternative ohne Paket: ZIP „stored“ von Hand (CRC-32, ≈ 80 Zeilen) – nicht nötig. `jszip` (MIT/GPL, vier Abhängigkeiten) und `client-zip` 2.6.0 (nur Streams) sind unterlegen. |
| DOCX (optional) | `docx` | 9.16.2, MIT; `dist/index.mjs` ≈ 1,03 MB unminifiziert; Abhängigkeiten `fflate`, `nanoid` | Tabellen, Bilder (PNG), Kopf-/Fußzeile, Seitenzahlen; Schriften werden nicht eingebettet (Word ersetzt). Nur als weiterer Formatierer, dynamisch geladen. |
| QR-Code für HTML/Markdown | `uqr` | 0.1.3, MIT, ohne Abhängigkeiten | Nur nötig, wenn der QR auch außerhalb des PDF erscheinen soll; pdfmake hat einen eigenen `qr`-Knoten. |
| Textextraktion im Test | `pdfjs-dist` (nur devDependency) | 6.5.438, Apache-2.0 | `getTextContent()` je Seite, `getAttachments()` für die eingebettete Szene. Wird nicht ausgeliefert → kein Eintrag in `THIRD_PARTY_LICENSES.md`. |

**QR-Grenze:** Ein QR-Code fasst höchstens 2 953 Bytes (Version 40, Fehlerkorrektur L); gedruckt lesbar sind deutlich weniger. Teilen-Links dürfen bis 32 000 Zeichen lang sein. Der QR erscheint also nur, wenn der Link kurz genug ist (Vorschlag: ≤ 1 200 Zeichen), sonst nur der Hinweis „Szene liegt dem Bericht bei“. Der Link steht immer als anklickbarer Text im Bericht, solange er die 32 000 Zeichen einhält.

## 3. Inhaltliche Vorbilder und daraus abgeleitete Gliederung

### 3.1 Was Berichte über Simulationen dokumentieren

- **ISO 10211:2017, Abschnitt 14 „Report“** gliedert in *14.1 Input data* und *14.2 Output data* (Wärmeübertragung über Kopplungskoeffizienten, Oberflächentemperaturen, zusätzliche Ausgaben) und verlangt in *14.2.5* eine **Fehlerabschätzung** („Estimate of error“). Die Abschnitte davor legen fest, was zum Modell gehört: Schnittebenen und Unterteilung (7), Wärmeleitfähigkeiten, Oberflächenwiderstände, Randtemperaturen (8), Rechenverfahren (9). Geprüft ist nur das Inhaltsverzeichnis ([iTeh-Vorschau](https://standards.iteh.ai/catalog/standards/iso/2278d58a-3111-481d-8a8d-dcfd582ac69c/iso-10211-2017), [ISO-Katalog](https://www.iso.org/standard/65710.html)); **der Normtext ist kostenpflichtig und nicht eingesehen** (wie in Task_11). Aus Sekundärquellen (THERM-Validierung gegen ISO 10211:2007, **ungeprüft am Original**): Verdoppeln der Unterteilung soll den Wärmestrom um höchstens 1 % ändern; die Summe der Wärmeströme über alle Ränder, bezogen auf den Gesamtwärmestrom, soll unter 10⁻⁴ liegen. Das zweite Maß hat dieselbe Form wie der relative Bilanzfehler in `src/sim/balance.ts` (|Rest|/Umsatz, Schwelle „gut“ 10⁻⁴). **Im Bericht keine Normkonformität behaupten** (Nicht-Ziel v1), nur die Größen ausweisen.
- **Journal of Fluids Engineering, Editorial Policy on the Control of Numerical Accuracy** (1986/1993) und **Celik et al. 2008** (GCI-Verfahren): Ein Ergebnis auf einem einzigen Gitter genügt nicht, um Genauigkeit zu belegen; erst iterative Konvergenz zeigen, dann den Diskretisierungsfehler schätzen; Verfahren und Ordnung nennen; Modellfehler sind davon getrennt ([ASME-Dokument](https://www.asme.org/wwwasmeorg/media/ResourceFiles/Shop/Journals/JFENumAccuracy.pdf), Celik et al., J. Fluids Eng. 130(7), 078001 – Wortlaut nur über Zusammenfassungen gelesen). Verwandt: ASME V&V 20 (Verifikation/Validierung in CFD und Wärmeübertragung; nicht eingesehen).
- **NAFEMS** (R0064, R0129; kostenpflichtig, nicht eingesehen) und ein Übersichtsartikel zu FEA-Berichtsparametern: Fragestellung, Art der Analyse (stationär/instationär, Zeitskala), Annahmen und Grenzen, Eingabedaten mit Unsicherheit, Nachweis grundlegender Prüfungen, Analyse-Dateien beilegen ([Digital Engineering, „FEA for Managers and Reviewers“](https://www.digitalengineering247.com/article/fea-for-managers-and-reviewers)).
- **Berichtsgeneratoren kommerzieller Werkzeuge:** COMSOL kennt Detailstufen – der Kurzbericht zeigt Modellübersicht und alle Ergebnisse ohne Physik-/Löserdetails, die ausführlichen Stufen ergänzen Parameter, Netzstatistik, Löser ([COMSOL-Referenz „Reports“](https://doc.comsol.com/6.3/doc/com.comsol.help.comsol/comsol_ref_results.37.227.html)); Autodesk Fusion erzeugt Berichte mit Studieneinstellungen, Materialien, Lasten, Netz, Ergebnissen ([Fusion „Simulation report“](https://help.autodesk.com/cloudhelp/ENU/Fusion-Simulate/files/SIM-REPORTS-CONCEPT.htm)). QuickField veröffentlicht für ISO 10211 Fall 2 einen Simulationsbericht (Geometrie, Materialtabelle, Ränder, Ergebnisse; schon Quelle in Task_11).

Gemeinsamer Kern: **(a) Eingaben vollständig und mit Herkunft, (b) Diskretisierung und Löser, (c) Ergebnisse mit Einheiten, (d) Fehler-/Konvergenzangabe, (e) Annahmen und Grenzen, (f) Daten zum Nachrechnen.** Heat2D hat für (d) bereits Bilanzfehler, Zeitschrittkriterium, Auflösungskriterium und Löserstatus – das ist der Kern des Berichts.

### 3.2 Gliederung (Abschnitts-IDs für Modell, Dialog und API)

| Nr. | ID | Inhalt | Quelle der Werte |
|---|---|---|---|
| 1 | `head` | Titel, Autor, Datum, App-Version, Rechenwerk (GPU-Adapter bzw. CPU f64), Modus, simulierte Zeit, Zustand (instationär bei t / „stationär gelöst“ mit Iterationen und Restfehler), **Prüfsumme der Szenendatei (SHA-256, erste 12 Hex-Zeichen)**, Teilen-Link (+ QR, falls kurz) | `ApiStats`, `host.mode()`, letztes `SteadyResult`, `serializeScene` + `crypto.subtle.digest` |
| 2 | `scene` | Gebiet B × H, Tiefe, **Gitter n_x × n_y, Δx, Δy**, Anfangs-/Bezugstemperatur, Hintergrundmaterial, Ränder je Seite (Typ, T, h, q, Strömungsrand), Physik (Strömung, Strahlung, Sonne, Thermostate), Zeit-Betriebsart, Zeitschritt τ, Verfahren (explizit/RKL2 mit s/implizit), Löser-Toleranz des Modus | `SceneDocument`, `StepPlan`, `MODES[mode]` |
| 3 | `bodies` | Tabelle: Name, Form, Lage/Größe, Drehung, Material, Rolle (Leistung, feste Temperatur, Ventilator, Thermostat), kleinste Ausdehnung in Zellen | `doc.shapes`, `geometry.ts`, `minCellsAcrossBodies` |
| 4 | `materials` | Je verwendetem Material λ, ρ, c_p, ggf. μ, β, ε, α_s/τ_s mit Einheit; Spalte Quelle [n]; darunter Quellenliste (Titel, Herausgeber, URL, Abrufdatum, Fundstelle, Gültigkeit) bzw. „eigenes Material – keine Quelle“ | `matchLibrary`, `LIBRARY.sources` |
| 5 | `figures` | Feldbild mit Legende (Temperatur; Geschwindigkeit/Wirbelstärke nur, wenn exportierbar), Bildunterschrift mit t, Farbskala, Bereich; Hinweis „ohne Isothermen/Pfeile“ solange Offscreen-Overlays fehlen | `Runtime.readField`, `fieldPngWithLegend` |
| 6 | `sensors` | Tabelle: ID, Name, Typ, Lage, aktueller Wert, zeitgewichteter Mittelwert, Minimum, Maximum, Zeitraum; Graph (SVG) | `stats.sensors`, `SensorLog`, `buildGraph` |
| 7 | `accuracy` | Energiebilanz (zugeführt, abgeführt, gespeichert, Rest, relativer Fehler, Messgrenze), Ampel gesamt und je Kriterium **mit Schwelle des Modus**, Kennzahlen (Pr, Ra, Re, Gr, Nu je Messlinie, Grenzschicht in Zellen, Regime), Warnungen | `summarizeBalance`, `accuracyOf`, `flowNumbers`, `MODES[mode].thresholds` |
| 8 | `assumptions` | Feste Texte: 2D-Schnitt je Meter Tiefe, konstante Stoffwerte, Boussinesq, laminar ohne Turbulenzmodell, graue diffuse Strahlung, f32 auf der GPU, **Ergebnis auf einem Gitter – keine Gitterkonvergenzstudie**, Empfehlung „mit doppelter Auflösung wiederholen“; je nach Szene eingeblendet. Verweis auf die Validierungsgalerie mit den veröffentlichten Abweichungen | Textkatalog des Berichts, `docs/user-guide.md` „Wie belastbar sind die Zahlen?“ |
| 9 | `notes` | Freitext/Fazit des Nutzers | Dialog |
| 10 | `appendix` | Szenendatei (PDF: Anhang; HTML: eingebettet; ZIP: Datei), Sensordaten CSV, Hinweis zum Wiederöffnen | `serializeScene`, `sensorCsv` |

Vorlagen: **Kurzbericht** = `head`, `figures`, `sensors` (nur Tabelle), `accuracy` (Ampel + Bilanzzeile), `notes`; **Vollständig** = alle. Die Warnungen aus `accuracy` und der Satz „2D-Schnitt, Werte je Meter Tiefe“ erscheinen **auch im Kurzbericht** und sind nicht abwählbar, wenn die Ampel nicht „gut“ ist – ein Bericht ohne seine Einschränkungen wäre irreführend (offene Frage 4 im Task).

## 4. Architektur

### 4.1 Module

```
src/core/format/            (neu, verschoben) DOM-freie Formatierer: number.ts (formatNumber, formatQuantity,
                            formatSimTime, formatScientific), measure.ts (formatSensorValue, formatPower,
                            formatPercent, powerDigits). src/ui/i18n/format.ts und src/ui/measure/format.ts
                            reichen nur weiter.
src/sim/sensors/stats.ts    (neu) sensorStatistics(log, id, [t0, t1]) → { mean, min, max, tMin, tMax, samples }
src/report/                 (neu, kein DOM, keine GPU; darf core, sim, validation importieren, nicht ui)
  model.ts                  Typen ReportModel, ReportSection, Block, Cell; SECTION_IDS, TEMPLATES
  options.ts                ReportOptions (Sprache, Format, Papier, Abschnitte, Titel, Autor, Notizen),
                            parseReportSettings/serializeReportSettings (Browser-Einstellung heat2d.report)
  build.ts                  buildReport(input, options) → ReportModel (rein, synchron)
  sections/*.ts             je Abschnitt eine reine Funktion (head, scene, bodies, materials, figures,
                            sensors, accuracy, assumptions, appendix)
  texts/de.ts, en.ts        Textkatalog des Berichts (Schlüsseltest wie src/ui/i18n)
  graph-svg.ts              sensorGraphSvg(GraphModel, labels, palette) → SVG-Text (ohne DOM)
  theme.ts                  Druckwerte (Farben, Größen in pt) – aus den abgenommenen Tokens, per Test geprüft
  format/html.ts            reportHtml(model) → string (eigenständig, Druck-CSS)
  format/markdown.ts        reportMarkdownFiles(model) → { path, bytes }[]; reportZip(files) (fflate)
  format/pdf.ts             reportPdfDefinition(model) → pdfmake-Dokumentdefinition (rein);
                            renderPdf(definition) → Uint8Array (dynamischer Import von pdfmake)
  format/docx.ts            (optional) reportDocx(model) → Uint8Array
  file-name.ts              reportFileName(model, format)
src/ui/report-figures.ts    Browser: Feldbilder im Drucklayout (fieldPngWithLegend mit hellem LegendStyle)
src/ui/report-save.ts       Speichern: File System Access API, sonst downloadBlob (Muster scene-file.ts)
src/ui/components/ReportDialog.svelte   Dialog mit Vorschau
src/api/catalog.ts          Kommando report.create; src/api/host.ts: ApiHost.reportInput?()
src/mcp/tools.ts            Dateiergebnis → MCP-Inhalt
```

Ob `src/ui/measure/graph.ts` (`buildGraph`) ebenfalls nach `src/core`/`src/sim` wandern muss, hängt davon ab, ob `src/report/` es importiert – ja, also mit verschieben (Hülle bleibt).

### 4.2 Datenfluss

```
ApiHost (App.svelte | HeadlessHost)
  └─ reportInput(): { doc, stats, log, mode, units, depth, timeMode, steady, app: {version, backend, adapter},
                      shareUrl | null, figures: ReportFigure[], now }
        figures: im Browser aus readField() + fieldPngWithLegend (hell); kopflos leer
buildReport(input, options)  → ReportModel            (rein, in Node testbar)
  ├─ reportHtml(model)                → HTML-Text      (Vorschau im Dialog = dieselbe Ausgabe im iframe)
  ├─ reportMarkdownFiles + reportZip  → ZIP
  ├─ reportPdfDefinition → renderPdf  → PDF
  └─ reportDocx                       → DOCX (optional)
Speichern (Dialog) | Rückgabe (report.create)
```

Regeln:

- **Eine Momentaufnahme:** Die Eingabe wird einmal eingefroren (`$state.snapshot` der Statistik, Kopie des Verlaufs bis `stats.simTime`), die Simulation dafür kurz angehalten oder die Aufnahme im selben Bild gezogen. Sonst passen Bild, Sensorwerte und Bilanz nicht zueinander (Readback läuft 1–3 Bilder nach).
- **Zellen tragen Text und Rohwert:** `Cell = { text: string; si?: number; unit?: string }`. Der Text kommt aus den App-Formatierern (identische Zahlen), der SI-Wert steht für Tests und für `format: "json"` daneben.
- **Kein Zeitstempel im Modell außer `input.now`** → gleiche Eingabe ergibt gleiches Modell und (mit `info.creationDate = now`) nach Möglichkeit bytegleiches PDF (ungeprüft, Abschnitt 7.4).
- **Vorschau = HTML-Formatierer** in einem `iframe` mit `srcdoc` und `sandbox` (kein Skript). Keine zweite Darstellung in Svelte, die abweichen könnte; das PDF folgt demselben Modell und denselben Druckwerten (`theme.ts`).

### 4.3 Graph als SVG

`buildGraph` liefert bereits Bildschirmpunkte und Achsen. `sensorGraphSvg` setzt daraus mit fester Größe (z. B. 480 × 200 pt) einen SVG-Text zusammen: Achsen, Ticks, Einheiten, Polylinien, Legende. Nur einfache Elemente (`line`, `polyline`, `rect`, `text`, `path`, feste `stroke-dasharray`), keine CSS-Klassen, keine `var(--…)`, keine externen Schriften – `svg-to-pdfkit` kennt weder Stylesheets noch CSS-Variablen (ungeprüft im Detail; deshalb Attribute statt Stil). Serienfarben für den Druck auf Weiß aus `theme.ts`; zusätzlich Strichmuster je Serie, damit der Graph in Graustufen lesbar bleibt (Design-Schritt). Dieselbe SVG geht in HTML (inline), Markdown-ZIP (`bilder/sensoren.svg`) und PDF (`svg`-Knoten).

### 4.4 Bilder

- `fieldPngWithLegend(f, vis, legend, style, fieldSize)` mit hellem `LegendStyle` aus `theme.ts` (nicht aus der aktuellen Ansicht – der Bericht ist immer hell). Auflösung: 1024 px längere Seite reichen bei 16 cm Bildbreite für ≈ 160 dpi; Option 2048 px nur, wenn das Gitter mindestens so fein ist.
- PNG-Bytes gehen als Data-URL in HTML und PDF, als Datei in die ZIP. Ein 1024-px-Feld ist als PNG je nach Inhalt ≈ 0,2–1 MB; Kurzbericht mit einem Bild bleibt unter ≈ 1,5 MB.
- Geschwindigkeit/Wirbelstärke und Overlays: `readField` liefert nur die Temperatur; PNG ohne Isothermen/Pfeile/Tracer (Task_20). Für den Bericht bleibt es dabei, die Bildunterschrift sagt es. Offscreen-Overlays wären ein eigener Schritt (offene Frage 5).
- Mehrere Zeitpunkte nur mit Task_26 (Verlaufspuffer); das Modell sieht `figures: ReportFigure[]` mit Zeit je Bild vor.

### 4.5 Kommando `report.create` und MCP

- Parameter: `format` (`pdf` | `html` | `markdown` | `json`), `language` (`de` | `en`, Standard `host.locale()`), `template` (`short` | `full`) oder `sections` (Liste der IDs), `title`, `author`, `notes`, `paper` (`A4` | `Letter`), `download` (boolean, Standard false).
- Rückgabe: `json` → das Berichtsmodell (ohne Bilddaten, mit Bildmaßen); sonst `{ fileName, mimeType, data (Base64), bytes, pages? }`.
- `showSaveFilePicker` verlangt eine Nutzeraktion – ein API-/MCP-Aufruf hat keine. Deshalb liefert das Kommando Daten; `download: true` stößt zusätzlich `downloadBlob` in der App an (Download-Ordner, auch in WebView2).
- **MCP:** `toolResult` schreibt heute alles außer Bildern als JSON-Text in den Kontext. Ein PDF als Base64-Text (≈ 1 MB) wäre für ein Modell nutzlos und teuer. Vorschlag: Dateiergebnisse (`mimeType` + `data` + `fileName`) als MCP-`resource`-Inhalt (`{ type: "resource", resource: { uri: "heat2d://report/<name>", mimeType, blob } }`) plus kurzer Text mit Name, Größe, Seitenzahl. Für KI-Clients ist `format: "markdown"` (Text direkt, Bilder als `image`-Inhalte) bzw. `json` der sinnvolle Weg; das steht in der Kommandobeschreibung. Ob Clients `resource`-Blobs speichern können, ist je Client verschieden (**ungeprüft**) → offene Frage 6.
- Der Katalogtest führt das Beispiel jedes Kommandos auf dem Fake-/Headless-Host aus → Beispiel `{ format: "json", template: "short" }` (kein pdfmake, keine Bilder nötig). `HeadlessHost.reportInput()` liefert `figures: []`; der Abschnitt `figures` enthält dann den Hinweis „in dieser Umgebung nicht verfügbar“.

### 4.6 Szene einbetten

| Format | Ablage | Rundreise im Test |
|---|---|---|
| PDF | `files: { "szene.heat2d.json": …, "sensoren.csv": … }` (eingebettete Dateien, Anhang-Leiste des Viewers) | `pdfjs-dist` `getAttachments()` → `parseScene` → gleich `doc` |
| HTML | `<script type="application/json" id="heat2d-scene">…</script>` (`<` als `\u003c` maskiert) und Download-Link `data:application/json;base64,…` | Regex/DOMParser → `parseScene` |
| Markdown-ZIP | `bericht.md`, `szene.heat2d.json`, `sensoren.csv`, `bilder/feld-1.png`, `bilder/sensoren.svg` | `unzipSync` → jede in `bericht.md` referenzierte Datei existiert; `parseScene` |

Eine HTML-Datei, die Heat2D wieder öffnen kann (Datei ziehen → Szene), wäre ein kleiner Zusatz in `openSceneFile`; nicht Teil dieses Tasks, als Idee notiert.

### 4.7 Sicherheit und Robustheit

- Titel, Autor, Notizen, Szenen-, Form-, Sensor- und Materialnamen sind Nutzereingaben (auch aus fremden Teilen-Links): im HTML-Formatierer **alles** maskieren (`& < > " '`), in Markdown Tabellenzeichen (`|`, Zeilenumbrüche, Backticks) maskieren, im PDF als reiner Text. Notizen sind reiner Text, kein Markdown/HTML. Test mit `<script>` und `|` im Namen.
- Keine externen Ressourcen in HTML (keine Schriften, Bilder, Skripte von außen); erlaubt sind nur sichtbare Links (Teilen-Link, Quellen-URLs der Materialien).
- Dateiname über das Muster von `sceneFileName` (Umlaute, Sonderzeichen), Endungen `.pdf`, `.html`, `.zip`, `.docx`.
- pdfmake blockiert den Hauptthread beim Setzen; bei vollständigem Bericht mit mehreren Bildern einige 100 ms (ungeprüft). Erst messen; ein Worker nur, wenn > 1 s (pdfmake im Worker ist laut Doku nicht ausdrücklich unterstützt, **ungeprüft**).

## 5. Wiederverwendung: gleiche Zahlen wie in der App

1. **Formatierer verschieben, nicht kopieren** (`src/core/format/`); App und Bericht importieren dieselbe Funktion. Ein Test hält fest, dass `src/ui/i18n/format.ts` und `src/ui/measure/format.ts` dieselben Funktionsobjekte weiterreichen (`toBe`).
2. **Abgeleitete Größen nur über die vorhandenen Funktionen:** `summarizeBalance`, `accuracyOf`, `flowNumbers`, `minCellsAcrossBodies`, `matchLibrary`, `materialEmissivity`, `materialSolar`, `sceneDepth`, `legendModel`, `buildGraph`. Kein zweiter Rechenweg im Berichtsmodul.
3. **Neu sind nur Mittel-/Extremwerte der Sensoren.** Definition: zeitgewichtetes Mittel über das Trapez `∫ v dt / (t₁ − t₀)` auf den vorhandenen Stützstellen (der Verlauf ist nicht äquidistant und wird beim Überlauf halbiert – ein arithmetisches Mittel der Stichproben wäre davon abhängig); Minimum/Maximum der Stichproben mit Zeitpunkt; `NaN`-Lücken unterbrechen das Integral. Orakel: lineare Rampe mit unregelmäßigen Zeitpunkten → Mittel exakt `(a + b)/2`; stückweise konstanter Verlauf → gewichtetes Mittel von Hand; nach `SensorLog`-Halbierung bleibt das Mittel einer Rampe exakt.
4. **Bezeichnungen, die in der App vorkommen** (Ampelstufen „gut/prüfen/unzuverlässig“, Regime, Randtypen, Rollen): Der Textkatalog des Berichts liegt wegen der Schichten in `src/report/texts/`; ein Test vergleicht diese Einträge mit den Schlüsseln aus `src/ui/i18n/de.ts`/`en.ts` (Tests dürfen beide importieren). Alternative: die betroffenen Schlüssel in einen gemeinsamen Katalog unter `src/core/` ziehen – größerer Umbau, nur wenn es viele werden.

## 6. Layout-Eckwerte (Vorschlag für den Design-Schritt, nicht abgenommen)

- A4 hoch (210 × 297 mm), Option Letter; Ränder 20 mm, Fußzeile „Heat2D x.y.z · Titel · Seite n von m“, Kopf nur auf Seite 1 (Logo, Titel, Metadaten als Schlüssel-Wert-Block).
- Immer hell; Farben aus den hellen Tokens; Ampel als **Form + Text** (Leitregel Task_01), nie nur Farbe.
- Schriftgrößen in pt (Fließtext 9–10, Tabellen 8–9, Überschriften 13/11), Tabellenziffern (`tabular-nums` im HTML; im PDF hat Roboto standardmäßig Tabellenziffern – **ungeprüft**).
- Tabellen mit wiederholtem Kopf, Zeilen nicht umbrechen; Bild und Unterschrift zusammenhalten; Abschnitt 4 (Materialquellen) darf lang werden.
- Firmenlogo: als optionales PNG im Kopf technisch einfach (Dialog-Upload, Browser-Einstellung); offene Frage 2.

## 7. Testorakel

### 7.1 Durchstich zuerst (Entscheidungstor)

Erster roter Test des Tasks, **bevor** Modell oder Dialog entstehen (Browser-Projekt): PDF aus einer Minimaldefinition mit dem Text `λ = 0,04 W/(m·K), ρ = 1 200 kg/m³ (U+202F), ΔT = −5 K, 8,2 · 10⁻⁶, 2 m², 3 m³, Größe, Wärmeübergang, ε ≈ 0,9 ≤ 1, 20 °C`, einer Tabelle über zwei Seiten, einer kleinen SVG und einer eingebetteten Datei. Prüfungen: Bytes beginnen mit `%PDF-`, enden mit `%%EOF`; `pdfjs-dist` liefert ≥ 2 Seiten; extrahierter Text enthält jede Zeichenfolge; keine `.notdef`-Glyphe (Schrift-`cmap` deckt alle Codepunkte, siehe 7.2); `getAttachments()` liefert die Datei bytegleich; Tabellenkopf steht auf beiden Seiten. Schlägt etwas davon mit pdfmake + Roboto fehl: erst Schrift wechseln (Noto Sans), dann Bibliothek (jsPDF + autotable + svg2pdf, Anhang entfällt). Ergebnis in den Task-Notizen festhalten.

### 7.2 Glyphenabdeckung (Unit)

Alle Zeichen, die der Bericht ausgeben kann, einsammeln: sämtliche Werte beider Textkataloge, Einheitenzeichen aus `UNITS`, die Zeichen der Formatierer (U+00A0, U+202F, U+2212, ·, ×, –, <, hochgestellte Ziffern und ⁻), Bibliotheksnamen DE/EN. Für jeden Codepunkt muss die eingebettete Schrift eine Glyphe haben (Schrift mit `fontkit` aus pdfkits Abhängigkeiten oder mit pdfjs laden; `hasGlyphForCodePoint`). Freie Nutzertexte können weitere Zeichen enthalten (z. B. CJK) – dafür Ersatzzeichen und ein Hinweis im Dialog, kein Absturz (Test mit „测试“ im Titel: PDF entsteht, HTML/Markdown enthalten den Text unverändert).

### 7.3 Werte identisch zur App und richtig

- **Unabhängiges Orakel:** ISO 10211 Fall 1 auf dem `HeadlessHost` (CPU, f64), „Stationär lösen“, dann `buildReport`: die Rohwerte (`Cell.si`) der Thermometer liegen innerhalb ±0,1 K an den Sollwerten aus `src/validation/references.ts` (`CASE1_REF`); Fall 2: Wärmestrom 9,5 W/m ± 0,1. Das prüft den ganzen Weg Szene → Laufzeit → Modell gegen die Norm, nicht gegen die eigene Anzeige.
- **Identität der Darstellung:** `Cell.text` jeder Sensorzelle ist gleich `formatSensorValue(kind, si, units, locale)`; Bilanzzeilen gleich `formatPower`/`formatPercent`; Umschalten der Anzeigeeinheiten (K, W bei Tiefe 0,5 m → doppelte W/m) ändert Text und Einheit, nicht `si`.
- **E2E:** Simulation angehalten; Text der Sensorliste und der Bilanzzeilen im DOM (`.ed-sensorlist`, Bilanz) gleich den Zellen im erzeugten HTML-Bericht.
- **Materialien:** Für eine Galerie-Szene (nur Bibliotheksmaterialien) trägt jeder Wert eine Quelle, deren URL in `LIBRARY.sources` steht; nach Ändern von k eines Materials (Kommando `material.set`) erscheint „eigenes Material“ ohne Quelle.
- **Bild:** PNG im Bericht pixelgleich zu `fieldPngWithLegend` mit demselben Stil und Feld (Feldbereich); Stichprobe: Farbe einer Zelle = `colorAt(colormap, T, min, max)` (Orakel aus `src/render/scale.ts`, schon gegen den Shader geprüft).

### 7.4 Formate

- **HTML:** eigenständig – kein `src`/`href`/`url(` auf `http(s)://` außer in `<a>`; kein `<script>` außer dem JSON-Block; `<img>` nur `data:`; Zeichensatz UTF-8; Maskierung (Name `<script>alert(1)</script>` erscheint als Text); Rundreise der Szene.
- **Markdown-ZIP:** jede `![…](pfad)`- und `[…](pfad)`-Referenz existiert im Archiv; Tabellen haben je Zeile gleich viele Spalten (auch mit `|` im Namen); Rundreise der Szene; CSV identisch zu `sensorCsv`.
- **PDF:** Kopf `%PDF-`, Seitenzahl > 0 und = Angabe im Ergebnis, Textextraktion enthält Titel, alle Abschnittstitel, jeden Sensornamen mit Wert, die Ampelstufe; Vergleich nach Normalisierung von Leerraum (U+00A0/U+202F können als Leerzeichen zurückkommen). Metadaten (Titel, Autor, `creationDate = now`). Anhang-Rundreise. **Reproduzierbarkeit:** zweimal mit gleicher Eingabe erzeugen → gleiche Bytes; falls pdfkit trotz festem Datum abweichende IDs schreibt (ungeprüft), auf „gleicher extrahierter Text, gleiche Seitenzahl, gleiche Anhänge“ zurückfallen und das im Task vermerken.
- **DOCX (falls gebaut):** `unzipSync` → `word/document.xml` enthält die Texte, `word/media/` die Bilder.
- **Abschnittswahl:** abgewählte Abschnitte fehlen in Modell und allen Formaten; die Pflichtwarnungen bleiben.
- **i18n:** `texts/en.ts` hat genau die Schlüssel von `de.ts`; ein Modell in EN enthält keinen deutschen Katalogtext (Stichprobe über alle DE-Werte, die sich von EN unterscheiden).

### 7.5 Offline und Desktop

- E2E-Projekt `pwa`: nach einem Besuch offline PDF und HTML erzeugen (deckt fehlende Cache-Einträge für pdfmake-Chunk und Schrift auf).
- Desktop: kein automatischer Test für den Speicherdialog (File System Access API in WebView2 wie bei Szenen); Rauchtest optional um „PDF erzeugen, Bytes > 0“ erweitern. Manuelle Prüfung im Task vermerken.

## 8. Risiken

| Risiko | Wirkung | Gegenmaßnahme |
|---|---|---|
| Roboto deckt nicht alle Zeichen | Kästchen im PDF | Durchstich + Glyphentest zuerst; Ausweichschrift Noto Sans (OFL) |
| pdfmake-UMD-Bündel mit Vite/ESM, TypeScript-Typen hinken hinterher (`@types/pdfmake` 0.3.5 zu 0.3.15) | Build-/Typfehler | Durchstich; Typen lokal ergänzen; Version festnageln |
| App-Größe verdoppelt sich (≈ +1,2–1,7 MB) | längere Erstinstallation der PWA | dynamischer Import; nur zwei Schriftschnitte; Zahl im Task festhalten |
| Schrift als `.ttf` nicht im Offline-Cache | PDF offline defekt | `globPatterns` erweitern oder `vfs_fonts`; Offline-E2E |
| Momentaufnahme inkonsistent (Readback-Verzug) | Bild und Zahlen passen nicht | Eingabe einfrieren, vorher anhalten bzw. ein Bild abwarten |
| „Gleiche Zahlen“ driftet später | Bericht ≠ App | Formatierer nur einmal vorhanden (Test `toBe`), E2E-Vergleich DOM ↔ Bericht |
| Nutzertexte mit HTML/Markdown | defekte oder gefährliche Datei | Maskierung + Tests |
| QR-Code zu groß | unlesbar | nur bis ≈ 1 200 Zeichen, sonst weglassen |
| Normanmutung | Bericht wird als Nachweis missverstanden | Abschnitt „Annahmen und Grenzen“ fest, Satz „kein normkonformer Nachweis“, keine Ψ-/f_Rsi-Werte |
| MCP-Clients können Dateiinhalte nicht ablegen | PDF per KI nicht nutzbar | Markdown/JSON als Hauptweg für KI, `download: true` in der App |
| PDF/A, Barrierefreiheit (getaggtes PDF) | pdfmake markiert nur, baut keinen vollständigen Strukturbaum (ungeprüft) | nicht Teil von v1; HTML ist das zugängliche Format |
| Große Verläufe (bis Obergrenze des `SensorLog`) | CSV-Anhang mehrere MB | Anhang abwählbar; Größe im Dialog anzeigen |

## 9. Beim Start von Task_29 prüfen (Aktualität)

- `npm view pdfmake version license` (hier 0.3.15, MIT), `docx` (9.16.2), `fflate` (0.8.3), `pdfjs-dist` (6.5.438), `@types/pdfmake` (0.3.5); Changelog von pdfmake seit 0.3.15 auf Brüche lesen.
- Lizenztext der mitgelieferten Roboto-Dateien; nach `npm install` `npm run licenses` (das Skript erfasst Laufzeitabhängigkeiten; eine als Asset kopierte Schrift muss ggf. von Hand in die Liste – Skript prüfen).
- Stand von Task_24 (Hinweis Leitungs-Zeitraffer), Task_25 (Materialfarben), Task_26 (Verlaufspuffer → mehrere Zeitpunkte), Task_28 (Folge-Tasks, Textbeschriftungen): Was davon archiviert ist, gehört in Modell und Gliederung.
- Ob `Runtime.readField` inzwischen weitere Felder oder Overlays liefert.

## 10. Quellen (abgerufen 2026-12-03)

- npm-Registry (`npm view`): pdfmake, pdfkit, fontkit, jspdf, jspdf-autotable, svg2pdf.js, pdf-lib, @pdf-lib/fontkit, @cantoo/pdf-lib, @myriaddreamin/typst.ts, typst-ts-web-compiler, @react-pdf/renderer, mupdf, html2pdf.js, html2canvas, docx, fflate, jszip, client-zip, pdfjs-dist, unpdf, uqr, qrcode-generator, @fontsource/noto-sans, @fontsource/dejavu-sans, @types/pdfmake.
- pdfmake: <https://pdfmake.github.io/docs/0.3/>, <https://cdn.jsdelivr.net/npm/pdfmake@0.3.15/CHANGELOG.md>, <https://data.jsdelivr.com/v1/packages/npm/pdfmake@0.3.15?structure=flat>
- Größen: <https://data.jsdelivr.com/v1/packages/npm/jspdf@4.2.1?structure=flat>, <https://data.jsdelivr.com/v1/packages/npm/pdf-lib@1.17.1?structure=flat>, <https://data.jsdelivr.com/v1/packages/npm/docx@9.16.2?structure=flat>, <https://data.jsdelivr.com/v1/packages/npm/@myriaddreamin/typst-ts-web-compiler@0.7.0?structure=flat>
- pdf-lib Pflegezustand: <https://snyk.io/advisor/npm-package/pdf-lib>
- Drucken: <https://learn.microsoft.com/en-us/microsoft-edge/webview2/how-to/print>, <https://learn.microsoft.com/en-us/dotnet/api/microsoft.web.webview2.core.corewebview2.printtopdfasync>, <https://docs.rs/crate/tauri/2.10.3/source/src/webview/scripts/print.js>
- ISO 10211:2017 (nur Inhaltsverzeichnis): <https://www.iso.org/standard/65710.html>, <https://standards.iteh.ai/catalog/standards/iso/2278d58a-3111-481d-8a8d-dcfd582ac69c/iso-10211-2017>; Sekundär zu den Kriterien: THERM-6.3-Validierung gegen ISO 10211:2007 (<https://www.scribd.com/document/322733948/Therm6-3-10211-Validation-pdf>, nur Zusammenfassung gelesen)
- Numerische Genauigkeit berichten: <https://www.asme.org/wwwasmeorg/media/ResourceFiles/Shop/Journals/JFENumAccuracy.pdf>; Celik et al. (2008), „Procedure for Estimation and Reporting of Uncertainty Due to Discretization in CFD Applications“, J. Fluids Eng. 130(7), 078001
- Berichte prüfen/aufbauen: <https://www.digitalengineering247.com/article/fea-for-managers-and-reviewers>, NAFEMS R0064 <https://www.nafems.org/publications/resource_center/r0064/>, R0129 <https://www.nafems.org/publications/resource_center/R0129>
- Berichtsgeneratoren: <https://doc.comsol.com/6.3/doc/com.comsol.help.comsol/comsol_ref_results.37.227.html>, <https://help.autodesk.com/cloudhelp/ENU/Fusion-Simulate/files/SIM-REPORTS-CONCEPT.htm>, QuickField-Bericht ISO 10211 Fall 2 <https://quickfield.com/examples/iso_10211_2007_case2.pdf>
- Schriftabdeckung U+202F: <https://www.fileformat.info/info/unicode/char/202f/fontsupport.htm>
