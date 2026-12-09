# Task_48: Messer – Körper entlang einer gezogenen Linie zerschneiden

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_48.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Ein Werkzeug **Messer** zerschneidet Körper entlang einer im Feld gezogenen Linie in getrennte Körper; ungewollte Stücke (etwa das Heck eines aus einem 3D-Modell geschnittenen Autos) lassen sich danach anklicken und löschen. Auftrag des Nutzers (2026-12-09): „Ein Tool, wo wir Körper schneiden oder abschneiden können bzw. löschen, indem wir die Linie einzeichnen.“

## Kontext & Abhängigkeiten

- **Boolesche Operationen (Task_23):** `src/core/scene/boolean.ts` (`worldPath`, `prepare`, `toPaths`, `execute`, `groups`, `placeMany`, `splitShape`) – einzige Stelle mit clipper2-ts; Kurven werden aus den Ursprungssegmenten zurückgewonnen.
- **Editor (Task_07/23):** Werkzeuge und Gesten im `EditorController` (`src/ui/editor/controller.ts`), Overlay im Feld, Werkzeugleiste `ToolBar.svelte`, Kürzel `shortcuts.ts`.
- **Sperren (Task_27):** Formen mit gesperrter Größe oder Lage werden nicht verändert.
- **API (Task_18):** Kommandos `shape.union/subtract/intersect/split` im Katalog `src/api/catalog.ts`; Doku `docs/api.md` wird generiert.
- **Design:** Design-Entscheidungen sind an den Agenten delegiert (Nutzer, 2026-12-03). Neues Werkzeug in `docs/design.md` und im Artefakt `docs/design/haupt-editor.html` ergänzen, nur Tokens.

## Umfang

**Gehört dazu:**

- **Kern:** `knifeShapes(doc, line, ids)` – zieht einen hauchdünnen Streifen entlang des Linienzugs von jeder betroffenen Form ab und zerlegt das Ergebnis in Teile; jedes Teil wird ein eigener Körper mit den Eigenschaften der Ausgangsform. Formen, die die Linie nicht vollständig durchtrennt, bleiben unverändert. Ein Batch-Kommando (eine Undo-Stufe). Betroffen sind die ausgewählten Formen, ohne Auswahl alle Formen; gesperrte Formen (Größe/Lage) bleiben unberührt.
- **Werkzeug Messer (K):** Ziehen zeichnet eine gerade Schnittlinie (Umschalt: 15°-Raster), Vorschau als Linie im Feld, Loslassen schneidet; die neuen Teile sind danach ausgewählt, ein Teil lässt sich anklicken und mit Entf löschen. Hinweis, wenn nichts durchtrennt wurde oder gesperrte Formen übersprungen wurden.
- **API:** `shape.cut` (Linienzug in m, optional `ids`).
- **Doku:** `docs/user-guide.md` (+ `.en`), `docs/architecture.md`, `docs/design.md`, `docs/testing.md`, `docs/api.md` (generiert), Changelog.

**Gehört nicht dazu:**

- Freihand-Schnittlinien in der Oberfläche (der Kern kann Linienzüge, die API auch).
- Automatisches Löschen einer Seite, Schneiden von Sensoren oder Feldobjekten.

## Research vorab

- Keine eigene Recherche nötig: Verfahren ist eine Differenz mit einem Streifen über die vorhandene, geprüfte Boolesch-Infrastruktur (Task_23, `docs/research/Task_23-freiform-splines.md`, Abschnitt 6). Streifenbreite: 10⁻⁶ der Gebietsgröße (weit unter jeder Zellweite, Flächenverlust vernachlässigbar, im Ganzzahlraster ≈ 1000 Einheiten).

## Umsetzungsschritte

1. Kern (TDD): `knifeShapes` in `boolean.ts`.
2. Controller-Werkzeug `knife` mit Overlay, Kürzel K, Werkzeugleiste, Icon, i18n de/en, Design-Ergänzung.
3. API `shape.cut`, `docs/api.md` neu erzeugen.
4. Browser-Test (Werkzeug im App-Baum), Doku, Changelog.

## Tests

- **Unit (Kern):** Rechteck senkrecht durchschnitten → zwei Rechteck-Teile, Flächen = Teilflächen (± Streifen), Summe = Ausgangsfläche − Streifen; Kreis durch die Mitte → zwei Hälften je ≈ πr²/2, Kurven erhalten (Spline-Knoten); Linie endet im Körper → unverändert; Linie außerhalb → keine Änderung (Fehler „nichts geschnitten“); Auswahl begrenzt die betroffenen Formen; gesperrte Form bleibt; Undo stellt den Ausgangszustand her; Ring mit Loch quer geschnitten → zwei Teile.
- **Controller (Unit):** Ziehen mit Werkzeug `knife` committet genau ein Kommando, Teile ausgewählt; Umschalt rastet den Winkel.
- **API:** `shape.cut` mit Schema und Fehlerfällen.
- **Browser:** Werkzeug per Kürzel K, Rechteck zerschneiden, Teil löschen.

## Entscheidungen per Delegation

- Gerade Linie per Ziehen statt Klick-Linienzug: deckt den Wunsch (Heck abtrennen) mit einer Geste ab; Linienzüge nur über die API.
- Schneiden statt sofortigem Löschen: Der Nutzer entscheidet danach per Klick + Entf, welches Teil weg soll (verlustfrei, eine Undo-Stufe je Schritt).

## Offene Fragen

- (keine)

## Erkenntnisse für Folge-Agenten

- **Schnitt als Differenz:** Das Messer nutzt dieselbe Kette wie `booleanShapes` (`prepare` → `toPaths` je Operand → Vereinigung der Streifenstücke → `Difference` → `groups` → `placeMany(…, false)`). Die Streifenstücke laufen als eigene Operanden durch `toPaths`, dadurch tragen ihre Kanten Segmentmarken und die Kurvenrückgewinnung der Ausgangsform bleibt intakt (Kreishälften behalten ihre Bézier-Bögen).
- **Knicke:** Rechtecke je Teilstrecke allein lassen am äußeren Knick eine Brücke im Punkt; ein Quadrat (Halbbreite) um jeden inneren Knick schließt sie.
- **„Durchtrennt“ heißt ≥ 2 Gruppen nach der Differenz;** eine Linie, die im Körper endet, lässt ihn einteilig (nur ein hauchdünner Schlitz) und wird nicht übernommen. Gesperrte Formen werden erst geprüft, wenn sie tatsächlich zerfallen würden (Zählung `info.locked` nur für betroffene).
- **Werkzeug:** Geste `knife` im Controller (Bildschirm-Endpunkte, Umschalt = `ROTATE_STEP`), Overlay `knife`, nach dem Schnitt `setSelection(Teile)`; Hinweise `knife.noCut`/`knife.locked` über `notify` → `notice.knife.*`.
- **Eigene Testfehler:** Beim Schreiben der Orakel zweimal verrechnet (Eckstück 0,3 × 0,7; API-Quadrat aus `square(x0, y0, s)` ist eckbasiert) – vor dem Anpassen immer die Geometrie des Helfers prüfen.
