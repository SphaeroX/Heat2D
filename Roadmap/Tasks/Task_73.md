# Task_73: Kreisbogen-Segmente im Pfad-Werkzeug

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_73.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Im Pfad-Werkzeug aus Task_72 gibt es als dritten Abschnittstyp den **Kreisbogen** – für Radläufe, Dachlinien, runde Front- und Heckpartien von Fahrzeugen. Auftrag des Nutzers (2026-12-17, Auswahl „Kreisbogen-Segmente“: „Bogen über drei Punkte oder tangential als Segmenttyp im Pfad-Werkzeug, z. B. für Radläufe und Dachlinie“).

## Kontext & Abhängigkeiten

- **Hängt ab von Task_72** (Segmentmodell, Moduswechsel, Vorschau). Dessen „Erkenntnisse für Folge-Agenten“ zuerst lesen.
- **Geometrie:** Pfade bestehen aus kubischen Bézier-Segmenten (Format v1 bleibt). Bögen werden in kubische Stücke zerlegt; vorhandene Hilfe `arcToCubics` in `src/core/scene/import/svg-path.ts` (SVG-Import) wiederverwenden bzw. nach `src/core/scene/` verschieben.
- Objektfang (Task_49) gilt für Bogenpunkte.
- **Stand aus Task_72 (Segmentmodell, 2026-12-17):** Kern `src/core/scene/mixed-path.ts`: `SegmentKind = "line" | "spline"` (+ `SEGMENT_KINDS`), `buildMixedContour(points: FitPoint[], segs: SegmentKind[], closed)` – `segs[i]` ist der Typ der Kante i → i+1, geschlossen führt `segs[n−1]` zum Start. Spline-Ketten = maximale Folgen von Spline-Kanten, gerechnet mit `fitSpline(chain, false)`; am Übergang standardmäßig **Knick** (Nutzerentscheidung 2026-12-17); `MixedPoint.smooth` am Übergangspunkt macht ihn tangential über das Feld `FitPoint.dir` (Richtung vorgegeben, Länge nach Hobby, wirkt auch an Kettenenden). Im Controller wird ein mit Umschalt gesetzter Eckpunkt an einem Übergang zu `smooth` (`junctions()`), Umschalt+S setzt `smooth` direkt. Nicht-Spline-Kanten setzen ihre Griffe selbst (Linie: null) und liefern ihre Endrichtungen über `segmentDir(kind, a, b, "start"|"end")` – dort einen neuen Typ ergänzen. Controller: Zustand `pts`/`segs`/`segMode` im `EditorController`, Punkt anhängen über `pushPoint(q, kind)`, Klickverhalten in `down()` nach `segMode` (Linie: `polygonClick`, Spline: Geste `splineNode`), Vorschau `splineOverlay()` (rein linear: Polygon-Entwurf), Schließen `finishPolygon()` (nur Linien → `polygon`, sonst `path`; Schließkante = aktueller Modus), Kürzel `pathModeKey` in `shortcuts.ts` (L/S/Tab, Umschalt+S), Umschalter `.ed-path-mode` in `App.svelte`. API: `shape.add` mit `segments: [{ type, points, smooth?, corners? }]` (`outlineFromSegments`/`pathFromSegments`; erster Punkt = Start, letzter Punkt = Start schließt mit diesem Abschnitt, sonst Linie).
  Für den Bogen: `{ type: "arc", points: [durch, ende] }` passt ins bestehende Segmentformat (statt `through`/`to`); `outlineFromSegments` prüft den Typ über `SEGMENT_KINDS`.

## Umfang

1. Abschnittstyp `arc` mit zwei Varianten:
   - **Bogen über drei Punkte:** Startpunkt (= letzter Punkt), Klick auf einen Punkt auf dem Bogen, Klick auf den Endpunkt.
   - **Tangentialer Bogen:** schließt tangential an den vorherigen Abschnitt an, ein Klick setzt den Endpunkt (Radius ergibt sich).
   - Empfehlung Bedienung: Taste **A** = Bogen (drei Punkte), erneutes **A** bzw. Umschalter = tangential; im Umschalter am Zeiger dritte Option „Bogen“. Entscheidung im Task festhalten.
2. Vorschau mit Radius-Chip (in Anzeigeeinheiten) während des Zeichnens.
3. Zerlegung: Bogen ≤ 90° je kubischem Stück (Fehler ≤ 2,7·10⁻⁴ · r); Grenzfall drei kollineare Punkte → Strecke (mit Hinweis), Grenzfall Bogen > 359° abweisen.
4. Knotenbearbeitung: Bogen-Knoten verhalten sich wie glatte Knoten mit festen Griffen; ein Bogen bleibt nach dem Zeichnen kein eigenes Objekt (keine Formatänderung). Falls doch Bogen-Metadaten nötig wären: nur als optionales Feld mit Standardwert, begründen und `docs/scene-format.md` anpassen.
5. API: Segmentliste aus Task_72 um `{ type: "arc", through: [x,y], to: [x,y] }` bzw. tangential `{ type: "arc", to: [x,y] }` erweitern; Katalog und `docs/api.md`.

## Research vorab

Kurz (kein Subagent nötig): Bézier-Näherung des Kreisbogens (k = 4/3·tan(θ/4), maximaler Radialfehler) mit Quelle in `docs/research/Task_73-kreisbogen.md` festhalten, daraus die Testorakel (Fehlerschranke, Fläche Kreissegment) ableiten.

## Umsetzungsschritte

1. Reine Funktionen `arcThrough3(a, m, b)` und `tangentArc(a, dir, b)` → Mittelpunkt, Radius, Winkel, dann kubische Stücke. Tests zuerst.
2. Einbau in `buildMixedContour` (Task_72) und Controller (Modus, Klickfolge, Vorschau, Rücktaste nimmt Bogenpunkte einzeln zurück).
3. UI, Kürzel, i18n, Radius-Chip.
4. API + Doku (`docs/user-guide.md`, Kürzeltabelle, `docs/design.md`, `docs/api.md`).

## Tests

- Unit: Kreis aus drei Punkten – Mittelpunkt/Radius gegen analytische Lösung; Abstand jeder Bézier-Stützstelle zum Mittelpunkt − r ≤ 2,8·10⁻⁴·r; tangentialer Bogen: Tangente am Start = Richtung des Vorabschnitts; Fläche eines Halbkreises aus Linie + Bogen gegen π r²/2 (relativ ≤ 1e-6 mit Pfadflächenformel); kollineare Punkte → Strecke.
- Controller-Test: Klickfolge Linie → A → zwei Klicks → Schließen ergibt erwartete Form.
- Task-Testbefehl: neue Testdateien einzeln (`npx vitest run tests/unit/core/scene/arc.test.ts …`); beim Anlegen hier eintragen.

## Entscheidungen per Delegation

(beim Abarbeiten eintragen)

## Offene Fragen

- keine (Empfehlungen oben übernehmen).

## Erkenntnisse für Folge-Agenten

(beim Abschluss eintragen)
