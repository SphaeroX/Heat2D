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
- Task-Testbefehl: beim Anlegen hier eintragen.

## Entscheidungen per Delegation

(beim Abarbeiten eintragen)

## Offene Fragen

- keine (Empfehlungen des Research übernehmen).

## Erkenntnisse für Folge-Agenten

(beim Abschluss eintragen)
