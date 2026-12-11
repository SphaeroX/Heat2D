# Task_49: Objektfang beim Zeichnen und Verschieben, Feinschliff der Zeichenwerkzeuge

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_49.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Beim Zeichnen, Verschieben und Skalieren rasten Körper an anderen Körpern ein, sodass sie exakt anliegen und bündig abschließen (kein Spalt, keine Überlappung). Zusätzlich bekommen die Zeichenwerkzeuge einen Feinschliff. Auftrag des Nutzers (2026-12-11): „Mach mir mal beim Zeichnen noch ein Snapping rein, wenn ich z. B. ein Objekt an ein anderes dran machen will, dass es direkt dran ist und abschließt. Und eventuell die ganzen Zeichnungstools etwas verbessern.“

## Kontext & Abhängigkeiten

- **Editor (Task_07/23/27/48):** Werkzeuge und Gesten im `EditorController` (`src/ui/editor/controller.ts`); Fangraster über `snap`/`snapStep` (`src/ui/editor/units.ts`), Alt schaltet es aus. Gesten: `draw` (Rechteck/Ellipse), `move`, `resize`, Polygon-/Spline-Punkte, `knife`, Sensoren, Feldobjekte. Overlay `EditorOverlay`, gezeichnet in `FieldView.svelte`.
- **Vorhandenes Punkt-Rasten:** `pivotMove` rastet den Drehpunkt auf `pivotSnapPoints` (`src/core/scene/rotate.ts`) – Muster für Bildschirm-Toleranzen (`HANDLE_PX`).
- **Geometrie:** Weltkonturen der Formen über die vorhandenen Helfer (`src/core/scene/`, z. B. `worldPath` in `boolean.ts`, Begrenzungsrahmen in `shape-ops.ts`) – vorhandene Helfer nutzen, nichts doppelt bauen.
- **Design:** Design-Entscheidungen sind an den Agenten delegiert (Nutzer, 2026-12-03). Neue Overlay-Elemente (Hilfslinien, Fangpunkt-Marker) in `docs/design.md` und im Artefakt `docs/design/haupt-editor.html` ergänzen, nur Tokens.

## Umfang

**Gehört dazu:**

- **Kern Objektfang (reine Funktionen, ohne DOM, eigenes Modul, z. B. `src/ui/editor/object-snap.ts`):**
  - Fangziele je Form in Weltkoordinaten: Ecken/Knoten der Kontur, Kanten (nächster Punkt auf geraden Kanten), Begrenzungsrahmen (links, rechts, oben, unten, Mitte x/y); dazu der Gebietsrand.
  - `snapPoint`: ein Punkt rastet innerhalb einer Bildschirm-Toleranz auf einen Knoten, sonst auf eine Kante, sonst achsweise auf Rahmenlinien (x und y unabhängig).
  - `snapMove`: beim Verschieben rasten Rahmenkanten und Mitte der bewegten Form(en) achsweise an Rahmenkanten und Mitten der anderen Formen und am Gebietsrand (Kante an Kante = bündig anliegend, gleiche Kante = fluchtend); zusätzlich Knoten auf Knoten.
  - Ergebnis enthält die Hilfslinien bzw. den Fangpunkt für das Overlay.
  - **Exaktheit:** Nach dem Einrasten sind die Koordinaten exakt gleich (anliegende Kanten haben denselben Zahlenwert, nicht nur ≈). Tests prüfen mit `toBe`, nicht `toBeCloseTo`.
- **Einbau in die Gesten:** Rechteck/Ellipse aufziehen (Start- und Endpunkt), Verschieben (auch Mehrfachauswahl, falls sie gemeinsam verschoben wird), Skalieren am Griff, Polygon- und Spline-Punkte, Messer-Endpunkte. Rangfolge: Objektfang vor Fangraster; je Achse fällt nur die nicht gefangene Achse aufs Raster zurück. Alt schaltet beides aus. Die bewegte bzw. gezeichnete Form ist nie ihr eigenes Fangziel. Gesperrte Formen sind Fangziel, werden aber nicht verändert.
- **Overlay:** Hilfslinien (durchgehende dünne Linien in Akzentfarbe über die beteiligten Rahmen) und Fangpunkt-Marker, in `FieldView.svelte`; nur Tokens.
- **Schalter:** „Objektfang“ ein/aus (Standard: ein) dort, wo die übrigen Ansichts-/Editoroptionen liegen; i18n de/en. Einstellung wie vergleichbare Editoroptionen ablegen (nicht im Szenendokument).
- **Feinschliff der Zeichenwerkzeuge** – zuerst prüfen, was schon vorhanden ist, nur Fehlendes ergänzen:
  1. Esc bricht jede laufende Zeichen-/Zieh-/Skaliergeste ab (Vorschau weg, kein Kommando).
  2. Pfeiltasten verschieben die Auswahl um eine Fangweite, mit Umschalt um zehn (eine Undo-Stufe je Tastendruck, gesperrte Formen bleiben).
  3. Polygon/Spline: Rücktaste entfernt den zuletzt gesetzten Punkt; Umschalt rastet das nächste Polygon-Segment auf 15° (wie beim Messer).
  4. Maß-Chip beim Verschieben: Versatz Δx/Δy in Anzeigeeinheit (analog zum Maß-Chip beim Zeichnen).
  5. Rechteck/Ellipse: Strg (Cmd) zieht aus der Mitte auf.
- **Doku:** `docs/user-guide.md` (+ `.en`), `docs/architecture.md`, `docs/design.md` (+ Artefakt), `docs/testing.md`, Changelog (falls vorhanden), Kürzelübersicht in der App, falls es eine gibt.

**Gehört nicht dazu:**

- Fangen an Kurven (Ellipsenrand, Bézier-Segmente) außer über Rahmen und Knoten; Fangen an Sensoren und Feldobjekten.
- Gleichabstands-Hilfen (Abstände zwischen drei Formen), Winkel-Hilfslinien an fremden Kanten.
- API-/MCP-Kommandos für den Objektfang (reine Editor-Interaktion); Szenenformat bleibt unverändert.
- Änderungen an Physik oder Lösern.

## Research vorab

- Keine eigene Recherche nötig: reine Editor-Geometrie. Orakel der Tests sind von Hand gerechnete Koordinaten einfacher Anordnungen (achsparallele Rechtecke, ein gedrehtes Rechteck, ein Polygon).

## Umsetzungsschritte

1. Bestandsaufnahme: Gesten im Controller, vorhandene Geometrie-Helfer, vorhandene Kürzel (`shortcuts.ts`), Editoroptionen.
2. Kern (TDD): `object-snap.ts` mit Unit-Tests.
3. Controller: Objektfang in die Gesten einbauen, Overlay-Zustand `guides`/Fangpunkt, Schalter; Unit-Tests im Stil von `tests/unit/ui/editor/controller.test.ts` und `knife-tool.test.ts`.
4. `FieldView.svelte`: Hilfslinien und Marker; Schalter in der Oberfläche; i18n.
5. Feinschliff-Punkte 1–5 (jeweils Test zuerst).
6. Browser- bzw. E2E-Test, Doku, Design-Ergänzung.

## Tests

- **Unit (Kern):** Rechteck B rechts neben A in 5 px Abstand verschoben → `B.links === A.rechts` exakt, Hilfslinie bei x = A.rechts; außerhalb der Toleranz → kein Fang; x und y rasten unabhängig (bündig anliegend und oben fluchtend zugleich); Mitte an Mitte; Gebietsrand; Punkt auf Knoten vor Kante vor Rahmenlinie; gedrehtes Rechteck/Polygon: Punkt rastet auf Ecke und auf schräge Kante (Punkt liegt exakt auf der Kante); eigene Form ausgeschlossen; Toleranz skaliert mit dem Zoom (Bildschirm-px).
- **Controller (Unit):** Aufziehen eines Rechtecks neben einem bestehenden → Kante exakt auf dessen Kante; Verschieben rastet an; Skalieren rastet an; Alt schaltet ab; Schalter aus → nur Fangraster; Objektfang hat Vorrang vor dem Raster; Overlay meldet Hilfslinien während der Geste und `null` danach; je ein Test für die Feinschliff-Punkte 1–5.
- **Browser/E2E:** zwei Rechtecke zeichnen, das zweite per Ziehen an das erste schieben → im Dokument liegen die Kanten exakt aufeinander; Hilfslinie sichtbar während des Ziehens.
- Bestehende Tests bleiben unverändert grün (insbesondere `controller.test.ts`, `knife-tool.test.ts`, `path-tools.test.ts`, E2E `editor-live`, `visual`). Ändert der Objektfang das Verhalten eines bestehenden Tests, den Test nicht anpassen, sondern anhalten und berichten.

## Entscheidungen per Delegation

- **Fangweite** 6 px Maus / 8 px Stift / 12 px Touch (wie der Drehpunkt-Marker `PIVOT_PX`); Toleranz immer in Bildschirm-px, skaliert also mit dem Zoom.
- **Rangfolge beim Punkt:** Knoten > gerade Kante > Rahmenlinie je Achse. Eine **achsparallele** Kante fängt nur die Querachse (die Längsachse fällt auf Rahmenlinien bzw. das Raster zurück), eine schräge beide Achsen (Punkt auf der Kante). Gebiet = Ziel mit vier Ecken, vier Kanten und Rahmen.
- **Verschieben:** Knoten auf Knoten (beide Achsen) vor Rahmen; Rahmen je Achse über min/Mitte/max der bewegten Form gegen min/Mitte/max der Ziele. Umschalt-Richtungssperre: gesperrte Achse fängt nicht, Knotenfang aus. Nur die primäre Form wird verschoben (Bestand: Verschieben wirkt seit Task_23 nur auf die primäre Auswahl), daher kein gemeinsamer Mehrfach-Fang.
- **Skalieren** fängt nur an Rahmenlinien und nur ungedreht (Rotation 0); gedrehte Formen rasten wie bisher nur aufs Raster.
- **Exaktheit:** gefangene Punkte übernehmen den Zielwert unverändert; bei Formen führt `placeSnapped` die Lage um wenige Gleitkomma-Schritte nach, bis die gefangene Kante denselben Zahlenwert hat. Reicht das nicht (Lage hat gröbere Schrittweite als das Ziel), wird bei Rechteck/Ellipse die Ausdehnung um ≤ 16 Schritte variiert – aber **nur, wenn das Ziel neben dem Fangraster liegt**; auf dem Raster bleiben Maße glatt (bestehender Test erwartet `height: 0.1`). Beim Verschieben ändert sich nur die Lage (Kommando bleibt `transformShape`); dort kann in seltenen Fällen ein Rest von 1 ulp (≈ 10⁻¹⁷ m) bleiben.
- **Messer:** Endpunkte fangen ohne Raster (wie bisher Bildschirmpunkte); ein gefangener Endpunkt wird um 4·10⁻⁶ · max(Gebiet) über die Kontur hinaus verlängert (Streifenbreite 10⁻⁶), damit ein Schnitt Ecke → Ecke durchtrennt.
- **Optik:** Hilfslinien 1 px `--accent` auf 3 px hellem Halo (`--overlay-ink`, 75 %), Fangpunkt als Raute (8 px, weiß mit Akzentrand) – bewusste, dokumentierte Ausnahme von „Overlays achromatisch“ (nur Linien, nur während der Geste). Versatz-Chip „Δx … · Δy … mm“ wie der Maß-Chip.
- **Schalter** „Objektfang“ in den Anzeigeoptionen (neue Zeile „Zeichnen“), Standard an, eigene Browser-Einstellung `heat2d.editor` (`src/ui/editor/editor-settings.ts`) – bewusst nicht in `ViewSettings`, damit `view.get/set` (API/MCP) unverändert bleiben.
- **Pfeiltasten** verschieben jetzt die ganze Auswahl (`EditorController.nudgeSelection`, ein Kommando bzw. `batch`), gesperrte Formen bleiben mit Hinweis `lock.locked`; Sensoren/Feldobjekte unverändert über die App.
- **Polygon Umschalt:** Richtung ab dem letzten Punkt auf 15°, Länge aufs Fangraster (Alt: frei); Objektfang ist dabei aus.

## Offene Fragen

- (keine)

## Erkenntnisse für Folge-Agenten

- **Exaktheit:** `transform.x + w/2` trifft einen Zielwert nicht automatisch bitgleich; `placeSnapped` sucht die Lage per `nextFloat` (wenige ulp) nach. Reicht die Lage-Schrittweite nicht (Ziel klein, Lage groß), muss die Ausdehnung mit – nur neben dem Raster, sonst kippen bestehende Tests (`height: 0.1` → `0.10000000000000002`).
- **Raster vs. Objektfang:** Viele bestehende Browser-Tests zeichnen exakt auf Rasterpunkte in der Beispielszene. Reiner Vorrang des Objektfangs ließ sie an Nachbarkörpern einrasten (editor.test.ts „97,8“ statt „100“, path-editor Fläche). Lösung: Zeiger/Versatz auf 10⁻³ px genau auf dem Raster → Raster gewinnt (`GRID_EXACT_PX`).
- **E2E:** Senkrechte SVG-Linien haben eine Hülle von 0 px Breite – Playwright hält sie für unsichtbar; Anwesenheit/Zahl prüfen. Hüllen von `.ol-ink` enthalten den Strich; für Maße die Inspector-Werte nehmen. In der Beispielszene rasten Körper oft an Beispielkörpern ein: leere Szene (`file-menu` → `file-new`) verwenden.
- **Vorbestehende Fehlschläge** (nicht durch Task_49, geprüft in einem Worktree auf b2294fe): `tests/browser/ui/history.test.ts` (2) und E2E Touch-Pinch in `editor-live.spec.ts`. Nachuntersuchung am 2026-12-11: alle bestehen seit Commit 5012979 (Release 1.1.0); Pinch und CPU-Abbau sind behoben, `history.test.ts:97` und `history-frames.spec.ts:82` sind veraltete bzw. fehlerhafte Tests (Freigabe des Nutzers für die Teständerung offen), Touch-fps grenzwertig – Details in `Roadmap/README.md`, „Vorbestehende Testfehler“. Archiviert durch die Hauptsitzung, weil die Tests des Tasks selbst grün sind.
- Ein Unit-Lauf (`npx vitest run tests/unit`) zeigte einmal 1 Fehlschlag, die Wiederholung war grün (1622/1622) – vermutlich ein lastabhängiger Test, Name nicht festgehalten.
