# Task_30: Ausströmrichtung von Körpern sichtbar und wählbar

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_30.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Hat ein Körper eine Strömung, die aus ihm austritt (heute: Rolle „Ventilator“), ist die **Ausströmrichtung im Feld sichtbar** (Pfeile an der Austrittsseite). Der Nutzer kann die **Austrittsfläche selbst bestimmen**, statt dass die Strömung immer entlang der lokalen +x-Achse austritt: entweder **direkt durch Anklicken der Kante** im Feld oder wie gewohnt über den Inspector (Kante aus einer Liste bzw. Richtungswinkel als Zahl).

## Kontext & Abhängigkeiten

- **Voraussetzung:** Task_29 archiviert.
- **Relevantes Vorwissen:**
  - **Ventilator (Task_14):** Rolle `{ "kind": "fan", "speed": U }` (`docs/scene-format.md`), weiche Geschwindigkeitsvorgabe entlang der **lokalen +x-Achse** der Form; die Blasrichtung ist damit an die Drehung der Form gekoppelt (`sceneFans` in `src/sim/flow-scene.ts` → `FanSpec { x, y, width, length, angle, speed }`, `angle = transform.rotation`; Knotengewichte in `src/sim/gpu/convection.ts`, f64-Referenz entsprechend). **Ellipsen und Polygone wirken über ihr umschreibendes Rechteck** (bekannte Vereinfachung).
  - **Inspector:** Rollen-Segmented mit „Ventilator“, Feld Geschwindigkeit (`fan-speed`), Hilfetext „Blasrichtung = lokale +x-Achse“ (`Inspector.svelte`, `docs/design.md`, Abschnitt Konvektion).
  - **Ränder:** Gebietsränder kennen `inlet` (Geschwindigkeit, Profil) und `outlet` (`docs/scene-format.md`, Strömungsränder im Szenen-Tab) – deren Richtung ist durch die Seite festgelegt; eine Pfeilanzeige für Einlässe passt in denselben Task (optional, siehe Umfang).
  - **Editor (Task_07):** Kanten-/Griff-Treffertests in `src/ui/editor/controller.ts`, Konturen in `FieldView.svelte`; jede Geste = genau ein Kommando. Overlays auf dem Feld sind **achromatisch** (`docs/design.md`, Grundregel 2) – Pfeile also weiß mit schwarzem Halo.
  - **Abhängigkeiten:** Task_23 (Freiform/Spline-Kanten: anklickbare Kante = Segment bzw. Kurvenstück), Task_27 (Drehen/Sperren: gesperrte Drehung darf die Richtung nicht verändern, die Richtungswahl selbst bleibt möglich – entscheiden).
  - **Design:** Ausströmpfeile, Kanten-Hervorhebung beim Überfahren und Auswahl im Inspector sind nicht entworfen → im Artefakt `docs/design/haupt-editor.html` ergänzen und abnehmen lassen. Abgenommenes Design: `Roadmap/README.md`, Abschnitt "Design-Referenz", und `docs/design.md`; Gestaltungswerte nur aus den zentralen Tokens.

## Umfang

**Gehört dazu:**

- **Modell:** Ausströmrichtung von der Drehung der Form entkoppeln: optional `outlet` an der Ventilator-Rolle, z. B. `{ "edge": i }` (Kante i der Kontur, Richtung = nach außen zeigende Normale) oder `{ "angle": φ }` (Richtung im lokalen oder globalen System – festlegen); fehlt das Feld, gilt das bisherige Verhalten (+x lokal) → alte Dateien unverändert. Prüfung, Serialisierung, Migration falls nötig, Teilen-Link, `docs/scene-format.md`.
- **Physik:** Vorgabe wirkt mit der gewählten Richtung; **Wirkgebiet = tatsächliche Form** statt umschreibendes Rechteck (Ellipse/Polygon/Freiform), sofern ohne großen Aufwand möglich – sonst als bekannte Grenze dokumentieren. Richtung dreht beim Drehen der Form mit (Kante bleibt dieselbe).
- **Darstellung:** Pfeile an der Austrittskante (Länge/Anzahl skaliert mit Kantenlänge und Zoom, nicht mit der Geschwindigkeit oder optional logarithmisch), Ventilator-Symbol bzw. Kennzeichnung der Austrittsfläche; sichtbar auch bei laufender Simulation und im CPU-Modus (dort ohne Strömung mit Hinweis). Optional: Einlass-/Auslass-Pfeile an Gebietsrändern.
- **Bedienung:** Im Modus „Austrittsfläche wählen“ (Knopf im Inspector oder Doppelklick/Klick mit Modifikator auf eine Kante der ausgewählten Ventilator-Form) Kante hervorheben und per Klick setzen; Touch-tauglich (Trefferzone wie Griffe). Alternativ im Inspector: Auswahl der Kante (Oben/Unten/Links/Rechts bei Rechtecken, Kante n bei Polygonen) oder Winkel als Zahl; Umkehren der Richtung (Ansaugen statt Ausblasen) per Knopf/negative Geschwindigkeit.
- **Kommando-API/MCP:** Austrittsfläche/Richtung setzen und lesen; `docs/api.md` neu erzeugen.
- i18n DE/EN, Kurzanleitung, Hilfetext im Inspector anpassen.

**Gehört nicht dazu:**

- Neue Rollen (z. B. Düse mit Massenzufuhr innerhalb des Gebiets, Quelle/Senke von Fluid) – würde die Inkompressibilität brechen; ggf. eigener Research-Task.
- Mehrere Austrittsflächen je Körper mit unterschiedlichen Geschwindigkeiten.
- Anderes Ventilatormodell (Kennlinie Δp(V̇) als Sprungfläche, feste Volumenkraft, Regelung auf den Volumenstrom): Die weiche Geschwindigkeitsvorgabe bleibt (Begründung: Aufarbeitung, Abschnitt 1). Bei Bedarf eigener Task „Ventilatorkennlinie“.
- Eigenes Rasterfeld für den Ventilatoranteil (sichtbare statt geometrische Fläche bei Überdeckung durch andere Fluidformen).

## Research vorab

**Vorab erledigt am 2026-12-03** (vom Nutzer beauftragt, vor dem Start dieses Tasks): Aufarbeitung [`docs/research/Task_30-ausstroemrichtung.md`](../../docs/research/Task_30-ausstroemrichtung.md).

**Beim Start auf Aktualität prüfen** (nach der `RUN_`-Umbenennung, vor dem ersten Code): Die Aufarbeitung entstand, bevor Task_23 (Pfad-/Spline-Geometrie, Löcher, Knotenbearbeitung, Vereinigen) und Task_27 (Drehen, Sperren) umgesetzt waren. Die dort mit **[prüfen]** markierten Stellen gegen den dann aktuellen Code abgleichen und die Aufarbeitung im selben Schritt nachziehen: Kantenbegriff der neuen Geometrieart, „nach außen“ bei Löchern, Sperrstufen, sowie ob `sceneFans`/`fanNodes`/`FanSpec` noch so aussehen wie in Abschnitt 0 beschrieben. Stimmt alles, genügt ein Vermerk unter „Notizen zu diesem Task“.

- **Geklärte Fragen (Ergebnis in Kurzform):**
  1. *Wie modellieren CFD-Werkzeuge Ventilatoren?* Sprungfläche mit Kennlinie (Fluent, OpenFOAM `fan`), Volumenkraft (Aktuatorscheibe), geregelte Kraft auf einen Mittelwert, weiche Vorgabe/Penalisierung (Brinkman, Feedback/Direct Forcing). **Entscheidung: weiche Vorgabe bleibt**; geändert werden nur Zielvektor und Maske in `fanNodes`. Kein Shader- oder Löserumbau.
  2. *Wirkgebiet = tatsächliche Form:* 4×4-Punktabtastung je Knotenzelle gegen die echte Form (Ellipsen-/Polygontest) statt gegen das umschreibende Rechteck. Rechtecke ohne `outlet` bleiben **bitgleich**. Stabilität: Faktor `1 − w/2` ∈ [½, 1], unabhängig von Δt, Richtung und Form → keine neue Zeitschrittgrenze. Divergenzfreiheit liefert weiter die Projektion (gemessen ≤ 1,2·10⁻¹⁸ 1/s).
  3. *Normalen:* `n_i = sgn(A)·(e_y, −e_x)/|e|` (A = vorzeichenbehaftete Fläche), im Gebiet mit der Drehung der Form gedreht; Probe „Kantenmitte + ε·n liegt außerhalb“. Ellipse: Normale am Klickpunkt `α = atan2(v/b², u/a²)`, gespeichert als `{ angle }`.
  4. *Testorakel:* geschlossene Formel für den Kanal mit Ventilator über den ganzen Querschnitt (`c = √((κL_f)² + 2κL_f·U) − κL_f`, κ = 1/(2Δt); vom f64-Löser auf 10⁻¹⁵ getroffen), Transpositions-Symmetrie (gedrehter Referenzfall, 2·10⁻¹⁶), Massenerhaltung, Flächenorakel der Maske. Sollwerte und Toleranzen: Aufarbeitung, Abschnitt 5.
- **Befund, der über den Task hinausgeht:** Die weiche Vorgabe wirkt wie eine lineare Kennlinie mit Stillstandsdruck `ρ·L_f·U/(2Δt)` – abhängig vom Zeitschritt und von der Ausdehnung des Körpers in Blasrichtung. Das ist seit Task_14 so; die Kantenwahl an länglichen Körpern macht es sichtbar (anderer Volumenstrom je nach Kante). In Task_30 nur dokumentieren (Kurzanleitung, Hilfetext).
- **Freigabe durch den Nutzer vor der Umsetzung:** ja, für die Punkte unter „Offene Fragen / Annahmen“ (insbesondere Frage 1, weil sie das Verhalten vorhandener Dateien betrifft).

## Umsetzungsschritte

Reihenfolge je Schritt: Test schreiben (rot) → minimaler Code (grün) → aufräumen. Testdateien stehen unter „Tests“.

1. **Research prüfen** (Abschnitt oben) und offene Fragen mit dem Nutzer klären.
2. **Design** (blockiert Schritt 6 und 7, nicht 3–5): im Artefakt `docs/design/haupt-editor.html` ergänzen und abnehmen lassen, Werte in `docs/design.md`: Ausströmpfeile (Anzahl/Länge nach Aufarbeitung 3.4, achromatisch, vorhandene Klassen `.ol-halo`/`.ol-ink`/`.ol-arrow`), Hervorhebung der Kante beim Überfahren, Modus „Austrittsfläche wählen“ (Knopf im Inspector, Cursor, Abbruch mit Esc), Trefferzone (`EDGE_PX` Maus/Stift/Touch), Inspector-Felder (Auswahl Kante, Winkel, Umkehren, Zurücksetzen auf Standard), optionale Pfeile an Einlass/Auslass der Gebietsränder.
3. **Kern Geometrie** – neue Datei `src/core/scene/outlet.ts` (rein, ohne DOM):
   - `edgeCount(geometry)`, `edgeSegment(geometry, i)` (lokal; Rechteck in der Nummerierung 0 = +x, 1 = +y, 2 = −x, 3 = −y),
   - `edgeNormalAngle(geometry, i)` (äußere Normale, lokal),
   - `outletLocalAngle(geometry, outlet | undefined)` und `fanDirection(shape)` (= `rotation + α`, ohne `outlet` = `rotation`),
   - `ellipseNormalAngle(geometry, pLokal)`, `nearestEdge(shape, pWelt, tolWelt)` (Aufarbeitung 3.3).
4. **Modell und Format:** `FanOutlet` und `outlet?` in `src/core/scene/types.ts`; Prüfung in `src/core/scene/validate.ts` (in `shape(…)`, weil die Kantenzahl von der Geometrie abhängt; `role(…)` lässt `outlet` als optionales Feld zu); Serialisierung nur, wenn gesetzt; **kein** Versionssprung. `src/core/scene/commands.ts`: ändert ein Kommando die Geometrie so, dass `edge` ungültig wird (Index außerhalb, andere Geometrieart), wird `outlet` zu `{ angle: α_alt }` (Aufarbeitung 2.3). `docs/scene-format.md` (Zeile `role`), Typkommentar in `types.ts`.
5. **Strömung:** `FanSpec` in `src/sim/gpu/convection.ts` um `direction?` und `region?` erweitern (bestehende Felder unverändert, damit der vorhandene GPU-Test weiter übersetzt und gilt); `fanNodes`: Ziel aus `direction ?? angle`, Abtastung gegen Rechteck/Ellipse/Polygon; `sceneFans` in `src/sim/flow-scene.ts`: `direction` nur bei gesetztem `outlet`, `region` für Ellipse/Polygon (lokale Punkte relativ zur Rahmenmitte). `addFanForce`, `convection.wgsl`, `GpuConvection.setFans` bleiben unverändert. Absichern, dass eine reine `outlet`-Änderung in `SimRuntime` zu neuen Knotengewichten führt (`src/ui/sim-runtime.ts`, Aufruf `setFans`).
6. **Editor und Overlay:** `EditorController` (`src/ui/editor/controller.ts`): Zustand „Austrittsfläche wählen“ (`setOutletPick(on)`), `outletHover` im `EditorOverlay` (hervorgehobene Kante bzw. Richtung), Klick → **ein** Kommando `updateShape { role: { …, outlet } }`; Ellipse: Normale am Klickpunkt mit Einrasten (±5° auf die Hauptachsen, Umschalt 15°). `FieldView.svelte`: Pfeile je Ventilator-Form aus `fanDirection` (auch bei laufender Simulation und im CPU-Modus), Kantenhervorhebung. Reine Pfeilgeometrie (Stützpunkte, Richtung) als Funktion in `src/ui/editor/` mit Unit-Test, nicht im Svelte-Markup rechnen.
7. **Inspector** (`Inspector.svelte`, neben `fan-speed`): Auswahl der Austrittskante (Rechteck: Rechts/Oben/Links/Unten; Polygon: Kante 1…n; zusätzlich „Winkel“), Winkelfeld (`UnitInput`, Einheit Winkel), Knöpfe „Im Feld wählen“, „Umkehren“, Hinweis ohne Strömung/CPU-Modus; Hilfetext `inspector.fanHint` neu (DE/EN in `src/ui/i18n/`), Testids `fan-outlet`, `fan-outlet-angle`, `fan-outlet-pick`, `fan-reverse`.
8. **API/MCP und Doku:** Beschreibung der Rolle in `src/api/catalog.ts` (`shape.add`, `shape.update`: `{ kind: fan, speed, outlet?: { edge } | { angle } }`), `docs/api.md` neu erzeugen (`HEAT2D_WRITE_DOCS=1 npx vitest run tests/unit/api/api-doc.test.ts`); `docs/user-guide.md` + `docs/user-guide.en.md` (Bedienung, Grenze „Zielgeschwindigkeit, kein Volumenstromregler“, Stärke hängt von der Ausdehnung in Blasrichtung ab), `docs/architecture.md` (Zeilen `flow-scene.ts`, `gpu/convection.ts`, neue Datei `outlet.ts`), `docs/design.md`, `docs/testing.md` (neue Testdateien).
9. **Gesamtlauf:** betroffene Tests, dann `npm test`, `npm run test:e2e`, `npm run lint`, `npm run check`; Abgleich mit dem Design-Artefakt (Screenshot).

## Tests

Alle Tests dieses Tasks werden permanent in `tests/` im Hauptverzeichnis des Projekts abgelegt (siehe `AGENTS.md`). Sollwerte, Herleitung und gemessene Abweichungen: Aufarbeitung, Abschnitt 5. Vorhandene Tests werden nicht geändert; der bestehende Ventilator-Test in `tests/browser/sim/gpu/convection.test.ts` muss unverändert grün bleiben.

- **Unit Geometrie** – `tests/unit/core/scene/outlet.test.ts`:
  - Rechteck: α(edge 0…3) = 0°, 90°, 180°, 270°; um θ gedreht ψ = θ + α (Toleranz 10⁻¹²); ohne `outlet` ψ = θ.
  - Polygon gegen und im Uhrzeigersinn: dieselben äußeren Normalen; konkaves L-Polygon: Probe „Kantenmitte + ε·n außerhalb, − ε·n innerhalb“ für jede Kante.
  - Ellipse a = 2, b = 1, Randpunkt bei t = 45°: α = 63,434 948 8° (10⁻⁹); Kreis radial; Klick im Mittelpunkt ändert nichts.
  - `nearestEdge`: Punkt nahe Kantenmitte, an der Ecke (Voronoi-Regel), außerhalb der Toleranz → `null`; gedrehte Form.
- **Unit Format/Kommandos** – `tests/unit/core/scene/outlet-format.test.ts`:
  - Rundreise Datei und Teilen-Link mit `{ edge }` und `{ angle }`; Datei ohne `outlet` wird bytegleich zurückgeschrieben.
  - Fehler mit Pfad: beide Felder, keins, `edge` nicht ganzzahlig/außerhalb, `edge` bei Ellipse, `angle` nicht endlich, unbekanntes Feld.
  - Alle Dateien in `src/core/scene/examples/` und alle Galerieszenen laden unverändert.
  - Geometrieänderung mit ungültig werdendem `edge` → `{ angle }` mit dem alten Normalenwinkel; Undo stellt `{ edge }` wieder her.
- **Unit Knotengewichte** – `tests/unit/sim/fan-nodes.test.ts`:
  - Rückwärtskompatibilität: für `kuehlkoerper-ventilator.json` und ein gedrehtes Rechteck ohne `outlet` sind `sceneFans`/`fanNodes` gleich einer im Test ausgeschriebenen Fassung der dokumentierten 4×4-Regel (`toEqual` auf den Float64Arrays).
  - Ziele: `uTarget = U cos ψ`, `vTarget = U sin ψ` für jede Rechteckkante und einen Winkel.
  - Rechteck um 90° gedreht mit `{ edge: 3 }` = ungedreht mit vertauschten Seiten ohne `outlet` (Gewichte gleich, Ziele 10⁻¹⁵).
  - Flächenorakel Σ w·ΔxΔy gegen `shapeArea`: Rechteck auf Zellgrenzen 10⁻¹²; Ellipse (Halbachsen 8 × 4 Zellen, 30°) 1 % (erwartet −3,1·10⁻⁴; das umschreibende Rechteck läge bei +27 %); Dreieck 1 %.
- **Physik f64** – `tests/unit/sim/ref/fan-outlet.test.ts` (ρ = 1,2, μ = 1,8·10⁻⁵, Δx = 0,01 m, festes Δt, isotherm):
  - Analytischer Kanal hochkant 16 × 64, Gleitwände West/Ost, Auslässe Süd/Nord, Rechteck-Ventilator 0,16 × L_f mit `{ edge: 1 }`: v ≡ c, |v/c − 1| ≤ 10⁻⁹ nach 3000 Schritten, für (Δt; L_f; U) = (0,01; 0,10; 0,3) → c = 0,291 502 622 129 181; (0,005; 0,20; 0,3) → 0,297 783 130 184 438; (0,01; 0,05; 0,5) → 0,458 039 891 549 808 (4000 Schritte); mit `{ edge: 3 }` bzw. U = −0,3 → −0,291 502 622 129 181; `{ angle: π/2 }` wie `{ edge: 1 }`. Erster Schritt: v¹ = U·L_f/(2L) = 0,023 437 5 m/s (10⁻⁹).
  - Gedrehter Referenzfall: Kasten 48 × 32 mit Ventilator ohne `outlet` gegen den transponierten Kasten 32 × 48 mit `{ edge: 1 }`, 300 Schritte: max |u_S(i, j) − v_Sᵀ(j, i)| ≤ 10⁻¹²·U (gemessen 2·10⁻¹⁶). 45°-Fall im Quadrat: u(i, j) = v(j, i).
  - Massenerhaltung: max |∇·u| ≤ 10⁻¹² 1/s in allen Fällen; Netto-Volumenstrom durch eine Schnittlinie im geschlossenen Kasten ≤ 10⁻¹⁴ m²/s; im Kanal Volumenstrom je Querschnitt = c·H (10⁻¹² relativ).
  - Echte Form: Ellipse 30° gedreht, Blasrichtungen 30°/120°/1 rad, 1500 Schritte: endlich, |u|max < 1,5·U.
- **Physik GPU** – `tests/browser/sim/gpu/fan-outlet.test.ts`: analytischer Kanal hochkant (erster Parametersatz) |v/c − 1| ≤ 10⁻⁴; GPU ↔ f64 für den gedrehten Referenzfall und die Ellipse ≤ 10⁻⁴·U_max (Einstellungen wie im bestehenden Ventilator-Test: `dtFixed`, Drucktoleranz 10⁻⁶); Divergenzmaß nicht größer als ohne `outlet`.
- **Unit Editor** – `tests/unit/ui/editor/outlet-pick.test.ts`: Modus an → Klick auf Kante erzeugt genau ein `updateShape`-Kommando mit `{ edge }`; Klick in der Form wählt die nächste Kante; Touch-Trefferzone; Ellipse mit Einrasten; Esc beendet den Modus ohne Kommando; außerhalb des Modus bleiben Verschieben/Skalieren/Drehen unverändert (vorhandene Controller-Tests grün). Pfeilgeometrie: Anzahl nach Kantenlänge in px, Richtung `sgn(speed)·n`, unabhängig vom Zoom.
- **Browser/E2E** – `tests/browser/ui/convection.test.ts` ergänzen bzw. `tests/e2e/fan-outlet.spec.ts`: Kante anklicken setzt die Austrittsfläche (eine Undo-Stufe), Pfeile wandern an die Kante; Auswahl im Inspector führt zum selben Dokument; Touch-Klick (CDP); nach dem Wechsel zeigt ein Anemometer vor der neuen Austrittskante in die gewählte Richtung (Vorzeichen der Komponente); CPU-Modus: Pfeile sichtbar, Hinweis; Screenshot für den Design-Abgleich.
- **API** – `tests/unit/api/api.test.ts`/`script.test.ts` ergänzen: `shape.update` mit `outlet` setzt und `scene.get` liefert es; ungültiges `outlet` → `invalid_params` mit Pfad; `api-doc.test.ts` grün.

## Akzeptanzkriterien

Der Task gilt erst als fertig, wenn alle Punkte erfüllt und durch Tests oder einen konkreten Befehl belegt sind:

- Alle Tests grün.
- Ausströmrichtung ist im Feld sichtbar; Austrittsfläche per Klick auf die Kante und im Inspector wählbar, mit Undo.
- Physik folgt der gewählten Richtung: analytischer Kanal und gedrehter Referenzfall innerhalb der Toleranzen der Aufarbeitung (f64 und GPU), Massenerhaltung unverändert.
- Alte Szenen verhalten sich unverändert: Rechteck-Ventilatoren ohne `outlet` bitgleiche Knotengewichte. (Ellipsen-/Polygon-Ventilatoren: je nach Entscheidung zu Frage 1 unten.)
- `docs/scene-format.md`, `docs/api.md`, `docs/design.md`, `docs/user-guide.md` (DE/EN), `docs/architecture.md`, `docs/testing.md` aktualisiert; Aufarbeitung auf dem Stand der Umsetzung.
- Abgleich mit dem abgenommenen Entwurf: Die betroffenen Oberflächenteile wurden im Browser gegen das Design-Artefakt geprüft (Screenshot), Abweichungen sind keine oder im Artefakt nachgezogen und abgenommen.

## Offene Fragen / Annahmen

Annahmen:

- „Ausgangsströmung“ = Rolle „Ventilator“; Gebietseinlässe bekommen nur die Pfeilanzeige (optional).
- Das Ventilatormodell (weiche Vorgabe, κ = 1/(2Δt)) bleibt; kein Formatversionssprung.

Offen – jeweils mit Empfehlung aus der Aufarbeitung, Entscheidung beim Nutzer:

1. **Echte Form auch für vorhandene Ellipsen-/Polygon-Ventilatoren?** Dann blasen solche Körper aus alten Dateien schwächer (Ellipse: 78,5 % der bisherigen Fläche). *Empfehlung: ja* – eine Regel für alle, physikalisch ehrlicher, keine mitgelieferte Szene betroffen; im Änderungshinweis nennen. Alternative: echte Form nur, wenn `outlet` gesetzt ist (alte Dateien exakt wie bisher, aber zwei Verhaltensweisen für dieselbe Form).
2. **Richtung nur senkrecht zur Kante oder auch schräg?** *Empfehlung:* Klick im Feld = senkrecht zur Kante (`{ edge }`), beliebiger Winkel nur im Inspector (`{ angle }`). Das Modell trägt beides ohne Mehraufwand.
3. **Bezug des Winkels:** *Empfehlung:* gespeichert lokal (dreht mit der Form, wie gefordert), im Inspector als Richtung im Feld angezeigt (0° = nach rechts, gegen den Uhrzeigersinn), weil Nutzer in Bildrichtungen denken. Alternative: lokal anzeigen (stimmt mit der Datei überein, ist bei gedrehten Formen aber schwer zu lesen).
4. **Wirkt der Ventilator auf der ganzen Fläche oder nur in einem Streifen an der Austrittskante?** *Empfehlung: ganze Fläche* (wie bisher; Streifen bräuchte eine neue Größe „Streifentiefe“ und macht die Stärke noch stärker von der Auflösung abhängig). Folge: Bei länglichen Körpern ändert die Kantenwahl die Ausdehnung in Blasrichtung und damit etwas den Volumenstrom (Aufarbeitung 5.1) – wird dokumentiert.
5. **„Umkehren“ (Ansaugen):** *Empfehlung:* Vorzeichen der Geschwindigkeit wechseln (im Format schon gültig, gilt für alle Formen); die Pfeile zeigen dann an der gewählten Kante in den Körper hinein. Alternative nur für Rechtecke: Gegenkante wählen.
6. **Ellipse:** *Empfehlung:* Normale am Klickpunkt (nicht die radiale Richtung), gespeichert als `{ angle }`, Einrasten auf die Hauptachsen.
7. **Exakte Teilzellenanteile statt 4×4-Punktabtastung für die Maske?** *Empfehlung: nein in diesem Task* – exakte Anteile würden die Gewichte vorhandener Rechteck-Ventilatoren in beliebiger Lage ändern; der Gewinn liegt weit unter dem Modellfehler.
8. **Gesperrte Körper (Task_27):** *Empfehlung:* Richtungswahl bleibt möglich (ändert weder Größe, Lage noch Drehung); bei „alles gesperrt“ nach der in Task_27 getroffenen Regel richten.
9. **Auslöser des Auswahlmodus:** *Empfehlung:* Knopf im Inspector als Hauptweg (touch-tauglich); zusätzlicher Schnellweg (z. B. Alt-Klick auf eine Kante der ausgewählten Ventilator-Form) im Design entscheiden. Doppelklick ist schon mit „Form auswählen“ belegt.
10. **Pfeile an Einlass/Auslass der Gebietsränder** in diesem Task oder weglassen? *Empfehlung:* mitnehmen, wenn das Design dafür steht (reine Anzeige, keine Physik).

## Notizen zu diesem Task

Taskspezifische Informationen während der Arbeit hier festhalten. Taskübergreifendes gehört in `Roadmap/README.md`.

- **Research geprüft (Schritt 1):** Abschnitt 0 stimmte; [prüfen]-Stellen nachgezogen (Pfadkanten, Löcher über Probe, Sperren, Spiegeln) – Vermerke direkt in der Aufarbeitung.
- **Entscheidungen per Delegation** (Nutzer 2026-12-03: Empfehlungen übernehmen, Design delegiert): 1 echte Form für alle Ventilatoren; 2 Klick im Feld speichert `{ edge }`, Winkel nur im Inspector (Ellipse/gekrümmte Kante: `{ angle }`); 3 Winkel gespeichert lokal, im Inspector in Feldrichtung; 4 ganze Fläche; 5 Umkehren = negative Geschwindigkeit; 6 Ellipse: Normale am Klickpunkt, Einrasten auf die Achsen (Umschalt 15°); 7 keine exakten Teilzellenanteile; 8 Wahl auch bei gesperrter Form; 9 Knopf im Inspector plus Alt-Klick; 10 Pfeile an Gebietseinlässen **nicht** umgesetzt (offen, optional).

## Abschluss-Checkliste

Reihenfolge und Details stehen in `AGENTS.md`, Abschnitt "Abschluss- und Archivierungs-Workflow".

- [x] Falls vorhanden: "Research vorab" abgeschlossen und verlinkt
- [x] Alle Akzeptanzkriterien erfüllt, Tests liegen permanent in `tests/` und laufen grün
- [x] Abschnitt "Erkenntnisse für Folge-Agenten" unten ausgefüllt
- [x] Folge-Tasks und `Roadmap/README.md` geprüft und bei Bedarf angepasst
- [x] Datei ohne `RUN_` nach `Roadmap/Archiv/` verschoben

## Erkenntnisse für Folge-Agenten

- **Umgesetzt (und Abweichungen vom Plan):** `src/core/scene/outlet.ts` (Kanten, Normalen, `fanDirection`, `pickOutlet`), Formatfeld `role.outlet` mit Prüfung und Kantenerhalt bei Geometrieänderung, `FanSpec.direction/region` (Region `rings` für Polygone und Pfade, auch mit Löchern), Editor-Modus „Im Feld wählen“ + Alt-Klick, Pfeile in `FieldView` (`src/ui/editor/outlet-arrows.ts`), Inspector-Zeile (Austritt, Richtung, Im Feld wählen, Umkehren), API-Beschreibung, Doku. Zusätzlich: Spiegeln (Task_27) spiegelt die Austrittsrichtung (`Placement.role`). Abweichungen: f64-Kanaltest 4 statt 16 Zellen breit (gleiche Formel, Laufzeit); Pfeile an Gebietseinlässen weggelassen; Hinweis „Ventilator wirkt im Hüllrechteck“ für Pfade entfernt (gilt nicht mehr).
- **Learnings & Stolpersteine:** Python unter Windows schreibt im Textmodus CRLF – Dateien mit `newline=""` öffnen. „outlet“ kollidiert textlich mit dem Strömungsrand `outlet`; in Tests nach `"outlet":` im Rollenobjekt suchen. Playwright hält eine senkrechte SVG-Linie (Box ohne Breite) für „hidden“ → `toHaveCount`. Die Feldzeile `.field-row` verträgt keine zusätzliche Flex-Klasse (Raster bricht).
- **Wichtige Entscheidungen und ihre Gründe:** siehe Notizen (Empfehlungen der Aufarbeitung). Kein Versionssprung, weil das Feld optional ist und keine alte Bedeutung ändert.
- **Auswirkungen auf Folge-Tasks:** Neue Formarten oder Geometrie-Operationen müssen `outlet` gültig halten (README, Querschnitt „[Task_30] Ventilator-Austritt“). Ventilatoren auf Ellipsen/Polygonen wirken schwächer als vor Task_30 (echte Fläche) – im Changelog.
- **Hinweise zu Tests und Befehlen:** `npx vitest run tests/unit/core/scene/outlet.test.ts tests/unit/core/scene/outlet-format.test.ts tests/unit/sim/fan-nodes.test.ts tests/unit/ui/editor/outlet-pick.test.ts`; f64 `tests/unit/sim/ref/fan-outlet.test.ts` (≈ 20 s); Browser `tests/browser/sim/gpu/fan-outlet.test.ts`, `tests/browser/ui/fan-outlet.test.ts`; E2E `tests/e2e/fan-outlet.spec.ts` (Screenshot mit `HEAT2D_E2E_SHOTS`).
