# Task_44: SVG-Import als Formen

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_44.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Nutzer laden eine SVG-Datei (z. B. die Seitenansicht eines Autos) und übernehmen deren Flächen als **echte, rechnende Körper**: Pfadformen mit Material, Rolle und Anfangstemperatur, gerastert und gelöst wie jede gezeichnete Form – nicht nur als Bild wie seit Task_34. Die Übernahme (Einpassen, Maßstab und Einheiten, Materialwahl, Vorschau, Vereinfachung, ein Undo-Schritt) ist ein **eigenständiger, wiederverwendbarer Schritt**, den Task_45 (Konturerkennung aus Pixelbildern) unverändert mitbenutzt.

## Kontext & Abhängigkeiten

- **Voraussetzung:** Task_43 archiviert (alle Vorgänger erledigt).
- **Herkunft:** Wunsch des Nutzers (2026-12-04), kein Energy2D-Abgleich. Lizenzgrenze: kein Energy2D-Quelltext, keine Energy2D-Beispieldateien; `reports/` und `research_notes/` nur lesen. Test-SVGs werden **selbst geschrieben** (keine Dateien aus dem Netz).
- **Task_23 (Pfadformen):** Zielmodell `{ kind: "path", contours }` mit kubischen Bézierkanten, Füllregel **gerade-ungerade**, Löcher und mehrere Teile in einer Form (`src/core/scene/types.ts`, `path.ts`). Grenzen aus `path.ts`: `MAX_CONTOURS = 64`, `MAX_PATH_NODES = 2048` je Form; `validatePath` lehnt Selbstüberschneidung und sich schneidende/überdeckende Konturen ab. `create.ts` `pathFromWorldContours` legt Knoten um die Hüllmitte. `boolean.ts` ist die **einzige Stelle mit clipper2-ts** (Zerlegung → Clipper → Kurvenrückgewinnung mit Kreuzungstabelle, `groups`, `groupToPath`); `fit.ts` hat Ramer–Douglas–Peucker (`simplifyRdp`) und Kurvenanpassung nach Schneider (`fitCubics`). Aufarbeitung [`docs/research/Task_23-freiform-splines.md`](../../docs/research/Task_23-freiform-splines.md) (Flächenorakel Abschnitt 2, Bézier-Kreis A(k) Abschnitt 2.4, Boolesche Operationen Abschnitt 6, Gültigkeit 7.3), Erkenntnisse in `Roadmap/Archiv/Task_23.md`.
- **Task_34 (Bilder im Feld):** SVG lässt sich bisher nur als Anzeige-Objekt einfügen (`src/core/scene/annotations.ts`, Daten-URL `image/svg+xml`, ≤ 8 Mio. Zeichen, Einfügen-Flyout „Bild aus Datei …“ in `App.svelte`, `AnnotationInspector.svelte`); die Rechnung ändert sich dadurch nicht. Dieser Task ändert daran nichts, bietet aber einen Weg von dort zu Körpern (siehe Umfang).
- **Koordinaten:** SVG hat y nach unten, das Rechengebiet `[0, width] × [0, height]` hat den Ursprung unten links und y nach oben (`docs/scene-format.md`). Formen in Zeichenreihenfolge, spätere liegen oben – das entspricht der SVG-Malreihenfolge.
- **Kommando-API:** `src/api/catalog.ts` (generierte Doku `docs/api.md`, MCP 1:1 aus dem Katalog). Vorbilder: `shape.add` mit `contours`, `shape.union/split`, `image.add`. Array-Parameter immer mit beschriebenem `items` (Stolperstein aus Task_34).
- **Task_45 (Konturerkennung aus Pixelbildern)** baut auf diesem Task auf: Umrisse eines Fotos → Konturen → **dieselbe Übernahme-Pipeline und derselbe Dialog**. Schnittstelle siehe Umsetzungsschritt 2; Task_45 wird hier nicht beschrieben oder geändert.
- **Design:** Neue Bedienelemente zuerst im Artefakt `docs/design/haupt-editor.html` (wörtlicher CSS-Block, per Test geprüft) und in `docs/design.md` ergänzen; Gestaltungswerte nur aus Tokens, Feld-Overlays (Vorschau-Umrisse) achromatisch. Dialog aus vorhandenen Bausteinen (`.ed-scrim`, `.dialog`, `.field-row`, `.segmented`, `.select`, `.btn--primary`). Design-Entscheidungen sind an den Agenten delegiert (Nutzer, 2026-12-03); Abnahme mit der Durchsicht am Ende.

## Umfang

**Gehört dazu:**

- **SVG-Leser (rein, ohne DOM, in `src/core/`):** Elemente `svg`, `g`, `path`, `rect` (auch `rx`/`ry`), `circle`, `ellipse`, `polygon`, `polyline`, `line` (nur als Strich), `defs` + `use` (nur lokale Verweise `#id`, mit Tiefen- und Zyklusschranke). Pfadbefehle vollständig: `M L H V C S Q T A Z`, absolut und relativ, Kurzschreibweisen der Zahlen (`1.5.5`, `-1e-3`, Flags ohne Trenner). Quadratische Kurven exakt als kubische, elliptische Bögen als kubische Teilbögen (≤ 90°, Fehlerschranke dokumentiert).
- **Transformationen:** `transform` an allen Ebenen (`matrix`, `translate`, `scale`, `rotate` mit Zentrum, `skewX`, `skewY`, Verkettung), `viewBox` mit `preserveAspectRatio` und `x`/`y`/`width`/`height` am äußeren `svg`, verschachtelte `svg`. Affine Abbildung exakt auf Bézier-Kontrollpunkte (Bögen zuerst in kubische Teilbögen, dann abbilden).
- **Einheiten:** `px` (1/96 in), `mm`, `cm`, `in`, `pt`, `pc`, einheitenlos (= px), `%` am äußeren `svg` nur gegen die `viewBox`. Hat die Datei absolute Maße, ist „wahre Größe“ möglich.
- **Füllung und Strich:** Präsentationsattribute und `style`-Attribut (`fill`, `fill-rule` evenodd/nonzero inkl. Vererbung, `stroke`, `stroke-width`, `display:none`, `visibility:hidden`, `opacity` 0 = weglassen). Flächen mit `fill-rule` werden über clipper2-ts in die Heat2D-Darstellung (gerade-ungerade, überschneidungsfrei, Löcher/Teile) überführt. Nur-Strich-Elemente (`fill="none"`): geschlossene wahlweise **als Fläche füllen** oder **als Wand mit Strichbreite** (Konturversatz wie `offsetContours`), offene nur als Wand oder weglassen – Wahl im Dialog.
- **Gruppierung für Materialien:** Eingangsflächen werden nach Füllfarbe (bzw. Element-`id`/Gruppe) zu Gruppen zusammengefasst; je Gruppe Material (aus Szene oder Bibliothek), Rolle (Standard keine) und Anfangstemperatur wählbar. Je Gruppe wahlweise **eine mehrteilige Form** oder **eine Form je Teil**. Zeichenreihenfolge bleibt die der SVG.
- **Wiederverwendbare Übernahme-Pipeline** (Kern, rein) für beliebige Konturquellen: Füllregel normalisieren, Splitter/zu kleine Teile entfernen, vereinfachen (Toleranz in m bzw. Zellweiten, Kurven erhalten wo möglich), Grenzen `MAX_CONTOURS`/`MAX_PATH_NODES` einhalten (sonst je Teil aufteilen oder mit Meldung abweisen), einpassen/skalieren (y-Spiegelung), Material zuweisen, **ein Batch-Kommando = ein Undo-Schritt**. Liefert vorab einen Plan mit Kennzahlen und Warnungen für die Vorschau.
- **Einpassen und Maßstab:** (a) ins Gebiet einpassen mit Rand (Standard), (b) wahre Größe aus SVG-Einheiten, (c) Bezugsmaß „Breite (oder Höhe) der Zeichnung = … m“ (z. B. Autolänge 4,5 m); dazu Lage (Mitte/Boden des Gebiets oder Punkt) und Seitenverhältnis immer erhalten. Liegt das Ergebnis außerhalb des Gebiets: Warnung, kein stilles Abschneiden.
- **Vorschau im Dialog:** Umrisse in Gebietskoordinaten über dem Gebietsrahmen mit Zellraster-Hinweis (Zellweite), Gruppenfarben nur in der Liste, Kennzahlen (Formen, Knoten, Teile, kleinste Strukturbreite gegen Zellweite), Warnungen (ignorierte Elemente mit Anzahl, Teile dünner als eine Zelle, Grenzen erreicht, Teilen-Link wird lang).
- **Bedienung:** Einfügen-Flyout „Formen aus SVG …“, Datei-Menü „Importieren → SVG als Körper …“, Ziehen einer `.svg` aufs Feld fragt „Als Bild“ / „Als Körper“; im `AnnotationInspector` bei SVG-Bildern „In Körper umwandeln“ (öffnet denselben Dialog mit der Daten-URL, Lage und Größe des Bilds als Vorgabe).
- **API/MCP:** `shape.importSvg` (SVG-Text, Maßstab/Einpassen, Material je Gruppe, Vereinfachung, Strich-Modus, `dryRun` liefert nur den Plan) und `shape.importOutlines` (generische Konturen in Weltkoordinaten oder Quelleinheiten mit Gruppenschlüssel – Einstiegspunkt für Task_45 und Skripte). Rückgabe: neue IDs, Warnungen, Kennzahlen.
- **Sicherheit:** Text-Parser ohne Ausführung, keine externen Verweise (`href`/`xlink:href` nur `#id`), keine DTD/Entitäten (Datei mit `<!DOCTYPE … [` oder `<!ENTITY` abweisen), Schranken für Dateigröße, Elementzahl, Verschachtelungstiefe, Pfadbefehle und `use`-Auflösung; Fehlertexte ohne Dateiinhalt.
- Physik unberührt: importierte Formen sind gewöhnliche Pfadformen (Format v1 ohne Versionssprung, keine neuen Felder im Szenenformat nötig).

**Gehört nicht dazu:**

- `text`/`tspan`, Schriften, Verläufe und Muster als Materialverlauf (Fläche mit Verlauf zählt als gefüllt, Gruppe „Verlauf“), `filter`, `mask`, `clipPath`, `marker`, eingebettete `image`, `foreignObject`, Animation, Skripte, CSS-`<style>`-Blöcke mit komplexen Selektoren (siehe Offene Fragen), Strichenden/-muster (`stroke-dasharray`).
- SVGZ, PDF, DXF, EPS und andere Vektorformate (eigener Task bei Bedarf).
- SVG laden aus dem Netz (nur lokale Datei, Ziehen, Daten-URL aus der Szene).
- Export von Formen als SVG (nur als Test-Hilfe für die Rundreise).
- Konturerkennung aus Pixelbildern (Task_45) und automatische Materialerkennung aus Farben.
- Gebiet automatisch an die Zeichnung anpassen (Gebietsgröße bleibt; Warnung, wenn es nicht passt).

## Research vorab

- **Zu klärende Fragen:**
  1. **Parser selbst oder Bibliothek?** Kandidaten für XML (z. B. `fast-xml-parser`, `saxes`, `txml`) und Pfaddaten (z. B. `svgpath`, `svg-path-parser`, `path-data-parser`) gegen eigenen kleinen Tokenizer abwägen: Lizenz (MIT/BSD/BSL-kompatibel, Eintrag in `THIRD_PARTY_LICENSES.md`), Größe (bundlephobia, gzip), Abhängigkeiten, Pflege, Verhalten bei DTD/Entitäten, Lauf in Node (Unit-Tests) ohne `DOMParser`. `DOMParser` ist im Kern verboten (kein DOM in `src/core/`); prüfen, ob er im UI als Vorstufe sinnvoll wäre (eher nein: Tests in Node).
  2. **Bögen → Bézier:** Endpunkt- in Mittelpunkt-Parametrisierung nach SVG 1.1 Anhang F.6 (Radien-Korrektur bei zu kleinem Radius, Flags), Aufteilung in Teilbögen ≤ 90°, Kontrollpunktfaktor 4/3·tan(Δθ/4); Fehlerschranke herleiten und mit A(k) aus Task_23 Abschnitt 2.4 abgleichen.
  3. **Füllregel → Löcher/Teile:** nonzero und evenodd über clipper2-ts (`FillRule.NonZero/EvenOdd`, Union mit sich selbst) in überschneidungsfreie Außen-/Innenkonturen; wie bleiben Kurven erhalten (vorhandene Kurvenrückgewinnung aus `boolean.ts` mit Z-Marken wiederverwenden, nötige Exporte)? Verhalten bei sich berührenden Konturen, kollinearen Kanten, Splittern; Schwelle für „zu klein“ (Fläche, Breite relativ zur Zellweite).
  4. **Überdeckung zwischen Elementen:** reicht die Zeichenreihenfolge (spätere Form liegt oben, Rasterung „oberste gewinnt“ – im Rasterkern nachprüfen), oder sollen untere Flächen um obere gekürzt werden (sauberere Materialgrenzen, weniger Überdeckung)? Auswirkung auf Rasterung, Strahlung (Flächenstücke an verdeckten Kanten) und Teilen-Link-Länge.
  5. **Vereinfachung:** Knotenreduktion mit garantierter Hausdorff-Schranke für Bézierketten (Polylinie aus `flattenPath` → `simplifyRdp` → `fitCubics` vs. direkte Segmentzusammenlegung); Toleranz-Vorschlag in Zellweiten; Flächenfehler und Formtreue messen. Strategie bei > 2048 Knoten / > 64 Konturen.
  6. **Strich als Wand:** `stroke-width` nach Transformation (ungleichmäßige Skalierung → nicht konstant; Näherung mit mittlerer Skalierung oder Ablehnung mit Hinweis), `stroke-linejoin`/`-linecap` → clipper2-ts `JoinType`/`EndType`.
  7. **Maßstab und Einheiten:** CSS-Einheiten (96 px/in), `viewBox` + `preserveAspectRatio` (meet/slice, Ausrichtungen), typische Exporte (Inkscape mm, Illustrator pt/px, Figma px) – welche Vorgabe ist für Nutzer am natürlichsten?
  8. **Sicherheit beim Parsen fremder SVG:** Bedrohungen (Skripte, Ereignisattribute, externe Ressourcen, XXE, Billion Laughs, extrem lange Zahlen/Pfade, tiefe `use`-Ketten, Zyklen) und Gegenmaßnahmen mit konkreten Schranken; Zeitbudget für große Dateien (Worker nötig?).
  9. **Übernahme-Schnittstelle für Task_45:** Datentyp der Eingangskonturen (Strecken und kubische Segmente, Quelleinheiten mit y-Richtung, Gruppenschlüssel, Füllregel, Herkunftsname), was Task_45 zusätzlich braucht (z. B. Treppenkonturen aus Pixeln glätten – bleibt in Task_45, aber die Pipeline muss reine Polygone mit vielen Punkten effizient vereinfachen).
- **Ausgangspunkt:** SVG 1.1 (Second Edition) und SVG 2 (W3C), insbesondere Pfaddaten-Grammatik, Anhang F.6 „Elliptical arc implementation notes“, Koordinatensysteme/`viewBox`, Füllregeln; CSS Values and Units (absolute Längen); clipper2-ts-Doku; OWASP zu XML External Entities; `docs/research/Task_23-freiform-splines.md` (Abschnitte 2, 5, 6, 7).
- **Ergebnis:** Aufarbeitung in `docs/research/Task_44-svg-import.md` mit Entscheidungen, Fehlerschranken und Testorakeln (Sollwerte); Link hier eintragen.
- **Freigabe durch den Nutzer vor der Umsetzung:** nein – Empfehlungen werden per Delegation übernommen (Nutzer, 2026-12-03) und im Task als „Entscheidung per Delegation“ notiert.

## Umsetzungsschritte

1. **Research** abarbeiten (siehe oben), Entscheidungen notieren, Bibliothek ggf. per `npm install` aufnehmen und `npm run licenses` ausführen.
2. **Übernahme-Pipeline (TDD, rein, `src/core/scene/import/` o. ä.):** Eingangstyp `ImportOutline` (Konturen aus Strecken/kubischen Segmenten in Quellkoordinaten, `fillRule`, `group`, `name`, optional Strich mit Breite) und Optionen (`placement`: fit/trueSize/reference, Rand, Lage; `simplify` Toleranz; `merge` je Gruppe; Material/Rolle/T₀ je Gruppe; `strokeMode`). Funktionen `planImport(doc, outlines, options)` → Plan (Formen, Kennzahlen, Warnungen; Grundlage für Vorschau und `dryRun`) und `importCommand(doc, plan)` → ein `batch`-Kommando mit `addShape` je Form (stabile, freie IDs). Füllregel-Normalisierung und Strich-Versatz als neue Exporte in `boolean.ts` (bleibt einzige clipper2-Stelle). **Diese Schnittstelle ist die Vorgabe für Task_45.**
3. **SVG-Leser (TDD, rein):** Tokenizer/Parser mit Schranken → Elementbaum → Stil-Auflösung mit Vererbung → Geometrie (Grundformen, Pfaddaten, Bögen, Transformationen, `use`) → `ImportOutline[]` in SVG-Nutzereinheiten plus Einheitenfaktor und Liste ignorierter Elemente.
4. **API:** `shape.importSvg`, `shape.importOutlines` im Katalog (Schema, Einheiten, Beispiele, die auf der Testszene gelingen), Doku neu erzeugen (`HEAT2D_WRITE_DOCS=1 npx vitest run tests/unit/api/api-doc.test.ts`).
5. **Design-Ergänzung:** Import-Dialog (Vorschau links, Einstellungen rechts: Maßstab `.segmented`, Bezugsmaß, Lage, Strich-Modus, Vereinfachung, Gruppenliste mit Material/Rolle/T₀, Kennzahlen, Warnungen), Einträge im Einfügen-Flyout und Datei-Menü, Rückfrage beim Ziehen, Knopf im `AnnotationInspector` – in `docs/design/haupt-editor.html` und `docs/design.md`.
6. **Oberfläche:** Komponente `OutlineImportDialog.svelte` (quellenneutral: bekommt `ImportOutline[]` und Quellname; Task_45 öffnet ihn mit eigenen Konturen), Einbindung in `App.svelte`, Ziehen-Ablegen, Inspector-Aktion; Neuberechnung der Vorschau entprellt, große Dateien ggf. im Worker.
7. **Doku:** `docs/user-guide.md` (Funktion und Grenzen), `docs/api.md` (generiert), `docs/architecture.md` (neues Modul, Pipeline als Schnittstelle), `docs/testing.md` (neue Tests, Befehle), `docs/design.md`, `docs/scene-format.md` (Hinweis: Import erzeugt gewöhnliche Pfadformen, kein neues Feld), ggf. `THIRD_PARTY_LICENSES.md`.

## Tests

Alle Tests dieses Tasks werden permanent in `tests/` im Hauptverzeichnis des Projekts abgelegt (siehe `AGENTS.md`). Test-SVGs selbst geschrieben unter `tests/fixtures/svg/` (darunter eine selbst gezeichnete, vereinfachte Auto-Seitenansicht mit Gruppen, Transformationen, Bögen als Räder und evenodd-Fenstern).

- **Unit, Geometrie gegen analytische Orakel (unabhängig vom Code):**
  - `rect` 30 × 20 → Fläche 600 exakt; mit `rx`/`ry` → 600 − (4 − π)·rx·ry bis auf den Bézier-Fehler aus A(k) (Task_23, 2.4); `circle`/`ellipse` → A(k)·r² bzw. A(k)·a·b (nie gegen πr² prüfen).
  - `polygon` → Gauß’sche Trapezformel aus den Punkten; `polyline` gefüllt = geschlossenes Polygon.
  - Bogenbefehl `A`: alle vier Flag-Kombinationen, Mittelpunkt nach Anhang F.6 unabhängig berechnet, Abtastpunkte haben Abstand r vom Mittelpunkt (Schranke aus der Research); zu kleiner Radius wird hochskaliert; Halbkreis-Fläche gegen A(k)/2.
  - Pfadsyntax: relative = absolute Befehle, `S`/`T`-Spiegelung, `H`/`V`, Zahlen ohne Trenner (`M0.5.5`, `1e-3`, Flags `a1 1 0 104 4`), Mehrfach-`M` als mehrere Konturen.
  - Transformationen: `rotate(30)` erhält die Fläche, `scale(2,3)` ×6, `matrix(a b c d e f)` × |ad − bc|, `skewX` erhält die Fläche, verschachtelte Gruppen = Produkt der Matrizen (Punktvergleich 1e-12).
  - `viewBox`/Einheiten: `width="100mm" viewBox="0 0 50 50"` → 1 Nutzereinheit = 2 mm; `in`/`pt`/`px` gegen 96 px/in; `preserveAspectRatio` meet/slice mit Versatz.
  - y-Spiegelung: asymmetrisches „L“ landet richtig herum (Ecke oben links in SVG = oben links im Gebiet).
- **Unit, Füllregeln und Topologie:**
  - Zwei konzentrische Quadrate gleichen Umlaufsinns: nonzero → Fläche des äußeren, evenodd → Ring; gegenläufig → beide Ring.
  - Pentagramm aus einem Pfad: evenodd = fünf Zacken ohne Mittel-Fünfeck, nonzero = ganzer Stern (Flächen geschlossen aus Umkreisradius).
  - Acht (selbstüberschneidend) → zwei Teile, gültig nach `validatePath`; Splitter unter der Schwelle verschwinden mit Warnung.
  - Ergebnis jeder Normalisierung besteht `validatePath`; Flächensumme bleibt innerhalb der Schranke aus der Research.
- **Unit, Pipeline (quellenneutral, auch für Task_45):** reine Polygon-Konturen mit vielen Punkten (z. B. Treppenkontur eines gerasterten Kreises) → Vereinfachung hält Hausdorff ≤ Toleranz (abgetastet), Knotenzahl sinkt, Fläche innerhalb der Schranke; Einpassen (Rand, Seitenverhältnis, Lage), wahre Größe, Bezugsmaß; Material/Rolle/T₀ je Gruppe; `merge` an/aus; > 2048 Knoten bzw. > 64 Konturen → Aufteilen oder Meldung; Plan meldet Teile dünner als eine Zelle.
- **Unit, Rundreise:** bekannte Pfadformen (Strecken, Kurven, Löcher, mehrere Teile) per Test-Hilfe als SVG-Text schreiben → importieren mit wahrer Größe → Konturen bis 1e-12 gleich (Knotenreihenfolge/Startpunkt normalisiert).
- **Unit, Undo/Kommando:** ein Import = ein Undo-Schritt; Undo stellt das Dokument bitgleich her, Redo die Formen mit denselben IDs; Sperren und vorhandene IDs werden respektiert.
- **Unit, Sicherheit:** `<script>`, `onload=`, `<foreignObject>`, externe `href` (http, file, data in `use`) werden ignoriert und gemeldet, nichts wird geladen oder ausgeführt (Spionage-Stubs für `fetch`/`eval` bleiben unberührt); `<!DOCTYPE … [<!ENTITY …>]>` und Billion Laughs werden schnell abgewiesen; Schranken für Größe, Tiefe, Elementzahl, `use`-Zyklen greifen mit verständlicher Meldung; unbekannte Elemente zählen als ignoriert.
- **Unit, API:** `shape.importSvg` (inkl. `dryRun`) und `shape.importOutlines` gegen Schema; Katalogbeispiele gelingen auf der Testszene; Fehlermeldungen für ungültige SVG.
- **Physik (f64-Referenzlöser, analytisch):** importierte Platte aus `rect` zwischen zwei festen Temperaturen → linearer Wärmestrom Q′ = λ·ΔT·h/d; importierter Kreisring (evenodd) → Kreisring-Orakel aus Task_23 innerhalb derselben Toleranz; Rasterung einer importierten Form ist bitgleich zur selben Form per `shape.add` mit gleichen Konturen.
- **Browser/E2E:** Auto-Fixture über Einfügen → Dialog → Vorschau (Screenshot) → Material je Gruppe wählen → Übernehmen → Formen im Feld, Simulation läuft, ein Undo entfernt alles; Ziehen einer `.svg` mit Rückfrage; SVG-Bild im Inspector „In Körper umwandeln“; Abgleich mit dem Design-Artefakt per Screenshot.

## Akzeptanzkriterien

Der Task gilt erst als fertig, wenn alle Punkte erfüllt und durch Tests oder einen konkreten Befehl belegt sind:

- Alle Tests grün; Physik-Tests prüfen gegen analytische Lösungen, Benchmarks oder den f64-Referenzlöser, nie gegen die eigene GPU-Ausgabe.
- Eine SVG mit den im Umfang genannten Elementen, Transformationen, Einheiten und Füllregeln wird als gültige Pfadformen mit Material übernommen; Flächen stimmen mit den analytischen Orakeln innerhalb der in der Research festgelegten Schranken überein.
- Einpassen, wahre Größe und Bezugsmaß funktionieren; die Vorschau zeigt vor dem Übernehmen Lage, Kennzahlen und Warnungen; ein Import ist genau ein Undo-Schritt.
- Fremde SVG werden sicher gelesen: keine Ausführung, kein Nachladen, keine Entitäten, Schranken mit Meldung (durch Tests belegt).
- Die Übernahme-Pipeline und der Dialog sind quellenneutral (Konturen ohne SVG gehen durch dieselbe Pipeline, per Test belegt) und in `docs/architecture.md` als Schnittstelle für Task_45 beschrieben.
- Bestehende Szenen und Benchmarks bleiben mit den Standardwerten bitgleich (Format v1 ohne Versionssprung, keine neuen Pflichtfelder).
- `docs/` aktuell (mindestens `docs/user-guide.md`, `docs/api.md`, `docs/architecture.md`, `docs/testing.md`, `docs/design.md`, `docs/scene-format.md`; bei neuer Abhängigkeit `THIRD_PARTY_LICENSES.md`); Abgleich der betroffenen Oberflächenteile mit dem Design-Artefakt per Screenshot.

## Offene Fragen / Annahmen

- **Parser eigen oder Bibliothek?** Empfehlung: **eigener kleiner Parser** (XML-Teilmenge ohne DTD, Pfaddaten-Grammatik), weil das Sicherheitsverhalten (keine Entitäten, Schranken) vollständig kontrollierbar ist, der Kern DOM-frei bleibt und der Umfang überschaubar ist; Bibliothek nur, wenn die Research einen kleinen, gepflegten, MIT-lizenzierten Kandidaten ohne Abhängigkeiten mit sicherem Standardverhalten findet.
- **Überdeckung zwischen Elementen:** Empfehlung: Zeichenreihenfolge beibehalten (spätere oben), **keine** automatische Subtraktion – entspricht der SVG-Darstellung und Heat2D-Logik; Option „überdeckte Teile abziehen“ nur, wenn die Research einen klaren Nutzen (z. B. für Strahlung) zeigt.
- **Material-Gruppierung:** Empfehlung: nach Füllfarbe gruppieren (bei Auto-Zeichnungen meist Karosserie/Fenster/Reifen getrennt), Gruppenname aus `id`/`inkscape:label` falls vorhanden; Standardmaterial = das der zuletzt gezeichneten Form (wie `shape.add`).
- **Je Gruppe eine Form oder eine je Teil?** Empfehlung: Standard **eine mehrteilige Form je Gruppe** (wenige Objekte, ein Material bearbeitbar), umschaltbar; Aufteilen automatisch nur, wenn die Grenzen 2048/64 es erzwingen.
- **Nur-Strich-Elemente:** Empfehlung: geschlossene standardmäßig **als Fläche füllen** (Strichzeichnungen von Autos sind meist Umrisse), offene standardmäßig weglassen mit Hinweis; Modus „als Wand mit Strichbreite“ wählbar.
- **CSS-`<style>`-Blöcke** (Illustrator-Exporte setzen `fill` über Klassen): Empfehlung: einfache Selektoren (`.klasse`, `#id`, Elementname, Komma-Listen) für `fill`, `fill-rule`, `stroke`, `stroke-width`, `display` unterstützen; alles Komplexere ignorieren und melden.
- **Standard-Maßstab:** Empfehlung: „ins Gebiet einpassen“ mit 10 % Rand, Bezugsmaß-Feld mit dem daraus folgenden Wert vorbelegt; „wahre Größe“ nur anbieten, wenn die Datei absolute Einheiten hat.
- **Vereinfachung:** Empfehlung: Standardtoleranz ½ Zellweite der aktuellen Auflösung, Kurven erhalten; Regler im Dialog.
- **SVG-Bild → Körper (Inspector-Aktion):** Empfehlung: aufnehmen (kleiner Aufwand, natürlicher Weg für bereits eingefügte SVGs); das Bild bleibt erhalten, Nutzer kann es löschen.
- Annahme: Importierte Formen brauchen kein neues Szenenfeld (keine Herkunftsangabe im Dokument); der Name der Form kommt aus `id`/Gruppe.
- Annahme: Die Gebietsgröße wird nicht automatisch geändert.

## Notizen zu diesem Task

Taskspezifische Informationen während der Arbeit hier festhalten. Taskübergreifendes gehört in `Roadmap/README.md`.

- 2026-12-04: Angelegt auf Wunsch des Nutzers (SVG, z. B. Seitenansicht eines Autos, als rechnende Körper statt nur als Bild). Task_45 (Konturerkennung aus Pixelbildern) nutzt die Übernahme-Pipeline und den Dialog aus diesem Task.
- 2026-12-04: Research abgeschlossen: [`docs/research/Task_44-svg-import.md`](../../docs/research/Task_44-svg-import.md). **Entscheidungen per Delegation** (Empfehlungen der Research übernommen): eigener SVG-Leser ohne neue Abhängigkeit; Zeichenreihenfolge statt Subtraktion; Gruppen nach Füllfarbe, Formreihenfolge nach erstem Auftreten; Vereinfachung ½ Zelle nur für reine Polygone (Kurven exakt); geschlossene Striche als Fläche, offene weglassen; Einpassen mit 10 % Rand als Standard; Inspector-Aktion „In Körper umwandeln“ aufgenommen. Design (Dialog, Einstiege, Rückfrage beim Ziehen) per Delegation, Sichtprüfung durch den Nutzer offen.
- 2026-12-04: Umgesetzt und geprüft (Unit, Physik, API, Design-Kopie, E2E). Screenshot `docs/screens/task44-svg-import.png`.

## Abschluss-Checkliste

Reihenfolge und Details stehen in `AGENTS.md`, Abschnitt "Abschluss- und Archivierungs-Workflow".

- [x] Falls vorhanden: "Research vorab" abgeschlossen und verlinkt
- [x] Alle Akzeptanzkriterien erfüllt, Tests liegen permanent in `tests/` und laufen grün
- [x] Abschnitt "Erkenntnisse für Folge-Agenten" unten ausgefüllt
- [x] Folge-Tasks und `Roadmap/README.md` geprüft und bei Bedarf angepasst
- [x] Datei ohne `RUN_` nach `Roadmap/Archiv/` verschoben

## Erkenntnisse für Folge-Agenten

- **Umgesetzt (und Abweichungen vom Plan):** Modul `src/core/scene/import/` (`xml.ts` Parser mit Schranken, `svg-path.ts` Pfaddaten und Bögen, `svg.ts` Leser, `types.ts` Quellschnittstelle, `outlines.ts` Pipeline `planImport`/`importCommand`/`imageMatrix`); `boolean.ts` um `normalizeFill` und `strokeOutline` erweitert, `execute` mit Füllregel-Parameter. API `shape.importSvg` (mit `dryRun`, Bezugsmaß, Gruppen) und `shape.importOutlines` (Knoten wie Pfadformen, Quelleinheit `unit`, `yDown`). Dialog `OutlineImportDialog.svelte`, Einfügen-Flyout, Datei-Menü, Ziehen-Ablegen mit Rückfrage, Inspector „In Körper umwandeln“. Abweichungen: Rolle im Dialog nur Körper/feste Temperatur (Wärmequellen danach im Inspector); kein Worker – die Planung einer 1-MB-Datei bleibt unter der Testgrenze, die Vorschau ist entprellt (120 ms); `ImportSource.viewport` ergänzt, damit ein SVG-Bild exakt an seiner Stelle übernommen wird.
- **Learnings & Stolpersteine:** Füllflächen werden vor der Normalisierung geschlossen (Lücke 10⁻⁹·Gebiet), sonst verliert Clipper offene Konturen. Strichbreite skaliert mit √|det| der Gesamtmatrix; bei stark ungleichen Singulärwerten Warnung `strokeApprox`. In den Feldzeilen (`.field-row`, Raster 96 px + 1fr) wächst die Spalte mit dem breitesten Segmentschalter – im Dialog deshalb `88px minmax(0, 1fr)` und Spalte 380 px. „Wahre Größe“ ohne absolute Breite/Höhe der Datei ist ein Fehler (`unit` null), der Knopf ist dann deaktiviert. Ein leerer Plan (alles weggelassen) ist kein Fehler, sondern hat Warnungen; erst `shape.importSvg` ohne `dryRun` lehnt ihn ab.
- **Wichtige Entscheidungen und ihre Gründe:** Siehe Notizen (per Delegation). Kein neues Szenenfeld: Import erzeugt gewöhnliche Pfadformen, damit Teilen, Rasterung und Undo unverändert gelten. Gruppenschlüssel = normalisierte Füllfarbe (`#rrggbb`, `gradient`, `none`), Anzeigename aus `inkscape:label`/`id` des ersten Elements.
- **Auswirkungen auf Folge-Tasks:** Task_45 liefert eine `ImportSource` (Pixelkonturen, `yDown: true`, `unit` = Meter je Pixel oder null) und öffnet denselben Dialog mit `initial` (z. B. `placement: { mode: "matrix", m: imageMatrix(viewport, bild) }` für die Lage des nachgezeichneten Bilds). `shape.importOutlines` ist der Weg für Skripte.
- **Hinweise zu Tests und Befehlen:** `npx vitest run tests/unit/core/scene/import tests/unit/sim/svg-import-physics.test.ts tests/unit/api/import-api.test.ts`; E2E `npx playwright test tests/e2e/svg-import.spec.ts --project=app` (Screenshot mit `HEAT2D_E2E_SHOTS`). Fixture `tests/fixtures/svg/auto.svg` (selbst gezeichnet).
