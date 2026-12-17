# Task_77: Kantenfang beim Nachzeichnen über einem Bild

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_77.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Beim **manuellen** Nachzeichnen eines Fahrzeugfotos mit dem Pfad-Werkzeug (Task_72/73) rasten Punkte und Abschnitte auf Wunsch an der **Kante im Bild** ein („magnetisches Lasso“ wie Live-Wire), damit die Kontur auch ohne Pixelgenauigkeit beim Klicken auf der Karosserie liegt. Auftrag des Nutzers (2026-12-17): „… dass wir wirklich die Kontur vom Fahrzeug auch entweder automatisch machen können oder manuell so gescheit hinzeichnen können.“ Testbilder des Nutzers: `C:\Users\MGasc\Pictures\Screenshots\Screenshot 2026-12-17 181755.png` (weißer Mercedes CLA Shooting Brake vor weißem Haus, 436 × 217 px) und `…\Screenshot 2026-12-17 182548.png` (silberner Ford Tourneo/Transit Custom vor silbergrauer Fassade, Pflaster). **Nicht ins Repo kopieren** (Fremd-/Privatbilder; nur lokale Abnahme). Für Tests synthetische Bilder mit bekannter Sollkontur verwenden (`photo-fixtures.ts` aus Task_46).

## Kontext & Abhängigkeiten

- **Hängt ab von Task_72/73/76** (Pfad-Werkzeug, Bögen, Bildvorlage mit Maßstab). Erkenntnisse lesen.
- **Stand aus Task_76 (2026-12-17):** Bilder lassen sich als Vorlage sperren (`locked`, nicht anklickbar), Maßstab über Bezugsmaß (`scaleImageToReference`, Controller `startImageScale`/`applyImageScale`, API `image.scale`), Vorlagen-Leiste `.ed-template-bar` oben mittig im Feld (Deckkraft, Maßstab, Entsperren) – ein Kantenfang-Schalter könnte dort oder im Pfad-Umschalter sitzen. Bild-Anmerkungen haben **keine Drehung**: Abbildung Bildpixel ↔ Welt achsparallel aus x, y, width, height (Punkt 4 unten entsprechend vereinfachen). Kantenfang sinnvollerweise an das oberste (gesperrte) Bild unter dem Zeiger koppeln.
- **Vorhanden:** Live-Wire im Dialog „Bild nachzeichnen“ (`src/core/trace/livewire.ts`: `prepareWire`, `edgeCost`, `snapAnchor`, `wireRing`; Erkenntnisse in `Roadmap/Archiv/Task_46.md`: Fangweiten in Bildschirmpixeln, Kosten nur im Rechteck um den Streifen rechnen). Wiederverwenden.
- Abgrenzung zu Task_78 (automatische Erkennung besser machen).

## Umfang

1. **Kantenfang-Schalter** im Umschalter des Pfad-Werkzeugs (nur sichtbar, wenn der Zeiger über einer Bild-Anmerkung liegt bzw. ein Bild in der Szene ist; Empfehlung Kürzel **M** = magnetisch, Alt schaltet für einen Klick ab).
2. **Linien-Modus mit Kantenfang:** der Abschnitt zwischen zwei Klicks folgt dem Live-Wire-Weg entlang der Bildkante (Vorschau live am Zeiger); übernommen wird der Weg vereinfacht als Spline-Kette bzw. Polygonzug (Toleranz in Bildpixeln, Empfehlung `vectorizeContour` mit Detail 1 px). Der Klickpunkt selbst rastet per `snapAnchor` an die nächste starke Kante.
3. **Spline-/Bogen-Modus:** Passpunkte rasten per `snapAnchor` an die Kante (ohne Live-Wire-Weg).
4. **Koordinaten:** Bildpixel ↔ Weltkoordinaten über die Lage/Größe/Drehung der Bild-Anmerkung (gleiche Abbildung wie beim Import aus dem Dialog, `imageMatrix` in `src/core/scene/import/outlines.ts`).
5. **Leistung:** Vorbereitung (Kantenkosten) einmal je Bild und Arbeitsgröße cachen; Vorschau ≤ 16 ms je Mausbewegung auf 1024-px-Bildern (messen und im Task festhalten).

## Research vorab

Kein eigener Research nötig (Live-Wire aus Task_46). Vorher `Roadmap/Archiv/Task_45.md`, `Task_46.md` (Erkenntnisse) und `docs/research/` zu Task_45/46 lesen.

## Tests

- Unit: synthetisches Bild (Fahrzeugsilhouette aus `photo-fixtures.ts` auf texturiertem Grund) – Klickpunkte mit 4 px Fehler → eingerastete Punkte ≤ 1 px von der Sollkontur; Live-Wire-Abschnitt zwischen zwei Klicks: mittlerer Abstand zur Sollkontur ≤ 1 px, maximal ≤ 2 px; Abbildung Bildpixel → Welt bei gedrehtem und skaliertem Bild gegen analytische Matrix.
- Controller-Test: Kantenfang an/aus, Alt-Klick ohne Fang, Bild wird nie ausgewählt.
- E2E: synthetisches Bild laden, mit Kantenfang nachzeichnen, Körperfläche gegen Sollfläche (≤ 2 %).
- Lokale Abnahme (nicht im CI): beide Nutzerbilder von Hand mit Kantenfang nachzeichnen, Bildschirmfoto in den Task.
- Task-Testbefehl: beim Anlegen der Tests hier eintragen.

## Entscheidungen per Delegation

(beim Abarbeiten eintragen)

## Offene Fragen

- keine (Empfehlungen oben übernehmen).

## Erkenntnisse für Folge-Agenten

(beim Abschluss eintragen)
