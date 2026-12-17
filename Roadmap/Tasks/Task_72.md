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
- Task-Testbefehl: `npx vitest run tests/unit/core/scene/mixed-path.test.ts tests/unit/ui/editor` sowie die neue E2E-Datei einzeln (`npx playwright test tests/e2e/<datei>`); Pfade beim Anlegen der Tests hier eintragen.

## Entscheidungen per Delegation

(beim Abarbeiten eintragen)

## Offene Fragen

- keine (Empfehlungen oben übernehmen, Entscheidungen hier dokumentieren).

## Erkenntnisse für Folge-Agenten

(beim Abschluss eintragen)
