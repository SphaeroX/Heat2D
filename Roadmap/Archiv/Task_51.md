# Task_51: Ursprungsvariante als Überlagerung, Änderungsliste und Zurücksetzen

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_51.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

In einer abgeleiteten Variante sieht der Nutzer die **ursprünglichen Positionen und Formen** der Ursprungsvariante als blasse Überlagerung, kann daran einrasten, einzelne Körper auf den Ursprung zurücksetzen und bekommt eine Liste, was sich gegenüber dem Ursprung geändert hat. Auftrag des Nutzers (2026-12-11): „wenn ich jetzt was gezeichnet habe und eine zweite Version mache, die originalen Positionen vielleicht auch haben und die dann verändern können, um da Anpassungen vorzunehmen.“

## Kontext & Abhängigkeiten

- **Task_50:** `src/core/project/` (Varianten mit `basedOn`, Kopien behalten IDs). Erkenntnisse von Task_50 lesen.
  - Schnittstellen (Stand Task_50): Typen `Project`/`ProjectCase`/`CaseOrigin` in `types.ts`; Ursprungsszene über `findCase(p, c.basedOn)?.scene` (`project.ts`); aktive Variante und ihre Historie in `ProjectSession` (`session.ts`, App-Variable `history`, `project` als `$state`); Kommandos der aktiven Variante gehen wie bisher über `history.execute(cmd)` (ein Undo-Schritt je Kommando, Historie je Variante). Rücksetzen eines Körpers = `transformShape`/`updateShape`/`replaceScene`-Kommando auf der aktiven Variante. API-Muster: `sessionOf(host)` in `src/api/catalog.ts`, Gruppe `project`; `FakeHost` hält zwei Varianten C1 „A“ (aktiv) und C2 „B“ (`basedOn` C1) – Beispiele für `case.diff` können sich darauf stützen.
- **Task_49:** Objektfang (`object-snap`) und Hilfslinien-Overlay – die Überlagerung liefert zusätzliche Fangziele.
- **Editor:** `EditorController`, Overlay in `FieldView.svelte`; Sperren (Task_27) respektieren.
- **Design:** per Delegation; Überlagerung achromatisch und gestrichelt (keine Verwechslung mit echten Körpern oder dem Temperaturfeld), nur Tokens; `docs/design.md` + Artefakt.

## Umfang

**Gehört dazu:**

- **Kern Vergleich zweier Szenen (`src/core/project/diff.ts`, ohne DOM):** Zuordnung über stabile IDs. Ergebnis je Form: `unverändert | verschoben | gedreht | Größe/Geometrie geändert | Material geändert | Rolle/Leistung geändert | neu | entfernt` (mehrere Merkmale zugleich möglich) mit den konkreten Werten (alt → neu, Δx/Δy in m, Δ Winkel). Dazu Sensoren (neu/entfernt/verschoben) und Szenenwerte (Gebiet, Gitter, Ränder, Hintergrund, Materialwerte, Strömung/Strahlung/Sonne an/aus). Toleranzfrei: Vergleich der gespeicherten Zahlen (gleich oder nicht), keine Epsilon-Heuristik.
- **Überlagerung im Feld:** Umrisse der Formen der Ursprungsvariante (bzw. einer frei wählbaren Vergleichsvariante) als gestrichelte Geisterkonturen; Schalter in den Anzeigeoptionen und in der Variantenleiste, Auswahl „nur geänderte“ / „alle“. Rein darstellend: Physik und Rasterung bleiben bitgleich, nicht im PNG/Video-Export, außer der Nutzer schaltet es dort ein (Entscheidung des Agenten).
- **Fangziele:** Geisterkonturen sind Fangziele des Objektfangs (Task_49), sodass ein verschobener Körper exakt auf seiner Ursprungslage einrastet.
- **Zurücksetzen:** „Auf Ursprung zurücksetzen“ für die ausgewählten Körper (Lage, Drehung, Geometrie; wahlweise auch Material/Rolle) und „Aus Ursprung wiederherstellen“ für dort vorhandene, hier gelöschte Körper – je ein Kommando, eine Undo-Stufe, Sperren respektiert.
- **Änderungsliste:** Tafel „Änderungen gegenüber <Ursprung>“ mit den Einträgen des Diffs in Anzeigeeinheiten; Klick wählt den Körper aus und zeigt ihn; Zähler in der Variantenleiste.
- **API/MCP:** `case.diff` (zwei Varianten-IDs → Diff als Daten), `case.revert` (IDs der Körper, Umfang).
- **Doku:** `docs/architecture.md`, `docs/user-guide.md` (+ `.en`), `docs/design.md` (+ Artefakt), `docs/testing.md`, `docs/api.md`, Changelog.

**Gehört nicht dazu:**

- Vergleich von Ergebnissen (Temperaturen, Sensoren) – Task_52. Zusammenführen (Merge) von Varianten. Diff auf Knotenebene von Pfaden (nur „Geometrie geändert“).

## Research vorab

- Keine eigene Recherche nötig.

## Umsetzungsschritte

1. Kern-Diff (TDD).
2. Overlay-Zustand im Controller/Host, Zeichnen in `FieldView.svelte`, Schalter, i18n.
3. Fangziele an den Objektfang anschließen.
4. Zurücksetzen/Wiederherstellen als Kommandos.
5. Änderungsliste, API, Doku, Browser-/E2E-Test.

## Tests

- **Unit (Kern):** je Merkmal ein Fall mit von Hand festgelegten Werten (verschoben um (0,01; 0) m → Δx = 0,01 exakt; gedreht; Material; neu; entfernt; Kombination); identische Szenen → leerer Diff; Reihenfolge der Formen allein ist keine Änderung (oder als eigenes Merkmal „Reihenfolge“, falls physikalisch wirksam – prüfen: spätere Formen liegen oben, also ja, als Merkmal aufnehmen).
- **Controller (Unit):** verschobener Körper rastet beim Zurückziehen exakt auf der Ursprungslage ein (`toBe`); „Zurücksetzen“ stellt Lage/Geometrie exakt her und ist ein Undo-Schritt; gesperrte Form bleibt; Overlay liefert die Geisterkonturen nur bei eingeschaltetem Schalter.
- **Physik unverändert:** Rasterung einer Variante mit und ohne Überlagerung bitgleich.
- **E2E:** Variante duplizieren, Körper verschieben → Geisterkontur sichtbar, Änderungsliste zeigt „verschoben“ mit Δx; „Zurücksetzen“ → Liste leer.

## Entscheidungen per Delegation

- **Export:** Geisterkonturen nie im PNG-/Video-Export, kein eigener Schalter dort (die Exporte zeichnen aus der Szene; `field-image.ts`/`video.ts` unverändert). Begründung: die Überlagerung ist ein Bearbeitungswerkzeug, kein Ergebnis; Vergleichsbilder kommen mit Task_52/54.
- **Gestaltung:** Geister achromatisch (`--overlay-ink` 1 px, Strich `2 3`, 60 %; Halo `--overlay-halo` 35 %), gelöschte strichpunktiert, unter den Körperkonturen, nicht anklickbar. Änderungsliste als Tafel oben rechts in der Bühne (340 px), Zähler „Änderungen (n)“ und Auge-Icon in der Variantenleiste, Schalter auch in den Anzeigeoptionen. Details `docs/design.md`, „Ursprung und Änderungen“.
- **Standard:** Überlagerung aus, Modus „nur geänderte“; gespeichert in den Editor-Einstellungen (`heat2d.editor`: `origin`, `originMode`). Die gewählte Vergleichsvariante gilt nur für die Sitzung (nicht in der Projektdatei).
- **Einrasten auf dem Ursprung:** zusätzlich zu den Geistern als gewöhnlichen Fangzielen rastet ein verschobener Körper mit gleicher Form und Drehung im Fangradius **als Ganzes** exakt auf die Ursprungslage (Kopie der Transformation statt Knotenfang, dadurch `toBe`-genau auch bei krummen Werten). Alt bzw. Objektfang aus schaltet das ab.
- **Reihenfolge** ist ein eigenes Merkmal (spätere Formen liegen oben, physikalisch wirksam); minimale Menge der verschobenen Formen über die längste gemeinsame Teilfolge.
- **Zurücksetzen:** Umfang „geometry“ (Lage, Drehung, Spiegelung, Form; Standard) oder „all“ (zusätzlich Name, Material, Rolle, T₀, Behälter, Heliostat, PV; fehlende Materialien werden ergänzt). Gesperrte Körper bleiben (UI: Hinweis „gesperrt“, API: `locked`-Fehler, `force` übergeht); die Sperre selbst wird nicht zurückgesetzt. Wiederherstellen fügt hinter der nächsten vorhandenen Vorgängerin des Ursprungs ein.
- **Zähler** zählt Form-, Sensor-, Szenen- und Objekteinträge (`diffCount`); die Liste zeigt alle, zurücksetzbar sind nur Formen.

## Offene Fragen

- (keine)

## Erkenntnisse für Folge-Agenten

- **Diff:** `diffScenes(base, target)` in `src/core/project/diff.ts` → `SceneDiff { shapes, sensors, scene, objects }`; Hilfen `diffCount`, `isEmptyDiff`, `changedShapeIds`, `sameValue` (exakt, Schlüsselreihenfolge egal). Format in `docs/project-format.md`, „Diff“. Neue Szenenfelder erscheinen automatisch als `scene`-Eintrag (unbekannte Felder generisch); für eine eigene Beschriftung `diff.scene.<feld>` in `de.ts`/`en.ts` ergänzen (fehlende Schlüssel zeigt `change-list.ts` als Feldnamen).
- **Zurücksetzen:** `revertShapes(base, target, ids, { scope, force })` in `src/core/project/revert.ts` → `{ command, reverted, restored, locked, unchanged, notInOrigin, conflict }`; `command` ist ein Kommando bzw. `batch` (ein Undo-Schritt). API `case.revert` nutzt es, die App ruft die API.
- **API:** `case.diff { from?, to? }` (Standard: aktive Variante gegen ihren Ursprung; nicht gesetzte Werte als `null`), `case.revert { ids, scope?, from?, force? }`. Für Task_54 (Bericht) liefert `changeRows(diff, { t, locale, units, base, target })` in `src/ui/editor/change-list.ts` die Einträge als fertige Textzeilen in Anzeigeeinheiten (DE/EN).
- **UI-Zustand:** `originOverlay(project, doc, { on, mode, compareTo })` in `src/ui/editor/origin-overlay.ts` (rein) → `{ base, diff, count, ghosts }`; `comparisonCase` wählt gewählte Variante → Ursprung → keine. In `App.svelte`: `originCommitted` (festgeschriebenes Dokument, für den Fang über `EditorHost.ghosts()`) und `origin` (mit Vorschau, für Feld/Liste), `compareTo`, `changesOpen`, `revertToOrigin(ids, all)`.
- **Tests:** Bitgleiche Feldvergleiche im CPU-Modus nach einer Bearbeitung erst nach einem Vorlauf (`steps(2)` + `sim.reset`) – die Laufzeit übernimmt die Bearbeitung verzögert, sonst unterscheiden sich wenige Bytes. Auf dem Desktop-Layout heißt das Bearbeiten-Menü `edit-menu` (Tablets: alles in `file-menu`).
