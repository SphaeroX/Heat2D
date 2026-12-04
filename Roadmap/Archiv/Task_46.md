# Task_46: Konturauswahl und Nachzeichnen für echte Fotos (Research)

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_46.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Aus einem **echten Foto** (Beispiel des Nutzers: Seitenansicht eines Mercedes CLA aus einer Bildersuche) wird mit wenigen Klicks ein Körperumriss. Der Dialog „Umrisse erkennen“ (Task_45) bekommt dafür drei Dinge: (1) **Auswahl per Klick** – werden mehrere Konturen erkannt, wählt ein Klick das gewünschte Teil, Löcher lassen sich füllen; (2) einen **Objektmodus** für Fotos – Rahmen um das Objekt ziehen, ein Farbmodell trennt Objekt und Umgebung, Klick-Saaten „Objekt“/„Hintergrund“ korrigieren; (3) **Nachfahren** als sichere Rückfallebene – Ankerpunkte klicken, die Kontur schnappt dazwischen an die Bildkanten (Intelligent Scissors/Live-Wire), abschaltbar zu geraden Strecken. Dazu eine größere Vorschau mit Zoom, eine Knotenobergrenze und „Boden waagerecht“. Übernahme unverändert über die Pipeline aus Task_44.

## Kontext & Abhängigkeiten

- **Voraussetzung:** Task_45 (Konturerkennung) und Task_44 (Übernahme-Pipeline) archiviert. Zuerst die „Erkenntnisse für Folge-Agenten“ in `Roadmap/Archiv/Task_45.md` und `Roadmap/Archiv/Task_44.md` lesen.
- **Befund, der diesen Task begründet (gemessen 2026-12-04, zwei Wikimedia-Fotos nur lokal):** Task_45 mit Standardwerten liefert bei einem roten CLA vor gelbem Haus 9 Teile/1144 Knoten, Karosserie, Pflaster und Fassade verschmelzen; bei einem weißen CLA vor Parkplatz 13 Teile/829 Knoten, das Auto zerfällt entlang Spiegelungen. Ein globaler Schwellwert ist für Fotos ungeeignet; Rechenzeit je Reglerstand ≈ 50 ms (Budget vorhanden); die 4 : 3-Vorschau ist für breite Fotos zu klein. Details: Aufarbeitung Abschnitt 1.
- **Vorhandener Code:** Kern `src/core/trace/trace.ts` (`channelValues`, `downscale`, `gaussBlur`, `otsu`, `isoContours`, `hierarchy` (intern), `vectorizeContour`, `prepareTrace`/`tracePrepared`/`traceImage`, `TraceOptions`, `TRACE_LIMITS`), Oberfläche `src/ui/components/TraceDialog.svelte` (Vorschau-Canvas, Regler, getrennte `$effect`s für Vorbereitung und Konturen), Dekodieren `src/ui/image-decode.ts` (≤ 2048 px), Übernahme `src/core/scene/import/outlines.ts` (`planImport`, `importCommand`, `imageMatrix`) und `OutlineImportDialog.svelte`, API `image.trace` in `src/api/catalog.ts` (Host-Dienst `decodeImage`), Tests `tests/unit/core/trace/trace.test.ts`, `tests/unit/api/trace-api.test.ts`, `tests/unit/sim/trace-physics.test.ts`, `tests/e2e/trace.spec.ts`.
- **Pfadformen und Anpassung (Task_23):** `src/core/scene/path.ts` (`validatePath`, Grenzen 64 Konturen/2048 Knoten je Form), `src/core/scene/fit.ts` (`fitCubics`); Werkzeug Spline (B) und Knotenbearbeitung im Feld sind vorhanden und bleiben der Weg für Nacharbeit nach der Übernahme.
- **Aufarbeitung liegt vor:** [`docs/research/Task_46-konturauswahl-fotos.md`](../../docs/research/Task_46-konturauswahl-fotos.md) – Verfahrensvergleich mit Quellen, Aufwand und Lizenz, Festlegung der Verfahren und Standardwerte, API, Testorakel. Sie wurde **vor** der Umsetzung geschrieben; Laufzeiten und Trefferquoten darin sind Abschätzungen (siehe „Research vorab“).
- **Lizenzgrenze:** GPL ausgeschlossen (GIMP-Schere/-Zauberstab, Potrace, Referenzcode Max-Flow) – nur veröffentlichte Verfahren nachbauen. Keine neue Abhängigkeit geplant; falls doch: Lizenz prüfen, `npm run licenses`. **Keine Fremdfotos im Repo** (auch nicht die beiden Testfotos); Testbilder entstehen im Test.
- **Rahmenbedingungen:** alles offline im Browser und in Tauri/WebView2; keine ML-Modelle; Hauptthread – eine Regleränderung soll ≤ 250 ms kosten, Zeigerbewegungen dürfen nie blockieren (Live-Wire in Scheiben).
- **Design:** Neue Bedienelemente zuerst im Artefakt `docs/design/haupt-editor.html` (wörtlicher CSS-Block, Test `tests/unit/ui/theme/design-copy.test.ts`) und in `docs/design.md`; nur Tokens; Overlays in der Vorschau **achromatisch**, Unterscheidung über Form und Strichart, nie über Farbe. Design-Entscheidungen sind an den Agenten delegiert (Nutzer, 2026-12-03); Sichtprüfung am Ende.

## Umfang

**Gehört dazu:**

- **Vorschau als Arbeitsfläche:** Dialogvariante `.dialog--trace` (breiter, Vorschau im Seitenverhältnis des Bilds, begrenzt 1 : 1 … 3 : 1), Zoom (Rad, Spreizen, +/−, 0 = einpassen) und Verschieben (mittlere Taste, Leertaste + Ziehen, zwei Finger), Bilddeckkraft umschaltbar (I). Werkzeugleiste über der Vorschau: Auswählen (V), Rahmen (R), je Verfahren Pipette (P), Objekt-Saat (O)/Hintergrund-Saat (H), Anker (N); Rückgängig/Wiederholen im Dialog.
- **Verfahren** (`.segmented`): **Schwelle** (Task_45, unverändert Standard) | **Objekt** | **Nachfahren**. Im Schwellenmodus Hinweis „Foto? Modus ‚Objekt‘ versuchen“ mit Knopf, wenn mehr als 8 Teile entstehen oder das größte Teil zwei Bildränder berührt (kein stilles Umschalten).
- **Rahmen (Ausschnitt-Rechteck):** in der Vorschau aufziehen, acht Griffe, verschieben; wirkt in allen Verfahren (Schwelle: Otsu und Erkennung nur im Ausschnitt; Objekt: außerhalb ist sicher Umgebung). Die Arbeitsgröße gilt für den Ausschnitt (mehr Auflösung fürs Objekt). Koordinaten des Ergebnisses bleiben Originalpixel.
- **Auswahl per Klick** (alle Verfahren): Treffer-Test auf Teile und Löcher (tiefste enthaltende Kontur, Fangweite 6 px/Touch 12 px); **erster Klick wählt nur dieses Teil**, weitere Klicks schalten Teile um; Klick in ein Loch eines gewählten Teils füllt/öffnet es; Schalter „Löcher füllen“; Knöpfe „Alle“, „Nur größtes“, „Umkehren“; Teileliste mit Kontrollkästchen (zwölf größte Teile) als Tastaturweg. Auswahl wird als **Punkte in Bildanteilen** gehalten und nach jeder Neuerkennung neu aufgelöst (übersteht Regleränderungen). Standardauswahl: Schwelle = alle Teile (wie bisher), Objekt = größtes Teil im Rahmen. Nur gewählte Teile gehen an den Übernahme-Dialog; Kennzahlen zeigen „gewählt/erkannt“.
- **Pipette** im Schwellenmodus mit Kanal „Farbabstand“: Klick in die Vorschau setzt die Bezugsfarbe (Mittel 5 × 5 px) – ersetzt nicht das Farbfeld.
- **Objektmodus (Kern, ohne DOM):** Oklab, Histogramme Objekt/Umgebung (16³ Klassen, geglättet), Start aus dem Rahmen (Streifen außen = Umgebung, innen = Objekt), 4 Durchläufe Zuordnung ↔ Modell, geglättetes Log-Verhältnis → Feld v ∈ [0, 1] → vorhandene Iso-Kontur-Stufe (Teilpixel), Regler „Abgrenzung“ und „Glättung“, Schalter „Schatten und Glanz tolerieren“ (Helligkeit schwächer gewichten); Saaten „Objekt“/„Hintergrund“ gehen gewichtet ins Modell ein und sind harte Vorgaben. Standard „Löcher füllen“ an. Festlegungen: Aufarbeitung Abschnitt 4.
- **Nachfahren (Kern, ohne DOM):** Kostenkarte aus dem Farbgradienten (Sobel auf geglättetem Oklab, normiert auf das 98-%-Quantil), ganzzahlige Kosten (5/7 gerade/diagonal), kürzeste Wege vom letzten Anker mit Dial-Warteschlange, Ausbreitung in Zeitscheiben (≤ 8 ms je Bild), Weg zum Zeiger live; Anker schnappen auf das Gradientenmaximum (4 px/Touch 8 px); Schließen per Klick auf den ersten Anker, Doppelklick oder Enter; Rücktaste nimmt den letzten Anker zurück; mehrere Züge (gerade/ungerade: innerer Zug = Loch). Geschlossener Pixelzug → Glätten (1-2-1, zweimal) → `vectorizeContour`. Schalter **„An Kanten schnappen“** aus → gerade Strecken zwischen den Ankern (manuelles Polygon, Anker = Ecken). Touch: Ziehen zeigt den Weg, Loslassen setzt den Anker. Festlegungen: Aufarbeitung Abschnitt 6.
- **Aufbereitung für Körper:** Standardtoleranz 1,5 px in Objekt/Nachfahren (Schwelle bleibt 1 px); **„Höchstens N Knoten“** (Bisektion der Toleranz bis 8 px, Warnung wenn nicht erreichbar); **„Boden waagerecht“** (längste untere Kante der konvexen Hülle, Drehung bei 0,2° < |α| ≤ 15°, Winkelanzeige, Hinweis auf den Versatz zum Bild).
- **Rückgängig im Dialog:** eigener Stapel für Rahmen, Saaten, Anker, Auswahl und Löcher (Strg+Z, Strg+Y/Strg+Umschalt+Z); nach der Übernahme weiterhin **eine** Undo-Stufe im Dokument. Esc zweistufig (offenen Zug verwerfen, dann schließen).
- **Kern-Struktur:** vier zwischengespeicherte Stufen Bild → Feld → Konturen (mit Hierarchie, als eigener Wert für den Treffer-Test) → Ergebnis (Auswahl, Löcher, Detail, Knotenziel, Boden); Auswahländerungen rechnen nur Stufe 4. `traceImage`/`tracePrepared` behalten für die bisherigen Optionen Signatur und Ergebnis.
- **API/MCP:** `image.trace` um optionale Parameter erweitern – `mode` (`threshold` | `object` | `path`), `frame`, `object`, `background`, `tolerateLightness`, `select`, `keep`, `fillHoles`, `holes`, `path`, `snap`, `maxNodes`, `levelGround`; Koordinaten in Bildanteilen 0 … 1 (u rechts, v unten); Rückgabe zusätzlich `mode`, `selected`, `angle`, `detail`. Ohne neue Parameter bitgleiches Verhalten. Alle Listen mit beschriebenem `items`. Tabelle: Aufarbeitung Abschnitt 10.
- **Doku:** `docs/user-guide.md` und `docs/user-guide.en.md` (Ablauf für Fotos: Rahmen → Objekt → Saaten → sonst Nachfahren; Tipps; Grenzen; Hinweis auf Spline-Werkzeug über dem Bild), `docs/api.md` (generiert), `docs/design.md` + Artefakt, `docs/architecture.md` (neue Kernmodule), `docs/testing.md` (Foto-Erzeuger), `CHANGELOG.md`; Aufarbeitung Abschnitt 13 (Messungen) ausfüllen.

**Gehört nicht dazu (Ausblick, Aufarbeitung Abschnitt 14):**

- Voller GrabCut (GMM + Graphschnitt), auch als Band-Verfeinerung; neuronale Segmentierung (SAM, U²-Net); Canny als eigener Modus.
- Live-Wire-Zusätze: Richtungs-/Laplace-Term, automatische Anker (Path Cooling), Training; Nachschärfen per aktiver Kontur.
- Mehrfarben-Materialzuordnung (Karosserie/Reifen/Scheiben als getrennte Körper), perspektivische Entzerrung, Drehung des Bild-Feldobjekts, Bilder aus dem Netz laden.
- Worker (nur falls die Messung das Budget reißt – dann anhalten und berichten, nicht still einbauen).
- Änderungen an Löser, Rasterung, Szenenformat oder an der Übernahme-Pipeline von Task_44.

## Research vorab

- **Stand:** Die Aufarbeitung [`docs/research/Task_46-konturauswahl-fotos.md`](../../docs/research/Task_46-konturauswahl-fotos.md) ist geschrieben (2026-12-04) und legt Verfahren, Standardwerte, API und Orakel fest. Sie vollständig lesen, bevor Code entsteht.
- **Vor dem Code noch zu erledigen:**
  1. Quellen gegenlesen (mindestens Mortensen & Barrett 1995 für Kosten und Ausbreitung, Ottosson für die Oklab-Matrizen, Rother et al. 2004 für Rahmen-Initialisierung) und Literaturangaben der Aufarbeitung prüfen – sie sind aus dem Gedächtnis zusammengestellt.
  2. Den Foto-Erzeuger (Szenen A–D, Aufarbeitung Abschnitt 12) zuerst bauen und die Soll-Masken unabhängig prüfen (Fläche der Sollform analytisch gegen die Maskensumme).
  3. Die Richtwert-Schranken der Tabelle in Abschnitt 12 als Tests festschreiben, **bevor** das jeweilige Verfahren umgesetzt ist (Rot). Verschärfen ist erlaubt; Lockern nur mit Begründung in den Notizen dieses Tasks und nie als „Ist-Wert plus Luft“.
  4. Offene Parameter, die die Aufarbeitung als Abschätzung kennzeichnet (σ_ℓ, Klassenanzahl, Saatgewicht, Arbeitsgröße im Objektmodus), anhand der Szenen A–D festlegen und in Abschnitt 4 der Aufarbeitung nachtragen.
- **Testorakel:** synthetische Fotos mit analytisch bekannter Sollform; Kennzahlen IoU, Hausdorff-Abstand, Knotenzahl; kürzeste Wege gegen Bellman-Ford im Test und gegen den Oktil-Abstand; Oklab gegen veröffentlichte Referenzwerte; Boden-Winkel gegen die vorgegebene Drehung (Aufarbeitung Abschnitt 12).
- **Ergebnis:** Aufarbeitung um Abschnitt 13 (Messungen im Browser, Klickzahlen an den beiden lokalen Fotos, erreichte Kennzahlen, korrigierte Standardwerte) ergänzt.
- **Freigabe durch den Nutzer vor der Umsetzung:** nein – Empfehlungen werden per Delegation übernommen (Nutzer, 2026-12-03) und im Task als „Entscheidung per Delegation“ notiert.

## Umsetzungsschritte

1. Erkenntnisse Task_44/45 und Aufarbeitung lesen; „Research vorab“ Punkte 1–2 (Quellen, Foto-Erzeuger `tests/unit/core/trace/photo-fixtures.ts` mit Kennzahlen IoU/Hausdorff und eigenem Test).
2. Design-Ergänzung: Block „Konturauswahl und Nachfahren“ in `docs/design/haupt-editor.html` und `docs/design.md` (Dialogvariante, Werkzeugleiste, Verfahrenswahl, Rahmen, Saat- und Ankermarken, Darstellung gewählt/nicht gewählt/Loch gefüllt, Teileliste, Hinweiszeile).
3. Kern Stufe A (TDD): Rahmen in `trace.ts`; Konturen + Hierarchie als eigener Wert; `select.ts` (Treffer-Test, Auswahlpunkte, Löcher, „Nur größtes“, Umkehren); Rückwärtskompatibilität der Task_45-Tests.
4. Kern Stufe B (TDD): `color.ts` (Oklab, Sobel), `object.ts` (Farbmodell mit Saaten) gegen Szenen A–C; Parameter festlegen.
5. Kern Stufe C (TDD): `livewire.ts` (Kosten, Dial, Scheiben, Weg, Ankerfang), Pixelzug → Kontur, Polygon ohne Schnappen; gegen Bellman-Ford, Oktil-Abstand, Kanten-Szenen.
6. Kern Stufe D (TDD): `maxNodes`, „Boden waagerecht“.
7. Oberfläche: `TraceDialog.svelte` (ggf. Vorschau als eigene Komponente `TracePreview.svelte` mit Zoom, Werkzeugen, Zeigerlogik für Maus/Stift/Touch), Verfahrenswahl, Teileliste, Dialog-Undo, Tastatur, i18n DE/EN.
8. API `image.trace` erweitern, `tests/unit/api/fake-host.ts` und API-Tests; `docs/api.md` neu erzeugen.
9. E2E, Screenshot-Abgleich, Messungen im Browser und an den beiden lokalen Fotos (Abschnitt 13), Doku.

**Schnittregel:** Die Schritte 3–4 und 7–8 (Auswahl + Objektmodus) sind der Mindestkern; Schritt 5 (Nachfahren) gehört zum Task. Ist das Reparaturbudget (Root-`AGENTS.md`) beim Nachfahren erschöpft, anhalten und dem Nutzer berichten – nicht still weglassen und nicht eigenmächtig einen Folge-Task anlegen.

## Tests

Alle Tests dieses Tasks werden permanent in `tests/` im Hauptverzeichnis des Projekts abgelegt (siehe `AGENTS.md`). Orakel sind analytisch beschriebene Sollformen und unabhängige Rechnungen – nie die eigene Ausgabe eines früheren Laufs. Keine Bilddateien im Repo.

- **Unit (Kern, Node):**
  - Foto-Erzeuger: Maskensumme der Sollform gegen die analytische Fläche (≤ 0,2 %); gleicher Startwert → gleiches Bild.
  - Rahmen: Erkennung im Rahmen = Erkennung auf dem ausgeschnittenen Bild, verschoben (10⁻⁹); Ergebnis in Originalpixeln.
  - Auswahl: Ring mit Insel (Klick Ring → Teil, Klick Loch → gefüllt, Fläche πR² statt π(R² − r²), Klick Insel → Insel); erster Klick wählt nur dieses Teil, zweiter schaltet um; Auswahlpunkt übersteht Schwellen- und Detailänderung; „Nur größtes“, „Umkehren“; Punkt ohne Treffer wird gemeldet, nicht übernommen.
  - Oklab: Weiß/Schwarz/Grau und veröffentlichte Referenzwerte für die Grundfarben.
  - Objektmodus: Zwei-Farben-Halbebene → Kontur ≤ 0,3 px neben der Kante; Szenen A, B (mit einer Hintergrund-Saat im Schatten), C (Rahmen + ≤ 4 Saaten) mit den IoU-/Hausdorff-/Knoten-Schranken der Aufarbeitung (Abschnitt 12); Szene C per Schwelle bleibt unter IoU 0,8 (Beleg des Befunds); Szene D läuft, ist deterministisch und gültig; Saat erzwingt Zugehörigkeit; „Schatten tolerieren“ verbessert Szene B ohne Saat (IoU größer als ohne Schalter).
  - Live-Wire: Distanzen = Bellman-Ford auf Zufallskosten 24 × 24; konstante Kosten → Oktil-Abstand; Halbebene und Kreis r = 60: Weg ≤ 1 px neben der Kante; Scheiben-Ausbreitung = Ausbreitung in einem Stück; Szenen C und D mit Ankern aus der Sollkontur (≈ 60 px Abstand, ± 3 px verrauscht): IoU ≥ 0,97, Hausdorff ≤ 2,5 px; ohne Schnappen messbar schlechter; zwei Züge ineinander → 1 Teil mit 1 Loch.
  - Aufbereitung: `maxNodes` eingehalten und monoton; Boden-Winkel bei 3° und −7° auf ± 0,3°, danach Radunterkanten auf gleicher Höhe (± 0,5 px); außerhalb 15° keine Drehung.
  - Gültigkeit: jedes Ergebnis der Szenen A–D besteht nach der Übernahme `validatePath`; Determinismus (zweimal gleiche Eingabe → identische Knoten).
  - Rückwärtskompatibilität: alle Task_45-Tests unverändert grün.
  - API: neue Parameter (Schema, Bereichsfehler, falscher Modus), `dryRun` mit `selected`/`angle`, `select` wählt das erwartete Teil, `path` erzeugt die Form, Übernahme in einer Undo-Stufe; ohne neue Parameter Ergebnis wie Task_45.
- **Laufzeit (Node, großzügig):** Objektmodus 1024 × 416 < 1,5 s; Live-Wire-Karte 1 MP < 1,5 s; Auswahländerung < 20 ms.
- **Physik:** Silhouette aus Szene C als Körper gerastert – Fläche in Weltmaß gegen die analytische Sollfläche (Schranke aus der IoU-Schranke); bestehende Szenen bitgleich.
- **Browser/E2E (`tests/e2e/trace.spec.ts` erweitern oder `trace-photo.spec.ts`):** im Browser gezeichnetes „Foto“ (Auto vor Verlauf, Kästen, Schatten) → „Bild nachzeichnen“ → Hinweis erscheint → Modus Objekt → Rahmen ziehen → Zähler „1 gewählt“ → Saat setzen → Weiter → Übernehmen → eine Form; Strg+Z entfernt sie. Zweiter Lauf: Schwellenmodus mit mehreren Teilen → Klick auf ein Teil → nur dieses wird übernommen; Teileliste per Tastatur. Dritter Lauf: Nachfahren mit ≈ 12 Klicks um das Auto → geschlossene Form; Rücktaste und Dialog-Undo. Touch-Emulation: Anker per Ziehen/Loslassen. Screenshot mit `HEAT2D_E2E_SHOTS` nach `docs/screens/task46-konturauswahl.png`, Abgleich mit dem Artefakt.
- **Manuell (lokal, nicht im Repo):** die beiden Fotos aus dem Befund bzw. eigene Fotos – Klickzahl und Zeit bis zur brauchbaren Silhouette je Verfahren in Abschnitt 13 der Aufarbeitung festhalten.

## Akzeptanzkriterien

Der Task gilt erst als fertig, wenn alle Punkte erfüllt und durch Tests oder einen konkreten Befehl belegt sind:

- Alle Tests grün; Geometrie-Tests prüfen gegen analytische Sollformen bzw. unabhängige Rechnungen, nie gegen die eigene Ausgabe; alle Task_45-Tests unverändert.
- Werden mehrere Konturen erkannt, genügt **ein Klick** auf das gewünschte Teil, damit nur dieses übernommen wird; Löcher lassen sich per Klick und per Schalter füllen; die Auswahl bleibt bei Regleränderungen erhalten.
- Die synthetischen Fotos erfüllen die Schranken der Aufarbeitung: Freisteller (A, B) und farbiges Foto (C) im Objektmodus, schweres Foto (D) per Nachfahren; Szene C belegt zugleich, dass die Schwelle allein versagt.
- Nachfahren funktioniert mit Maus, Stift und Touch; die Zeigerbewegung blockiert nie länger als ein Bild (Ausbreitung in Scheiben, Messwert in der Aufarbeitung); Schalter für gerade Strecken vorhanden.
- Rahmen, Zoom/Verschieben, Dialog-Undo und Tastaturbedienung (Werkzeugtasten, Enter, Rücktaste, Esc zweistufig, Teileliste) funktionieren; Regleränderung ≤ 250 ms bei Arbeitsgröße 1024 auf der Entwicklungsmaschine (Messwert belegt, sonst Arbeitsgröße gesenkt und dokumentiert).
- `image.trace` nimmt die neuen Parameter; ohne sie identisches Ergebnis wie zuvor; `docs/api.md` generiert.
- Übernahme weiterhin über die Task_44-Pipeline in einer Undo-Stufe; Grenzen der Pfadform eingehalten; kein neues Szenenfeld, Format v1 ohne Versionssprung; bestehende Szenen und Benchmarks bitgleich.
- Keine GPL-Komponente, keine neue Abhängigkeit (sonst Lizenz geprüft und `THIRD_PARTY_LICENSES.md` aktuell), keine Fremdbilder im Repo.
- `docs/` aktuell (`user-guide.md`, `user-guide.en.md`, `api.md`, `design.md` + Artefakt, `architecture.md`, `testing.md`, Aufarbeitung Abschnitt 13), `CHANGELOG.md`; Screenshot-Abgleich der Oberfläche mit dem Design-Artefakt.

## Offene Fragen / Annahmen

- **Hauptweg für Fotos: Farbmodell aus dem Rahmen, Zauberstab oder voller GrabCut?** – **Empfehlung:** Farbmodell (Histogramme in Oklab, iteriert, geglättetes Entscheidungsfeld) mit Objekt-/Hintergrund-Saaten. Der Zauberstab geht darin auf (Saat = Stichprobe), GrabCut bleibt Ausblick (Laufzeit 1–5 s geschätzt, ≈ 800 Zeilen Max-Flow, Patentlage ungeprüft).
- **Nachfahren in Task_46 oder eigener Task?** – **Empfehlung:** in Task_46. Der Befund am weißen Auto zeigt, dass farbbasierte Verfahren dort scheitern; ohne Nachfahren bliebe der Wunsch des Nutzers für solche Fotos unerfüllt. Schlank halten (nur Gradientenkosten, keine automatischen Anker); Schnittregel siehe Umsetzungsschritte.
- **Kanten (Canny) als eigener Modus?** – **Empfehlung:** nein; Kanten sind offen und innen zahlreicher als am Umriss. Der Gradient dient als Kostenkarte des Nachfahrens.
- **Klick-Logik:** – **Empfehlung:** „erster Klick wählt nur dieses Teil, weitere schalten um“, dazu „Alle“/„Nur größtes“/„Umkehren“. Standardauswahl im Schwellenmodus alle Teile (verträglich mit Task_45 und dessen Tests), im Objektmodus das größte Teil im Rahmen.
- **Auswahl als Punkte oder als Indizes?** – **Empfehlung:** Punkte in Bildanteilen (stabil über Regleränderungen, identisch in der API).
- **Löcher füllen als Standard?** – **Empfehlung:** im Objektmodus an (Silhouette als Körper), im Schwellenmodus aus (wie bisher), beim Nachfahren bestimmt der Nutzer Löcher durch innere Züge.
- **Farbraum des Farbmodells:** – **Empfehlung:** Oklab mit Schalter „Schatten und Glanz tolerieren“ (Helligkeit halbe Auflösung), Standard aus; nach den Messungen an Szene B/C ggf. Standard an.
- **Automatisch in den Objektmodus wechseln, wenn es nach Foto aussieht?** – **Empfehlung:** nein, nur Hinweis mit Knopf (Determinismus, bestehende Tests, API-Verhalten).
- **Koordinaten der API:** – **Empfehlung:** Bildanteile 0 … 1 statt Pixel, weil das Dekodieren auf 2048 px begrenzt.
- **Boden waagerecht:** – **Empfehlung:** automatisch aus der unteren Hüllkante, Schalter Standard aus, Grenze 15°; keine Bodenlinie von Hand (Rahmen-Unterkante schneidet ohnehin gerade ab).
- **Knotenobergrenze:** – **Empfehlung:** optionales Feld „Höchstens N Knoten“, leer = aus; kein fester Standard.
- **Worker?** – **Empfehlung:** nein; Live-Wire in Zeitscheiben auf dem Hauptthread, Objektmodus notfalls mit Arbeitsgröße 768.
- **Eigene Vorschau-Komponente?** – **Empfehlung:** ja (`TracePreview.svelte`), der Dialog wird sonst zu groß; Zeigerlogik als reine Funktionen unter `src/ui/editor/` testbar halten.
- Annahme: Das Bild-Feldobjekt kennt keine Drehung; „Boden waagerecht“ dreht nur die Konturen.
- Annahme: Die Laufzeit- und Qualitätsangaben der Aufarbeitung sind Abschätzungen; maßgeblich sind die Messungen der Umsetzung.
- Annahme: Standardtoleranz 1,5 px für Foto-Verfahren ergibt bei der Autosilhouette 30–60 Knoten.

## Notizen zu diesem Task

Taskspezifische Informationen während der Arbeit hier festhalten. Taskübergreifendes gehört in `Roadmap/README.md`.

- 2026-12-04: Angelegt auf Wunsch des Nutzers (echte Fotos, z. B. Seitenansicht eines Mercedes CLA: Konturen erkennen, gewünschten Pfad anklicken oder halbautomatisch nachzeichnen). Befund an zwei lokalen Wikimedia-Fotos und Aufarbeitung vom selben Tag; Stufung: Auswahl + Rahmen + Objektmodus + Nachfahren im Task, GrabCut/ML/Mehrfarben als Ausblick.
- 2026-12-04: Alle Empfehlungen der offenen Fragen übernommen (**Entscheidung per Delegation**).
- 2026-12-04, **Entscheidung per Delegation:** Standard-Detail 1 px statt 1,5 px – die Annahme „1,5 px ergeben 30–60 Knoten“ ist widerlegt (15 Knoten, spürbarer IoU-Verlust); mit 1 px 17–21 Knoten. Farbklassen aus ungeglätteten Kanälen (Rot auf Grün 0,47 → ≤ 0,3 px).
- 2026-12-04, **Entscheidung per Delegation:** Live-Wire-Kosten 8 … 32 mit Wurzel statt 1 … 32 linear (Umweg über innere Kanten in Szene C); Teilpixel-Verfeinerung des Wegs.
- 2026-12-04, **Entscheidung per Delegation (Schranke D):** Szene D per Nachfahren nur IoU ≥ 0,97 und ≤ 80 Knoten mit Ankern alle ≈ 30 px, kein Hausdorff – Weiß vor Weiß hat keine Kante, an die der Weg schnappen könnte (10–14 px mit Ankern alle 60 px). Begründung in der Aufarbeitung 6a.
- 2026-12-04, **Nutzerentscheidung:** „wir werden das nicht hinbekommen, dass das alles automatisch selektiert wird ohne KI-Modell … vielleicht können wir da wie so eine Art Pinsel machen, dass wir selber nachfahren“. Umgesetzt: Verfahren **Pinsel** (`brush.ts`, Aufarbeitung 6b) ersetzt „Objekt“ im Dialog; der Objektmodus bleibt in Kern und API (`mode: "object"`) mit seinen Tests. Damit weicht das Akzeptanzkriterium „Szene C im Objektmodus“ in der Oberfläche ab: Szene C ist im Kern weiterhin im Objektmodus belegt, im Dialog per Pinsel (IoU 0,989, Hausdorff 3,05 px).
- 2026-12-04, **Entscheidung per Delegation (Schranke Pinsel C):** zunächst Hausdorff ≤ 2,5 px gesetzt, auf ≤ 4 px geändert: 2 px Strichrauschen + 1 px Anpassung + 1 px für Teile schmaler als ein Pixel (A-Säule; der Objektmodus erreicht dort 5 px). Gleiche Schranke wie D.
- 2026-12-04: Touch: Vorschau nutzt Pointer-Events (Pinsel, Anker, Rahmen, Pinch-Zoom, zweiter Finger verwirft den angefangenen Strich); der E2E-Test fährt nur die Maus – Touch ist nicht automatisiert geprüft.
- 2026-12-04, **Nutzerwunsch:** Anker beim Nachfahren nachträglich ziehen, um Stellen zu korrigieren – umgesetzt (`anchorAt`/`moveAnchor` in `trace-tools.ts`, E2E im Nachfahren-Test).
- 2026-12-04: Messungen in der Aufarbeitung Abschnitt 13 (Pinsel ≈ 150 ms je Strich bei 1024 px nach Beschleunigung, Nachfahren 45 ms, lokales CLA-Foto 1 Teil, 74 Knoten).

## Abschluss-Checkliste

Reihenfolge und Details stehen in `AGENTS.md`, Abschnitt "Abschluss- und Archivierungs-Workflow".

- [x] Falls vorhanden: "Research vorab" abgeschlossen und verlinkt
- [x] Alle Akzeptanzkriterien erfüllt, Tests liegen permanent in `tests/` und laufen grün
- [x] Abschnitt "Erkenntnisse für Folge-Agenten" unten ausgefüllt
- [x] Folge-Tasks und `Roadmap/README.md` geprüft und bei Bedarf angepasst
- [x] Datei ohne `RUN_` nach `Roadmap/Archiv/` verschoben

## Erkenntnisse für Folge-Agenten

- **Umgesetzt (und Abweichungen vom Plan):** Auswahl (Teile, Löcher, Auswahlpunkte in Bildanteilen, Teileliste, Rahmen), Knotenziel, Boden waagerecht, Objektmodus (nur API), Nachfahren (Live-Wire), **Pinsel** (statt Objektmodus im Dialog, Nutzerwunsch), Vorschau mit Zoom/Werkzeugen (`TracePreview.svelte`), Dialog-Verlauf, API `image.trace` mit `mode`/`frame`/`strokes`/`radius`/`path`/Auswahl. Keine neue Abhängigkeit, keine Fremdbilder im Repo.
- **Learnings & Stolpersteine:** Ein globales oder kachelweises Farbmodell trennt dünne Teile vor ähnlichem Grund nicht (Dach vor Busfenstern in D); erst Kanten (Wasserscheide) und dann Farbe nur in einer ± 2-px-Zone liefern stabile Lage. Kosten im Pinsel nur im Rechteck um den Streifen rechnen und Gradient-Quantile je Vorbereitung cachen (240 → 130 ms). Fangweiten in Bildschirmpixeln, nicht in Bildpixeln (sonst Schließen am ersten Anker je nach Zoom unmöglich). Der Dialog muss selbst fokussierbar sein, sonst gehen Rücktaste/Strg+Z verloren, wenn der fokussierte Knopf verschwindet.
- **Wichtige Entscheidungen und ihre Gründe:** siehe Notizen (Detail 1 px, Kosten 8…32, Schranken D und Pinsel C, Pinsel statt Objekt).
- **Auswirkungen auf Folge-Tasks:** Alle Verfahren liefern ein Feld v ∈ [0, 1] → `traceParts` → `traceResult`; ein neues Verfahren (z. B. GrabCut oder ein ML-Modell) muss nur dieses Feld liefern. Ausblick bleibt: GrabCut, ML-Freisteller, Mehrfarbobjekte, Touch-E2E.
- **Hinweise zu Tests und Befehlen:** `npx vitest run tests/unit/core/trace tests/unit/ui/editor/trace-tools.test.ts tests/unit/api/trace-api.test.ts`; E2E `npx playwright test tests/e2e/trace.spec.ts tests/e2e/trace-photo.spec.ts --project=app` (Screenshot mit `HEAT2D_E2E_SHOTS=docs/screens`). Szenen-Schranken immer gegen die analytische Sollform aus `photo-fixtures.ts`.
