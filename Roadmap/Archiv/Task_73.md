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
- Task-Testbefehl: `npx vitest run tests/unit/core/scene/arc.test.ts tests/unit/core/scene/mixed-path-arc.test.ts tests/unit/core/scene/mixed-path.test.ts tests/unit/core/scene/fit-spline.test.ts tests/unit/ui/editor tests/unit/ui/theme tests/unit/ui/i18n tests/unit/api/path-arc-api.test.ts tests/unit/api/path-segments-api.test.ts tests/unit/api/api.test.ts tests/unit/api/api-doc.test.ts tests/unit/mcp/server.test.ts` sowie `npx playwright test tests/e2e/path-arc.spec.ts tests/e2e/path-tool.spec.ts`.
- Neue Testdateien: `tests/unit/core/scene/arc.test.ts` (Umkreis, tangentialer Bogen, Zerlegung, Radialfehler), `tests/unit/core/scene/mixed-path-arc.test.ts` (Bögen im Umriss, Halbkreisfläche, Tangenten, Segmentliste), `tests/unit/api/path-arc-api.test.ts`, `tests/unit/ui/editor/path-arc.test.ts` (Klickfolgen, Kürzel A, Rücktaste, Radius-Chip, Nachzeichnen über Bild vorn/hinten), `tests/e2e/path-arc.spec.ts`.
- **Präzisierte Flächenschranke** (begründet in `docs/research/Task_73-kreisbogen.md` Abschnitt 4): „Halbkreis relativ ≤ 1e-6 gegen π r²/2“ ist mit 90°-Stücken unerreichbar (tatsächlich +2,80·10⁻⁴, Näherung liegt außen). Geprüft wird zweistufig: Pfadflächenformel gegen unabhängige Green-Quadratur ≤ 1e-6, gegen den Kreis π r²/2 ≤ A ≤ (1 + 2,9·10⁻⁴)·π r²/2.

### Testergebnis (2026-12-17)

- Vitest (Befehl oben): 57 Dateien, 519 Tests grün (zusätzlich `tests/unit/core/scene/import` grün) (davon neu: arc 11, mixed-path-arc 15, path-arc-api 3, path-arc 14).
- Playwright: `path-arc.spec.ts`, `path-tool.spec.ts` 2/2 grün.
- `npx biome check --line-ending=crlf` auf alle geänderten Dateien ohne Befund (ohne die Option meldet Biome in dieser CRLF-Arbeitskopie jede Datei, auch unveränderte), `npm run check` 0 Fehler/0 Warnungen.
- Angepasste bestehende Tests: keine. `docs/api.md` über `HEAT2D_WRITE_DOCS=1 npx vitest run tests/unit/api/api-doc.test.ts` neu erzeugt.

## Entscheidungen per Delegation

- **Bedienung:** **A** (nur bei offenem Umriss; sonst bleibt A die Luftmasse) bzw. dritter Knopf **Bogen** im Umschalter `.ed-path-mode` = Bogen über drei Punkte; erneutes A bzw. erneuter Klick auf den Knopf wechselt tangential ↔ über drei Punkte (Beschriftung „Bogen tangential“). Tab führt vom Bogen zur Linie (Linie ↔ Spline unverändert). Ohne offenen Umriss setzt der Knopf den Startmodus; der erste Klick setzt dann den Startpunkt.
- **Klickfolge drei Punkte:** Klick = Durchgangspunkt (Marker), Klick = Endpunkt. Klick auf den Start schließt: mit gesetztem Durchgangspunkt als Bogen durch ihn, ohne mit einer Linie. Enter/Doppelklick genauso (Doppelklick: der erste Klick des Doppelklicks setzt den Durchgangspunkt, der zweite wird als Duplikat verworfen → Bogen durch die Doppelklickstelle zum Start). **Tangential:** ein Klick = Endpunkt; Klick auf den Start schließt tangential.
- **Übergänge (konsistent zur Nutzerentscheidung Knick als Standard):** Der Bogen über drei Punkte hat feste Tangenten, an Linie/Spline liegt ein Knick; ein folgender Spline wird mit Umschalt+S (`smooth`) tangential an das Bogenende. Glatt per Konstruktion ist nur der tangentiale Bogen (Start = Endrichtung des Vorgängers: Linie, Bogen oder Spline).
- **Grenzfälle:** kollineare Punkte bzw. tangential ohne Vorgänger → Strecke mit Hinweis `arc.straight` (im Controller als Kante `line`, damit reine Linien ein Polygon bleiben); Öffnungswinkel > 359° → Hinweis `arc.tooLarge`, Klick verworfen (API: Fehler). Zwei Punkte + Bogen genügen zum Schließen (Halbkreis).
- **Rücktaste einzeln:** erst Durchgangspunkt (falls gesetzt), sonst der letzte Punkt; war er Endpunkt eines Bogens über drei Punkte, bleibt dessen Durchgangspunkt gesetzt und der Modus springt auf Bogen.
- **Datenmodell:** kein Formatfeld, keine Bogen-Metadaten in der Szene – `MixedPoint.through` lebt nur im Entwurf; Ergebnis ist eine gewöhnliche Pfadform (Bogenknoten = glatte Knoten mit festen bzw. automatisch erkannten Griffen). `docs/scene-format.md` unverändert.
- **Zerlegung:** eigene Funktion `arcCubics` mit bekanntem Mittelpunkt statt Verschieben von `arcToCubics` (SVG-Import unverändert): die SVG-Endpunkt-Parametrisierung rechnet den Mittelpunkt neu und ist bei ≈ 180° schlecht konditioniert; Griff-Formel identisch.
- **API:** `{ type: "arc", through?: [x, y], to: [x, y], smooth? }` (Umfang Punkt 5; nicht `points`), erster Abschnitt darf kein Bogen sein (Start mit `{ type: "line", points: [[x, y]] }`), endet `to` auf dem Start, schließt der Bogen.
- **Radius-Chip:** `.ed-dim` „R … mm“ am Zeiger (Millimeter wie Maß- und Versatz-Chip), Durchgangspunkt als `.ol-handle`; keine neuen CSS-Regeln.

## Offene Fragen

- keine (Empfehlungen oben übernehmen).

## Erkenntnisse für Folge-Agenten

- **Kern:** `src/core/scene/arc.ts` (`arcThrough3`, `tangentArc`, `arcCubics`, `MAX_ARC_SWEEP`); `mixed-path.ts` löst Nicht-Spline-Kanten als `EdgeOut` (Griffe + Zwischenknoten) und Richtungen über `endDir`/`startDir` in einer Abhängigkeitsschleife (tangentiale Bögen warten auf ihren Vorgänger, Spline-Ketten mit `smooth` auf einen offenen Vorgänger; ohne Fortschritt wird gezwungen). Reine Linie/Spline-Umrisse rechnen bitgleich wie in Task_72 (alle Task_72-Tests unverändert grün).
- **Knotenzahl ≠ Punktzahl**, sobald Bögen vorkommen (Zwischenknoten an den 90°-Grenzen). Wer Knoten einem Punkt zuordnet, sucht über die Lage, nicht über den Index.
- **Hobby = Kreis:** Bei gleichen Winkeln an beiden Enden liefert Hobbys Formel exakt die Kreisgrifflänge 4/3·tan(θ/4)·r – Bogenzwischenknoten können in der Knotenbearbeitung als „automatisch“ erkannt werden (formtreu).
- **Fangraster** verschiebt Klickpunkte; Tests mit Winkeln knapp an Grenzen (359°, 180°/Stückzahl) mit `alt: true` klicken bzw. Abstand halten (E2E: Bogen flacher als 180°).
- **Biome in der CRLF-Arbeitskopie:** `npx biome check` meldet jede Datei als unformatiert; mit `--line-ending=crlf` prüfen (bzw. `--write --line-ending=crlf` auf die eigenen Dateien).
- `OutlineSegment` ist eine Schnittstelle mit optionalen Feldern (`points` für Linie/Spline, `through`/`to` für Bögen), damit bestehende Aufrufer und Tests ohne Änderung kompilieren.
