# Task_47: 3D-Modell laden und als Schnitt simulieren (STL/OBJ → Schnittebene → Körper)

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_47.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Nutzer laden ein 3D-Modell (STL binär/ASCII, OBJ), wählen eine Schnittachse (X, Y oder Z) und verschieben die Schnittebene mit Live-Vorschau. Die Schnittkontur wird als **echte, rechnende Körper** (Pfadformen) über die gemeinsame Übernahme-Pipeline aus Task_44 in die Szene übernommen; danach läuft die Strömungs-/Wärmesimulation (CFD) wie für jeden anderen Körper. Auftrag des Nutzers (2026-12-09): „3D-Modelle reinladen, Schnitt auf x-, y- oder z-Achse (verschiebbar mit Vorschau), um daraus eine CFD-Simulation zu machen.“

## Kontext & Abhängigkeiten

- **Übernahme-Pipeline (Task_44):** `src/core/scene/import/types.ts` (`ImportSource`, `ImportOutline`), `src/core/scene/import/outlines.ts` (`planImport`, `importCommand`), Dialog `OutlineImportDialog.svelte` (Einpassen, Maßstab, Material, Vereinfachen, eine Undo-Stufe). Der 3D-Schnitt liefert nur eine `ImportSource`.
- **Vorbild Dialogablauf:** Task_45/46 (`TraceDialog.svelte` → `onNext` → `OutlineImportDialog`), Menüeintrag im Datei-Menü und unter Einfügen.
- **Pfadformen (Task_23):** `lineCubic` (`svg-path.ts`), `simplifyRdp` (`fit.ts`), Grenzen `MAX_CONTOURS`/`MAX_PATH_NODES`.
- **Lizenz:** keine neue Abhängigkeit (eigener STL/OBJ-Leser und eigener Schnitt, einige hundert Zeilen); keine Fremdmodelle im Repo, Testmodelle werden im Test erzeugt.
- **Design:** neue Elemente (Dialog „3D-Modell schneiden“, Achsenwahl, Positionsregler, Seitenansicht mit ziehbarer Schnittlinie, Schnittvorschau) im Artefakt `docs/design/haupt-editor.html` und `docs/design.md` ergänzen; Feld-/Vorschau-Overlays achromatisch, nur Tokens. Design-Entscheidungen sind an den Agenten delegiert (Nutzer, 2026-12-03).

## Umfang

**Gehört dazu:**

- **Leser (Kern, ohne DOM):** STL binär (80-Byte-Kopf, Dreiecksanzahl, 50 Byte je Dreieck), STL ASCII (`solid … facet … vertex`), OBJ (`v`, `f` mit `v/vt/vn`, negative Indizes, Polygone per Fächer trianguliert). Erkennung binär/ASCII über die erwartete Dateigröße. Grenzen (Dreiecke ≤ 5 Mio.), Fehlertexte für leere/kaputte Dateien.
- **Verschweißen:** Eckpunkte über quantisierte Koordinaten zusammenführen (STL hat keine gemeinsamen Ecken), damit Schnittsegmente über Kanten verkettet werden können.
- **Schnitt:** Ebene senkrecht zu X, Y oder Z an Position `p`; Ebenenkoordinaten (u, v): X-Schnitt → (y, z), Y-Schnitt → (x, z), Z-Schnitt → (x, y). Ecken genau auf der Ebene werden der positiven Seite zugeschlagen (Symbolic Perturbation), damit keine entarteten Segmente entstehen. Segmente über Kantenschlüssel zu geschlossenen Schleifen verketten; offene Ketten (nicht dichte Netze) bei kleiner Lücke schließen, sonst verwerfen und zählen.
- **Ergebnis als `ImportSource`:** alle Schleifen in einem Umriss mit Füllregel `evenodd` (Umlaufsinn egal, Löcher ergeben sich aus der Schachtelung), Strecken als `lineCubic`, Vereinfachung per RDP mit einstellbarer Toleranz; `unit` = Meter je Modelleinheit (Wahl mm/cm/m/in, Standard mm), `yDown: false`.
- **Dialog:** Achse X/Y/Z, Positionsregler (Modellkoordinaten, Anzeige mit Einheit), Seitenansicht des Modells (Projektion) mit ziehbarer Schnittlinie, Hauptvorschau mit Silhouette (blass) und Schnittfläche; Zähler Teile/Löcher/Knoten, Hinweis bei leerem Schnitt oder offenen Ketten; „Weiter“ → `OutlineImportDialog` (dort Einpassen/Maßstab/Material).
- **API/MCP:** nicht in diesem Task (Modelldatei bräuchte Upload-Weg), siehe offene Fragen.
- **Doku:** `docs/user-guide.md` (+ `.en`), `docs/architecture.md` (neues Kernmodul `src/core/mesh/`), `docs/design.md`, `docs/testing.md`, Aufarbeitung `docs/research/Task_47-3d-schnitt.md`.

**Gehört nicht dazu:**

- 3D-Simulation, Schnitt unter beliebigem Winkel, STEP/IGES/3MF/glTF, Farben/Materialien aus dem Modell, Reparatur kaputter Netze über das Schließen kleiner Lücken hinaus.
- Änderungen an Löser, Rasterung oder Szenenformat.

## Research vorab

- **Fragen:** Dateiformate STL/OBJ (Spezifikation, Fallstricke: ASCII-STL, das mit „solid“ beginnt, aber binär ist), Schnittalgorithmus (Dreieck–Ebene, Verkettung über Kantenschlüssel, Umgang mit Ecken auf der Ebene), Füllregel für Schleifen, Testorakel.
- **Ergebnis:** [`docs/research/Task_47-3d-schnitt.md`](../../docs/research/Task_47-3d-schnitt.md).
- **Freigabe durch den Nutzer vor der Umsetzung:** nein – Entscheidung per Delegation.

## Umsetzungsschritte

1. Research aufarbeiten, Testorakel festlegen.
2. Kern (TDD): `src/core/mesh/read.ts` (STL/OBJ, Verschweißen), `src/core/mesh/slice.ts` (Schnitt, Verkettung, `ImportSource`).
3. Design-Ergänzung (Artefakt + `docs/design.md`), CSS-Block in `editor.css`.
4. Dialog `MeshSliceDialog.svelte`, Einbindung in `App.svelte` (Datei-Menü, Einfügen-Menü), i18n de/en.
5. E2E: Modell laden → Achse/Position → Weiter → Übernehmen → Körper vorhanden, Undo entfernt sie.
6. Doku, Changelog.

## Tests

- **Unit (Kern, Node):** Würfel (Kante 2) – jeder Schnitt ergibt ein Quadrat der Fläche 4 auf allen drei Achsen, auch genau durch Ecken; Kugel (Ikosaeder-Unterteilung) – Schnitt in Höhe h ergibt eine Schleife, Fläche zwischen innerem Polygon-Orakel und πρ²; Torus – Z-Schnitt durch die Mitte ergibt 2 Schleifen (Ring, Fläche ≈ π((R+r)²−(R−r)²)), X-Schnitt durch die Mitte 2 getrennte Kreise; Schnitt außerhalb → leer. Binär- und ASCII-STL desselben Netzes ergeben identische Schnitte; OBJ mit Vierecken und negativen Indizes; kaputte Dateien → Fehler. Übernahme über `planImport` ergibt gültige Pfadformen (`validatePath`), Ring mit Loch.
- **E2E:** Dialogablauf wie oben.

## Entscheidungen per Delegation

- Keine API/MCP (`mesh.slice`) in diesem Task: Modelldateien bräuchten einen Datei-/Upload-Weg in der API. Mögliche Folgestufe: Kommando mit Daten-URL wie bei `image.*`.
- Standardachse Y (Seitenansicht bei „Z oben“), Standardeinheit mm, Ebene mittig.
- Kein Worker: Schnitt auf dem Hauptthread, höchstens einmal je Bild (`requestAnimationFrame`).

## Erkenntnisse für Folge-Agenten

- **Schnittregel:** „Ecke auf der Ebene zählt positiv“ macht jeden Schnitt entartungsfrei; Folge: Ebene genau auf der Oberkante liefert einen hauchdünnen Schnitt, auf der Unterkante einen leeren (E2E prüft die Unterkante).
- **Füllregel evenodd** statt Umlaufsinn: Torus/Rohr ergeben Löcher von selbst, Dreiecksorientierung der Datei ist egal.
- **Silhouette im Canvas:** Projizierte Vorder- und Rückseiten haben entgegengesetzten Umlaufsinn und heben sich bei `fill("nonzero")` auf (unsichtbare Silhouette). Jedes Dreieck vor dem Zeichnen gleichsinnig orientieren.
- **Biome `noFocusedTests`** schlägt auch in `.svelte` bei einer Funktion namens `fit(...)` an (Jasmine-`fit`) – Funktion umbenennen (`fitView`).
- **Zahlen in E2E:** `formatInteger` setzt im Deutschen ein schmales Leerzeichen als Tausendertrenner (`4 096`), nicht den Punkt.
- **Zeilenenden:** siehe Roadmap/README (Design-Kopie-Test und CRLF im Checkout).
- Ergebnis: Unit 16 Tests (`tests/unit/core/mesh/`), Design-Kopie-Block, E2E `mesh-slice.spec.ts`; komplette Unit-Suite grün (1573), E2E SVG-Import/Trace unverändert grün.
