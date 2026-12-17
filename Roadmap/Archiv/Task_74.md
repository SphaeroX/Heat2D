# Task_74: Ecken abrunden (Verrundung und Fase)

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_74.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Ecken einer Form lassen sich mit einem **Radius abrunden** (Verrundung) oder **abschrägen** (Fase) – an gewählten Knoten oder an allen Ecken einer Form. Typisch beim Zeichnen von Fahrzeugen: Stoßfänger, Fensterecken, Kanten von Kofferraum und Motorhaube. Auftrag des Nutzers (2026-12-17, Auswahl „Ecken abrunden“).

## Kontext & Abhängigkeiten

- **Task_72/73:** Pfad-Werkzeug mit Linien, Splines und Bögen; die Bogenzerlegung aus Task_73 (`src/core/scene/arc.ts`: `tangentArc`/`arcCubics`) für die Verrundung wiederverwenden.
- **Knotenbearbeitung (Task_23/57):** `src/ui/editor/node-ops.ts`, Inspector-Abschnitt „Form“ (Knoten glatt ↔ Ecke usw.).
- **Formen:** `rect`, `polygon`, `path`. Rechteck und Polygon werden beim Abrunden in `path` umgewandelt (wie „In Pfad umwandeln“). Ellipse hat keine Ecken.
- Rechteck mit Eckenradius: prüfen, ob ein eigenes Feld `cornerRadius` am Rechteck sinnvoll ist (bleibt parametrisch). Empfehlung: **nein** in diesem Task – Ergebnis ist immer ein Pfad, keine Formatänderung.
- **Stand aus Task_72 (Segmentmodell, 2026-12-17):** Kern `src/core/scene/mixed-path.ts`: `SegmentKind = "line" | "spline"` (+ `SEGMENT_KINDS`), `buildMixedContour(points: FitPoint[], segs: SegmentKind[], closed)` – `segs[i]` ist der Typ der Kante i → i+1, geschlossen führt `segs[n−1]` zum Start. Spline-Ketten = maximale Folgen von Spline-Kanten, gerechnet mit `fitSpline(chain, false)`; am Übergang standardmäßig **Knick** (Nutzerentscheidung 2026-12-17); `MixedPoint.smooth` am Übergangspunkt macht ihn tangential über das Feld `FitPoint.dir` (Richtung vorgegeben, Länge nach Hobby, wirkt auch an Kettenenden). Im Controller wird ein mit Umschalt gesetzter Eckpunkt an einem Übergang zu `smooth` (`junctions()`), Umschalt+S setzt `smooth` direkt. Nicht-Spline-Kanten setzen ihre Griffe selbst (Linie: null) und liefern ihre Endrichtungen über `segmentDir(kind, a, b, "start"|"end")` – dort einen neuen Typ ergänzen. Controller: Zustand `pts`/`segs`/`segMode` im `EditorController`, Punkt anhängen über `pushPoint(q, kind)`, Klickverhalten in `down()` nach `segMode` (Linie: `polygonClick`, Spline: Geste `splineNode`), Vorschau `splineOverlay()` (rein linear: Polygon-Entwurf), Schließen `finishPolygon()` (nur Linien → `polygon`, sonst `path`; Schließkante = aktueller Modus), Kürzel `pathModeKey` in `shortcuts.ts` (L/S/Tab, Umschalt+S), Umschalter `.ed-path-mode` in `App.svelte`. API: `shape.add` mit `segments: [{ type, points, smooth?, corners? }]` (`outlineFromSegments`/`pathFromSegments`; erster Punkt = Start, letzter Punkt = Start schließt mit diesem Abschnitt, sonst Linie).
- **Stand aus Task_73 (Bögen, 2026-12-17):** `SegmentKind` ist jetzt `"line" | "spline" | "arc"`. Bogenkante i → i+1: mit `MixedPoint.through` am Endpunkt (geschlossen: Schließkante → `through` am Startpunkt) Bogen über drei Punkte, ohne tangential an die Endrichtung des Vorgängers. `segmentDir` gibt es nicht mehr: Nicht-Spline-Kanten liefern ein `EdgeOut` (`out`/`in`-Griff, Zwischenknoten `mid`) und ihre Richtungen über `endDir`/`startDir` in `buildMixedContour` (Auflösung in Abhängigkeitsreihenfolge, Zyklen werden gezwungen). Ein Bogen fügt Zwischenknoten ein (Stücke ≤ 90°) – Knotenzahl ≠ Punktzahl. Optionaler Bericht `buildMixedContour(…, report)` (`ContourReport.arcs`: Kante → `CircleArc` bzw. null = Strecke). Geometrie in `src/core/scene/arc.ts`: `arcThrough3`, `tangentArc(a, dir, b)`, `arcCubics(arc, from, to)`, `MAX_ARC_SWEEP` – für Verrundung/Wandbögen wiederverwenden. Geschlossen genügen mit einer Bogenkante zwei Punkte. Controller: `arcVia`, `arcTangent`, `arcClick`, `closingKind()`/`closingPoints()`/`canClose()`; API-Abschnitt `{ type: "arc", through?, to, smooth? }` (`OutlineSegment` mit optionalen Feldern).
  Übergangsknoten Linie ↔ Spline werden von `classifyContour` als feste Knoten erkannt (eine Seite Griff null) – für Verrundung an solchen Ecken beachten.

## Umfang

1. **Geometrie:** Verrundung an einer Ecke zwischen zwei **geraden** Kanten mit Radius r (Kreisbogen tangential an beide Kanten); Fase mit Abstand d. Ecke zwischen Strecke und Kurve: Empfehlung – in diesem Task nur gerade/gerade, andere Ecken werden übersprungen und gemeldet (Entscheidung festhalten).
2. **Zu großer Radius:** auf den größten möglichen Radius begrenzen (Tangentenpunkt höchstens bis zur Mitte der kürzeren Kante bzw. bis zum Tangentenpunkt der Nachbarverrundung) und melden.
3. **Bedienung:**
   - Inspector, Abschnitt „Form“: **Ecken abrunden** mit Radiusfeld (Anzeigeeinheit) und Auswahl Verrundung | Fase; gilt für alle Ecken der Form oder – in der Knotenbearbeitung – für die gewählten Knoten.
   - In der Knotenbearbeitung Mehrfachauswahl von Knoten (Umschalt-Klick), falls noch nicht vorhanden.
   - Eine Undo-Stufe je Anwendung; Live-Vorschau beim Ändern des Radius (Vorschau-Mechanismus wie Inspector-Felder).
4. **API:** Kommando `shape.fillet` (id, radius, optional Knotenindizes, `mode: "round" | "chamfer"`); Katalog, `docs/api.md`.

## Research vorab

Kein eigener Research nötig: Verrundung zwischen zwei Geraden (Tangentenlänge t = r / tan(α/2), α = Innenwinkel). In den Tests als Orakel verwenden.

## Umsetzungsschritte

1. Reine Funktion `filletContour(contour, cornerIndices, r, mode)` → neue `PathNode[]` + Liste übersprungener/begrenzter Ecken. Tests zuerst.
2. Kommando + Anwendung auf Rechteck/Polygon/Pfad (Umwandlung in Pfad), Validierung.
3. Inspector-UI, Knoten-Mehrfachauswahl, i18n.
4. Doku: `docs/user-guide.md`, `docs/design.md`, `docs/api.md`.

## Tests

- Unit: Quadrat Kantenlänge a mit Radius r an allen Ecken → Fläche a² − (4 − π) r² (relativ ≤ 1e-6, Bézier-Fehler beachten), Tangentenpunkte genau auf den Kanten; Fase → Fläche a² − 2 d²; Radius zu groß → begrenzt auf a/2, Ergebnis Kreis-ähnlich, Meldung; Ecke Strecke/Kurve übersprungen; spitzer und stumpfer Winkel gegen t = r/tan(α/2).
- Kommando-Test: `shape.fillet` am Rechteck ergibt Pfad, Undo stellt Rechteck wieder her.
- Task-Testbefehl: `npx vitest run tests/unit/core/scene/fillet.test.ts tests/unit/ui/editor tests/unit/ui/theme tests/unit/ui/i18n tests/unit/api/fillet-api.test.ts tests/unit/api/api.test.ts tests/unit/api/api-doc.test.ts tests/unit/mcp/server.test.ts` sowie `npx playwright test tests/e2e/fillet.spec.ts tests/e2e/path-tool.spec.ts tests/e2e/fit-spline.spec.ts`.
- Ergebnis (2026-12-17): Vitest 54 Dateien / 478 Tests grün, Playwright 3/3 grün; `npm run check` 0 Fehler; Biome auf den geänderten Dateien sauber (CRLF-Dateien mit `--line-ending=crlf`).

## Entscheidungen per Delegation

- **Nur Ecken gerade/gerade** (Empfehlung übernommen): Ecken mit einer gekrümmten Kante (Spline, Bogen, auch Übergangsknoten Linie ↔ Spline aus Task_72/73) werden übersprungen. Bei „alle Ecken“ werden nur echte Knicke zwischen Strecke und Kurve als `skipped: curve` gemeldet; glatte Knoten, Knoten zwischen zwei Kurven und gerade durchlaufende Knoten bleiben still. Bei ausdrücklich gewählten Knoten wird jeder nicht bearbeitete gemeldet (`curve` bzw. `straight`).
- **Begrenzung:** Tangentenlänge höchstens die halbe Länge der kürzeren anliegenden Kante – unabhängig davon, ob der Nachbar mitverrundet wird (einfach, nie Kanten der Länge null). Treffen sich zwei Tangentenpunkte in der Kantenmitte, werden sie zu einem glatten Knoten (Quadrat mit r ≥ a/2 → vierteiliger Kreis). Gemeldet wird der wirksame Radius bzw. Abstand (`limited`).
- **Fase:** Abstand d entlang beider Kanten von der Ecke (Fläche je Ecke d²/2 bei 90°).
- **Format:** kein `cornerRadius` am Rechteck (Empfehlung übernommen); Ergebnis ist immer eine Pfadform, auch bei Fase am Polygon. Kein neues Formatfeld, `docs/scene-format.md` unverändert.
- **Bedienung:** Inspector-Abschnitt „Form“ (nicht bei Ellipsen): Umschalter **Verrundung | Fase**, Längenfeld mit Präfix „R“ bzw. „d“ (Standard 5 mm), Knopf „Alle Ecken abrunden“ bzw. im Knotenmodus mit Auswahl „n Ecken abrunden“. **Vorschau:** Scrubben am Präfix zeigt das Ergebnis live (Inspector-Vorschau ohne Historie); Enter/Verlassen bzw. Loslassen speichert nur den Wert und nimmt die Vorschau zurück – angewendet wird erst mit dem Knopf (eine Undo-Stufe). So wendet ein getippter Radius nicht versehentlich an.
- **Knoten-Mehrfachauswahl:** Umschalt-Klick auf einen Knoten nimmt ihn hinzu bzw. heraus (ohne Ziehen); gewählte Knoten werden wie der aktive Knoten gezeichnet (keine neue CSS-Regel). Klick ohne Umschalt wählt nur einen; Klick auf eine Kante, in die Form oder Anwenden leert die Auswahl. Löschen/Glatt ↔ Ecke wirken weiter nur auf den aktiven Knoten.
- **Sperre:** wie die anderen Formoperationen im Inspector: Größe oder Lage gesperrt → Hinweis `lock.locked`; API nur Größe (wie `shape.flip`), mit `force` übergehbar.
- **API:** `shape.fillet { id, radius, nodes?, mode?: "round" | "chamfer", force? }` → `{ id, applied, skipped, limited }`; Knotenindizes fortlaufend über alle Konturen (Rechteck 0 unten links … 3 oben links, Polygon in Punktreihenfolge). Keine bearbeitbare Ecke, unbekannter Knoten, Ellipse oder ungültiges Ergebnis → `rejected`.

## Offene Fragen

- keine (Empfehlungen oben übernehmen).

## Erkenntnisse für Folge-Agenten

- **Kern:** `src/core/scene/fillet.ts` – `filletContour(contour, corners | null, size, mode)` (Knotenindizes der Kontur), `filletPath` (fortlaufende Indizes, `unknown`), `filletGeometry` (Rechteck/Polygon → Pfad, wirft `FilletError` mit `code` `noCorners`/`unknownNode`/`invalid`). Der Bogen kommt aus `tangentArc(T1, Ankunftsrichtung, T2)` + `arcCubics` (Task_73) – Bogenknoten sind glatte Knoten, die `classifyContour` als fest erkennt.
- **Orakel zweistufig** wie Task_73: Quadrat a, Radius r → Pfadfläche gegen unabhängige Green-Quadratur ≤ 1e-6 relativ, gegen a² − (4 − π) r² mit 0 ≤ A − exakt ≤ 2,9·10⁻⁴·π r² (ein 90°-Stück je Ecke, Fehler nur nach außen). Fase exakt.
- **Editor:** `EditorController.fillet(size, mode, preview?)` (Knotenmodus: gewählte Knoten `nodeSel`, sonst alle Ecken der gewählten Form); `nodeSelection.nodes` und `overlay().nodes.selected` (fortlaufende Indizes) für die Mehrfachauswahl. Neue Knoten-Aktionen, die die Knotenzahl ändern, müssen `nodeSel` leeren.
- Knotenklicks laufen in `down()` vor der Bildauswahl (`nodeDown` vor `annotationAt`) – Knotenbearbeitung und Umschalt-Klick funktionieren auch über Bildvorlagen; die Verrundung selbst geht über den Inspector und ist vom Bild unabhängig (für Task_76 noch mit Bild vorn/hinten im Controller-Test absichern).
