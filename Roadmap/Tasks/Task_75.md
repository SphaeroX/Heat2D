# Task_75: Offene Linien als Wand (Linienzug mit Dicke)

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_75.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Ein **offener** Linienzug aus dem Pfad-Werkzeug (Linien, Splines, Bögen) wird mit einer **Wanddicke** zu einem rechnenden Körper, ohne dass man die Form schließen muss – etwa Karosserieblech, Spoiler, Leitbleche, dünne Trennwände. Auftrag des Nutzers (2026-12-17, Auswahl „Offene Linien als Wand“).

## Kontext & Abhängigkeiten

- **Task_72/73:** Pfad-Werkzeug mit Segmentmodell; offener Abschluss kommt hier dazu.
- **Vorhanden:** `strokeOutline` und `offsetContours` in `src/core/scene/boolean.ts` (SVG-Import: „offene Striche als Wand der Strichbreite“). Wiederverwenden statt neu bauen.
- **Raster:** Wände dünner als eine Zelle werden schlecht aufgelöst – Hinweis wie beim SVG-Import („Teile dünner als eine Zelle werden gemeldet“).
- Ergebnis ist eine geschlossene `path`-Form (Format v1 unverändert). Die Mittellinie wird nicht gespeichert; Empfehlung: keine parametrische Wand in diesem Task (Dicke nachträglich nicht änderbar außer per Undo und neu zeichnen) – falls eine nachträglich änderbare Dicke gewünscht ist, als optionales Feld begründen und in `docs/scene-format.md` dokumentieren. Entscheidung festhalten.
- **Stand aus Task_72 (Segmentmodell, 2026-12-17):** Kern `src/core/scene/mixed-path.ts`: `SegmentKind = "line" | "spline"` (+ `SEGMENT_KINDS`), `buildMixedContour(points: FitPoint[], segs: SegmentKind[], closed)` – `segs[i]` ist der Typ der Kante i → i+1, geschlossen führt `segs[n−1]` zum Start. Spline-Ketten = maximale Folgen von Spline-Kanten, gerechnet mit `fitSpline(chain, false)`; am Übergang standardmäßig **Knick** (Nutzerentscheidung 2026-12-17); `MixedPoint.smooth` am Übergangspunkt macht ihn tangential über das Feld `FitPoint.dir` (Richtung vorgegeben, Länge nach Hobby, wirkt auch an Kettenenden). Im Controller wird ein mit Umschalt gesetzter Eckpunkt an einem Übergang zu `smooth` (`junctions()`), Umschalt+S setzt `smooth` direkt. Nicht-Spline-Kanten setzen ihre Griffe selbst (Linie: null) und liefern ihre Endrichtungen über `segmentDir(kind, a, b, "start"|"end")` – dort einen neuen Typ ergänzen. Controller: Zustand `pts`/`segs`/`segMode` im `EditorController`, Punkt anhängen über `pushPoint(q, kind)`, Klickverhalten in `down()` nach `segMode` (Linie: `polygonClick`, Spline: Geste `splineNode`), Vorschau `splineOverlay()` (rein linear: Polygon-Entwurf), Schließen `finishPolygon()` (nur Linien → `polygon`, sonst `path`; Schließkante = aktueller Modus), Kürzel `pathModeKey` in `shortcuts.ts` (L/S/Tab, Umschalt+S), Umschalter `.ed-path-mode` in `App.svelte`. API: `shape.add` mit `segments: [{ type, points, smooth?, corners? }]` (`outlineFromSegments`/`pathFromSegments`; erster Punkt = Start, letzter Punkt = Start schließt mit diesem Abschnitt, sonst Linie).
- **Stand aus Task_73 (Bögen, 2026-12-17):** `SegmentKind` ist jetzt `"line" | "spline" | "arc"`. Bogenkante i → i+1: mit `MixedPoint.through` am Endpunkt (geschlossen: Schließkante → `through` am Startpunkt) Bogen über drei Punkte, ohne tangential an die Endrichtung des Vorgängers. `segmentDir` gibt es nicht mehr: Nicht-Spline-Kanten liefern ein `EdgeOut` (`out`/`in`-Griff, Zwischenknoten `mid`) und ihre Richtungen über `endDir`/`startDir` in `buildMixedContour` (Auflösung in Abhängigkeitsreihenfolge, Zyklen werden gezwungen). Ein Bogen fügt Zwischenknoten ein (Stücke ≤ 90°) – Knotenzahl ≠ Punktzahl. Optionaler Bericht `buildMixedContour(…, report)` (`ContourReport.arcs`: Kante → `CircleArc` bzw. null = Strecke). Geometrie in `src/core/scene/arc.ts`: `arcThrough3`, `tangentArc(a, dir, b)`, `arcCubics(arc, from, to)`, `MAX_ARC_SWEEP` – für Verrundung/Wandbögen wiederverwenden. Geschlossen genügen mit einer Bogenkante zwei Punkte. Controller: `arcVia`, `arcTangent`, `arcClick`, `closingKind()`/`closingPoints()`/`canClose()`; API-Abschnitt `{ type: "arc", through?, to, smooth? }` (`OutlineSegment` mit optionalen Feldern).
  **Offener Abschluss:** `buildMixedContour(…, closed = false)` liefert schon offene Konturen (Vorschau nutzt das). Für „als Wand abschließen“ in `finishPolygon()` einen dritten Weg neben polygon/path ergänzen (z. B. Taste/Knopf „offen übernehmen“) und `outlineFromSegments` um `closed: false` erweitern (heute schließt es immer).

- **Stand aus Task_74 (Verrundung, 2026-12-17):** `src/core/scene/fillet.ts` (`filletContour`) arbeitet nur auf **geschlossenen** Konturen und nur an Ecken zwischen zwei Strecken; die fertige Wand (geschlossener Pfad) lässt sich damit nachträglich an ihren geraden Ecken verrunden (`shape.fillet`). Für runde Ecken der Mittellinie vor dem Aufdicken wäre eine offene Variante nötig (Randknoten 0 und n−1 auslassen) – nur bei Bedarf.

## Umfang

1. **Abschluss „als Wand“:** im Pfad-Werkzeug beendet eine eigene Aktion den Linienzug offen (Empfehlung: **Umschalt+Enter** bzw. Doppelklick mit Umschalt, plus Knopf „Als Wand beenden“ im Umschalter am Zeiger für Touch); mindestens zwei Punkte.
2. **Dicke:** Feld „Wanddicke“ in der Werkzeugleiste/am Zeiger während des Zeichnens (Anzeigeeinheit; Standard: 2 Zellen, gerundet auf eine sinnvolle Zahl), Lage **mittig / links / rechts** der gezeichneten Linie.
3. **Enden:** stumpf (Empfehlung Standard) oder rund; Ecken: Gehrung mit Begrenzung (Miter-Limit wie `strokeOutline`).
4. **Selbstüberschneidung** des Umrisses (z. B. enge Kurve kleiner als halbe Dicke): über die vorhandene Boolesche Vereinigung bereinigen oder abweisen mit Meldung – Entscheidung festhalten.
5. **API:** Segmentliste aus Task_72 mit `closed: false` und `thickness`, `align`, `cap`; Katalog, `docs/api.md`.

## Research vorab

Kein eigener Research nötig: Offsetkurven von Bézier-Segmenten werden von `strokeOutline` genähert – vorher dessen Genauigkeit und Grenzen im Code und in den Erkenntnissen des SVG-Import-Tasks (Archiv, Suche nach `strokeOutline`) nachlesen.

## Umsetzungsschritte

1. Reine Funktion `wallFromPolyline(nodes, thickness, align, cap)` auf Basis `strokeOutline`. Tests zuerst.
2. Controller: offener Abschluss, Dickenfeld, Vorschau der Wand (halbtransparent) während des Zeichnens.
3. UI, Kürzel, i18n.
4. Doku: `docs/user-guide.md`, Kürzeltabelle, `docs/design.md`, `docs/api.md`.

## Tests

- Unit: gerade Strecke Länge L, Dicke t, mittig, stumpf → Rechteck, Fläche L·t exakt (relativ ≤ 1e-12); links/rechts → Rechteck um t/2 verschoben; rund (zwei Halbkreise) → L·t + π(t/2)²; L-Winkel 90° mit Gehrung → Fläche (L₁ + L₂)·t (mittig, analytisch); Kreisbogen-Wand (Task_73) → Fläche Kreisring-Sektor θ/2·(r_a² − r_i²) innerhalb Bézier-Toleranz; zu enge Kurve → Meldung bzw. bereinigte Fläche.
- Controller-Test: Klickfolge + Umschalt+Enter ergibt geschlossene Pfadform mit erwarteter Fläche.
- E2E: Wand zeichnen, Körper entsteht.
- Task-Testbefehl: neue Testdateien einzeln; beim Anlegen hier eintragen.

## Entscheidungen per Delegation

(beim Abarbeiten eintragen)

## Offene Fragen

- keine (Empfehlungen oben übernehmen).

## Erkenntnisse für Folge-Agenten

(beim Abschluss eintragen)
