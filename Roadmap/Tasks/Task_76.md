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
- Task-Testbefehl: neue Testdateien einzeln; beim Anlegen hier eintragen.

## Entscheidungen per Delegation

(beim Abarbeiten eintragen)

## Offene Fragen

- keine (Empfehlungen oben übernehmen).

## Erkenntnisse für Folge-Agenten

(beim Abschluss eintragen)
