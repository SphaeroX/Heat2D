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
- Task-Testbefehl: `npx vitest run tests/unit/core/trace tests/unit/ui/editor/path-magnet.test.ts tests/unit/ui/editor/image-template.test.ts tests/unit/ui/editor/path-tool.test.ts tests/unit/ui/editor/path-shortcuts.test.ts tests/unit/ui/editor/shortcuts.test.ts tests/unit/ui/theme` und `npx playwright test tests/e2e/path-magnet.spec.ts tests/e2e/image-template.spec.ts tests/e2e/path-tool.spec.ts tests/e2e/trace-photo.spec.ts --project=app` (Screenshot mit `HEAT2D_E2E_SHOTS=<Ordner>` → `app-kantenfang.png`).

## Testergebnis (2026-12-17)

- Vitest: 22 Dateien, 337 Tests grün (neu: `tests/unit/core/trace/edge-snap.test.ts` 13, `tests/unit/ui/editor/path-magnet.test.ts` 10). Playwright `--project=app`: 6 grün (neu `path-magnet.spec.ts`). `npm run check` 0 Fehler, `npx biome check --line-ending=lf` auf den geänderten Dateien (bzw. `crlf` für `icons.ts`) sauber.
- Rast (Szene C, 8 Proben, Klick 4 px außen/innen): alle ≤ 1 px von der Sollkontur; Stufenkante Teilpixel ≤ 0,25 px. Live-Wire-Abschnitt (5 Fälle Szene C, 1 Fall Szene D): mittlerer Abstand ≤ 1 px, größter ≤ 2 px (auch mit Toleranz 1 px statt 0,5 px geprüft). Controller: Umriss ums Auto mit 17 Klicks 3 px daneben → 54 Knoten, Fläche 0,04 % über der Sollfläche. E2E: Fläche aus dem SVG-Pfad ≤ 2 % (bestanden).
- **Leistung** (Node, Szene C auf 1024 × 416 vergrößert): Vorbereitung 131–139 ms (einmal je Bild), Vorschau je Mausbewegung im Mittel 0,3–0,37 ms, max 1,7–2,2 ms (Anker vorn am Dach, Zeiger über 160 px Dach in 4-px-Schritten) – weit unter 16 ms, kein Worker nötig.

## Abnahme mit den Nutzerbildern (lokal, 2026-12-17)

Skript außerhalb der Suite (Playwright gegen den Dev-Server 5173, Bild eingefügt, als Vorlage gesperrt, herangezoomt auf ≈ 2 Bildschirmpixel je Bildpixel (Kombi 2,24), P, M, Klicks nach Augenmaß etwa alle 25–60 Bildpixel, Schluss am Start). Bilder und Ergebnisbilder bleiben lokal (Scratchpad), kein Bildschirmfoto mit Nutzerfoto im Repo; `docs/screens/task77-kantenfang.png` zeigt das synthetische Auto aus dem E2E.

- **Kombi (weiß vor weißem Haus, 436 × 217 px), nur Kantenfang, 24 Klicks → 85 Knoten:** Front, Motorhaube, A-Säule, vorderes Dach, Heck, Schweller und Vorderrad liegen sauber auf der Kante (≈ 1–2 Bildpixel). **Nicht sauber:** hinteres Dach vor der weißen Hauswand – der Weg folgt der dunklen Fensteroberkante statt der Dachkante (bis ≈ 6–8 Bildpixel innen); an zwei Klickpunkten dort kleine Zacken (Punkt rastet aufs Dach, Weg kommt vom Fenster). Hinterrad: der Weg schneidet die Reifenrundung unten/vorn ab (≈ 5 px), weil der Reifen vor dem dunklen Schattenboden kaum Kante hat und der Felgenrand stärker ist.
- **Kleinbus (silber vor grauer Fassade, 528 × 235 px), nur Kantenfang, 26 Klicks → 126 Knoten:** Front, Windschutzscheibe, hinteres Dach, Heck und Schweller sauber. **Nicht sauber:** vorderes Dach (x ≈ 235–330) folgt der Fensteroberkante statt der Dachkante (≈ 7 px), beide Räder unten: Weg schneidet über die Felge statt um den Reifen (vorn ≈ 8–10 px, hinten ≈ 5–7 px); kleine Zacken am Stoßfänger vorn unten (3–5 px).
- **Mit Alt-Klicks an Dach und Radunterseiten** (Kombi 31 Klicks, davon 13 mit Alt → 70 Knoten; Kleinbus 32 Klicks, 12 mit Alt → 92 Knoten): beide Silhouetten liegen rundum auf der Kontur (≈ 1–2 Bildpixel; Räder als Polygon, Stoßfänger vorn am Kleinbus mit kleinen Zacken). **Bewertung:** Der Kantenfang allein reicht für Weiß-vor-Weiß-Dächer und Reifen vor Schatten nicht; mit Alt-Klicks an diesen Stellen gelingt eine saubere Kontur in wenigen Minuten. → Task_79 ist damit umsetzbar (Konturen mit Kantenfang + Alt-Klicks; Radunterseiten besser als Bogen), Task_78 bleibt für die automatische Lösung.

## Entscheidungen per Delegation

- **Standard aus**, Schalter **Kantenfang** im Pfad-Umschalter (eigener `.segmented`-Block in `.ed-path-row`), nur sichtbar, wenn die Szene ein eigenes Bild (`data:image/…`) enthält; Kürzel **M** nur im Pfad-Werkzeug mit eigenem Bild (sonst bleibt M die Materialdarstellung) – Empfehlung des Tasks übernommen, Konflikt mit M = Material so aufgelöst.
- **Alt-Klick** = ohne Fang **und** gerade Strecke (wie Alt für Objektfang/Raster); **Umschalt** (15°) ebenfalls ohne Fang und ohne Weg.
- **Kantenfang vor Objektfang und Raster;** findet er keine Kante (Gradient < ¼ des 98-%-Quantils), gelten Objektfang und Raster wie bisher.
- **Fangweite** 6 / 8 / 12 Bildschirmpixel (Maus / Stift / Touch, wie Objektfang), in Bildpixel umgerechnet (Task_46: Fangweiten in Bildschirmpixeln).
- **Rast-Regel neu** (`EdgeSnapper.snap`, nicht `snapAnchor`): nächster Pixel mit ≥ ½ des Gradientenmaximums im Umkreis, höchstens zwei Schritte zum Maximum, Teilpixel per Parabel – `snapAnchor` (globales Maximum) sprang auf stärkere Nachbarkanten (Horizont, Fenster).
- **Übernahme als Polygonzug** (Zwischenpunkte als Linienabschnitte, Toleranz 1 Bildpixel RDP, Empfehlung „Detail 1 px“), nicht als Spline-Kette – Knick bleibt Standard, Ergebnis bei reinen Linien ein Polygon. Rücktaste nimmt den ganzen Abschnitt zurück; der Klick auf den Startpunkt schließt ebenfalls entlang der Kante (Enter/Doppelklick gerade).
- **Bild:** oberstes Bild (gesperrt oder frei, vorn oder hinten) unter dem Zeiger; Weg nur, wenn letzter Punkt und Zeiger über demselben Bild liegen. **Keine Drehung** (Bild-Anmerkungen haben keine), Abbildung achsparallel.
- **Pixel über Host-Dienst** `imagePixels(src)`: App dekodiert asynchron auf 1024 px (höchstens vier Bilder), Vorabdekodieren sobald Kantenfang im Pfad-Werkzeug an ist; Controller hält zwei `EdgeSnapper`. Kein Worker (Messung 0,3 ms je Bewegung).
- **Keine API-/MCP-Änderung** (reines Zeichenwerkzeug; Skripte setzen Punkte ohnehin exakt). Neues Icon `magnet`.

## Offene Fragen

- keine (Empfehlungen oben übernehmen).

## Erkenntnisse für Folge-Agenten

- **Kern:** `src/core/trace/edge-snap.ts` (`EdgeSnapper` mit `snap`/`path`, `imageToWorld`/`worldToImage`, `simplifyPolyline` RDP). `livewire.ts` exportiert jetzt `refine` (mit `closed`, Standard true → bitgleich) und `sample`. Wegekarte je Anker wird lazy ausgebreitet und wiederverwendet – deshalb ist die Vorschau billig (0,3 ms), die Vorbereitung (≈ 140 ms bei 1024 px) fällt einmal je Bild an.
- **Controller:** `magnet`, `setMagnet`, `toggleMagnet`; `magnetPoint(p)` (Spline/Bogen/Linie), `magnetWire(a, b, alt)`; Zwischenpunkte als `DraftPoint` mit `wire: true` (Rücktaste nimmt sie mit); Overlay `wire` (Bildschirm, letzter Punkt → Zeiger). Host-Dienst `imagePixels(src)` optional – ohne ihn kein Fang.
- **Stolpersteine:** Probepunkte für Tests nicht dort, wo im Hintergrund eine zweite Kante gleich weit weg liegt (Horizont y = 150 in Szene C, Fassadenende x = 300, Fensterkanten) – sonst ist die Rast mehrdeutig. In E2E/Skripten liegen Pfade der Formen in Koordinaten der Overlay-SVG (`ownerSVGElement.getBoundingClientRect()` addieren), und nach dem Schließen ändert sich die Feldbreite (Inspector) – Bildlage relativ zum Feld vergleichen. Zoomen im Skript mit „+“, Mausrad über einem Bild kam nicht an.
- **Grenze für Task_78/79:** Live-Wire bevorzugt die stärkste Kante – bei Weiß/Silber vor hellem Grund die Fensteroberkante statt der Dachkante, an Reifen vor Schatten den Felgenrand. Ein richtungs- oder seitenbewusster Kostenterm (Mortensen–Barrett: Gradientenrichtung, Innen-/Außenfarbe) oder eine Maske (Task_78) wären die Abhilfe; manuell helfen Alt-Klicks.
- **Docs:** user-guide.md/.en.md (en hat jetzt auch Task_72–76), design.md (Kantenfang, Icon), architecture.md (Zeile edge-snap), testing.md.
