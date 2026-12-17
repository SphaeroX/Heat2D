# Task_76: Über eine Bildvorlage nachzeichnen

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_76.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Der Nutzer lädt ein Bild (z. B. Seitenansicht eines Fahrzeugs) und zeichnet die Form mit den Werkzeugen aus Task_72–75 (Linie, Spline, Bogen, Abrunden, Wand) **von Hand darüber nach**. Auftrag des Nutzers (2026-12-17): „Vergiss nicht, dass, wenn ich ein Bild reinlade und die Form mit reinzeichne, was ich beschrieben habe.“ Abgrenzung: Die automatische Erkennung („Bild nachzeichnen …“, Pinsel, Nachfahren im Dialog) gibt es schon – hier geht es um das manuelle Zeichnen im Feld über dem Bild.

## Kontext & Abhängigkeiten

- **Task_72** stellt bereits sicher, dass Klicks der Zeichenwerkzeuge über einem Bild Punkte setzen und das Bild nicht auswählen (Grundanforderung). Dessen Erkenntnisse lesen.
- **Task_73–75:** Bogen, Verrundung, Wand – alle müssen über einem Bild genauso funktionieren. Verrundung (Task_74) läuft über den Inspector und ist vom Bild unabhängig; Knotenklicks (auch Umschalt-Klick zur Mehrfachauswahl) gehen in `down()` vor der Bildauswahl (`nodeDown` vor `annotationAt`) – im Controller-Test mit Bild vorn/hinten noch absichern. Bogen (Task_73) ist über Bild vorn/hinten im Controller geprüft (`tests/unit/ui/editor/path-arc.test.ts`, Doppelklick auf den Durchgangspunkt schließt mit dem Bogen); Durchgangspunkt-Marker und Radius-Chip liegen in der Entwurfsebene über den Bildern.
- **Stand aus Task_75 (Wand, 2026-12-17):** „Als Wand beenden“ (Umschalt+Enter, Umschalt-Doppelklick, Knopf in der Leiste unten) ist über Bild vorn/hinten im Controller geprüft (`tests/unit/ui/editor/path-wall.test.ts`, Bild unverändert und nicht gewählt); die Wand-Vorschau `.ol-wall` liegt in der Entwurfsebene über den Bildern. Die Leiste `.ed-path-bar` enthält jetzt eine Zeile Umschalter + Wand-Gruppe (Dicke, Lage, Enden) – beim Punkt „Deckkraft schnell ändern“ beachten, dass dort wenig Platz bleibt (Zeile bricht um). Wände sind Pfadformen aus Strecken; „Körper halbtransparent“ (Umfang 4) gilt für sie genauso.
- **Bilder:** Anmerkungen `kind: "image"` mit `layer` back/front (`src/core/scene/annotations.ts`, `src/ui/editor/controller.ts`: `annotationAt`, `pickAnnotation`; Zeichnen `src/render/annotation-draw.ts`). Inspector für Bilder (Deckkraft, „Umrisse erkennen …“, „In Körper umwandeln“ bei SVG).

## Umfang

1. **Bild als Vorlage:** im Inspector eines Bilds Schalter **Als Vorlage sperren** (nicht anklickbar/verschiebbar, auch nicht mit dem Auswahlwerkzeug; Entsperren über Ebenen-/Objektliste oder Inspector). Falls die Sperre ein neues Feld braucht: optional mit Standardwert, `docs/scene-format.md` anpassen.
2. **Deckkraft schnell ändern** während des Zeichnens (Regler im Inspector vorhanden – prüfen, ob er erreichbar bleibt, wenn ein Zeichenwerkzeug aktiv ist; sonst kleiner Regler in der Werkzeugleiste, solange ein Bild in der Szene ist).
3. **Maßstab setzen:** im Inspector des Bilds **Maßstab über Bezugsmaß** – zwei Punkte im Bild anklicken (z. B. Radmitte zu Radmitte = Radstand), wahre Länge eingeben, das Bild wird um den Mittelpunkt der beiden Punkte skaliert (Seitenverhältnis bleibt). Eine Undo-Stufe.
4. **Körper über dem Bild sichtbar:** beim Nachzeichnen sollen gezeichnete Körper das Bild nicht vollständig verdecken (Empfehlung: Option „Körper halbtransparent, solange ein Vorlagenbild in der Szene ist“ oder Hinweis auf Bildebene „front“ mit Deckkraft) – Entscheidung festhalten.
5. **Prüfung aller Werkzeuge über dem Bild:** Pfad (Linie/Spline/Bogen), Rechteck, Ellipse, Freihand, Messer, Knotenbearbeitung, Verrundung, Wand – jeweils mit Bild hinten und vorn.

## Research vorab

Keiner nötig.

## Umsetzungsschritte

1. Tests zuerst: Controller-Tests mit Bild-Anmerkung (hinten/vorn, gesperrt/frei) für jedes Zeichenwerkzeug; Maßstabsfunktion als reine Funktion (`scaleImageToReference(annotation, a, b, length)`).
2. Sperre, Maßstab, Deckkraft-Zugriff, Sichtbarkeit umsetzen.
3. E2E: Bild laden (Test-PNG aus `tests/fixtures` oder neu anlegen), Maßstab setzen, Form mit Linie + Spline darüber zeichnen, Körper entsteht, Bild unverändert.
4. Doku: `docs/user-guide.md` (Abschnitt „Über ein Bild nachzeichnen“), `docs/design.md`, ggf. `docs/scene-format.md`, `docs/api.md`.

## Tests

- Unit: Maßstab – Bild 1000 px breit, zwei Punkte 400 px auseinander, Länge 2,7 m → Bildbreite 6,75 m (relativ ≤ 1e-12), Mittelpunkt der Bezugspunkte bleibt an Ort und Stelle; gesperrtes Bild wird von `annotationAt` im Auswahlwerkzeug nicht getroffen; jedes Zeichenwerkzeug über dem Bild erzeugt seine Form, Bild unverändert.
- E2E wie oben.
- Task-Testbefehl: `npx vitest run tests/unit/core/scene/image-template.test.ts tests/unit/ui/editor/image-template.test.ts tests/unit/api/image-template-api.test.ts` und `npx playwright test tests/e2e/image-template.spec.ts` (dazu wegen Katalog/Doku: `npx vitest run tests/unit/api/api.test.ts tests/unit/api/api-doc.test.ts tests/unit/mcp/server.test.ts`).
- **Ergebnis (2026-12-17):** 64 Task-Tests grün (7 Kern, 54 Controller, 3 API), E2E grün; zusätzlich gegengeprüft `tests/unit/ui/editor`, `tests/unit/ui/i18n`, `tests/unit/ui/theme`, `tests/unit/api/*` (549 Tests grün), E2E `annotations.spec.ts`, `path-tool.spec.ts` grün; `npm run check` 0 Fehler, Biome auf den geänderten Dateien sauber.

## Entscheidungen per Delegation

- **Sperre als Feld:** `locked?: boolean` an Bild-Anmerkungen (optional, fehlt = frei; Entsperren entfernt das Feld). `annotationAt` überspringt gesperrte Bilder in beiden Ebenen → weder Auswahl noch Verschieben (auch Pfeiltasten: Hinweis `template.locked`), Klicks gehen an Werkzeug bzw. Körper darunter. Rechnung unberührt.
- **Entsperren ohne Objektliste:** Da gesperrte Bilder nicht anklickbar sind und es keine Ebenen-/Objektliste gibt, erscheint oben mittig im Feld die **Vorlagen-Leiste** (solange ein gesperrtes Bild existiert): Deckkraft-Regler, „Maßstab …“, „Entsperren“. Bei mehreren gesperrten Bildern bedient sie das oberste.
- **Deckkraft während des Zeichnens:** Der Inspector-Regler bleibt beim Werkzeugwechsel erreichbar (Auswahl bleibt), verschwindet aber, sobald eine neue Form gewählt ist – daher der Regler in der Vorlagen-Leiste (Ziehen = Vorschau, Loslassen = ein Kommando), nicht in der ohnehin vollen Pfad-Leiste unten.
- **Maßstab über Bezugsmaß:** reine Funktion `scaleImageToReference(image, a, b, length)` (Streckung um den Mittelpunkt der Bezugspunkte). Im Controller Modus `startImageScale(id)` → zwei Klicks **ohne Fang** (exakt unter dem Zeiger, auch über gesperrten Bildern, dritter Klick beginnt neu, Esc bricht ab) → Länge unten im Feld (in m, vorbelegt mit dem gemessenen Abstand, Enter/Übernehmen) → `applyImageScale(length)` = ein `updateAnnotation` (eine Undo-Stufe). API: `image.scale` (ax, ay, bx, by, length).
- **Sichtbarkeit (Umfang 4):** Liegt eine gesperrte Vorlage **hinten**, werden Feld (0,45) und Materialebene (0,5) automatisch durchscheinend (`is-template`) – kein eigener Schalter. Eine Vorlage **vorn** liegt ohnehin über den Körpern; dort regelt man die Deckkraft in der Leiste. Nicht gespeichert (reine Anzeige).
- **Prüfung aller Werkzeuge:** Controller-Matrix 11 Werkzeuge × Ebene hinten/vorn × gesperrt/frei; alle waren dank Task_72–75 schon bildfest – kein Produktivcode für die Werkzeuge selbst nötig.

## Offene Fragen

- keine (Empfehlungen oben übernehmen).

## Erkenntnisse für Folge-Agenten

- **Kern:** `scaleImageToReference` in `src/core/scene/annotations.ts`; Feld `locked` in `types.ts`/`validate.ts`/`AnnotationChanges`. Bild-Anmerkungen haben **keine Drehung** (nur x, y, width, height mittig) – Task_77 kann die Abbildung Bildpixel ↔ Welt achsparallel ansetzen.
- **Controller:** `startImageScale(id)`, `imageScale` (Welt-Punkte), `applyImageScale(length)`, Overlay `imageRef` (Bildschirm, Testid `image-ref`); der Modus läuft in `down()`/`move()` vor allen Werkzeugen (wie `outletId`), `cancel()`/`busy` kennen ihn. Muster für weitere „zwei Klicks im Feld“-Modi.
- **App:** `templateImage` (oberstes gesperrtes Bild aus `shown`), Vorlagen-Leiste `.ed-template-bar` oben mittig; die Bezugsmaß-Leiste ersetzt solange die Pfad-Leiste unten (gleiche Klassen `.ed-path-bar`/`.ed-path-wall`). Eingabe der Länge als `<form>`: Enter in `UnitInput` committet (Wert) und löst danach den Submit aus.
- **E2E:** Bilder über `insert-image-file` mit `setInputFiles` (Buffer aus einem im Browser gezeichneten Canvas) laden; das Bild ist danach ausgewählt (Inspector sichtbar). Range-Eingaben lassen sich mit `fill("0.5")` setzen.
- **Zeilenenden:** `git stash`/`pop` schreibt die Arbeitskopie mit CRLF neu – danach scheitern die Design-Kopie-Tests (`design-copy*.test.ts` vergleichen `editor.css` wörtlich mit dem LF-Entwurf). Geänderte Dateien wieder auf LF bringen (Inhalt in Git unverändert).
- Sichtprüfung mit den echten Nutzerbildern nicht gemacht (nur synthetisches Fahrzeug-PNG im E2E, Bildschirmfoto geprüft); bei Task_77 lokal nachholen.
