# Task_10: Visualisierung Wärme

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_10.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Das Temperaturfeld wird mit wählbaren wahrnehmungslinearen Farbskalen samt Legende mit Einheit dargestellt; Isothermen und Wärmestrompfeile lassen sich einblenden. Damit sind Wärmeströme so lesbar, wie man es von Energy2D kennt – nur sauberer.

## Kontext & Abhängigkeiten

- **Voraussetzung:** Task_09 archiviert.
- **Relevantes Vorwissen:** Bericht `reports/Energy2D Nachfolger Recherche und Plan.md`: Visualisierungshinweise (inferno/viridis/cividis/turbo, IR-Kamera-Look), PhET-Regel „jedes visuelle Detail wird als physikalisch gelesen“. Abgenommenes Design: `Roadmap/README.md`, Abschnitt "Design-Referenz", und `docs/design.md`; Gestaltungswerte nur aus den zentralen Tokens.
- **Aus dem Design-System (Task_01):** Farbskalen und ihre Stützstellen stehen in `docs/design.md` (inferno = Standard Temperatur, viridis = Standard Geschwindigkeit, cividis, Wärmebild); Turbo/Jet werden bewusst nicht angeboten. Alle Overlays auf dem Feld (Konturen, Auswahl, Isothermen, Pfeile) sind achromatisch: weißer Kern, 1 px schwarzer Halo (`--overlay-ink`/`--overlay-halo`); Körper werden nur als Kontur gezeichnet, feste Temperaturen gestrichelt.
- **Aus dem Durchstich (Task_03):** `src/render/colormap.ts` enthält bisher nur `inferno` (Stützstellen + `buildLut`, getestet gegen `docs/design.md`); `src/render/field-renderer.ts` nutzt eine 256×1-LUT-Textur und `setRange(min, max)`. Die Legende in `App.svelte` ist fest (20–70 °C) und die Farbskalen-Auswahl in der Ansicht-Leiste noch `disabled`.
- **Aus der GPU-Leitung (Task_05):** Der Renderer liest jede `FieldSource` (Ping-Pong-Paar + `currentIndex`, `src/render/field-renderer.ts`); der Zustand ist θ = T − T_ref (hi-Teil, der Kompensationsterm `lo` ist für die Anzeige vernachlässigbar). Wärmestrompfeile brauchen die Flächenleitwerte aus `cell.z/.w`.
- **Aus dem Editor (Task_07):** Die Ansicht-Leiste (`App.svelte`, `.ed-viewbar`) hat rechts Zoom −/%/+/Einpassen; im Tablet liegt sie im Popover `.ed-pop` (Rail bzw. Dock „Ansicht“). Farbskalen-Dropdown und Schalter sind noch deaktiviert – mit der Design-Komponente `Select.svelte` umsetzen. Die Legende (vertikal bzw. Tablet hoch horizontal) ist in `App.svelte`; ihre Titelzeile überlappt den obersten Tick leicht (seit Task_03, beim Umbau beheben). Konturen der Formen zeichnet `FieldView.svelte` (`.ol-halo/.ol-ink`, fest = gestrichelt). Das Feld wird per CSS skaliert (`image-rendering: pixelated`, Canvas = Gittergröße); Isothermen/Pfeile als Overlay müssen der Ansicht (`View`: scale, ox, oy) folgen.
- **Aus Task_09 (Sensoren):** Sensor-Overlays liegen in `FieldView.svelte` (`.ed-sensors` mit `.sensor`-Pins, Linien/Rechtecke im SVG `.ed-overlay`); neue Overlays (Isothermen, Pfeile) darunter einordnen, Pins bleiben oben. „T unter dem Zeiger“ ist fertig (Fühler im Sensorprogramm, `SimRuntime.setPointer`, Statusleiste). Für Wärmestrompfeile die Flächenfluss-Interpolation aus `src/sim/gpu/sensors.wgsl` (`qx_at`/`qy_at`, Randtripel an den Rändern) wiederverwenden – sie ist gegen analytische Flüsse geprüft. Legende/automatische Grenzen ändern nichts an den Sensorwerten (SI intern).

## Umfang

**Gehört dazu:**

- Farbskalen: inferno, viridis, cividis, „Wärmebild“; automatische oder feste Skalengrenzen; Legende mit Einheit.
- Isothermen per Shader (Abstand wählbar, beschriftet in der Legende).
- Wärmestromvektoren (−k∇T) als Pfeile auf grobem Raster, Länge logarithmisch oder linear, mit Legende.
- Darstellung von Körperumrissen und Auswahl über dem Feld.
- Bild-Ansichtsoptionen im UI ein/aus.

**Gehört nicht dazu:**

- Stromlinien/Tracer (Task_15), Bildexport (Task_20).

## Umsetzungsschritte

1. Farbskalen als LUT-Texturen hinterlegen und Legende-Komponente bauen.
2. Isothermen-Shader implementieren (Anti-Aliasing, gleichmäßige Linienstärke).
3. Wärmestrom-Kernel (Flüsse an Zellflächen, gemittelt) und Pfeil-Rendering implementieren.
4. Ansichtsoptionen im UI anbinden.
5. Tests schreiben (Unit für LUT/Skalenlogik, Bildvergleich mit Toleranz für Shader).

## Tests

Alle Tests dieses Tasks werden permanent in `tests/` im Hauptverzeichnis des Projekts abgelegt (siehe `AGENTS.md`).

- Skalenlogik: Wert→Farbe für Min, Max und Mitte korrekt; Legende zeigt korrekte Einheit.
- Wärmestromkernel: Für lineares Temperaturfeld sind alle Pfeile gleich lang und richtig orientiert.
- Golden-Image-Test einer Referenzszene (Isothermen + Pfeile) mit tolerantem Pixelvergleich.

## Akzeptanzkriterien

Der Task gilt erst als fertig, wenn alle Punkte erfüllt und durch Tests oder einen konkreten Befehl belegt sind:

- Alle Tests grün.
- Alle Ansichtsoptionen sind im Editor schaltbar, ohne dass die Schrittrate um mehr als 20 % fällt (gemessen, dokumentiert).
- Abgleich mit dem abgenommenen Entwurf: Die betroffenen Oberflächenteile wurden im Browser gegen das Design-Artefakt geprüft (Screenshot), Abweichungen sind keine oder im Artefakt nachgezogen und abgenommen.

## Offene Fragen / Annahmen

Keine.

## Notizen zu diesem Task

Taskspezifische Informationen während der Arbeit hier festhalten. Taskübergreifendes gehört in `Roadmap/README.md`.

- **Entscheidungen per Delegation (Nutzer: „Du darfst die Entscheidungen etc. selber treffen.“), zur Durchsicht:**
  - *Overlay in Bildschirmauflösung auf eigenem Canvas* `.ed-overlay-gl` (Viewport × dpr, alphaMode premultiplied) statt im Feld-Canvas (der hat Gittergröße und wird per CSS skaliert – Linien wären dort blockig und mit dem Zoom dicker). Gleichmäßige Linienstärke und Kantenglättung über Abstandsfelder im Fragment-Shader.
  - *Isothermen-Niveaus in der Anzeigeeinheit* (bei °C Vielfache in °C, bei K in K); Abstand automatisch (≈ 8 Linien über den Skalenbereich, 1-2-5) oder fest 0,1…50 K.
  - *Pfeile:* Ort auf einem Raster mit Zweierpotenz-Abstand in Zellen (≈ 28 CSS-px am Schirm, stabil beim Zoomen innerhalb eines Faktors √2), Wert = Flächenfluss-Interpolation wie der Wärmestromsensor (punktweise, nicht über den Block gemittelt), Pfeil mittig am Rasterpunkt, nur sichtbarer Ausschnitt. Referenz q_ref = nächster 1-2-5-Wert über dem größten sichtbaren Betrag (ändert sich beim Zoomen/Schwenken mit). Log-Modus über 3 Dekaden (je Dekade ⅓ der Länge, darunter kein Pfeil), Standard logarithmisch.
  - *Automatische Skala:* Min/Max aller Zellen (inkl. fester Körper) je Bild, nach außen auf schöne Werte gerundet, Mindestspanne 10 K mit dem Minimum unten (leere Szene 20…30 °C statt des Entwurfs-Beispiels 15…65 °C), Toleranz 10⁻³ Schritt gegen f32-Rauschen. „Fest“ per Klick auf `auto` in der Legende (übernimmt die aktuellen Grenzen) oder im Popover.
  - *Standard:* Isothermen und Pfeile beim ersten Start an (wie Entwurf „Desktop befüllt“); alle Ansichtseinstellungen sind Browser-Einstellung (`heat2d.view`), nicht Teil der Szene.
  - *Design-Ergänzungen* (Block „Visualisierung Wärme“ in `docs/design/haupt-editor.html`, Ansichten „Visualisierung“ und „Visualisierung hell (EN)“, `docs/design.md`): Anzeigeoptionen-Popover (Knopf `sliders` in der Ansicht-Leiste, 340 px), Legende mit Schalter auto/fest im Titel (statt Zeile darunter), Isothermen-Marken auf dem Verlauf, Zeile „Isothermen alle 5 K“ und Referenzpfeil; Ticks nach Wert positioniert (horizontal ebenfalls); Abstand Titel ↔ Verlauf (behebt die Überlappung seit Task_03); Tablet-Popover „Ansicht“ 360 statt 280 px; Deckkraft Kern/Halo 0,85/0,55 aus der Feldzeichnung des Entwurfs übernommen (statt deckend wie die SVG-Konturen). Englischer Name „Thermal (iron)“ für „Wärmebild“.
  - *Stromlinien-Schalter* bleibt deaktiviert (Tooltip: folgt mit Task_15).
- **Abweichungen/Anpassungen bestehender Tests:** `tests/unit/render/colormap.test.ts` erweitert (alle vier Skalen gegen `docs/design.md`; Monotonie jetzt über CIE-L* statt einer Luma auf Gammawerten – Viridis ist mit der alten Formel um 0,2/255 nicht monoton, physikalisch aber schon). `tests/e2e/editor-live.spec.ts`: Locator `canvas` → `.ed-field canvas`, weil es jetzt zwei Canvas gibt (Absicht des Tests unverändert). `src/sim/gpu/sensors.wgsl` verlor seine Flussfunktionen an `face-flux.wgsl` (gemeinsam mit den Pfeilen); die Sensortests sind unverändert grün.
- **Messung Schrittrate** (Akzeptanzkriterium, `tests/e2e/visual.spec.ts`, Tabelle in `docs/architecture.md`, „Messwerte Overlays“): GPU-gebunden (5000 Schritte je Bild max.), Median Schritte/s – 512²: aus 4 975, Isothermen −3,4 %, Pfeile −4,7 %, beide −4,7 %; 1024²: aus 1 679, Isothermen +0,1 %, Pfeile −7,0 %, beide −7,1 % (zweiter Lauf −4,0 % bzw. −5,1 %). Grenze −20 % deutlich eingehalten.
- **Design-Abgleich (Screenshots):** App-Screenshots (Desktop dunkel mit offenen Anzeigeoptionen, Cividis/fest, Tablet quer/hoch mit Ansicht-Popover) gegen die Entwurfsansichten „Visualisierung“ und „Visualisierung hell (EN)“ geprüft. Gefundene und nachgezogene Abweichungen: Min/Max-Felder im Popover abgeschnitten (Popover 300 → 340 px), Tablet-Popover zu schmal (280 → 360 px, Labelspalte 72 px) – beides zuerst im Entwurf geändert. Inhaltlich wie entworfen; die Beispielszene (Kupferstab in PVC) zeigt dichte Isothermen am Stab und Pfeile vor allem im Kupfer (logarithmisch über 3 Dekaden; der Fluss im PVC liegt darunter) – physikalisch richtig.
- **Offen / nicht umgesetzt:** Isothermen werden nicht im Feld beschriftet (nur Abstand und Marken in der Legende, wie im Task verlangt). Im CPU-Modus (Task_12) gibt es noch keine Overlays. Die Legende des leeren Felds zeigt 20…30 °C (Mindestspanne) statt fester 15…65 °C wie die Entwurfsansicht „Desktop leer“.

## Abschluss-Checkliste

Reihenfolge und Details stehen in `AGENTS.md`, Abschnitt "Abschluss- und Archivierungs-Workflow".

- [x] Falls vorhanden: "Research vorab" abgeschlossen und verlinkt (kein Research-Abschnitt)
- [x] Alle Akzeptanzkriterien erfüllt, Tests liegen permanent in `tests/` und laufen grün
- [x] Abschnitt "Erkenntnisse für Folge-Agenten" unten ausgefüllt
- [x] Folge-Tasks und `Roadmap/README.md` geprüft und bei Bedarf angepasst
- [x] Datei ohne `RUN_` nach `Roadmap/Archiv/` verschoben

## Erkenntnisse für Folge-Agenten

- **Umgesetzt (und Abweichungen vom Plan):** Farbskalen inferno/viridis/cividis/Wärmebild (`src/render/colormap.ts`, `FieldRenderer.setColormap`); Skalenlogik ohne DOM (`src/render/scale.ts`: Wert → LUT wie im Shader, schöne Ticks, automatische Grenzen, Isothermen-Niveaus, Pfeilraster/-länge, Legendenmodell); `FieldOverlay` (`src/render/overlay.ts` + `overlay-compute.wgsl` + `overlay.wgsl`): Min/Max-Pass und Wärmestrom-Kernel (Flächenflüsse aus dem jetzt gemeinsamen `src/sim/gpu/face-flux.wgsl`), Isothermen- und Pfeil-Rendering in Bildschirmauflösung auf eigenem Canvas, Statistik-Readback über einen Ring; Laufzeit `setVisual`/`setOverlayLayout`/`RuntimeStats.field`; UI: Farbskalen-Dropdown mit Mini-Verlauf, Schalter (`Switch.svelte`), Anzeigeoptionen (`ViewOptions.svelte`, Desktop-Popover und Tablet-„Ansicht“), Legende (`Legend.svelte`, vertikal/horizontal, Einheit, auto/fest, Isothermen-Marken, Referenzpfeil), Einstellungen `src/ui/view-settings.ts` (Browser, `heat2d.view`). Abweichungen und delegierte Entscheidungen: Abschnitt „Notizen“.
- **Learnings & Stolpersteine:** (1) **`target` ist in WGSL reserviert** – der Shader kompiliert nicht, die Pipeline zeichnet still nichts; immer einen Test mit `getCompilationInfo()` mitschreiben. (2) Derivate (`dpdx`) nur in gleichförmigem Kontrollfluss: vor jeder datenabhängigen Rückgabe berechnen. (3) Dynamischer Index in ein Array-Literal: erst `var` anlegen. (4) Vitest-Browser `commands.readFile/writeFile` lösen Pfade relativ zum **Projektwurzelverzeichnis** auf, nicht zum Test (anders als die Doku zu Screenshots). (5) `core.autocrlf=true`: Arbeitskopien sind CRLF; Python-Skripte, die mit `newline="\n"` schreiben, machen den Wortlaut-Vergleich `design-copy.test.ts` kaputt (HTML LF, CSS CRLF) – Zeilenenden der Datei beibehalten. (6) Python-Strings mit `\b` schreiben ein Backspace-Zeichen (wie schon in Task_09 notiert) – Biome meldet es als `noControlCharactersInRegex`. (7) Heredocs mit vielen Sonderzeichen scheitern im Bash-Werkzeug → Ersetzungsskript als Datei (Muster: Liste `REPS` + kleines `edit.py`). (8) `UnitInput` stoppt die Ausbreitung aller Tasten; Popover schließen per `onkeydowncapture` am Popover. (9) Der E2E-Browser hat englische Sprache – für Screenshots im deutschen Entwurf `test.use({ locale: "de-DE" })`. (10) f32-Min/Max an schönen Werten (20,0 °C) liegen knapp darunter → Rundung mit Toleranz, sonst springt die Skala eine Stufe.
- **Wichtige Entscheidungen und ihre Gründe:** Zwei Canvas (Feld in Gittergröße, Overlay in Bildschirmauflösung) – gleichmäßige 1-px-Linien bei jedem Zoom ohne den Feld-Renderer umzubauen; Overlay im selben Command-Buffer nach den Schritten (kein Readback je Schritt). Pfeile aus den Flächenflüssen des Schemas (wie Sensoren) – gegen analytische und f64-Flüsse geprüft statt −k∇T aus Zellwerten. Nur der sichtbare Pfeilausschnitt wird gerechnet (Zahl der Pfeile hängt vom Viewport ab, nicht vom Gitter). Skalenbereich, Isothermen-Abstand und Pfeilreferenz entstehen an genau einer Stelle (`resolveVisual`) und gehen gleichzeitig an Renderer und Legende.
- **Auswirkungen auf Folge-Tasks:** Task_12 (CPU-Modus: `RuntimeStats.field` und Overlays fehlen dort – Canvas-2D-Variante auf `.ed-overlay-gl`), Task_15 (Stromlinien als weitere Overlay-Pipeline, Schalter vorhanden, viridis für |u|), Task_16 (Strahlungsflüsse als zweite Pfeilquelle), Task_20 (PNG-Export: Feld + Overlay offscreen in eine Textur wie im Golden-Test, Legende aus `legendModel`) – Hinweise in den Task-Dateien ergänzt.
- **Hinweise zu Tests und Befehlen:** Unit `npx vitest run tests/unit/render tests/unit/ui/view-settings.test.ts`; GPU `npx vitest run --project browser tests/browser/render --silent=false` (Pfeile gegen Orakel, Isothermen-Lage, Golden-Image; auch mit `HEAT2D_WEBGPU=swiftshader` grün, Golden-Abweichung dort max. 6/255); App `npx vitest run --project browser tests/browser/ui/visual.test.ts`; E2E `npx playwright test tests/e2e/visual.spec.ts` (gibt die Schrittraten aus; Screenshots mit `HEAT2D_E2E_SHOTS=<Ordner>`). Golden-Image erneuern: `tests/browser/render/__golden__/overlay-reference.png` löschen, Test einmal laufen lassen, Bild ansehen. Testhaken: `.ed[data-sps]` (Schritte/s), `SimRuntime.visual`, `SimRuntime.isRunning`, Testids `colormap`, `switch-isotherms`, `switch-heatflow`, `switch-streamlines`, `view-options`, `scale-auto`/`scale-fixed`, `range-min`/`range-max`, `iso-step`, `arrow-linear`/`arrow-log`, `legend`, `legend-iso`, `legend-arrow`, `overlay-canvas`.
