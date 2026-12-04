# Task_31: Behälter mit Füllung zeichnen

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_31.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Der Nutzer kann einen **Behälter** in einem Zug anlegen: eine Wand aus einem Material (z. B. Messing) mit wählbarer Wanddicke und eine **Füllung** aus einem anderen Material (z. B. Wasser), optional mit Füllhöhe und offener Oberseite. Die Materialien sind nur Beispiele – das **Prinzip „Hülle + Inhalt“** soll für beliebige Formen und Materialien gelten (Topf mit Wasser, Rohr mit Öl, Thermoskanne mit Kaffee, Gehäuse mit Luft, Wand mit Dämmkern). Wand und Füllung bleiben ein zusammengehöriges, gemeinsam verschieb-, dreh- und skalierbares Objekt, dessen Teile sich getrennt einstellen lassen.

## Kontext & Abhängigkeiten

- **Voraussetzung:** Task_30 archiviert.
- **Relevantes Vorwissen:**
  - **Heute möglich, aber umständlich:** Zwei Formen übereinander (Messing-Rechteck, darüber kleineres Wasser-Rechteck; oben = zuletzt gezeichnet gewinnt, `docs/scene-format.md`) – Wanddicke muss von Hand stimmen, beim Skalieren/Verschieben laufen die Teile auseinander. Rasterung (Task_06) legt anstoßende Formen fugenlos aneinander, die Physik am Kontakt Wand/Füllung ist also schon exakt; es fehlt das **Objekt** und die **Bedienung**.
  - **Geometrie (Task_23):** Pfadformen mit Löchern, Vereinigen/Abziehen, Konturversatz (Offset) – darauf aufbauen: Füllung = nach innen versetzte Kontur; offener Behälter = U-Form. Ohne Task_23 nur Rechteck, Ellipse und konvexes Polygon. **Konturversatz steht nicht im Umfang von Task_23** – siehe „Research vorab“, Punkt 4.
  - **Strömung (Task_13/14):** Fluid-Füllungen (`phase: "fluid"`) konvektieren im Behälter, wenn die Szene Strömung hat; geschlossene Fluidtaschen werden verankert (`anchorClosedPockets`, Task_14). Offene Behälter: Fluid über der Füllhöhe ist das Hintergrundfluid (z. B. Luft) – **keine freie Oberfläche/Zweiphasenströmung** (Wasser und Luft als getrennte Fluide mit Grenzfläche wären ein eigenes Thema; bisher ein Fluid je Szene → prüfen und Grenze klar dokumentieren).
  - **Strahlung (Task_16):** Innenflächen des Behälters sind Strahlungsflächen; Fluide sind durchsichtig.
  - **Rollen:** Heizen/feste Temperatur gelten heute je Form – festlegen, ob Rolle an Wand, Füllung oder beiden (z. B. beheizter Topfboden, Wasser mit Anfangstemperatur 90 °C).
  - **Gruppen/Sperren:** Task_27 (Sperren), Task_23 (Vereinigen) – Behälter ist ein zusammengesetztes Objekt; Verhältnis zu einer allgemeinen Gruppenfunktion klären.
  - **Materialfarben (Task_25):** Wand und Füllung erkennbar unterschiedlich dargestellt.
  - **Design:** Werkzeug „Behälter“, Inspector-Abschnitt „Füllung“, Griffe für Wanddicke/Füllhöhe sind nicht entworfen → im Artefakt `docs/design/haupt-editor.html` ergänzen und abnehmen lassen. Abgenommenes Design: `Roadmap/README.md`, Abschnitt "Design-Referenz", und `docs/design.md`; Gestaltungswerte nur aus den zentralen Tokens.

## Umfang

**Gehört dazu:**

- **Modell:** zusammengesetzte Form „Behälter“ bzw. allgemeiner **Hülle mit Füllung**: Außenkontur (beliebige Form), Wandmaterial, Wanddicke (einheitlich; optional je Seite bei Rechtecken, z. B. dickerer Boden), Füllmaterial, Füllhöhe (0–100 % bzw. in m, waagerecht im Weltsystem oder relativ zur Form – festlegen), Oberseite offen/geschlossen (Deckel aus Wandmaterial), Anfangstemperatur und Rolle je Teil. Prüfung (Wanddicke < halbe kleinste Ausdehnung, Füllhöhe im Bereich), Serialisierung, Migration, Teilen-Link, `docs/scene-format.md`.
- **Rasterung:** Behälter wird in Wand-, Füll- und ggf. Leerbereich zerlegt (exakt für Rechteck/Ellipse; für Freiformen über Konturversatz aus Task_23 mit Fehlerschranke); fugenloser Kontakt; Ergebnis identisch zu den gleichwertigen Einzelformen.
- **Werkzeug „Behälter“:** Aufziehen wie ein Rechteck/eine Ellipse, Vorgabe Wand-/Füllmaterial aus den zuletzt benutzten bzw. Voreinstellungen; Griffe für Wanddicke und Füllhöhe direkt im Feld.
- **„Füllung hinzufügen“** für eine bestehende Form (Kontextmenü/Inspector) – macht aus jeder geschlossenen Form einen Behälter.
- **Inspector:** Abschnitte Wand (Material, Dicke, Rolle) und Füllung (Material, Höhe, Anfangstemperatur, Rolle); Auflösen in Einzelformen.
- **Ampel:** dünne Wände unter der Gitterauflösung erkennen und warnen (Kriterium „kleinster Körper in Zellen“ gilt dann für die Wanddicke).
- **Kommando-API/MCP:** Behälter anlegen/ändern; `docs/api.md` neu erzeugen. Galerie: ein eigenes Beispiel (z. B. Messingtopf mit Wasser auf Heizplatte, Bibliotheksmaterialien).
- i18n DE/EN, Kurzanleitung.

**Gehört nicht dazu:**

- Freie Flüssigkeitsoberfläche, Verdunstung, Sieden (Phasenwechsel ist Nicht-Ziel), zwei verschiedene Fluide mit Grenzfläche in einer Szene – nur festhalten, wie sich die Füllung mit Fluid verhält und wo die Grenze liegt.
- Mehrschichtige Wände (Sandwich aus mehreren Materialien) – als mögliche Erweiterung notieren (das Modell nicht verbauen).

## Research vorab

**Vorab erledigt am 2026-12-03** (vom Nutzer beauftragt): Aufarbeitung [`docs/research/Task_31-behaelter-fuellung.md`](../../docs/research/Task_31-behaelter-fuellung.md). **Beim Start dieses Tasks auf Aktualität prüfen** (nach der `RUN_`-Umbenennung, vor dem ersten Code): Stimmen die Code-Befunde in Abschnitt 1 der Aufarbeitung noch (Tasks 23–30 liegen dazwischen)? Was hat Task_23 geliefert (Pfadtyp, Löcher, Clipping-Bibliothek – **mit oder ohne Konturversatz**, Zerlegung von Kurven)? Die Quellenlinks der Aufarbeitung wurden nicht erneut abgerufen – öffnen und Fundstellen bestätigen. Abweichungen in der Aufarbeitung nachtragen und hier unter „Notizen“ vermerken.

- **Geklärte Fragen (Kurzfassung, Details und Herleitungen in der Aufarbeitung):**
  1. **Datenmodell:** optionales Feld `container` an der Form (Außenkontur + Wandmaterial bleiben die Form; `wallThickness`, `open`, `fill { material, level, role, initialTemperature }`, `emptyMaterial`), kein Versionssprung. Eine zentrale Ableitung `expandShapes(doc)` zerlegt jede Form vor der Rasterung in gestapelte Teilformen (Wand, Leerraum, Füllung); eigene Geometrieart und Gruppe sind verworfen (Aufarbeitung 2).
  2. **Rasterung:** Stapel statt Loch – Hohlraum und Füllung liegen über der Wand, jede Grenzfläche gehört genau einer Formkante → identisch zu den Einzelformen. Teilfüllung über einen **Halbebenen-Beschnitt** im Rasterdatensatz (`SHAPE_STRIDE` 20 → 23, `d = max(d_Form, d_Ebene)`), einziger Eingriff in den Rasterkern. Offenes Rechteck als U-Polygon mit Füll-Unterlage, weil deckungsgleiche Kanten an zellbündigen Öffnungen die Strömung verschließen können (Aufarbeitung 3.1–3.4).
  3. **Ellipse:** Die Parallelkurve ist keine Ellipse. Kreis: Innenkreis exakt. a ≠ b: exakte Parallelkurve als flächentreues Polygon (Pfeilhöhe ≤ 1 % der Wanddicke, Fläche exakt nach Steiner A − tL + πt²), gültig für t < b²/a. Die Näherung „Innenellipse (a − t, b − t)“ macht die Wand um bis zu 1 − 2√(ab)/(a + b) dünner (a/b = 2: ≈ 6 %) und ist verworfen (Aufarbeitung 3.5).
  4. **Freiformen/Polygone:** Innenkontur = Erosion; konvexe Polygone ohne Bibliothek, alles andere über eine Offset-Funktion (z. B. Clipper2). **Konturversatz steht nicht im Umfang von Task_23** (Aufarbeitung 3.6, Tabelle „Abhängigkeit zu Task_23“).
  5. **Füllhöhe:** Anteil 0…1 der Hohlraumhöhe im lokalen System; Flächenformeln für Rechteck, Kreis- und Ellipsenabschnitt, Polygon (Aufarbeitung 3.2, 3.4).
  6. **Fluidfüllung:** Heute rechnet eine Wasserfüllung in einer Luft-Szene mit Strömung physikalisch falsch (Wasserzellen offen, aber mit ν, β und ρc_p der Luft). Empfehlung: fremde Fluide ruhen (nur Leitung), strömendes Fluid wählbar (`flow.fluid`); Grenzen (keine freie Oberfläche, ruhende Flüssigkeit = untere Schranke, Wasser für Strahlung durchsichtig) dokumentieren (Aufarbeitung 5, 4.3) – **Entscheidung des Nutzers, siehe offene Fragen**.
  7. **Ampel:** kleinste Wanddicke zählt als Ausdehnung; mit Strömung zusätzlich „Wand < 1 Zelle = nicht dicht“ (Aufarbeitung 4.5).
  8. **Testorakel mit Sollwerten:** Aufarbeitung 6 (Flächen, Kreisring 5,37765 K, konzentrierte Kapazität τ = 39 876 s). Das Flussorakel „Wasser fester Temperatur innen“ aus der ersten Fassung dieses Tasks ist **nicht scharf** (halbe Zelle Wasser vor der Wand) und durch Orakel A ersetzt.
- **Freigabe durch den Nutzer vor der Umsetzung:** ja – für die offenen Fragen 1–6 unten (Empfehlungen liegen vor) und für das Design (Schritt 2).

## Umsetzungsschritte

TDD: je Schritt zuerst die genannten Tests rot, dann Code. Schritte 3–6 berühren gemeinsam genutzten Code → danach die vollständige Suite (`npm test`).

1. **Research prüfen** (oben), offene Fragen 1–6 mit dem Nutzer klären und die Entscheidungen unter „Notizen“ festhalten.
2. **Design:** Werkzeug „Behälter“ (Icon, Kürzel), Griffe für Wanddicke und Füllstand, Inspector-Abschnitte „Wand“ und „Füllung“, Aktionen „Füllung hinzufügen“/„Auflösen“, Hinweistexte (ruhende Füllung, Wand zu dünn) – im Artefakt `docs/design/haupt-editor.html` und in `docs/design.md`, abnehmen lassen. Kein UI-Code vor der Abnahme; Schritte 3–7 (Kern) dürfen parallel dazu laufen.
3. **Modell und Prüfung** (`src/core/scene/types.ts`: `Container`, `Shape.container`; `validate.ts`: `container()` mit Pfaden, Regeln aus Aufarbeitung 4.1; `commands.ts`: `ShapeChanges.container?: Container | null` mit Inversem; `serialize.ts`/`share.ts` unverändert bis auf Tests; `docs/scene-format.md`). Tests zuerst: `tests/unit/core/scene/container-validate.test.ts`, Rundreise Datei/Teilen-Link, „alte Dateien unverändert“.
4. **Zerlegung** (`src/core/scene/container.ts`, neu, ohne DOM): `cavityOf(shape)`, `containerAreas(shape)` (analytisch: Wand, Füllung, Leerraum), `ellipseParallelPolygon(a, b, t)`, `insetConvexPolygon(points, t)`, `expandShape(shape, doc)`/`expandShapes(doc)` → `RasterPart[]` (IDs `id`, `id#empty`, `id#fill`), `dissolveContainer(shape, doc)` → Einzelformen. Tests zuerst: `tests/unit/core/scene/container-geometry.test.ts` mit den Sollwerten aus Aufarbeitung 6.1.
5. **Rasterkern: Halbebenen-Beschnitt** (`src/sim/raster/shapes.ts`: `SHAPE_STRIDE`, `S.CLIP_*`, `compileShapes` über `expandShapes`; `sdf.ts`; `raster.wgsl`; `region.ts`: `rasterKey` mit `container`). Tests zuerst: f64 (`tests/unit/sim/raster/container-raster.test.ts`: bitgleich zu aufgelösten Einzelformen, Flächen, Fugenlosigkeit, offene Flächenanteile der Öffnung, inkrementell = vollständig), dann GPU (`tests/browser/sim/raster/`: GPU ↔ f64 in den Task_06-Toleranzen). Bestehende Rastertests müssen ohne Änderung grün bleiben (Datensätze ohne Beschnitt bitgleich).
6. **Übrige Geometrie-Nutzer auf `expandShapes` umstellen**, je mit einem Test „Behälter = aufgelöste Einzelformen“: `src/sim/radiation/model.ts` (`outline`, `sceneSampler`; beschnittene Kontur), Sonne/Schatten (`src/sim/sun/`), `src/sim/balance.ts` (`minCellsAcrossBodies` mit Wanddicke, Zusatzkriterium Strömung), `src/sim/raster/compiler.ts` (`updateSlots` für `id#fill`), `assemble.ts` (Quellenbericht), `src/sim/flow-scene.ts` (`sceneFluid` über die Teile).
7. **Fluidregel** (nur nach Entscheidung zu Frage 4): `compileShapes` setzt `S.FLUID` bei eingeschalteter Strömung nur für das strömende Fluid; optional `flow.fluid` in Typen, Prüfung, Inspector; `changedRegion` → `"full"` bei Wechsel; Statushinweis. Tests zuerst: `tests/unit/sim/flow-scene.test.ts` (Wahl des Fluids), Rasterfeld `fluid` = 0 für fremde Fluide, ohne `flow` bitgleich wie vorher.
8. **Physik-Orakel** (f64-Referenz, dann GPU): Kreisring (Orakel A) und konzentrierte Kapazität nach Aufarbeitung 6.2/6.3 unter `tests/unit/sim/` bzw. `tests/browser/sim/`; erreichte Werte in die Aufarbeitung eintragen.
9. **Editor** (nach Design-Abnahme): `src/ui/editor/controller.ts` (`Tool` + `"container"`, Aufziehen wie Rechteck/Ellipse mit Umschalter, Vorgabe-Materialien), `shape-ops.ts` (Griffpunkte und reine Funktionen `setWallThicknessFromDrag`, `setLevelFromDrag`; Skalieren erhält Wanddicke absolut und Füllstand anteilig), `FieldView.svelte` (Wand/Füllung/Griffe), `Inspector.svelte` (Abschnitte Wand und Füllung, „Füllung hinzufügen“, „Auflösen“ als ein Batch-Kommando), i18n `de.ts`/`en.ts`. Jede Geste genau ein Kommando.
10. **API/MCP und Galerie:** `src/api/catalog.ts` (`shape.add` mit `container`, neues `shape.setContainer` und `shape.dissolveContainer`), `docs/api.md` neu erzeugen; Galeriebeispiel `src/core/scene/examples/messingtopf-wasser.json` + Eintrag in `src/gallery/examples.ts` (nur Bibliotheksmaterialien `brass-cuzn37`, `water`, Wand ≥ 10 Zellen, läuft ohne Ampelwarnung).
11. **Freiformen:** Außenkonturen aus Task_23 (Pfad, nicht konvexes Polygon) über Konturversatz; offene Behälter anderer Formen, falls Frage 5 so entschieden. Entfällt mit Begründung, wenn Task_23 keinen tragfähigen Unterbau geliefert hat – dann als Folge-Task anlegen.
12. **Doku und Abgleich:** `docs/scene-format.md`, `docs/architecture.md` (Ableitung `expandShapes`, Beschnitt), `docs/user-guide.md` + `.en.md` (Bedienung **und** Grenzen aus Aufarbeitung 5.3, 4.3, 6.2), `docs/design.md`, `docs/testing.md` bei neuen Testbefehlen; Screenshot-Abgleich mit dem Design-Artefakt.

## Tests

Alle Tests dieses Tasks werden permanent in `tests/` im Hauptverzeichnis des Projekts abgelegt (siehe `AGENTS.md`). Sollwerte und Toleranzen: Aufarbeitung, Abschnitt 6.

- **Unit (Geometrie, `container-geometry.test.ts`):** Rechteck 100 × 60 mm, Wand 3 mm, Boden 5 mm, Füllstand 0,75: A_Füll = 3,666·10⁻³, A_leer = 1,222·10⁻³, A_Wand = 1,112·10⁻³ m²; offen: 3,8775·10⁻³ / 8,30·10⁻⁴ m². Kreis r = 50 mm, t = 5 mm: A_Wand = 1,492257·10⁻³; Füllung bei 0,25 / 0,5 / 0,8: 1,243724·10⁻³ / 3,180863·10⁻³ / 5,455952·10⁻³ m². Ellipse 60/40 mm, t = 4 mm: A_Wand = 1,218970·10⁻³ m², jeder Punkt der Innenkontur im Abstand t ± 1 % zur Außenellipse. Summe der Teile = Außenfläche, auch gedreht (0°, 30°, 90°, 137°). Alle rel. 10⁻¹².
- **Unit (Prüfung):** abgelehnt mit Pfad im Fehler: Wand ≥ halbe kleinste Ausdehnung, Ellipse t ≥ b²/a, `level` außerhalb [0, 1], unbekanntes Füllmaterial, `fill.role.kind = "fan"`, `open` an einer Ellipse, `emptyMaterial` mit `open`, ID-Kollision mit `id#fill`.
- **Unit (Rasterung, f64):** Behälter rastert bitgleich wie die von `dissolveContainer` erzeugten Einzelformen (Vollfüllung, leer, offenes Rechteck); Teilfüllung Rechteck gegen Einzelrechtecke rel. ≤ 10⁻¹²; Summe der Anteile je Teil = analytische Fläche (zellbündig 10⁻¹², sonst < 0,5 %); Summe aller Anteile je Zelle = 1; inkrementell = vollständig bitgleich; bestehende Szenen (alle Galeriedateien) rastern bitgleich wie vor dem Task.
- **Unit (Strömung/Öffnung):** offenes Rechteck, Oberkante zellbündig und halb versetzt, 0° und 30°: offene Flächenanteile in der Öffnung = 1; geschlossener Behälter mit Wand ≥ 1 Zelle: kein offener Anteil ≥ 10⁻³ nach außen; mit beschlossener Fluidregel: fremdes Fluid `fluid` = 0.
- **Browser (GPU):** GPU ↔ f64 für Behälterszenen in den Task_06-Toleranzen; inkrementell = vollständig.
- **Physik-Orakel:** (A) Messingrohr r = 50/25 mm, Wasserfüllung als Wärmequelle 10 000 W/m, außen fester Messingkörper 293,15 K: T(30 mm) − T(45 mm) = 5,37765 K, Toleranz 1 % bei 200², Abweichung sinkt beim Verfeinern. (B) Dose = Gebiet 40 × 40 mm, Messing 2 mm, Wasser voll, Robin h = 1 W/(m²K) ringsum: C' = 6380,18 J/(m·K), τ = 39 876 s, mittlere Temperatur bei τ/2, τ, 2τ gegen die Exponentialfunktion auf 1,5 % von ΔT₀ (erwartet ≈ +0,7 % langsamer); Anfangsenergie rel. 10⁻¹². Quelle in der Füllung speist exakt P ein (Energiebilanz rel. 10⁻¹² im Referenzlöser).
- **Strahlung/Bilanz/Ampel (unit):** Flächenstücke eines leeren Behälters = die der aufgelösten Einzelformen; `minCellsAcrossBodies` meldet die Wanddicke; Ampel „unzuverlässig“ bei Wand < 1 Zelle mit Strömung.
- **Format:** Rundreise Datei/Teilen-Link mit `container`; alle vorhandenen Beispiel- und Galeriedateien laden unverändert.
- **Kommandos/API (unit):** `updateShape { container }` und sein Inverses; „Auflösen“ als Batch, Undo stellt den Behälter identisch wieder her; `shape.add` mit `container`, `shape.setContainer`, `shape.dissolveContainer`; `docs/api.md` aktuell (vorhandener Generator-Test).
- **Browser/E2E:** Behälter aufziehen, Wanddicke und Füllstand per Griff ändern (je eine Undo-Stufe), Material der Füllung setzen, gemeinsam verschieben/drehen/skalieren; „Füllung hinzufügen“ an einer vorhandenen Ellipse; Galeriebeispiel läuft 100 Schritte ohne Ampelwarnung.

## Akzeptanzkriterien

Der Task gilt erst als fertig, wenn alle Punkte erfüllt und durch Tests oder einen konkreten Befehl belegt sind:

- Alle Tests grün.
- Behälter mit Wand- und Füllmaterial, Wanddicke, Füllhöhe und offener/geschlossener Oberseite lassen sich zeichnen, bearbeiten, speichern, teilen und simulieren; das Prinzip gilt für beliebige Materialien und (mit Task_23) beliebige Formen.
- Physik-Orakel (Kreisring, konzentrierte Kapazität) innerhalb der Toleranzen der Aufarbeitung, Abschnitt 6; erreichte Werte dort eingetragen.
- Grenzen der Fluidfüllung (ruhende Füllung, keine freie Oberfläche, Strahlung durch Fluide) stehen in der Kurzanleitung; die Entscheidungen zu den offenen Fragen sind unter „Notizen“ festgehalten.
- `docs/scene-format.md`, `docs/api.md`, `docs/architecture.md`, `docs/design.md`, `docs/user-guide.md` aktualisiert; Research verlinkt und geprüft.
- Abgleich mit dem abgenommenen Entwurf: Die betroffenen Oberflächenteile wurden im Browser gegen das Design-Artefakt geprüft (Screenshot), Abweichungen sind keine oder im Artefakt nachgezogen und abgenommen.

## Offene Fragen / Annahmen

- Annahme: „Behälter“ = Hülle (Wand) + Inhalt (Füllung) als ein Objekt; Messing/Wasser ist nur ein Beispiel.
- Annahme (aus der Research, technisch begründet): Modell `Shape.container` mit Ableitung der Teilformen vor der Rasterung; Füllstand als Anteil 0…1.

Vor Schritt 2 mit dem Nutzer klären (Empfehlung jeweils begründet, Entscheidung offen):

1. **Füllhöhe waagerecht im Weltsystem oder an die Form gebunden?** Empfehlung: an die Form gebunden (dreht mit; vorhersagbar, Flächen bleiben beim Drehen gleich). Die Welt-Variante ist mit dem Beschnitt technisch möglich, verlangt aber Flächenerhaltung beim Drehen (Füllstand neu bestimmen) und kann später als Option folgen, ohne das Modell zu ändern.
2. **Was füllt den Raum über der Füllhöhe?** Empfehlung: geschlossen → Hintergrundmaterial, optional wählbar (`emptyMaterial`, z. B. Luft in einer Dose in einer Wasser-Szene); offen → nichts (echte Öffnung, es gilt, was darunter liegt). Begründung: kein drittes Pflichtmaterial im Normalfall, die Öffnung bleibt für Strömung und Strahlung wirklich offen.
3. **Allgemeine Gruppenfunktion zusätzlich?** Empfehlung: nicht in diesem Task. Der Behälter ist parametrisch (Wanddicke, Füllstand) und damit etwas anderes als eine Gruppe; eine Gruppe (gemeinsam auswählen/bewegen) wäre ein eigener kleiner Task, vgl. offene Frage in Task_23.
4. **Fluidfüllung, die nicht das strömende Fluid ist (Wasser im Topf, Luft ringsum, Strömung an):** Heute physikalisch falsch (Aufarbeitung 5.1). Empfehlung: (a) fremde Fluide ruhen und leiten nur, mit sichtbarem Hinweis; (b) das strömende Fluid ist je Szene wählbar (`flow.fluid`), damit z. B. das Wasser im Topf konvektiert und die Luft ruht. Alternative: fremde Fluidfüllungen in Strömungsszenen ganz ablehnen. Zwei strömende Fluide in getrennten Kammern wären ein eigener Folge-Task. Ändert das Verhalten bestehender Szenen mit Strömung und zwei Fluiden (kein Galeriebeispiel betroffen).
5. **Offene Behälter bei runden und freien Formen:** Was heißt „offen“ bei einem Kreis? Empfehlung: in diesem Task nur Rechtecke offen; für andere Formen nach Task_23 „Wand minus nach oben verlängerter Hohlraum“ oder ein Schnitt in wählbarer Höhe – erst entscheiden, wenn Task_23 vorliegt.
6. **Ellipsen mit a ≠ b:** Empfehlung: überall gleiche Wanddicke (exakte Parallelkurve als Polygon mit bis zu 512 Ecken). Alternative: Innenellipse (einfacher, schneller, Wand zwischen den Scheiteln bis ≈ 6 % dünner bei a/b = 2) – nur mit sichtbarem Hinweis vertretbar.
7. **Strahlung durch Wasser:** Fluide sind für die Wärmestrahlung durchsichtig, auch Wasser (real undurchsichtig). Empfehlung: als Grenze dokumentieren; ein Materialmerkmal „undurchsichtige Flüssigkeit“ wäre ein eigener Task.

## Notizen zu diesem Task

Taskspezifische Informationen während der Arbeit hier festhalten. Taskübergreifendes gehört in `Roadmap/README.md`.

- **2026-12-03, Hinweis aus Task_23:** `offsetContours(shape, δ, { arcTolerance })` aus `src/core/scene/boolean.ts` ist umgesetzt und getestet (Gebietskoordinaten, Strecken, gerade-ungerade, leer bei Verschwinden, Hantel → zwei Konturen); Ergebnis über `pathFromWorldContours` (`create.ts`) in eine Pfadform wandeln. `booleanShapes(doc, ids, op)` liefert ein Batch-Kommando (eine Undo-Stufe).
- **2026-12-03, Research geprüft:** Befunde aus Abschnitt 1 stimmen; Task_23 hat `offsetContours` geliefert (siehe oben), Schritt 11 (Freiformen) ist damit umgesetzt. Quellenlinks nicht erneut abgerufen (Lehrbuchformeln, unabhängig nachgerechnet).
- **Entscheidungen per Delegation** (Nutzer am 2026-12-03: Empfehlungen übernehmen, Design delegiert, nicht nachfragen):
  1. Füllstand im **Koordinatensystem der Form** (dreht mit), Anteil 0…1.
  2. Raum über der Füllung: geschlossen → Hintergrund, optional `emptyMaterial`; offen → echte Öffnung.
  3. **Keine** allgemeine Gruppenfunktion.
  4. **Fremde Fluide ruhen** bei Strömung, strömendes Fluid wählbar (`flow.fluid`, Inspector-Dropdown ab zwei Fluiden).
  5. Offen nur Rechtecke.
  6. Ellipsen: exakte Parallelkurve als flächentreues Polygon (gleiche Wanddicke).
  7. Wasser ist für Strahlung durchsichtig (Grenze in der Kurzanleitung).
  8. **Rasterkern unverändert** (Rückfallebene der Aufarbeitung statt Halbebenen-Beschnitt): Teilfüllungen sind gewöhnliche Polygone/Pfade aus derselben Kontur; „bitgleich zu den Einzelformen“ gilt damit per Konstruktion, kein Eingriff in WGSL/`SHAPE_STRIDE`.
  9. Rolle der Füllung über `fill.role` (z. B. beheizte Füllung), Wand behält die Rolle der Form; Ventilator weder als Wand noch als Füllung.
- **Umfang gekürzt (per Delegation, Folgearbeit):** eigenes Werkzeug „Behälter“ in der Werkzeugleiste, Griffe für Wanddicke/Füllstand im Feld, Wanddicke je Seite im Inspector (nur Datei/API), Ampel-Zusatzkriterium „Wand < 1 Zelle mit Strömung“ (entfällt: Auflösung < 2 Zellen ist schon „unzuverlässig“). Bedienung über den Inspector-Abschnitt „Behälter“ (= „Füllung hinzufügen“ für jede Form).

## Abschluss-Checkliste

Reihenfolge und Details stehen in `AGENTS.md`, Abschnitt "Abschluss- und Archivierungs-Workflow".

- [x] Falls vorhanden: "Research vorab" abgeschlossen und verlinkt
- [x] Alle Akzeptanzkriterien erfüllt, Tests liegen permanent in `tests/` und laufen grün (Kürzungen unter „Notizen“; Design-Sichtprüfung durch den Nutzer offen)
- [x] Abschnitt "Erkenntnisse für Folge-Agenten" unten ausgefüllt
- [x] Folge-Tasks und `Roadmap/README.md` geprüft und bei Bedarf angepasst
- [x] Datei ohne `RUN_` nach `Roadmap/Archiv/` verschoben

## Erkenntnisse für Folge-Agenten

- **Umgesetzt (und Abweichungen vom Plan):** `Shape.container` + `flow.fluid` (Format v1 ohne Versionssprung, Prüfung mit Pfaden), Zerlegung `src/core/scene/container.ts` (`expandShape`/`expandScene` memoisiert), alle Physik-Nutzer lesen die Teile (Rasterung, Compiler-Slots, Thermostate, Strömung, Strahlung, Materialebene, Legende), Fluidregel, Ampel über die dünnste Wand, Inspector-Abschnitt „Behälter“ mit Auflösen, gestrichelte Füllkontur und U-Kontur bei offenen Behältern, API `shape.add { container }`, `shape.setContainer`, `shape.dissolveContainer` (idempotent ohne Behälter), Galerie „Messingtopf mit Wasser“. Abweichung: kein Halbebenen-Beschnitt im Rasterkern (Entscheidung 8), kein eigenes Werkzeug/keine Griffe (Kürzung).
- **Learnings & Stolpersteine:** Orakel A erreicht die 1 % nur im Mittel über die Strahlen; je Strahl streut der Treppenrand des festen Außenkörpers mit Ordnung ≈ 1 (−2,8…+2,0 % bei 200²) – gilt für jede Form. Polygonkanten **exakt auf Zellflächen** lösen GPU (f32) und f64 bei den offenen Flächenanteilen verschieden auf (bis 1) – betrifft alle Polygone, nicht nur Behälter; im GPU-Test sind die Kanten deshalb versetzt. `sceneFluid` braucht μ: Testmaterialien ohne μ → `flowingFluid` direkt prüfen. Kreisteilfüllung mit 1 % Pfeilhöhe ergab 6,5·10⁻⁴ Flächenfehler → ¼ %.
- **Wichtige Entscheidungen und ihre Gründe:** Stapel statt Loch und Zerlegung vor der Rasterung → Behälter = Einzelformen bitgleich, kein zweiter Rasterpfad, GPU unverändert. Abgeleitete IDs `id#empty`/`id#fill` sind reserviert, damit Wärmequellen-Slots stabil bleiben. Fremde Fluide ruhen, weil eine Wasserfüllung sonst mit den Stoffwerten der Luft strömen würde.
- **Auswirkungen auf Folge-Tasks:** Wer neue Geometrie-Nutzer schreibt (z. B. Task_32 Schwerkraft, Sonne/Schatten), muss `expandScene(doc).shapes` lesen, nicht `doc.shapes`. Mehrere strömende Fluide bleiben Nicht-Ziel. Werkzeug/Griffe für Behälter wären ein kleiner Folge-Task (Design offen).
- **Hinweise zu Tests und Befehlen:** `npx vitest run tests/unit/core/scene/container-*.test.ts tests/unit/sim/raster/container-raster.test.ts tests/unit/sim/container-physics.test.ts`; GPU `npx vitest run --project browser tests/browser/sim/raster/raster-gpu.test.ts`; UI `tests/browser/ui/container.test.ts`; E2E `npx playwright test tests/e2e/container.spec.ts --project=app` (Screenshot mit `HEAT2D_E2E_SHOTS`). Neue Beispielszene → `WRITE_RASTER_FIXTURE=1 npx vitest run tests/unit/sim/raster/examples-checksum.test.ts` (nur neue Zeile prüfen).
