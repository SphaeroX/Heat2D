# Task_53: Mehrere Schnitte eines 3D-Modells als Varianten

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_53.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Aus einem geladenen 3D-Modell legt der Nutzer **mehrere Schnitte** an (einzeln gewählte Ebenen oder eine gleichmäßige Serie); jeder Schnitt wird eine eigene Variante mit gleichem Maßstab und gleicher Lage, sodass die Schnitte vergleichbar sind. Jede Schnitt-Variante lässt sich danach wie jede andere bearbeiten und weiter duplizieren. Auftrag des Nutzers (2026-12-11): „wenn ich ein 3D-Objekt habe, dass ich mehrere Schnitte anlegen kann und die miteinander vergleichen kann oder einen Schnitt machen kann und dann auch Modifikationen jeweils machen kann.“

## Kontext & Abhängigkeiten

- **Task_47:** `src/core/mesh/` (`read.ts`, `slice.ts`), `MeshSliceDialog.svelte` → `OutlineImportDialog.svelte`, Übernahme-Pipeline `src/core/scene/import/outlines.ts` (`planImport`, `importCommand`). Erkenntnisse von Task_47 lesen (Schnittregel, evenodd).
- **Task_50–52:** Varianten (`origin`-Feld der Variante ist für diesen Task vorgesehen), Vergleich. Erkenntnisse lesen.
  - Stand Task_50: `CaseOrigin` = JSON-Objekt mit Pflichtfeld `kind` (nicht leer), sonst beliebiges JSON (`decodeOrigin` in `src/core/project/project.ts`, Pfad `cases[i].origin`); feste Felder für den Schnitt (`kind: "mesh-slice"`, Achse, Lage …) hier festlegen und `decodeOrigin` bzw. eine eigene Prüfung je `kind` verschärfen. Varianten erzeugen mit `addCase(p, { from, origin, scene, name, note })` (rein) bzw. `ProjectSession.addCase(…)` (App/API), danach `select`. `origin` wird beim Kopieren bewusst **nicht** vererbt. Ein eingebettetes Modell gehört nicht in `origin` (Dateigröße) – eigenes Feld im Projektkopf erwägen (`TOP_KEYS` in `serialize.ts`).
- **Design:** per Delegation; Erweiterung des Dialogs „3D-Modell schneiden“ in `docs/design.md` + Artefakt.

## Umfang

**Gehört dazu:**

- **Kern (ohne DOM):** `sliceSeries(mesh, planes, options)` – mehrere Ebenen (Achse + Position je Ebene, auch gemischte Achsen) → je Ebene eine `ImportSource`; gemeinsame Einpassung: **ein** Maßstab und **eine** Lage für alle Schnitte derselben Achse (aus der Modell-Hülle in den Ebenenkoordinaten, nicht aus der einzelnen Schnittkontur), damit gleiche Modellpunkte in allen Varianten an derselben Stelle liegen. Helfer für eine gleichmäßige Serie (N Ebenen zwischen a und b, Ränder einstellbar). Leere Schnitte werden gemeldet und übersprungen.
- **Dialog:** im Schnitt-Dialog eine Liste „Schnitte“: aktuelle Ebene hinzufügen, Serie erzeugen (Anzahl, von/bis), Einträge umbenennen/entfernen, alle Ebenen als Linien in der Seitenansicht; „Weiter“ übernimmt Material/Maßstab einmal für alle. Ergebnis: je Schnitt eine Variante (Name aus Achse und Position, z. B. „Y = 120 mm“); bei genau einem Schnitt bleibt das bisherige Verhalten (Körper in die aktive Variante) wählbar. Übernahme in bestehende Projekte: neue Varianten erben Gebiet, Ränder, Hintergrund, Sensoren und übrige Körper der aktiven Variante (damit die Randbedingungen gleich sind), nur die Schnittkörper unterscheiden sich; eine Undo-/Rücknahme-Möglichkeit für die ganze Serie (Varianten wieder löschen).
- **Herkunft:** `origin` der Variante hält Modellname, Achse, Position, Modelleinheit, gemeinsamen Maßstab/Lage und die IDs der erzeugten Körper. Damit: Anzeige in der Variantenleiste/Notiz und **„Schnitt neu legen“** (Ebene verschieben → Schnittkörper der Variante ersetzen, übrige Körper und Einstellungen bleiben), solange das Modell in der Sitzung geladen ist.
- **Modell im Projekt:** Das Netz bleibt für die Sitzung im Speicher. In der Projektdatei optional einbettbar (kompakt: verschweißte Ecken + Indizes, binär → Base64, mit Größengrenze und Schalter „Modell in der Projektdatei speichern“); ohne eingebettetes Modell bleiben die Varianten voll nutzbar, nur „Schnitt neu legen“ verlangt das erneute Laden der Modelldatei (Abgleich über Name + Prüfsumme).
- **API/MCP:** nur falls ohne Datei-Upload sinnvoll machbar (Entscheidung des Agenten, sonst als Nicht-Umfang notieren – Task_47 hat aus demselben Grund keine API).
- **Doku:** `docs/architecture.md`, `docs/project-format.md`, `docs/user-guide.md` (+ `.en`), `docs/design.md` (+ Artefakt), `docs/testing.md`, Changelog.

**Gehört nicht dazu:**

- Schnitte unter beliebigem Winkel, 3D-Simulation, Interpolation zwischen Schnitten, weitere 3D-Formate.

## Research vorab

- Keine eigene Recherche nötig (Schnittverfahren aus `docs/research/Task_47-3d-schnitt.md`). Orakel: analytische Querschnitte einfacher Körper.

## Umsetzungsschritte

1. Kern (TDD): `sliceSeries`, gemeinsame Einpassung, Serienhelfer.
2. Varianten-Erzeugung aus der Serie (Kern-Funktion auf `Project`), `origin`.
3. Design-Ergänzung, Dialog-Erweiterung, i18n.
4. „Schnitt neu legen“, Modell im Projekt (optional eingebettet).
5. Doku, Browser-/E2E-Tests.

## Tests

- **Unit (Kern):** Kegel (Achse Z, Radius R, Höhe H): Schnitte in Höhe z_i ergeben Kreise mit Fläche ≈ π(R(1 − z_i/H))² (Polygon-Orakel wie in Task_47), gemeinsamer Maßstab: Verhältnis der Flächen zweier Varianten = analytisches Verhältnis; Kugel: Serie symmetrisch um die Mitte → paarweise gleiche Flächen; gleiche Modellpunkte liegen in allen Varianten einer Achse an derselben Szenenposition (Quader mit Bohrung: Bohrungsmitte identisch, `toBeCloseTo` 1e-12); leere Ebene übersprungen und gemeldet; Serie N = 1 identisch zum Einzelschnitt aus Task_47.
- **Projekt:** Serie erzeugt N Varianten mit `origin`, übrige Szene (Ränder, Sensoren) identisch zur Ausgangsvariante; „Schnitt neu legen“ ersetzt nur die Schnittkörper; Rundreise mit und ohne eingebettetes Modell; Größengrenze greift.
- **E2E:** Modell laden, Serie mit 3 Schnitten, „Weiter“, übernehmen → 3 Varianten in der Leiste, jede mit Körpern; Vergleich (Task_52) lässt sich öffnen (Knopf `case-compare` in der Variantenleiste, Dialog `compare-dialog`; „Alle rechnen“ = `compare-run-all` bzw. API `case.run { all: true }`).
- Bestehende Tests (`mesh-slice.spec.ts`, `tests/unit/core/mesh/`) bleiben unverändert grün.

## Entscheidungen per Delegation

- **Gemeinsame Einpassung:** neues optionales Feld `ImportSource.frame` (Bezugsrahmen); `sliceSeries` setzt es auf die Modellhülle in den Ebenenkoordinaten der Achse. `planImport` richtet Einpassen/Bezugsmaß/Lage an `frame` aus (fehlt es: Hülle der Umrisse wie bisher) und liefert die verwendete Abbildung als `ImportPlan.matrix`. Gemischte Achsen: je Achse eigener Rahmen, also eigene Matrix.
- **Einzelschnitt unverändert:** leere Liste „Schnitte“ → bisheriger Weg (Quelle ohne `frame`, Einpassung an der Schnittkontur); zusätzlich im Übernahme-Dialog „Ziel: Aktive Variante | Neue Variante“.
- **Serie:** Standard „ohne Ränder“ (`(i+1)/(n+1)`, Ränder schneiden oft nur Ecken), Anzahl 1–50, von/bis = Modellhülle der Achse; Lagen werden auf die angezeigten Nachkommastellen gerundet, damit die Namen glatt sind. Leere Ebenen werden in der Liste markiert und beim Anlegen übersprungen.
- **Übernahme:** Der Übernahme-Dialog zeigt den ersten Schnitt; seine Einstellungen (Einpassen, Material, Rolle …) gelten über `planImport(base, source_i, options)` für alle Schnitte. Neue Varianten am Ende der Leiste, `basedOn` = aktive Variante, die aktive bleibt aktiv. **Ist die aktive Variante leer (keine Körper, keine Herkunft), übernimmt sie den ersten Schnitt** (sonst bliebe eine nutzlose leere Variante; so zeigt die Leiste genau n Varianten).
- **Rücknahme der Serie:** kein Undo-Schritt in einer Szenenhistorie (die Serie betrifft mehrere Varianten), sondern Toast „n Schnitt-Varianten angelegt“ mit „Rückgängig“ (`revertSliceCases` + `ProjectSession.replaceProject`); er bleibt bis zum Schließen.
- **Herkunft** `mesh-slice` streng: `model {name, checksum}`, `axis`, `position` (Modelleinheiten), `unit`, `matrix`, `shapes`; andere `kind` bleiben frei.
- **„Schnitt neu legen“:** Knopf in der Variantenleiste (nur bei Schnitt-Varianten); Dialog mit fester Achse und Einheit; neue Körper übernehmen IDs, Namen, Zeichenposition sowie Material/Rolle/Anfangstemperatur des alten Schnittkörpers, Abbildung = gespeicherte `matrix`. Kommando und Herkunft in **einem** Undo-Schritt (`SceneHistory.onStep` + `ProjectSession.executeWithOrigin`).
- **Modell im Projekt:** Top-Level `models` (nicht in `origin`), FNV-1a-64-Prüfsumme über das verschweißte Netz, f32 wenn verlustfrei, Grenze 8 MiB Binärdaten; Schalter „Modell in der Projektdatei speichern“ standardmäßig an, wenn unter der Grenze. Ohne eingebettetes Modell fragt „Schnitt neu legen“ nach der Datei und vergleicht die Prüfsumme (nicht den Namen – umbenannte Dateien gelten). Projektdateien mit Modell werden auch mit einer Variante als Projekt gespeichert.
- **API/MCP:** keine neuen Kommandos (bräuchte einen Upload-Weg für Modelldateien, wie Task_47); `case.list`/`project.get` liefern die Herkunft und die Modelle. Die App ruft Kern und Sitzung direkt (wie `applyImport`).
- **Design:** Block „Schnittserie“ (`docs/design.md`, Artefakt `docs/design/haupt-editor.html`): Liste mit `--bg-sunken`-Zeilen, aktueller Eintrag `--bg-active` + Akzentkante, leere Lage in `--warn`, Ebenen der Liste fein in der Seitenansicht. Finale Sichtprüfung durch den Nutzer offen.

## Offene Fragen

- (keine)

## Erkenntnisse für Folge-Agenten

- **Schnittstellen:** `sliceSeries(mesh, planes, { unit, tol? })` → `{ items: [{ index, plane, slice, source }], empty: [{ index, plane }] }` (`src/core/mesh/series.ts`, dazu `evenPositions`, `modelFrame`); `ImportSource.frame`, `ImportPlan.matrix`; `src/core/project/mesh-slices.ts` (`addSliceCases`, `revertSliceCases`, `resliceCommand`, `sliceGroupOptions`, `sliceCaseName`), `slice-origin.ts` (`MeshSliceOrigin`, `isMeshSliceOrigin`, `decodeMeshSliceOrigin`), `models.ts` (`meshChecksum`, `encodeModel`, `decodeModel`, `decodeModelJson`, `modelBytes`, `setModel`, `findModel`, `MODEL_EMBED_MAX_BYTES`), `project.ts` (`setCaseOrigin`, `pruneModels`, exportiertes `orderProject`), `ProjectSession.replaceProject` / `executeWithOrigin`, `SceneHistory.onStep`.
- `sliceCaseName` nutzt `formatNumber` (DE: echtes Minus U+2212, Komma) und kürzt Nullen; `−0` → `0`.
- Rundreise-Tests der Projektdatei vergleichen Text: Sensor-Objekte in Fixtures in der Feldreihenfolge von `decodeScene` schreiben (`id, name, x, y, kind`), sonst unterscheidet sich die erste Serialisierung von der zweiten.
- E2E: Der Vergleichsdialog schließt mit `compare-close` (Escape schließt ihn nicht); Toasts erscheinen nur, wenn ihre Bedingung im `.ed-toasts`-Sammel-`{#if}` in `App.svelte` steht.
- Ein Modell aus der Sitzung liegt in `meshModels` (App, Map je Prüfsumme); eingebettete Modelle werden bei Bedarf dekodiert. Bei sehr großen Netzen kostet `meshChecksum` beim Laden eine Schleife über alle Bytes (bei 5 Mio. Dreiecken ≈ 180 MB – nicht gemessen).
