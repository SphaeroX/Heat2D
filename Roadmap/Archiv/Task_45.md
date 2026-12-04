# Task_45: Konturerkennung aus Bildern (Bild nachzeichnen zu rechnenden Körpern) (Research)

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_45.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Nutzer laden ein Pixelbild (PNG/JPEG, z. B. Foto oder Zeichnung der Seitenansicht eines Autos), und Heat2D erkennt die Umrisse: Schwellwert/Segmentierung → Konturverfolgung mit Löchern → Vereinfachung → Kurvenanpassung zu kubischen Bézierpfaden. Die Umrisse werden als **echte, rechnende Körper** (Pfadformen aus Task_23 mit Material) in die Szene übernommen. Regler für Schwellwert (mit Automatik), Detailgrad/Vereinfachung, Mindestfläche und Invertieren; die Vorschau liegt live über dem Bild im Feld. Die Übernahme selbst (Einpassen, Maßstab, Material, Undo) läuft über die gemeinsame Pipeline aus Task_44.

## Kontext & Abhängigkeiten

- **Voraussetzung:** Task_44 (SVG-Import als Formen) archiviert. Task_44 liefert die gemeinsame **Übernahme-Pipeline für Pfade**: Konturen in Bildkoordinaten → Einpassen/Maßstab/Einheiten → Materialwahl → Vorschau → Vereinfachung → Anlegen als Pfadformen in **einer** Undo-Stufe. Task_45 beschreibt nur den Teil **Bild → Konturen/Pfade** ausführlich und nutzt für die Übernahme die Schnittstelle aus Task_44 (geplant laut `Roadmap/Tasks/Task_44.md`, Umsetzungsschritt 2 und 6: Eingangstyp `ImportOutline`, `planImport`/`importCommand`, Dialog `OutlineImportDialog.svelte`, Kommando `shape.importOutlines`); bevor Code entsteht, die „Erkenntnisse für Folge-Agenten“ in `Roadmap/Archiv/Task_44.md` lesen und diesen Task bei Abweichungen anpassen (Schnittstellenname, Grenzbehandlung, Aufteilung in Formen).
- **Pfadformen (Task_23):** `src/core/scene/path.ts` (Typ `PathGeometry`, `contourSignedArea`, `pathArea`, `validatePath`, Grenzen `MAX_CONTOURS = 64` und `MAX_PATH_NODES = 2048` je Form), `src/core/scene/fit.ts` (vorhanden: `simplifyRdp`, `fitCubics` nach Schneider mit `closed`, Ecken über `FREEHAND.cornerAngle`), `src/core/scene/boolean.ts` (clipper2-ts, Kurvenrückgewinnung, `offsetContours`), `docs/scene-format.md` (Pfadformat, Löcher, mehrere Teile), Aufarbeitung [`docs/research/Task_23-freiform-splines.md`](../../docs/research/Task_23-freiform-splines.md) Abschnitte 5 (Freihand: RDP + Schneider, Toleranzen, Testorakel 8.5) und 6.4 (Kurvenrückgewinnung, Flächensicherung), `Roadmap/Archiv/Task_23.md`.
- **Bilder im Feld (Task_34):** `src/core/scene/annotations.ts` (Bild-Feldobjekt `kind: "image"` mit Daten-URL PNG/JPEG/SVG ≤ 8 Mio. Zeichen, `x`/`y` = Mitte, `width`/`height` in m, `opacity`, `layer`), „Als Hintergrund einpassen“ (`backgroundChanges` in `src/ui/editor/annotations.ts`: streckt auf das ganze Gebiet, Seitenverhältnis kann verzerrt sein), `AnnotationInspector.svelte`, API `image.*`, `Roadmap/Archiv/Task_34.md`. Ein so platziertes Bild ist der naheliegende Startpunkt: Lage und Maßstab Pixel → Welt sind bekannt (affin, ggf. anisotrop; Bild-y zeigt nach unten, Welt-y nach oben – `docs/scene-format.md`).
- **Worker-Muster:** `src/sim/cpu/worker.ts`/`client.ts`, `src/sim/radiation/client.ts` (Rechnung im Worker, überholte Aufträge verwerfen – Learning aus Task_43).
- **Kommando-API/MCP:** `src/api/catalog.ts` (generiert `docs/api.md`), MCP-Werkzeuge 1:1 aus dem Katalog (`docs/mcp.md`); Array-Parameter immer mit beschriebenem `items` (Learning Task_34).
- **Teilen-Link:** Grenze 32 000 Zeichen (`MAX_SHARE_CHARS`, `src/core/scene/share.ts`); eigene Bilder fallen im Link weg (Task_34), erzeugte Formen bleiben – Knotenzahl daher bewusst klein halten.
- **Lizenzgrenze:** kein Energy2D-Quelltext, keine Energy2D-Beispieldateien. **Potrace ist GPL** und wird weder eingebunden noch portiert – nur veröffentlichte Verfahren (Aufsätze) nachbauen. Jede neue Abhängigkeit vorher auf Lizenz (MIT/BSD/ISC/Apache/Unlicense), Größe und Pflege prüfen, danach `npm run licenses`. Testbilder (auch das Auto) selbst erzeugen oder selbst zeichnen, keine Fremdfotos im Repo.
- **Design:** Neue Bedienelemente (Dialog/Panel „Umrisse erkennen“, Regler, Vorschau-Overlay, Zähler, Warnungen) zuerst im Artefakt `docs/design/haupt-editor.html` (wörtlicher CSS-Block, per Test geprüft) und in `docs/design.md` ergänzen; Gestaltungswerte nur aus Tokens, **Feld-Overlays achromatisch** (Vorschaukonturen z. B. weiß mit dunklem Halo, Löcher gestrichelt, ausgeschlossene Konturen gepunktet/abgeblendet). Bedienmuster mit Task_44 (SVG-Import) teilen, nicht doppelt entwerfen. Design-Entscheidungen sind an den Agenten delegiert (Nutzer, 2026-12-03); Abnahme mit der Durchsicht am Ende.

## Umfang

**Gehört dazu:**

- **Einstieg:** im Inspector eines Bild-Feldobjekts „Umrisse erkennen …“ (Lage/Maßstab aus dem Bild); zusätzlich Datei/Einfügen → „Bild nachzeichnen …“: lädt PNG/JPEG als Bild-Feldobjekt (hinten, Seitenverhältnis erhalten, eingepasst) und öffnet direkt die Erkennung. SVG-Dateien werden auf Task_44 verwiesen (echte Vektoren statt Nachzeichnen).
- **Vorverarbeitung (Kern, ohne DOM):** RGBA-Pixelpuffer → Kanal **Helligkeit** (Luma aus sRGB, Formel in der Research festlegen), **Alpha** (transparente PNG) oder **Farbabstand** zu einer per Pipette gewählten Farbe (z. B. Hintergrundfarbe); Alpha über Weiß bzw. wählbarem Hintergrund zusammensetzen; Verkleinern großer Bilder auf eine Arbeitsgröße (Flächenmittel); optionale Glättung (Gauß, σ in px) gegen Rauschen/JPEG-Artefakte.
- **Segmentierung:** fester Schwellwert (Regler 0–255 bzw. 0–1) und **Automatik nach Otsu**; Invertieren (dunkel ↔ hell als Vordergrund); optional Ausschnitt-Rechteck (nur innerhalb erkennen) – siehe Offene Fragen.
- **Konturverfolgung mit Teilpixelgenauigkeit:** Iso-Kontur auf dem (geglätteten) Graubild auf Höhe des Schwellwerts (Empfehlung Marching Squares mit linearer Interpolation und fester Sattelpunktregel; Alternative Rand-Verfolgung nach Suzuki–Abe/Moore auf dem Binärbild – Entscheidung in der Research). Bild mit einem Hintergrundrand auffüllen, damit alle Konturen geschlossen sind.
- **Loch-Hierarchie:** Außenkonturen, Löcher und Inseln in Löchern (Schachtelungstiefe über Umlaufsinn und Enthaltensein); Tiefe gerade = Körperrand, ungerade = Loch; Inseln in Löchern werden eigene Teile. Ergebnis je Außenkontur: ein Teil mit seinen Löchern (passt zu `contours` der Pfadform).
- **Filter:** Mindestfläche (in px² und, sobald Maßstab bekannt, in m² bzw. als Anteil der Gebietsfläche), getrennt für Teile und Löcher; Konturen am Bildrand optional verwerfen; Klick auf eine Kontur in der Vorschau schließt sie aus bzw. wieder ein.
- **Vereinfachung und Kurvenanpassung:** Ecken erkennen (Winkel über eine Bogenlänge gemessen, wie `FREEHAND.cornerSpan`), Vereinfachung (Douglas–Peucker vorhanden, Visvalingam–Whyatt als Kandidat – Research), danach `fitCubics` (Schneider) je Abschnitt zwischen Ecken; gerade Abschnitte als Strecken (Griffe null). **Detailgrad-Regler** steuert die Toleranz in Bildpixeln (z. B. 0,25 … 8 px, logarithmisch) und damit die Knotenzahl; Anzeige „Teile / Löcher / Knoten“ live.
- **Flächensicherung:** Fläche je Kontur nach Anpassung gegen das Polygon der Iso-Kontur prüfen (Schranke aus der Research); bei Überschreitung Toleranz für diese Kontur halbieren.
- **Grenzen der Pfadform einhalten:** ≤ 64 Konturen und ≤ 2048 Knoten je Form; bei Überschreitung automatisch Toleranz erhöhen oder in mehrere Formen aufteilen und das melden (Verhalten gemeinsam mit Task_44 festlegen); `validatePath` muss für jedes Ergebnis bestehen (keine Selbstüberschneidung, Löcher innerhalb).
- **Abbildung Pixel → Welt:** affin aus dem Bild-Feldobjekt (Mitte, Breite, Höhe, y-Spiegelung); ohne Feldobjekt übernimmt Task_44 das Einpassen/Skalieren.
- **Rechnen im Worker:** Dekodieren per `createImageBitmap` + `OffscreenCanvas` (Hauptthread-Rückfall, falls nicht verfügbar), Erkennung im Worker, Vorschau mit Entprellung und Verwerfen überholter Aufträge; Ergebnis deterministisch (gleiche Eingabe → gleiche Knoten).
- **Übernahme über Task_44:** Material (Standard aus Task_44, z. B. zuletzt gewähltes Material), eine Undo-Stufe für alle neuen Formen, Bild bleibt als Feldobjekt erhalten (abschaltbar „Bild danach ausblenden“).
- **API/MCP:** Kommando `image.trace` (Bild-ID, Kanal, Schwellwert oder `"otsu"`, `invert`, `blur`, `minArea`, `detail`, optional `region`, `dryRun` → nur Statistik und Konturen ohne Anlegen, sonst Übergabe an die Task_44-Pipeline mit `material`); Rückgabe Formen-IDs, Teile/Löcher/Knoten, verwendeter Schwellwert. Läuft in der App (Dekodieren im Browser); der Kern nimmt Pixelpuffer entgegen und ist kopflos testbar.
- **Doku:** `docs/user-guide.md` (Ablauf, Tipps für Fotos, Grenzen), `docs/api.md` (generiert), `docs/design.md`, `docs/architecture.md` (neues Kernmodul, Worker), `docs/scene-format.md` nur falls sich am Format etwas ändert (Ziel: nichts).

**Gehört nicht dazu:**

- KI-/Netz-Segmentierung (z. B. Segment Anything), Hintergrundentfernung per neuronalem Netz, Objekterkennung („Auto finden“).
- Kantendetektor-basierte Linienzeichnung (Canny o. Ä.) und Mittellinien-Vektorisierung von Strichzeichnungen (Umrisse von Linien ergeben ohnehin Außen- und Innenkontur; Dicke-Linien-Modus ggf. spätere Stufe).
- **Mehrfarben-Materialzuordnung** (Farbklassen per k-means/Median-Cut → je Klasse ein Material): mögliche spätere Stufe, nur in der Research als Ausblick skizzieren.
- Adaptive/lokale Schwellwerte (Sauvola, Bradley) – nur als Research-Frage, Umsetzung nur, wenn Otsu + Glättung bei typischen Fotos klar versagt.
- SVG nachzeichnen (SVG → Task_44), Bilder aus dem Netz laden, Kamerazugriff, perspektivische Entzerrung von Fotos.
- Änderungen an Löser, Rasterung oder Szenenformat; erkannte Formen sind gewöhnliche Pfadformen.

## Research vorab

- **Zu klärende Fragen:**
  1. **Verfahrenswahl mit Quellen:** Marching Squares mit Teilpixel-Interpolation (Lorensen & Cline 1987, 2D-Fall; Sattelpunktregel festlegen und mit der Nachbarschaft 4/8 der Loch-Entscheidung konsistent halten) gegen Rand-Verfolgung auf dem Binärbild (S. Suzuki, K. Abe, „Topological structural analysis of digitized binary images by border following“, CVGIP 30 (1985) 32–46, https://doi.org/10.1016/0734-189X(85)90016-7; Moore-Nachbarschaft mit Jacobs Abbruchkriterium). Kriterien: Genauigkeit bei Kantenglättung (Antialiasing), Treppenstufen, Hierarchie, Aufwand. Schwellwert nach N. Otsu, IEEE Trans. SMC 9 (1979) 62–66, https://doi.org/10.1109/TSMC.1979.4310076. Vereinfachung: Douglas–Peucker (vorhanden, Quellen in Task_23) gegen M. Visvalingam, J. D. Whyatt, The Cartographic Journal 30 (1993) 46–51, https://doi.org/10.1179/000870493786962263. Kurvenanpassung: Schneider (vorhanden, `fitCubics`); prüfen, ob die geschlossene Variante und die Eckenerkennung aus `strokeToPath` für Bildkonturen taugen (Startpunkt auf einer Ecke, glatte geschlossene Kurven ohne Ecke).
  2. **Genauigkeit vs. Knotenzahl:** Zuordnung Detailgrad → Toleranz (px) → Knoten; Fläche- und Hausdorff-Fehler gegen Knotenzahl für Kreis, Rechteck, gedrehtes Rechteck, Ring und eine selbst gezeichnete Autosilhouette; Standardwert so wählen, dass ein Kreis ≤ 8 Knoten und ein achsparalleles Rechteck genau 4 Eckknoten mit Strecken ergibt. Wirkung auf den Teilen-Link (Zeichen je Knoten).
  3. **Rechenzeit großer Bilder im Worker:** Arbeitsgröße (lange Seite, z. B. 1024/2048 px), Zeit für Dekodieren, Glättung, Schwellwert, Konturen, Anpassung bei 1, 4 und 12 Megapixel; Ziel für die Vorschau beim Ziehen eines Reglers (Annahme unten); Speicherbedarf; Verhalten in Tauri/WebView2 (OffscreenCanvas, `createImageBitmap`).
  4. **Rauschen und Antialiasing:** Einfluss von JPEG-Artefakten, Sensorrauschen und Kantenglättung; Wirkung von Gauß-Glättung (σ) auf die Kantenlage (Verschiebung gekrümmter Kanten) und auf Fehlkonturen; ob Mindestfläche + Glättung genügen oder morphologisches Öffnen/Schließen nötig ist; Farbmanagement/Gamma (Schwellwert auf sRGB-Werten oder linear).
  5. **Lizenz und Bibliotheken:** Potrace (GPL, ausgeschlossen), OpenCV.js (Apache-2.0, aber mehrere MB WASM), d3-contour (ISC, Marching Squares mit Löchern), imagetracerjs (Unlicense), eigene Umsetzung (Vorbild Task_23: ≈ einige hundert Zeilen, keine Abhängigkeit). Empfehlung mit Größe, Pflege, Lizenz und Testbarkeit.
  6. **Abbildung Pixel → Welt:** affine Abbildung aus dem Bild-Feldobjekt inkl. anisotroper Streckung („Als Hintergrund einpassen“ verzerrt), Pixelmittelpunkt-Konvention (Pixel i deckt [i, i+1)), y-Spiegelung und Umlaufsinn danach.
- **Ausgangspunkt:** `docs/research/Task_23-freiform-splines.md` (Abschnitte 5, 6.4, 8.5), `src/core/scene/fit.ts`, `src/core/scene/path.ts`, Task_44-Aufarbeitung und -Erkenntnisse (gemeinsame Pipeline, Grenzbehandlung).
- **Testorakel ableiten:** analytisch erzeugte Bilder mit **exakter Flächenabdeckung je Pixel** (Pixelwert = bedeckter Anteil, unabhängig berechnet: analytisch für Rechtecke/Halbebenen, per feiner Überabtastung oder Kreissegmentformel für Kreise) – damit ist die Sollkontur bekannt; Orakel: Fläche (πr², Ring π(R² − r²)), Hausdorff-Abstand zwischen angepasster Kurve (dicht abgetastet) und Sollkontur (analytischer Abstand zum Kreis bzw. zu Strecken), Lochzahl/Teilezahl (Topologie per Konstruktion bekannt), Otsu gegen konstruierte Histogramme (zwei gleich große, gleich breite Gauß-Gipfel → Schwelle in der Mitte; zwei Dirac-Gipfel → Schwelle zwischen ihnen).
- **Ergebnis:** Aufarbeitung in [`docs/research/Task_45-konturerkennung.md`](../../docs/research/Task_45-konturerkennung.md) mit Verfahrenswahl, Parametern und Standardwerten, Testorakeln und Laufzeitmessung.
- **Freigabe durch den Nutzer vor der Umsetzung:** nein – Empfehlungen werden per Delegation übernommen (Nutzer, 2026-12-03) und im Task als „Entscheidung per Delegation“ notiert.

## Umsetzungsschritte

1. Task_44-Erkenntnisse lesen, Schnittstelle der Übernahme-Pipeline festhalten; Research abarbeiten und verlinken.
2. Design-Ergänzung im Artefakt `docs/design/haupt-editor.html` und `docs/design.md` (Panel „Umrisse erkennen“, Regler, Vorschau-Overlay, Zähler, Warnungen, Einstieg im Bild-Inspector und Menü) – Muster mit Task_44 teilen.
3. Kern (TDD, ohne DOM, z. B. `src/core/trace/`): Kanal/Luma, Verkleinern, Glättung, Otsu, Schwellwert, Konturen mit Teilpixel, Hierarchie, Filter, Ecken, Vereinfachung, Anpassung (Wiederverwendung `fit.ts`), Flächensicherung, Grenzen, Pixel → Welt.
4. Worker und Client (Dekodieren, Entprellung, Verwerfen überholter Aufträge), Laufzeitmessung.
5. Oberfläche: Panel mit Vorschau über dem Bild, Ausschließen per Klick, Übernahme über die Task_44-Pipeline (eine Undo-Stufe), Menüeintrag „Bild nachzeichnen …“.
6. API/MCP `image.trace`, Doku (`docs/user-guide.md`, `docs/api.md`, `docs/design.md`, `docs/architecture.md`), selbst gezeichnetes Auto-Beispielbild als Testdatei.

## Tests

Alle Tests dieses Tasks werden permanent in `tests/` im Hauptverzeichnis des Projekts abgelegt (siehe `AGENTS.md`). Orakel sind analytisch erzeugte Bilder mit bekannter Sollkontur – nie die eigene Ausgabe eines früheren Laufs.

- **Unit (Kern, Node):**
  - Gerasterte Kreise (r = 10, 50, 200 px, mit exakter Kantenabdeckung, Mitte nicht auf dem Pixelgitter): Flächenfehler gegen πr² (Schranke aus der Research, Richtwert ≤ 0,5 % bei r = 50 px), Hausdorff-Abstand zur Sollkontur ≤ Toleranz + 0,1 px, Knotenzahl beim Standard-Detailgrad ≤ 8.
  - Achsparalleles Rechteck: genau 4 Eckknoten, alle Segmente Strecken (`isLineSegment`), Fläche exakt bis auf 10⁻⁶ relativ; gedrehtes Rechteck (z. B. 17°): 4 Ecken, Hausdorff ≤ Toleranz + 0,1 px.
  - Loch-Erkennung: Ring → 1 Teil mit 1 Loch, Fläche π(R² − r²); Scheibe im Loch eines Rings → 2 Teile; zwei getrennte Scheiben → 2 Teile; Buchstabe „B“-ähnliche Form → 1 Teil, 2 Löcher. Umlaufsinn und `validatePath` bestehen.
  - Otsu: konstruierte Histogramme (zwei Dirac-Gipfel, zwei symmetrische Gauß-Gipfel) → erwartete Schwelle; Invertieren vertauscht Vorder- und Hintergrund (Fläche = Bildfläche − Fläche, Topologie dual).
  - Rauschen: Salz-und-Pfeffer-Rauschen auf einer Scheibe – mit Mindestfläche verschwinden alle Störkonturen, die Scheibenfläche bleibt in der Schranke; Glättung verschiebt die Kante einer Halbebene nicht (Symmetrie).
  - Grenzen: Bild mit > 64 Teilen bzw. sehr vielen Knoten → Aufteilung/Toleranzanhebung nach Regel, jede entstehende Form besteht `validatePath`, Meldung gesetzt.
  - Pixel → Welt: bekannte Bild-Feldobjekt-Lage (auch anisotrop) → Weltkoordinaten der Ecken eines Rechtecks exakt, y gespiegelt.
  - Determinismus: zweimal gleiche Eingabe → identische Knoten.
  - API: `image.trace` mit `dryRun` (Statistik), Fehlerfälle (falsche Bild-ID, Parameterbereiche), Übernahme erzeugt Formen in einer Undo-Stufe (über die Task_44-Pipeline).
- **Laufzeit:** Kern auf einem synthetischen 2048 × 2048-Bild mit vielen Konturen unter einer großzügigen Schranke (Node-Test), Messung der Vorschau-Zeit im Browser (Wert in den Erkenntnissen festhalten).
- **Browser/E2E:** PNG laden → „Bild nachzeichnen“ → Regler ändern → Vorschau-Zähler ändern sich → Übernehmen → Formen mit Material vorhanden, Simulation läuft, Strg+Z entfernt alle neuen Formen in einem Schritt; selbst gezeichnete Auto-Seitenansicht (Karosserie mit Fensterlöchern, zwei Räder) ergibt die erwartete Zahl Teile/Löcher; Screenshot-Abgleich mit dem Design-Artefakt.
- **Physik unverändert:** Rasterung und Löser bitgleich für bestehende Szenen; erzeugte Pfadform eines Kreises wird mit der aus Task_23 bekannten Flächentreue gerastert (Fläche der Rasterung gegen πr² in Weltmaß).

## Akzeptanzkriterien

Der Task gilt erst als fertig, wenn alle Punkte erfüllt und durch Tests oder einen konkreten Befehl belegt sind:

- Alle Tests grün; Physik- und Geometrie-Tests prüfen gegen analytische Lösungen (bekannte Sollkonturen, Flächen, Topologie), nie gegen die eigene Ausgabe.
- Aus einem PNG/JPEG entstehen per Schwellwert (manuell oder Otsu), Invertieren, Mindestfläche und Detailgrad gültige Pfadformen mit Löchern und mehreren Teilen, die als rechnende Körper mit Material in der Szene stehen; Vorschau über dem Bild aktualisiert sich beim Regeln flüssig (Wert aus der Research belegt).
- Kreise und Rechtecke erfüllen die in der Research festgelegten Schranken für Flächenfehler, Hausdorff-Abstand und Knotenzahl; Löcher und Inseln werden korrekt erkannt.
- Übernahme über die Task_44-Pipeline in einer Undo-Stufe; Grenzen der Pfadform werden eingehalten und Überschreitungen gemeldet.
- Keine GPL-Komponente, Lizenzen neuer Abhängigkeiten geprüft und `THIRD_PARTY_LICENSES.md` aktuell (falls Abhängigkeit hinzukommt); keine Fremdbilder im Repo.
- Bestehende Szenen und Benchmarks bleiben mit den Standardwerten bitgleich (Format v1 ohne Versionssprung, keine neuen Pflichtfelder).
- `docs/` aktuell (mindestens `docs/user-guide.md`, `docs/api.md`, `docs/design.md`, `docs/architecture.md`); Abgleich der betroffenen Oberflächenteile mit dem Design-Artefakt per Screenshot.

## Offene Fragen / Annahmen

- **Verfahren:** Marching Squares auf dem geglätteten Graubild (Teilpixel, nutzt Antialiasing) oder Rand-Verfolgung auf dem Binärbild? – **Empfehlung:** Marching Squares mit Interpolation, Hierarchie über Umlaufsinn + Enthaltensein; Suzuki–Abe nur, falls die Research Topologiefehler an Sattelpunkten zeigt.
- **Eigene Umsetzung oder Bibliothek?** – **Empfehlung:** eigene Umsetzung (wie Task_23), `fit.ts` wiederverwenden; d3-contour (ISC) nur als Vergleich in Tests, nicht als Abhängigkeit, sofern die Research nichts anderes zeigt.
- **Eine Form je Teil oder eine Form mit mehreren Teilen?** – **Empfehlung:** Standard eine Form je Außenkontur (mit ihren Löchern), damit Teile einzeln wähl- und mit Material belegbar sind; Option „zu einer Form zusammenfassen“. Task_44 bietet je Gruppe genau diese Wahl (mehrteilige Form oder eine Form je Teil, umschaltbar); Task_45 übergibt alle Konturen als eine Gruppe und setzt „eine Form je Teil“ als Standard (Abgleich 2026-12-04).
- **Ausschnitt-Rechteck für Fotos mit unruhigem Hintergrund?** – **Empfehlung:** ja, einfaches Rechteck im Panel (kostet wenig, hilft bei Autofotos deutlich); Hintergrund per Pipette + Farbabstand als zweite Hilfe.
- **Bild nach der Übernahme:** – **Empfehlung:** bleibt erhalten (zum Vergleich), Schalter „Bild danach ausblenden“ (Deckkraft 0, nicht löschen).
- Annahme: Arbeitsgröße lange Seite 2048 px; Vorschau beim Regeln ≤ 150 ms für ein 1-Megapixel-Bild auf der Entwicklungsmaschine (in der Research prüfen und ggf. korrigieren).
- Annahme: Standard-Detailgrad entspricht ≈ 1 px Toleranz; Mindestfläche Standard ≈ 0,1 % der Bildfläche.
- Annahme: Schwellwert auf sRGB-Luma (wie Nutzer das Bild sehen), nicht linearisiert – in der Research bestätigen.

## Notizen zu diesem Task

Taskspezifische Informationen während der Arbeit hier festhalten. Taskübergreifendes gehört in `Roadmap/README.md`.

- 2026-12-04: Angelegt auf Wunsch des Nutzers (Konturerkennung aus Pixelbildern, Beispiel Seitenansicht eines Autos); setzt Task_44 (SVG-Import, gemeinsame Übernahme-Pipeline) voraus.
- 2026-12-04: Umgesetzt im Auftrag „die 2 neuen Tasks umsetzen, fertig machen, pushen und bauen“. **Entscheidungen per Delegation** (Empfehlungen übernommen): Marching Squares mit Interpolation und Hierarchie über Tiefenparität (keine Topologiefehler in den Tests, Suzuki–Abe nicht nötig); eigene Umsetzung ohne Abhängigkeit, `fitCubics` aus `fit.ts`; Standard eine Form je Teil (Import-Dialog mit `merge: false`), zusammenfassen umschaltbar; Bild bleibt erhalten, „Bild danach ausblenden“ = Deckkraft 0 im selben Undo-Schritt; Schwelle auf sRGB-Luma (BT.709, nicht linearisiert); Detailgrad Standard 1 px, Mindestfläche 0,1 %. Abweichungen: Arbeitsgröße 1024 statt 2048 (Vorschau flüssig, Genauigkeit für Feldgitter ≤ 1024 ausreichend; `maxSide` per API bis 4096); kein Worker (Messung Abschnitt 10 der Research); Ausschnitt-Rechteck und Ausschließen per Klick nicht umgesetzt (Ausblick, Teile lassen sich nach der Übernahme löschen); Kern-Standard der Schwelle 0,5, Oberfläche und API nutzen Otsu, wenn keine Schwelle angegeben ist.
- 2026-12-04: `imageMatrix` (Task_44) korrigiert: Das Feld zeichnet Bilder gestreckt (`preserveAspectRatio="none"`), die Matrix setzte den Viewport aber unverzerrt („meet“) ein – Konturen eines gestreckten Bilds lagen dadurch versetzt. Jetzt anisotrop gestreckt; Test in `outlines.test.ts` angepasst (begründet: der alte Sollwert beschrieb das falsche Verhalten), Physik-Test mit anisotropem Bild.

## Abschluss-Checkliste

Reihenfolge und Details stehen in `AGENTS.md`, Abschnitt "Abschluss- und Archivierungs-Workflow".

- [x] Falls vorhanden: "Research vorab" abgeschlossen und verlinkt
- [x] Alle Akzeptanzkriterien erfüllt, Tests liegen permanent in `tests/` und laufen grün
- [x] Abschnitt "Erkenntnisse für Folge-Agenten" unten ausgefüllt
- [x] Folge-Tasks und `Roadmap/README.md` geprüft und bei Bedarf angepasst
- [x] Datei ohne `RUN_` nach `Roadmap/Archiv/` verschoben

## Erkenntnisse für Folge-Agenten

- **Umgesetzt (und Abweichungen vom Plan):** Kern `src/core/trace/trace.ts` (`channelValues`, `downscale`, `gaussBlur`, `otsu`, `isoContours`, `vectorizeContour`, `prepareTrace`/`tracePrepared`, `traceImage`) liefert eine `ImportSource` (Gruppe `trace`, `evenodd`, `yDown`, `viewport` = Bildgröße, `unit` null). Oberfläche `TraceDialog.svelte` (Vorschau über dem Bild, Regler, Kennzahlen) → `OutlineImportDialog` mit `placement: matrix imageMatrix(viewport, bild)` und `merge: false`; Ausblenden des Bilds als `batch` mit dem Import. Dekodieren `src/ui/image-decode.ts` (≤ 2048 px). Einstiege Einfügen/Datei „Bild nachzeichnen …“ (`traceTemplate`: Bild hinten, 90 % des Gebiets) und Inspector „Umrisse erkennen …“ (nur PNG/JPEG-Daten-URLs). API `image.trace` (Host-Dienst `decodeImage`, kopflos ohne Dekodierer `unavailable`). Abweichungen siehe Notizen (Arbeitsgröße 1024, kein Worker, kein Ausschnitt/Klick-Ausschluss).
- **Learnings & Stolpersteine:** Bei Ecken über den Indexumbruch der geschlossenen Kontur entstehen Gleichstände – rückwärts immer verwerfen, sonst bekommt ein Rechteck eine fünfte Ecke. Schneider-Anpassung nähert einen Kreis mit wenigen Kubiken (≈ 0,7 px Fehler bei Toleranz 1 px) – Testschranken auf Toleranz statt exakt. Mindestfläche filtert relativ zur Bildfläche; im Laufzeittest mit kleinen Ringen deshalb 1e-5. `imageMatrix` muss strecken wie das Feld (siehe Notizen). Svelte-Effekte: Vorbereitung (Kanal/Glättung) und Konturen in getrennten `$effect`s, sonst rechnet jede Schwellenänderung die Glättung neu.
- **Wichtige Entscheidungen und ihre Gründe:** Siehe Notizen (per Delegation). Kein neues Szenenfeld; erkannte Umrisse sind gewöhnliche Pfadformen. Kanal „hoch = Vordergrund“ (dunkel auf hell), damit Otsu und Invertieren symmetrisch sind.
- **Auswirkungen auf Folge-Tasks:** Weitere Bildquellen (z. B. Ausschnitt, Pipette, mehrere Farbgruppen) erweitern nur `TraceOptions`/`tracePrepared`; die Übernahme bleibt die Task_44-Pipeline. Ein Worker wäre nur für sehr große Arbeitsgrößen (> 2048) nötig.
- **Hinweise zu Tests und Befehlen:** `npx vitest run tests/unit/core/trace tests/unit/sim/trace-physics.test.ts tests/unit/api/trace-api.test.ts`; E2E `npx playwright test tests/e2e/trace.spec.ts --project=app` (Screenshot mit `HEAT2D_E2E_SHOTS`). Testbilder werden im Test gezeichnet (keine Bilddateien im Repo).
