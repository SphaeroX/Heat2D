# Task_57: Spline-Werkzeug wie in Fusion 360 (Spline durch Passpunkte)

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_57.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Das Spline-Werkzeug (B) zeichnet wie der „Spline durch Passpunkte“ (Fit Point Spline) in Fusion 360: Man klickt nur Punkte, die Kurve läuft glatt durch alle Punkte, die Vorschau folgt dem Mauszeiger; Tangentengriffe gibt es erst beim Nachbearbeiten. Auftrag des Nutzers (2026-12-11): „das Spline-Tool verbessern, dass es wie bei Fusion 360 zeichnen kann und nicht so wie jetzt (unkomfortabel)“. Heute gilt die Zeichenstift-Konvention (Klick = Ecke, Ziehen = glatter Knoten) – wer nur klickt, bekommt ein eckiges Polygon, und die Griffe müssen beim Setzen jedes Knotens blind aufgezogen werden.

## Kontext & Abhängigkeiten

- **Freiformen (Task_23):** Pfadgeometrie `path` mit Bézier-Segmenten (`docs/research/Task_23-freiform-splines.md`, `docs/scene-format.md`), Spline-Werkzeug im `EditorController` (`src/ui/editor/controller.ts`: Geste `splineNode`, `splineUp`, `finishSpline`, `splineOverlay`, Abschnitt „Spline (Zeichenstift-Konvention …)“), Knotenbearbeitung `src/ui/editor/node-ops.ts` (Doppelklick auf Pfadform), Overlay in `FieldView.svelte`, Kürzel `shortcuts.ts`.
- **Objektfang und Raster (Task_49):** Splinepunkte rasten an Ecken, Kanten, Rahmenlinien und am Fangraster; Alt schaltet beides aus. Bleibt erhalten.
- **Dateiformat:** bleibt unverändert – das Ergebnis ist weiter eine Pfadform aus kubischen Bézier-Segmenten (Format v1). Ob ein Pfad „als Passpunkt-Spline entstanden“ ist, wird nicht gespeichert (falls doch nötig: nur als rein optionales Feld mit Standardwert, begründen).
- **Design:** Entscheidungen an den Agenten delegiert (Nutzer, 2026-12-03), nur Tokens; `docs/design.md` und Artefakt `docs/design/haupt-editor.html` nachziehen. Overlays achromatisch (Ausnahme Fang-Hilfslinien laut Task_49).
- **Grenze:** Kein Fusion-360-Code, keine Fusion-Grafiken; nur das Bedienverhalten ist Vorbild.

## Umfang

**Gehört dazu:**

- **Zeichnen durch Passpunkte:** Jeder Klick setzt einen Passpunkt; die Kurve geht exakt durch alle Passpunkte und ist an inneren Punkten tangentenstetig (glatt). Zwischen letztem Punkt und Mauszeiger läuft eine Live-Vorschau, bei der sich die **ganze Kurve** so zeigt, wie sie mit dem nächsten Klick würde (nicht nur ein Gummiband-Segment). Kein Ziehen nötig.
- **Abschließen:** Klick auf den Startpunkt schließt glatt (periodisch, ohne Knick am Start); Enter oder Doppelklick schließt ebenfalls (Körper sind immer geschlossen – wie bisher; das Verhalten bei < 3 Punkten bleibt eine Meldung). Rücktaste nimmt den letzten Punkt zurück, Esc bricht ab. Rechtsklick/Langdruck-Menü nur, wenn es das im Editor schon gibt.
- **Ecken bei Bedarf:** Ein Modifikator beim Klick (Vorschlag: Alt ist für „Fang aus“ belegt → z. B. Umschalt+Klick oder Taste C; entscheiden und dokumentieren) setzt einen Eckpunkt (Knick), damit gerade Kanten und Ecken möglich bleiben. Zwei aufeinanderfolgende Eckpunkte ergeben ein gerades Segment.
- **Ziehen beim Setzen (Kompatibilität):** Entscheiden, ob Ziehen weiterhin eine Tangente festlegt (dann als ausdrückliche Tangentenvorgabe an diesem Passpunkt, die die Interpolation respektiert) oder entfällt. Empfehlung: beibehalten als Vorgabe, weil Stift-/Touch-Nutzer es kennen; Touch darf kein versehentliches Ziehen als Tangente werten (Schwelle `DRAG_PX`).
- **Nachbearbeiten wie in Fusion:** In der Knotenbearbeitung einer Pfadform zeigt ein gewählter glatter Knoten seinen **Tangentengriff** (beide Seiten gekoppelt: Richtung gemeinsam, Länge je Seite); Ziehen des Passpunkts verschiebt ihn und passt bei Knoten **ohne** vom Nutzer gesetzte Tangente die Nachbartangenten automatisch neu an (Kurve bleibt glatt), Knoten mit gesetzter Tangente behalten sie. Einfügen eines Punkts auf der Kurve und Löschen eines Punkts halten die Kurve glatt. Umschalten Knoten glatt ↔ Ecke. Prüfe, was `node-ops.ts` davon schon kann, und ergänze nur das Fehlende.
- **Interpolation (Kern, ohne DOM):** eigenes Modul (z. B. `src/core/scene/fit-spline.ts`): aus Passpunkten (mit optionalen Ecken und Tangentenvorgaben) → kubische Bézier-Segmente. Verfahren laut Research (siehe unten), offen und geschlossen (periodisch).
- **Hinweise im Werkzeug:** Statuszeile/Hinweistext des Werkzeugs (DE/EN) nennt Klick, Eckpunkt-Modifikator, Enter, Rücktaste, Esc.
- **Doku:** `docs/user-guide.md` (+ `.en`, auch Tastaturtabelle), `docs/design.md` (+ Artefakt), `docs/architecture.md`, `docs/testing.md`, `CHANGELOG.md` („Unveröffentlicht“, unter „Geändert“ mit Hinweis auf das alte Verhalten).

**Gehört nicht dazu:**

- Kontrollpunkt-Spline (zweite Fusion-Variante), Krümmungsgriffe (G2-Handles), Bemaßungen/Abhängigkeiten (Constraints) wie im Fusion-Skizzierer.
- Offene Kurven als eigene Objekte (Körper bleiben geschlossene Flächen).
- Änderungen an Freihand (F), Polygon, SVG-Import.

## Research vorab

Kurz, im selben Arbeitsgang vom umsetzenden Agenten; Ergebnis in `docs/research/Task_57-passpunkt-spline.md` mit Quellen (erledigt 2026-12-11: [Aufarbeitung](../../docs/research/Task_57-passpunkt-spline.md)):

1. **Interpolationsverfahren** für „glatt durch Punkte, kubische Bézier-Ausgabe, lokal gut steuerbar, keine Überschwinger bei ungleichen Abständen“: natürlicher kubischer C2-Spline (global, tridiagonales System; geschlossen: zyklisch), Catmull-Rom zentripetal (lokal, C1, keine Schleifen/Spitzen – Yuksel, Schaefer, Keyser 2011), Hobby-Spline (METAFONT, Hobby 1986) und was über Fusions Fit-Point-Spline öffentlich dokumentiert ist (Autodesk-Hilfe: Passpunkte, Tangenten- und Krümmungsgriffe). Kriterien: Formtreue beim Klicken (ändert ein neuer Punkt weit entfernte Abschnitte sichtbar?), Verhalten bei eng/weit gemischten Abständen, Ecken und Tangentenvorgaben einbaubar, exakte Umrechnung in kubische Bézier-Segmente, Aufwand. Klare Empfehlung.
2. **Testorakel:** Interpolationsbedingung (Kurve trifft jeden Passpunkt exakt), C1 (bzw. C2) an inneren Knoten numerisch, bekannte geschlossene Fälle (kollineare Punkte → Gerade; vier Punkte im Quadrat geschlossen → Kreisnäherung mit bekannter Abweichung; Symmetrie und Invarianz unter Verschiebung/Drehung/Skalierung; zwei Eckpunkte → gerades Segment), Referenzwerte aus der Literatur bzw. unabhängige Rechnung (z. B. direkte Lösung des Gleichungssystems in einem Wegwerf-Skript im Scratchpad).

## Umsetzungsschritte

1. Research-Dokument schreiben, Verfahren festlegen.
2. Kern per TDD: `fit-spline` (offen, geschlossen, Ecken, Tangentenvorgaben) gegen die Orakel.
3. Werkzeug im `EditorController` umstellen (Klick = Passpunkt, Vorschau der ganzen Kurve, Abschluss, Rücktaste, Eckpunkt-Modifikator), Fang bleibt. Bestehende Tests zum Spline-Werkzeug beschreiben das alte Verhalten: **nicht still ändern** – auflisten, welche Tests wegen des vom Nutzer gewünschten Verhaltenswechsels angepasst werden müssen, je mit Begründung (siehe unten „Tests“).
4. Knotenbearbeitung ergänzen (Tangentengriff gekoppelt, automatische Tangenten beim Verschieben, Einfügen/Löschen glatt).
5. Overlay, Hinweistexte DE/EN, Design-Artefakt, Doku, Changelog.

## Tests

- Unit: Kern gegen die Orakel; Controller-Tests (Klickfolge → erwartete Pfadsegmente, Schließen glatt, Rücktaste, Eckpunkt, Fang auf Ecke exakt).
- Browser/E2E: Spline mit Klicks zeichnen → geschlossene glatte Pfadform; Knoten ziehen hält die Kurve glatt.
- **Bestehende Tests, die das alte Spline-Verhalten prüfen** (Klick = Ecke): Der Nutzer hat den Verhaltenswechsel ausdrücklich beauftragt; solche Tests dürfen an das neue Verhalten angepasst werden, aber nur genau diese, je einzeln im Abschlussbericht und in der Task-Datei mit altem/neuem Erwartungswert begründet. Kein anderer bestehender Test wird geändert.
- `npm run check`, `npm run lint`, einmal komplettes `npm test`, betroffene E2E-Specs.

## Entscheidungen per Delegation

- **Verfahren:** lokaler Hobby-Spline (`src/core/scene/fit-spline.ts`): Richtung am glatten Passpunkt = Tangente des Kreises durch ihn und seine Nachbarn, Grifflängen aus Hobbys f(θ, φ) mit Obergrenze 4 und immer der Schranke „tension atleast 1“ (keine Schleifen). Gründe: lokal (ein Klick ändert nur die letzten beiden Segmente), Kreise optimal (Grifflänge 4/3·r·tan(α/4) für jeden Bogen, vier Punkte: Radiusfehler 2,7·10⁻⁴·r; zentripetales Catmull-Rom −11,6 %, C2 global −2,8 %), Geraden exakt, und nur ein lokales Verfahren erlaubt die Erkennung automatischer Knoten ohne Dateifeld. Glattheit G1 (gegenläufig parallele Griffe, Längen je Seite), keine Krümmungsstetigkeit.
- **Eckpunkt-Modifikator:** Umschalt+Klick (Alt bleibt „Fang aus“; keine eigene Taste C, um Kürzel nicht zu belegen). Eckpunkt = Kettenende, Tangente am Ende = an der Sehne gespiegelte Nachbarrichtung; zwei Eckpunkte nacheinander = Strecke ohne Griffe. Nachträglich: Inspector „Knoten glatt ↔ Ecke“ (auch für Touch ohne Umschalttaste).
- **Ziehen beim Setzen:** beibehalten als Tangentenvorgabe (Ausgangsgriff = Zugvektor, Eingangsgriff gespiegelt – wie bisher), Schwelle `DRAG_PX` (Touch 6 px) unverändert; die Nachbarn rechnen ihre Längen mit dieser Richtung.
- **Abschluss:** Klick auf den Startpunkt (ab 3 Punkten; periodisch glatt, außer der Startpunkt ist eine Ecke), Enter oder Doppelklick (zweiter Klick an derselben Stelle setzt keinen Punkt). < 3 Punkte: Hinweis `notice.spline.tooFew` (neu), Selbstüberschneidung weiterhin `spline.invalid`.
- **Vorschau:** ganze Kurve durch alle Punkte und den (gefangenen) Zeiger als offene Kurve; liegt der Zeiger auf dem Startpunkt, die geschlossene Kurve durchgezogen (`closed`, `data-closed`). Glatte Passpunkte als Kreis, Ecken als Quadrat, Griffe nur bei Tangentenvorgabe.
- **Hinweis im Werkzeug:** Es gibt keine Statuszeile je Werkzeug; daher Tooltip und ein schmaler Hinweis `.ed-tool-hint` unten mittig im Feld, solange das Spline-Werkzeug aktiv ist (DE/EN, nicht klickbar).
- **Nachbearbeiten ohne Formatfeld:** automatische Knoten werden aus den Griffen erkannt (`classifyContour`: erst Richtungs-, dann Längenabweichungen werden fest, bis stabil). Verschieben rechnet automatische Knoten neu, feste behalten ihre Griffe; Griff ziehen macht den Knoten fest und rechnet automatische Nachbarn neu; Einfügen zwischen zwei automatischen Knoten auf einer Kurve setzt einen automatischen Passpunkt (sonst de Casteljau wie bisher); Löschen rechnet neu; „Knoten glatt ↔ Ecke“ neu. Automatische Knoten zeigen/greifen ihren Tangentengriff nur als aktiver Knoten, feste wie bisher. Bestehende Pfade (Ellipse mit K_CIRCLE, Freihand, SVG, alte Splines mit Ecken) bleiben in aller Regel fest und verhalten sich unverändert; Polygone (alle Ecken, gerade) bleiben Polygone.

## Offene Fragen

- Der Nutzer hat „wie bei Fusion 360“ nicht näher ausgeführt; diese Task-Datei legt es als „Spline durch Passpunkte“ aus (Auslegung der Hauptsitzung). Sichtprüfung durch den Nutzer nach der Umsetzung.

## Angepasste bestehende Tests

Keiner. Die drei Spline-Tests in `tests/unit/ui/editor/path-tools.test.ts` (Lage der Knoten nach Klicks und Schließen am Start, Ziehen = symmetrische Griffe ±Zugvektor, Rücktaste/Esc/zwei Punkte schließen nicht) und der Spline-Fall in `tests/browser/ui/path-editor.test.ts` prüfen nur Lagen, Knotenzahlen, gezogene Tangenten und Abläufe, die das neue Verhalten ebenfalls erfüllt; sie bestehen unverändert.

## Testergebnis (2026-12-11)

- Neu: Unit `fit-spline.test.ts` (17), `fit-node-ops.test.ts` (7), `fit-spline-tool.test.ts` (8), `design-copy-spline.test.ts` (1) – grün, auch mit `TZ=UTC`; Browser `tests/browser/ui/fit-spline.test.ts` grün; E2E `tests/e2e/fit-spline.spec.ts --project=app` grün (Screenshot `docs/screens/task57-passpunkt-spline.png`).
- `npm run check` 0 Fehler, `npm run lint` 0 Fehler (4 alte Warnungen in nicht berührten Dateien), `npm run build` erfolgreich.
- Komplettes `npm test`: 343 von 344 Dateien, 2325 bestanden, 1 übersprungen, 2 fehlgeschlagen – nur die bekannten Altfehler `tests/browser/ui/history.test.ts` (GPU und CPU-Modus, „Anhalten, Spulen, Weiterrechnen …“).

## Erkenntnisse für Folge-Agenten

- **Kern:** `src/core/scene/fit-spline.ts` – `fitSpline(points, closed)` (FitPoint: `corner`, `tangent`, `handles` = fest), `classifyContour(contour)` erkennt automatische Knoten aus den Griffen (kein Dateifeld), `hobbyVelocity`. Knotenbearbeitung läuft über `moveFitNode`/`moveFitHandle`/`insertFitNode`/`deleteFitNode`/`toggleNodeCorner` in `node-ops.ts`; die alten `moveNode`/`moveHandle`/`insertNode`/`deleteNode` bleiben als Bausteine.
- **Verträglichkeit:** Formen, deren Griffe nicht der Passpunkt-Rechnung entsprechen (Ellipse mit K_CIRCLE, Freihand, SVG, alte Splines mit Eckknoten neben glatten), werden als fest erkannt und verhalten sich beim Bearbeiten wie vorher; Polygone bleiben Polygone. Die Erkennung prüft erst Richtungen, dann Längen – sonst reißt ein fester Knoten seine automatischen Nachbarn mit.
- **Zeilenenden:** Python unter Windows schreibt im Textmodus CRLF; Biome meldet das als Formatfehler (`CHANGELOG.md`, `*.spec.ts`). Dateien danach auf LF zurücksetzen (`sed -i 's/\r$//'`).
- **E2E in leerer Szene:** Die Karte „Zeichne den ersten Körper“ liegt mitten im Feld und fängt Klicks ab – vorher `empty-hint-close` klicken.
- Sichtprüfung des Bedienverhaltens durch den Nutzer offen (Auslegung „wie Fusion 360“ = Passpunkt-Spline).
