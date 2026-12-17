# Task_72: Pfad-Werkzeug – Linie und Spline in einer Form mischen

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_72.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Ein offener Umriss lässt sich abschnittsweise aus **geraden Linien** und **Spline-Abschnitten** zeichnen und danach schließen. Auftrag des Nutzers (2026-12-17): „Ich sollte auch eine Linie zeichnen können und dann einen Spline hinmachen und dann damit die Form schließen. Die Zeichnungstools müssen auch verbessert werden, wenn ich zum Beispiel Fahrzeuge reinmache.“ Typischer Fall: Unterboden eines Autos als gerade Linie, Front, Dach und Heck als Spline, dann am Startpunkt schließen.

Heute gibt es Polygon (P, nur Strecken) und Spline (B, Passpunkte; gerade Kante nur über zwei Umschalt-Eckpunkte). Zwischen beiden kann man während des Zeichnens nicht wechseln, ein Werkzeugwechsel verwirft den offenen Umriss.

## Kontext & Abhängigkeiten

- **Spline durch Passpunkte (Task_57):** `fitSpline`/`FitPoint` in `src/core/scene/fit-spline.ts` (Eckpunkt = Kettenende, `tangent`, `handles`), Werkzeug im `EditorController` (`src/ui/editor/controller.ts`: Geste `splineNode`, `splineUp`, `finishSpline`, `splineOverlay`, Felder `spl`, `splPointer`).
- **Polygon:** `poly`, `polyPoint`, `polygonPreview`, `finishPolygon` im selben Controller; Umschalt rastet auf 15°.
- **Objektfang (Task_49)** und Raster gelten für alle Punkte weiter; Alt schaltet beides aus.
- **Freiformen (Task_23):** Ergebnis ist eine Pfadform (`path`, kubische Bézier, Strecke = Griffe null). Dateiformat v1 bleibt unverändert.
- Folge-Tasks Task_73 (Kreisbogen-Segmente), Task_74 (Ecken abrunden) und Task_75 (offene Linie als Wand) bauen auf dem Segmentmodell dieses Tasks auf – es so anlegen, dass ein dritter Segmenttyp („Bogen“) und ein offener Abschluss ergänzt werden können.

## Umfang

1. **Segmentmodell:** Der offene Umriss ist eine Folge von Punkten, jeder Abschnitt zwischen zwei Punkten hat einen Typ `line` oder `spline`. Ein Spline-Abschnitt ist eine Kette aufeinanderfolgender Passpunkte; an jedem Wechsel Linie ↔ Spline liegt ein Eckpunkt (Kettenende für `fitSpline`). Am Übergang Linie → Spline darf die Kurve optional tangential an die Linie anschließen (Entscheidung im Task festhalten; Empfehlung: Standard tangential, Umschalt beim Setzen = Knick).
2. **Bedienung:**
   - Werkzeug **Pfad** (Kürzel und Symbol im Task festlegen; Empfehlung: das bestehende Polygon-Werkzeug P wird zum Pfad-Werkzeug, startet im Modus Linie; Spline B startet im Modus Spline – beide teilen denselben offenen Umriss).
   - Während des Zeichnens wechselt eine Taste den Modus des **nächsten** Abschnitts (Empfehlung: **L** = Linie, **S** = Spline, zusätzlich Tab zum Umschalten) und ein kleiner Umschalter **Linie | Spline** am Zeiger bzw. in der Werkzeugleiste (Touch).
   - Wechsel zwischen P und B während des Zeichnens behält den offenen Umriss (statt ihn zu verwerfen).
   - Klick auf den Startpunkt schließt; Enter/Doppelklick schließt; Rücktaste nimmt den letzten Punkt zurück (auch über einen Moduswechsel hinweg); Esc bricht ab.
   - Vorschau zeigt den ganzen Umriss bis zum Zeiger, Linienabschnitte und Spline-Abschnitte unterscheidbar (z. B. Knotenmarker eckig/rund).
3. **Ergebnis:** reine Linienumrisse bleiben ein `polygon` (wie heute), sobald ein Spline-Abschnitt vorkommt eine `path`-Form. Ungültige Umrisse (Selbstüberschneidung) werden wie heute gemeldet und nicht übernommen.
4. **Knotenbearbeitung** danach wie bisher (Linienkanten bleiben gerade, Spline-Knoten glatt; `classifyContour` muss die Mischung korrekt erkennen).
5. **API/MCP:** ein Kommando bzw. eine Erweiterung, mit der ein Skript einen gemischten Umriss anlegen kann (Empfehlung: `shape.add` mit Geometrie `path` aus einer Segmentliste, z. B. Hilfsfunktion `pathFromSegments`), in `src/api/catalog.ts` dokumentieren; `docs/api.md` neu erzeugen.
6. **Nachzeichnen über einer Bildvorlage** (Zusatzanforderung des Nutzers, 2026-12-17): Der Nutzer lädt ein Bild (Bild-Anmerkung, z. B. Seitenansicht eines Autos, Ebene „back“ oder „front“) und zeichnet die Form mit dem Pfad-Werkzeug darüber nach. Mit aktivem Pfad-/Polygon-/Spline-Werkzeug setzt jeder Klick bzw. Doppelklick über einem Bild (vorn oder hinten) einen Punkt bzw. schließt – nie das Bild auswählen oder verschieben. Vorschau und Knotenmarker liegen sichtbar über dem Bild, auch über einem Bild auf Ebene „front“. Objektfang rastet nicht an Bildrändern (nur Körper/Gebiet wie bisher). Controller-Test: Bild-Anmerkung im Dokument, Klickfolge darüber → Form entsteht, Bild unverändert und nicht ausgewählt. Bildvorlage-Komfort (Sperren, Deckkraft, Maßstab über zwei Punkte) → Task_76, nicht hier.

## Research vorab

Kein eigener Research-Abschnitt nötig (Geometrie aus Task_23/57 vorhanden). Vor dem Code `docs/research/Task_23-freiform-splines.md` und die Erkenntnisse aus `Roadmap/Archiv/Task_57.md` lesen.

## Umsetzungsschritte

1. Reine Funktion `buildMixedContour(points, segmentTypes, closed)` in `src/core/scene/` (neue Datei, z. B. `mixed-path.ts`): liefert `PathNode[]` (Linienabschnitte = Knoten ohne Griffe auf beiden Seiten der Strecke, Spline-Ketten über `fitSpline` mit Eckpunkten an den Enden). Zuerst Unit-Tests (TDD).
2. Controller: `poly`/`spl` zu einem offenen Umriss mit Segmenttypen zusammenführen (oder einen gemeinsamen Zustand einführen), Moduswechsel, Erhalt beim P↔B-Wechsel, Schließen, Rücktaste, Vorschau.
3. UI: Umschalter Linie | Spline, Kürzel in `shortcuts.ts`, i18n-Texte (de/en), Tooltips, Statuszeilen-Hinweis.
4. API-Erweiterung + Katalog + `docs/api.md`.
5. Doku: `docs/user-guide.md` (Zeichnen, Kürzeltabelle), `docs/design.md` (Umschalter), ggf. `docs/scene-format.md` nur falls sich etwas ändert (soll nicht).

## Tests

- Unit: `buildMixedContour` – nur Linien → Knoten ohne Griffe (Strecken exakt); Linie + Spline + Linie → Strecken exakt gerade, Spline geht durch alle Passpunkte (Abstand < 1e-12 relativ), Eckpunkte an den Übergängen; tangentialer Übergang: Tangentenrichtung am Übergang gleich der Linienrichtung (Winkel < 1e-9); geschlossen über Linie und über Spline.
- Unit Controller (Muster bestehender Controller-Tests in `tests/unit/ui/editor/`): Klickfolge Linie → S → Spline-Punkte → Klick auf Start ergibt eine `path`-Form mit erwarteter Knotenzahl; nur Linien → `polygon`; Rücktaste über Moduswechsel; P→B-Wechsel behält Punkte; Esc verwirft.
- API: Skript legt gemischten Umriss an, Fläche gegen analytischen Wert (z. B. Rechteck mit Halbkreis-ähnlicher Spline-Kappe: Fläche zwischen Schranken prüfen; reiner Linienumriss: Fläche exakt).
- E2E (Playwright, eine Datei): Pfad zeichnen mit Moduswechsel, Form entsteht.
- Task-Testbefehl: `npx vitest run tests/unit/core/scene/mixed-path.test.ts tests/unit/core/scene/fit-spline.test.ts tests/unit/ui/editor tests/unit/ui/theme tests/unit/ui/i18n tests/unit/api/path-segments-api.test.ts tests/unit/api/api.test.ts tests/unit/api/api-doc.test.ts tests/unit/mcp/server.test.ts` sowie `npx vitest run --project browser tests/browser/ui/fit-spline.test.ts` und `npx playwright test tests/e2e/path-tool.spec.ts tests/e2e/fit-spline.spec.ts tests/e2e/object-snap.spec.ts`.
- Neue Testdateien: `tests/unit/core/scene/mixed-path.test.ts`, `tests/unit/ui/editor/path-tool.test.ts` (inkl. Nachzeichnen über Bild vorn/hinten, kein Fang an Bildrändern), `tests/unit/ui/editor/path-shortcuts.test.ts`, `tests/unit/api/path-segments-api.test.ts`, `tests/e2e/path-tool.spec.ts`.

### Testergebnis (2026-12-17)

- Vitest (Unit, Befehl oben): 42 Dateien + MCP, 302 + 4 Tests grün; Theme-Kopie 169/169 grün; Browser `fit-spline.test.ts` 1/1 grün.
- Playwright: `path-tool.spec.ts`, `fit-spline.spec.ts`, `object-snap.spec.ts` 3/3 grün.
- `npx biome check` auf alle geänderten Dateien ohne Befund, `npm run check` 0 Fehler/0 Warnungen.
- Angepasste bestehende Tests: keine vor Task_72. Nachtrag 2026-12-17 (Nutzerentscheidung Knick als Standard): die eigenen Task_72-Tests `mixed-path.test.ts`, `path-tool.test.ts`, `path-shortcuts.test.ts`, `path-segments-api.test.ts` auf `smooth` umgestellt; danach alle Task-Tests (476 Unit, Browser `fit-spline`, E2E `path-tool` + `fit-spline`) grün.

## Entscheidungen per Delegation

- **Werkzeuge:** P bleibt das Polygon-Werkzeug (intern `polygon`, Tooltip „Pfad (P)“), startet im Modus Linie; B startet im Modus Spline. Beide teilen den offenen Umriss; P ↔ B während des Zeichnens behält ihn und setzt nur den Modus. Kein neues Symbol.
- **Moduswechsel:** L = Linie, S = Spline, Tab = umschalten – nur solange ein Umriss offen ist (sonst bleibt S das Sensor-Kürzel). Umschalter `.segmented` **Linie | Spline** unten mittig über dem Werkzeughinweis (auch Touch), sichtbar bei aktivem P/B.
- **Übergang – geändert per Nutzerentscheidung 2026-12-17:** Standard ist jetzt ein **Knick** (harte Ecke); Umschalt kehrt es um und macht den Übergang glatt/tangential – Umschalt+S bzw. Umschalt-Klick auf „Spline“ setzt `smooth` am letzten Punkt, Umschalt+Klick im Spline-Modus setzt wie bisher einen Eckpunkt, der an einem Übergang zur Linie als glatt gilt (`junctions()` im Controller). API: `smooth: true` statt `kink` (beim ersten Abschnitt für den Startpunkt). Die eigenen Task_72-Tests wurden darauf angepasst (Nutzerentscheidung, keine älteren Tests betroffen). Ursprünglich (per Delegation): Standard tangential an beiden Übergängen (Linie → Spline und Spline → Linie, symmetrisch). Knick: Umschalt+S bzw. Umschalt-Klick auf „Spline“ macht den letzten Punkt zum Eckpunkt; im Spline-Modus macht Umschalt+Klick wie bisher den gesetzten Punkt zum Eckpunkt (damit auch Spline → Linie mit Knick). Umschalt im Linienmodus bleibt die 15°-Rastung.
- **Schließkante** hat den aktuellen Modus (Startpunkt, Enter, Doppelklick). Rücktaste nimmt Punkt für Punkt zurück, der Modus bleibt der gewählte. Esc oder ein anderes Werkzeug verwirft.
- **Ergebnis:** nur Linien (inkl. Schließkante) → `polygon` (bisheriger Weg inkl. Einfachheitsprüfung beim Setzen), sonst `path`; < 3 Punkte → Hinweis `spline.tooFew`, Selbstüberschneidung → `spline.invalid`.
- **Vorschau:** rein linear wie bisher (Polygon-Entwurf + Füllvorschau), sonst Kurve mit Quadraten an Punkten neben einer Linie und Kreisen an reinen Spline-Punkten. Entwürfe/Fang/Knoten in eigener SVG-Ebene über den Bildern „vorn“ (Nachzeichnen).
- **Knotenbearbeitung:** `classifyContour` erkennt Übergangsknoten als feste Knoten (eine Seite ohne Griff) – Linien bleiben gerade, Spline-Knoten glatt; kein neues Dateifeld.
- **API:** `shape.add` mit `kind: "path"` und `segments: [{ type: line|spline, points, kink?, corners? }]` (statt `contours`, beides zugleich abgelehnt), Koordinaten auch mit Einheit. Erster Punkt = Start, endet der letzte Abschnitt auf dem Start, schließt er; sonst schließt eine Linie. Ergebnis immer `path`. Nur `shape.add` (nicht `shape.addAirMass`).

## Offene Fragen

- keine (Empfehlungen oben übernehmen, Entscheidungen hier dokumentieren).

## Erkenntnisse für Folge-Agenten

- **Kern:** `src/core/scene/mixed-path.ts` (`buildMixedContour`, `outlineFromSegments`, `pathFromSegments`, `segmentDir` als Erweiterungspunkt für neue Abschnittstypen). `fitSpline` hat das neue Feld `FitPoint.dir` (Richtung vorgegeben, Grifflänge nach Hobby, auch an Kettenenden) – ohne `dir` bitgleich wie vorher. Ein reiner Spline-Umriss geht direkt an `fitSpline(points, closed)` (Verhalten Task_57 unverändert).
- **Controller:** `poly`/`spl` sind ersetzt durch `pts: FitPoint[]`, `segs: SegmentKind[]` (Kante i → i+1), `segMode`, `pathPointer` (Welt). Öffentlich: `segmentMode`, `drawingPath`, `setSegmentMode(mode, kink?)`, `toggleSegmentMode()`. `setTool` zwischen P/B behält den Umriss. Klickverhalten hängt am Modus, nicht am Werkzeug.
- **Bildvorlagen:** In den Pfad-Werkzeugen gehen Klicks nie an `annotationAt`/`pickAnnotation` (Werkzeug-Zweige in `down()` kommen vor „select“), `doubleClick` endet vorher; Objektfang (`snapTargets`) kennt nur Körper und Gebiet. Der Entwurf lag vorher unter den Bildern „vorn“ – jetzt `.ed-overlay--draft` (Testid `overlay-draft`) nach `annot-front` in `FieldView.svelte`.
- **E2E:** Während die Simulation läuft, ändert sich die Feldbreite um einige px (Kopfzeile/Zeitanzeige wächst) – Bildschirmlagen von gesetzten Punkten frisch vom Marker lesen (`[data-fit-point]`), nicht aus einer früh gemessenen Feldhülle.
- **CSS-Design-Kopien:** `tests/unit/ui/theme/design-copy-*.test.ts` vergleichen Blöcke zwischen `/* === … */`-Marken wörtlich mit `docs/design/haupt-editor.html` – neue Regeln nie in einen fremden Block schreiben, sondern einen eigenen Block mit eigener Marke anlegen.
- **Zeilenenden:** Arbeitskopie ist CRLF (autocrlf); Python-Skripte, die Dateien umschreiben, müssen das Zeilenende erhalten.
- Nach Nutzerentscheidung (2026-12-17) Standard Knick, Umschalt = glatt; `MixedPoint.smooth` im Kern, Umrechnung Eckpunkt → glatt an Übergängen in `junctions()` (Controller).
