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

## Abschluss-Checkliste

Reihenfolge und Details stehen in `AGENTS.md`, Abschnitt "Abschluss- und Archivierungs-Workflow".

- [ ] Falls vorhanden: "Research vorab" abgeschlossen und verlinkt
- [ ] Alle Akzeptanzkriterien erfüllt, Tests liegen permanent in `tests/` und laufen grün
- [ ] Abschnitt "Erkenntnisse für Folge-Agenten" unten ausgefüllt
- [ ] Folge-Tasks und `Roadmap/README.md` geprüft und bei Bedarf angepasst
- [ ] Datei ohne `RUN_` nach `Roadmap/Archiv/` verschoben

## Erkenntnisse für Folge-Agenten

<!-- ERKENNTNISSE-OFFEN: Vor der Archivierung ausfüllen und diese Zeile löschen. -->

Vor der Archivierung vom Agenten auszufüllen. Schreibe so, dass ein Agent, der diesen Task nie gesehen hat, davon bei späteren Tasks profitiert:

- **Umgesetzt (und Abweichungen vom Plan):**
- **Learnings & Stolpersteine:**
- **Wichtige Entscheidungen und ihre Gründe:**
- **Auswirkungen auf Folge-Tasks:**
- **Hinweise zu Tests und Befehlen:**
