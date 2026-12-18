# Task_80: Konturen glätten – gerade Linien und saubere Kurven statt Zickzack

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_80.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Erkannte und nachgezeichnete Konturen (KI-Maske, Pinsel, Schwelle, Kantenfang/Live-Wire, Freihand) sind **glatt**: nahezu gerade Abschnitte werden echte Geraden, Kurven werden wenige, ruhig verlaufende Bézier-Segmente (bzw. Kreisbögen), Ecken bleiben scharf – kein Pixel-Zickzack. Auftrag des Nutzers (2026-12-18) zu den Abnahmebildern aus Task_78: „Die Kontur ist zwar gut zu sehen, aber es sind so gezackelte Linien – dass die Linien dann nachher auch schön gerade sind.“

## Kontext & Abhängigkeiten

- **Vorhanden:** `vectorizeContour(c, tol)` in `src/core/trace/trace.ts` (Kurvenanpassung, Detail-Toleranz in Arbeitspixeln, Standard 1 px → folgt jedem Pixelrauschen), `maxNodes` in `image.trace`, Live-Wire/Kantenfang übernimmt Polygonzüge mit 1 px Toleranz (Task_77), Freihand-Glättung (Task_23), Knotenbearbeitung „Automatisch glätten“ (Inspector), `fitSpline` (Task_57), Pfad-Segmente Linie/Spline/Bogen (`src/core/scene/mixed-path.ts`, `arc.ts`, Task_72/73).
- **Task_79 (erledigt)** hat die Beispiel-Silhouetten von Hand mit `pathFromSegments` geglättet (Geraden, Hobby-Splines, Radbögen durch den Aufstandspunkt): **24/23 Knoten, mittlere Abweichung 1,35/1,34 px, max ≈ 8 px** gegen die Referenzkonturen (Maxima an Reifenflanken – Kreis statt im Foto elliptischem Rad – und weggelassenen Spiegeln/Antenne). Referenz für die Zielwerte; das Glätte-Maß (Knoten, Mindeststücklänge, Zahl der Knicke, Richtungssprung im Linienzug) steht in `tests/unit/gallery/vehicle-ab.test.ts` und kann als Vorlage dienen. Auswertungsskripte (Abweichung, Overlay) im Scratchpad `…\scratchpad\t79\` (`dev.py`, `sil.py`).
- Abnahmebilder/Overlays aus Task_78 im Scratchpad `C:\Users\MGasc\AppData\Local\Temp\claude\s\934501549930\scratchpad\accept\` (nicht im Repo); Nutzerfotos lokal (`C:\Users\MGasc\Pictures\Screenshots\Screenshot 2026-12-17 181755.png`, `…182548.png`), **nie ins Repo**.

## Research vorab

Kurz (Opus-Subagent genügt), Ergebnis in `docs/research/Task_80-kontur-glaetten.md` mit Quellen: Eckenerkennung auf verrauschten Pixelkonturen (Krümmung über Skalen, z. B. Teh-Chin, IPAN), Erkennung gerader Abschnitte (Total-Least-Squares/RANSAC mit Toleranz), Bézier-Fit mit G1-Stetigkeit und Glättungsterm (Schneider „An Algorithm for Automatically Fitting Digitized Curves“, Potrace-Ansatz mit Optimierung der Segmentzahl), Kreisbogen-Fit für Radläufe, Wahl der Toleranz relativ zur Bildauflösung. Daraus Testorakel ableiten.

## Umfang

1. **Glättungs-Pipeline** (reine Funktion in `src/core/trace/` oder `src/core/scene/`): Pixelkontur → Ecken → Abschnitte gerade/gekrümmt → Geraden als Strecken, Kurven als G1-stetige kubische Bézier mit minimaler Segmentzahl bei gegebener Toleranz; optional Kreisbögen. Ergebnis als `path`-Kontur (Format v1 unverändert).
2. **Im Dialog „Bild nachzeichnen“:** Regler **Glätte** (statt bzw. zusätzlich zu „Detailgrad“; Standard so, dass Fahrzeugkonturen ruhig aussehen), Vorschau live, Kennzahl Knoten. Gilt für alle Verfahren inkl. KI.
3. **Kantenfang/Live-Wire (Task_77):** übernommene Abschnitte durch dieselbe Glättung schicken (Geraden bleiben gerade, Kurven glatt).
4. **Für vorhandene Formen:** im Inspector (Abschnitt „Form“) Aktion **Kontur glätten** mit Toleranz-Regler und Live-Vorschau, eine Undo-Stufe; per API `shape.smooth { id, tolerance, corners? }`.
5. Doku: `docs/user-guide.md`, `docs/user-guide.en.md`, `docs/api.md` (Generator), `docs/design.md`.

## Tests

- Unit gegen analytische Formen mit synthetischem Pixelrauschen (gerastert + ±0,5–1 px Rauschen): Rechteck → genau 4 Strecken, Eckenlage ≤ 0,5 px, Kanten exakt gerade (alle inneren Griffe null); Kreis r = 50 px → ≤ 8 Bézier-Segmente, Radialfehler ≤ 0,5 px; Halbkreis auf Gerade (Radlauf) → Gerade + Bogen, Übergang an der richtigen Stelle; Fahrzeugsilhouette aus `photo-fixtures.ts` → Knotenzahl ≤ 60, mittlere Abweichung ≤ 1 px, max ≤ 2,5 px, **Glätte-Maß**: kein Richtungswechsel > 20° an glatten Knoten, keine Segmente kürzer als 3 px außer an Ecken.
- Dialog/Controller: Regler ändert Knotenzahl monoton; Kantenfang-Abschnitt entlang einer geraden Bildkante ergibt genau eine Strecke.
- API `shape.smooth`: Undo stellt Original her; Fläche ändert sich höchstens um die Toleranz × Umfang.
- Lokale Abnahme: beide Nutzerfotos mit KI + Glättung – Overlay ins Scratchpad, Knotenzahl und Abweichung in den Task.
- Task-Testbefehl: `npx vitest run tests/unit/core/trace tests/unit/api/smooth-api.test.ts tests/unit/api/trace-api.test.ts tests/unit/api/api.test.ts tests/unit/api/api-doc.test.ts tests/unit/api/fillet-api.test.ts tests/unit/ui/editor/smooth-shape.test.ts tests/unit/ui/editor/path-magnet.test.ts tests/unit/ui/editor/path-magnet-smooth.test.ts tests/unit/ui/editor/trace-tools.test.ts tests/unit/ui/i18n tests/unit/gallery/vehicle-ab.test.ts` – Ergebnis 2026-12-18: 22 Dateien, 221 Tests grün; `npm run check` 0 Fehler; Biome auf den geänderten Dateien sauber.
- Research: [docs/research/Task_80-kontur-glaetten.md](../../docs/research/Task_80-kontur-glaetten.md).

## Entscheidungen per Delegation

- **Verfahren** (Research-Empfehlung): eigene Pipeline `src/core/trace/smooth.ts` – Neuabtastung, Ecken auf zwei Skalen (≥ 35°), Geraden per Douglas–Peucker + TLS-Zusammenfassen mit Bogentest, Ecklage als Schnitt Gerade/Gerade bzw. Gerade/Kåsa-Kreis, Lücken als Kreisbogen (`arcThrough3`) oder Schneider mit vorgegebenen Endtangenten (`fitCubicsTangent` neu in `fit.ts`). Ergebnis G1 außer an Ecken, Format v1 unverändert.
- **API-Voreinstellung bleibt unverändert** (`image.trace` ohne `smooth` = Kurvenanpassung aus Task_45). Ein Probelauf mit `smooth: true` als Standard brach 4 bestehende Tests (trace.test „Rechteck auf Pixelgrenzen …“, „Arbeitsgröße …“, „höchstens N Knoten …“, photo-trace „Kontur auf der Kante ≤ 0,3 px“) – die prüfen bewusst die alte Vektorisierung. Neuer Parameter `smooth` (boolean) in `image.trace`; der Dialog setzt ihn immer.
- **Dialog-Standard Glätte 4 Arbeitspixel** (Regler 0…100 logarithmisch 0,25–8 px, Position 80; rechts = glatter). Begründung: an beiden Nutzerfotos 0 Stücke < 3 px und 0 kleine Knicke bei mittlerer Abweichung wie die alte Kontur (siehe Abnahme). „Detailgrad“ heißt jetzt „Glätte“ (i18n-Schlüssel `trace.detail` beibehalten).
- **Kantenfang/Live-Wire:** der Weg wird mit `smoothPolyline` (Toleranz 1,5 px) geglättet und als **Linienzug** übernommen (`EdgeSnapper.smoothPath`, Strecken als ein Stück, Kurven mit 0,25 px Sehnenfehler abgetastet). Spline-Segmente hätten das Polygon-Werkzeug in eine Pfadform verwandelt und `overlay().polygon` abgeschaltet (bestehender Test in `path-magnet.test.ts`).
- **`corners` als boolean** (Standard true = Ecken scharf; false = überall tangential), kein Winkelparameter.
- **`shape.smooth`/Inspector:** Toleranz als Länge (Standard im Inspector 0,3 % der längeren Seite, gerundet), Vorschau beim Scrubben, eine Undo-Stufe; `smoothGeometry` skaliert die Form in einen Pixelraum mit Referenztoleranz 1,5 und prüft das Ergebnis (`validatePath`, sonst Hinweis `smooth.invalid`). Gesperrte Form (Größe) nur mit `force`. Nur für Polygon und Pfad im Inspector angeboten; die API nimmt auch Rechteck/Ellipse.

## Offene Fragen

- keine (Empfehlungen des Research übernehmen).

## Erkenntnisse für Folge-Agenten

- **Lokale Abnahme** (EdgeTAM, Klick aufs Auto → `maskTrace`; Werte in Arbeitspixeln gegen die Referenzkonturen aus Task_79; Skript `…\scratchpad\t80\accept80.ts`, Ausgabe `abnahme80.txt`, Overlays `t80_cla_alt.png`, `t80_cla_glatt.png`, `t80_tour_alt.png`, `t80_tour_glatt.png` – nicht im Repo):
  - Foto 181755 (Kombi, 436 × 217): alt (detail 1) 103 Knoten, d̄ 1,62 / max 7,6 px, 26 Stücke < 3 px → glatt (4 px) **29 Knoten, d̄ 1,87 / max 7,6 px**, 0 Stücke < 3 px, 0 Knicke ≤ 20°.
  - Foto 182548 (Kleinbus, 528 × 235): alt 168 Knoten, d̄ 2,39 / max 11,5 px, 50 Stücke < 3 px → glatt (4 px) **42 Knoten, d̄ 2,40 / max 11,9 px**, 0 Stücke < 3 px, 0 Knicke ≤ 20°.
  - Die Maxima stammen von Maskenfehlern an Rädern/Spiegeln (bekannt aus Task_78), nicht von der Glättung; feinere Glätte (2–3 px) senkt d̄ kaum.
- Knotenzahl ist monoton in der Toleranz erst mit `arcPieces` (Bogen bis 3° über k·90° bleibt bei k Stücken) und der 2·tol-Eckzone im Bogentest – sonst springen Radbögen knapp über 180° auf 3 Stücke.
- Radläufe zerfielen in kurze Geraden, bis Mindestlänge max(20, 4·tol), Bogentest 0,25·tol und `onArc` (Kåsa über den verlängerten Lauf) dazukamen.
- `smoothVectorize` sichert ab: weicht die Fläche um mehr als 0,5·tol·Umfang + 0,5 ab oder entstehen < 2 Kubiken, fällt die Kontur auf `vectorizeContour` zurück.
- Der Laufzeittest in `vehicle.test.ts` („1024 × 416: Verfeinerung + Räder ≤ 1000 ms“) ist lastabhängig: im Lauf über den ganzen Ordner gelegentlich knapp rot, einzeln grün, ebenso im unveränderten HEAD-Stand – Codepfad von Task_80 nicht berührt.
- Folgeideen: Ellipsenbogen für im Foto schräge Räder; Glättung als Option direkt in der Freihand (Task_23) und „Automatisch glätten“ vereinheitlichen.
