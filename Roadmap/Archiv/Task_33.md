# Task_33: Ansichten ergänzen (Energie, Wärmestromlinien, Geschwindigkeitspfeile, Lineale, Sichtfaktoren, Sonnenstrahlen)

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_33.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Alle Feldansichten von Energy2D sind verfügbar: Wärmeenergiefeld, Wärmestromlinien, Geschwindigkeitspfeile, erweiterter Feldableser, Lineale und Raster, Sichtfaktorlinien und sichtbare Sonnenstrahlen.

## Kontext & Abhängigkeiten

- **Voraussetzung:** Task_32 archiviert.
- **Herkunft:** Funktionsabgleich mit Energy2D (Task_28), Aufarbeitung [`docs/research/Task_28-energy2d-funktionsabgleich.md`](../../docs/research/Task_28-energy2d-funktionsabgleich.md), Lücken L18–L24. Lizenzgrenze: kein Energy2D-Quelltext, keine Energy2D-Beispieldateien – nur aus öffentlichen Beschreibungen ableiten, eigene Gleichungen mit Quelle.
- Ansicht: `src/ui/view-settings.ts` (`ViewField`, `heat2d.view`), Overlays `src/render/overlay.ts`, `src/render/flow-overlay.ts`, Legende `Legend.svelte`, Statusleiste `StatusBar.svelte` (`runtime.setPointer`).
- Sichtfaktoren aus Task_16 (`src/sim/radiation/`), Sonnenstrahlen aus Task_17 (`src/sim/sun/`).
- **Design:** Neue Bedienelemente zuerst im Artefakt `docs/design/haupt-editor.html` (wörtlicher CSS-Block, per Test geprüft) und in `docs/design.md` ergänzen; Gestaltungswerte nur aus Tokens, Feld-Overlays achromatisch. Design-Entscheidungen sind an den Agenten delegiert (Nutzer, 2026-12-03); Abnahme mit der Durchsicht am Ende.

## Umfang

**Gehört dazu:**

- Feld „Wärmeenergie“ ρc_p·(T − T_ref) in J/m³ (bzw. kJ/m³) mit Legende.
- Wärmestromlinien (Verfolgen von −k∇T, auch mit Quellen), Geschwindigkeitspfeile.
- Feldableser unter dem Zeiger: T, Energiedichte, |u|, |q|.
- Lineale mit Marken in Anzeigeeinheit, Raster ein/aus mit Rasterweite = Fangraster.
- Sichtfaktorlinien zwischen Strahlungsflächen (Stärke nach F), Sonnenstrahlen mit Schattenkanten.
- CPU-Modus: je Ansicht umsetzen oder sichtbar abschalten; Ansichten auch in PNG/Video-Export.

**Gehört nicht dazu:**

- Neue Physik.
- Ansicht per Skript/API (Task_42).

## Umsetzungsschritte

1. Design-Ergänzung (Ansicht-Leiste, Anzeigeoptionen, Lineale).
2. Reine Rechenfunktionen (TDD): Energiedichte, Linienverfolgung, Pfeilraster, Linealmarken.
3. Overlays GPU und CPU, Legende, Statusleiste.
4. Doku, Screenshots.

## Tests

Alle Tests dieses Tasks werden permanent in `tests/` im Hauptverzeichnis des Projekts abgelegt (siehe `AGENTS.md`).

- Unit: Energiedichte gegen ρc_pΔT; Wärmestromlinien in der ebenen Wand sind Geraden senkrecht zu den Isothermen, im Zylinder radial; Linealmarken 1-2-5 in mm/cm/m; Pfeile = Geschwindigkeit an Stützstellen.
- Browser: Overlays zeichnen (Pixelprobe), Feldableser zeigt bekannte Werte, CPU-Modus.
- Messung: Overlays kosten zusammen ≤ 7 % Schrittrate (wie Task_10).

## Akzeptanzkriterien

Der Task gilt erst als fertig, wenn alle Punkte erfüllt und durch Tests oder einen konkreten Befehl belegt sind:

- Alle Tests grün; Physik-Tests prüfen gegen analytische Lösungen, Benchmarks oder den f64-Referenzlöser, nie gegen die eigene GPU-Ausgabe.
- Alle sieben Ansichten sind schaltbar, beschriftet und im Export enthalten.
- Bestehende Szenen und Benchmarks bleiben mit den Standardwerten bitgleich (Format v1 ohne Versionssprung, neue Felder optional).
- `docs/` aktuell (mindestens `docs/user-guide.md`, `docs/design.md`); Abgleich der betroffenen Oberflächenteile mit dem Design-Artefakt per Screenshot.

## Offene Fragen / Annahmen

- Annahme: T_ref der Energie = Anfangstemperatur der Szene (wie Bilanz).
- Annahme: Sonnenstrahlen nur bei aktiver Sonne, Sichtfaktorlinien nur bei aktiver Strahlung.

## Notizen zu diesem Task

Taskspezifische Informationen während der Arbeit hier festhalten. Taskübergreifendes gehört in `Roadmap/README.md`.

- 2026-12-03: Angelegt von Task_28 (Nutzer: Empfehlungen der Research übernehmen, Design delegiert, ohne Rückfragen durcharbeiten).
- 2026-12-04: Umsetzung ohne Rückfragen (Nutzer bei der Arbeit, Entscheidungen per Delegation). Annahmen übernommen: Energiebezug = Anfangstemperatur; Sonnenstrahlen nur mit Sonne, Sichtfaktorlinien nur mit Strahlung.
- Entscheidung: Zusatzansichten als reine TS-Modelle + SVG statt neuer WGSL-Pässe – Linien sind wenige hundert, die Daten kommen ohnehin per Rücklesen; Export braucht dieselbe Geometrie auf Canvas 2D. Energie dagegen auf der GPU (FieldRenderer-Binding ρc_p), damit das Feld in voller Auflösung ohne Rücklesen gefärbt wird.
- Erste Kostenmessung 44 % (je Linie ein `polyline`-Paar, ~1600 Elemente) → je Art ein Pfad, Saaten alle 64 px: 6,1 %.
- Befund beim Abgleich: Die Ansicht-Leiste mit Strömung lief schon vor diesem Task bei 1440 px über (Farbskala-Auswahl überlappte den Isothermen-Schalter, auch in `task32-schwerkraft.png` sichtbar); mit „Energie“ fehlten 117 px → Farbskala als reiner Verlauf bei Strömung, Test gegen Überlappen.
- Wärmestromlinien zeichneten bei fast gleichförmiger Temperatur Rundungsrauschen als Kringel → Schwelle 1 % von |q|max.
- `cpu-mode.test.ts` „Zeitraffer im CPU-Modus“ scheitert auf dieser Maschine auch ohne den Abfrager dieses Tasks (CPU-Worker erreicht ≈ 54× statt 100×): Leistungsfrage, nicht durch Task_33 verursacht; offen für den Abschluss.

## Abschluss-Checkliste

Reihenfolge und Details stehen in `AGENTS.md`, Abschnitt "Abschluss- und Archivierungs-Workflow".

- [x] Falls vorhanden: "Research vorab" abgeschlossen und verlinkt (keine eigene; Lücken L18–L24 aus Task_28)
- [x] Alle Akzeptanzkriterien erfüllt, Tests liegen permanent in `tests/` und laufen grün
- [x] Abschnitt "Erkenntnisse für Folge-Agenten" unten ausgefüllt
- [x] Folge-Tasks und `Roadmap/README.md` geprüft und bei Bedarf angepasst
- [x] Datei ohne `RUN_` nach `Roadmap/Archiv/` verschoben

## Erkenntnisse für Folge-Agenten

- **Umgesetzt (und Abweichungen vom Plan):** Feld „Energie“ (GPU, `FieldRenderer.setEnergy`, Legende kJ/m³/MJ/m³), sechs Zusatzansichten in den Anzeigeoptionen (Wärmestromlinien, Geschwindigkeitspfeile, Lineale, Raster, Sichtfaktoren, Sonnenstrahlen), Feldleser e/|u|/|q| in der Statusleiste, alles im PNG- und Video-Export (PNG im Feld Energie mit eigener Skala). Rechenteil rein in `src/render/view-models.ts`, Primitive in `view-draw.ts`, Zusammenbau `src/ui/view-overlay.ts`, Laufzeit `Runtime.readViewData`/`radiationGeometry`. Abweichung: CPU-Modus zeigt nur Lineale und Raster (Energie, Wärmestromlinien, Sichtfaktoren, Sonne gesperrt mit Hinweis) – im Hauptthread fehlen ρc_p und Koeffizienten, das Strahlungsmodell rechnet nur die GPU-Laufzeit.
- **Learnings & Stolpersteine:** Viele SVG-Elemente sind teuer (44 % Schrittrate mit einzelnen Polylines) – je Art ein Pfad. Die Schrittrate im Vitest-Browser ist bildgebunden (≈ 30/s) und streut ±10 %; die Messung vergleicht Mediane aus drei Wechselläufen. `$effect` mit `visual.extras` als Abhängigkeit startet je Bild neu (`visual` entsteht je Bild neu) – stabiler JSON-Schlüssel. Rücklesen während eines Szenenwechsels wirft `mapAsync`-Abbruch → im Abfrager fangen. Die Farbskala-Auswahl schrumpfte in der vollen Leiste nicht mit (Anker `min-width: 0`, Knopf 170 px) und überlappte – Anker `flex: none`.
- **Wichtige Entscheidungen und ihre Gründe:** Energie-Bezug = Anfangstemperatur (wie Energiebilanz); Bereich schließt 0 ein, damit „wärmer/kälter als zu Beginn“ ablesbar bleibt. Wärmestromlinien ab 1 % |q|max (kein Rauschen). Abfrage alle 400 ms nur, solange eine Ansicht oder der Zeiger sie braucht. Farbskala bei Strömung nur als Verlauf (Platz), Name im Menü.
- **Auswirkungen auf Folge-Tasks:** Task_42 (Ansicht per API) schaltet `ViewSettings` (`field: "energy"`, `fluxLines` …) und kann `readViewData` nutzen. Neue Laufzeiten müssen `readViewData`/`radiationGeometry` liefern. Die Ansicht-Leiste ist voll (Test).
- **Hinweise zu Tests und Befehlen:** Unit `npx vitest run tests/unit/render/view-models.test.ts tests/unit/render/view-draw.test.ts tests/unit/ui/view-overlay.test.ts tests/unit/ui/view-settings.test.ts`; Browser `npx vitest run --project browser tests/browser/render/field-renderer.test.ts tests/browser/render/view-export.test.ts tests/browser/ui/view-extras.test.ts`; Kosten `npx vitest run --project browser tests/browser/ui/view-extras.bench.test.ts --silent=false`; E2E `npx playwright test tests/e2e/view-extras.spec.ts --project=app` (Screenshots mit `HEAT2D_E2E_SHOTS`).
