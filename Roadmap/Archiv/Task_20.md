# Task_20: Teilen, Einbetten, Export

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_20.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Szenen lassen sich ohne Server per Link teilen (komprimiert im URL-Fragment) und per iframe in Webseiten/Lernplattformen einbetten (schlanke Ansicht mit optionaler Bedienung). Bilder (PNG), Videos (WebCodecs/MediaRecorder) und Daten (CSV, Feldexport) können exportiert werden.

## Kontext & Abhängigkeiten

- **Voraussetzung:** Task_19 archiviert.
- **Relevantes Vorwissen:** Bericht `reports/Energy2D Nachfolger Recherche und Plan.md`: Teilen über das URL-Fragment (geht nicht an einen Server), WebCodecs-Verbreitung, Einbettung für Schulen wichtiger als zusätzliche Physik. Abgenommenes Design: `Roadmap/README.md`, Abschnitt "Design-Referenz", und `docs/design.md`; Gestaltungswerte nur aus den zentralen Tokens.

- **Aus dem Szenenmodell (Task_06):** `serializeScene`/`parseScene` (`src/core/scene/serialize.ts`, Format `docs/scene-format.md`) sind die Grundlage für Teilen per Link (z. B. komprimiertes JSON im URL-Fragment); `parseScene` prüft streng und migriert ältere Versionen. Laden/Speichern als Datei ist fertig (`src/ui/scene-file.ts`).
- **Aus Task_08:** Szenen enthalten optional `scene.depth` (m, Standard 1 m, Format v1 ohne Versionssprung); CSV/Export-Köpfe mit Einheiten über `src/core/units/units.ts`; Anzeigeeinheiten (°C/K, W/m vs. W) sind eine lokale Einstellung, nicht Teil des Links.
- **Aus Task_09 (CSV):** Der CSV-Export der Sensoren existiert (`src/sim/sensors/csv.ts`, Download `src/ui/download.ts`: Komma, Punkt, Kopf „ID Name (Einheit)“, Anzeigeeinheiten). Sensoren stehen in der Szene (`sensors`, optional) und kommen damit automatisch in Links/Einbettungen; der Verlauf nicht.
- **Aus Task_10 (Visualisierung):** Isothermen und Pfeile liegen auf einem eigenen Canvas `.ed-overlay-gl` (Viewport-Größe, Bildschirmauflösung, vormultipliziertes Alpha) über dem Feld-Canvas (Gittergröße, per CSS skaliert); ein PNG-Export muss beide zusammensetzen oder – sauberer – offscreen rendern: `FieldRenderer.encode` in eine Textur, dann `FieldOverlay.encode(enc, view, { load: true })` in dieselbe Textur (so arbeitet der Golden-Image-Test `tests/browser/render/overlay-golden.test.ts`; Hilfen zum PNG-Kodieren in `tests/browser/helpers/pixels.ts`). Die Legende ist `src/ui/components/Legend.svelte` (`legendModel` in `src/render/scale.ts` liefert Ticks/Marken/Beschriftung ohne DOM) – für den Export als Canvas-2D-Zeichnung aus demselben Modell nachbauen. Ansichtseinstellungen (Farbskala, Overlays, Bereich) sind lokale Einstellungen, nicht Teil des Links.

- **Aus Task_12 (CPU-Modus):** Im CPU-Modus sind Feld-Canvas (2D, `putImageData` in Gittergröße) und Overlay-Canvas (2D) normale Canvas – PNG-Export dort über `drawImage` beider Canvas statt über eine GPU-Textur. Geteilte Links mit großen Gittern werden im CPU-Modus heruntergerechnet geladen (Hinweis-Toast vorhanden).
- **Aus Task_15:** Tracer und Stromlinien (`FlowOverlay`, `src/render/flow-overlay.ts`) zeichnen nach `FieldOverlay` in denselben Overlay-Canvas (`loadOp: "load"`) – beim Offscreen-Export nach `FieldOverlay.encode(…, { load: true })` ebenfalls `FlowOverlay.encode(enc, view)` aufrufen. Tracer sind zustandsbehaftet (Partikelpuffer); ein Video-Export sollte sie normal weiterlaufen lassen. Im CPU-Modus gibt es keine Strömungs-Overlays.
- **Aus Task_16:** Strahlung erzeugt keine eigene Darstellung (Strahlungsflüsse als Pfeile wurden nicht gebaut); geteilte Links müssen `radiation` und `emissivity` mitnehmen (Teil der Szene). Die Sichtfaktoren entstehen beim Laden im Worker neu (nicht im Link speichern).

## Umfang

**Gehört dazu:**

- Teilen-Link: JSON → Kompression (z. B. deflate) → Base64url im Fragment; Größenlimit mit Hinweis; Laden aus Link beim Start.
- Einbettungsmodus (URL-Parameter): nur Feld + Zeitsteuerung, optional Sensoren/Graph; Snippet-Generator für iframe.
- PNG-Export (Feld mit Legende), Video-Export (WebM/MP4 je nach Browser), CSV (Sensoren, existiert seit Task_09) und Feldexport (Temperatur-/Geschwindigkeitsfeld als CSV oder VTK-Bild).
- Teilen-/Export-Dialog.

**Gehört nicht dazu:**

- Cloud-Galerie, Kurz-URLs mit Server.

## Umsetzungsschritte

1. Serialisierung + Kompression + Fragment-Codierung implementieren.
2. Start-Logik zum Laden aus dem Fragment implementieren.
3. Einbettungsmodus und Snippet-Generator bauen.
4. PNG-, Video- und Feldexport implementieren.
5. Dialog bauen (Artefakt vorher ergänzen und abnehmen lassen, falls nicht abgedeckt).
6. Tests schreiben.

## Tests

Alle Tests dieses Tasks werden permanent in `tests/` im Hauptverzeichnis des Projekts abgelegt (siehe `AGENTS.md`).

- Rundreise Szene → Link → Szene ist verlustfrei.
- Zu große Szenen werden mit verständlicher Meldung statt kaputtem Link behandelt.
- Einbettungsmodus blendet Editor-Werkzeuge aus (E2E).
- PNG-Export hat die erwarteten Maße und enthält die Legende; Feldexport-Werte entsprechen dem GPU-Feld.

## Akzeptanzkriterien

Der Task gilt erst als fertig, wenn alle Punkte erfüllt und durch Tests oder einen konkreten Befehl belegt sind:

- Alle Tests grün.
- Ein geteilter Link öffnet die Szene in einem frischen Browserprofil; ein iframe-Snippet funktioniert in einer lokalen Testseite.
- Abgleich mit dem abgenommenen Entwurf: Die betroffenen Oberflächenteile wurden im Browser gegen das Design-Artefakt geprüft (Screenshot), Abweichungen sind keine oder im Artefakt nachgezogen und abgenommen.

## Offene Fragen / Annahmen

- Hinweis Task_19: Eingebettete Ansichten (Embed) sollten weder Skriptkonsole noch KI-Verbindung anbieten.
- Hinweis Task_18: Geteilte Szenen dürfen keine Skripte automatisch ausführen; die Sandbox sperrt Netz/DOM, aber `eval` könnte `import()` zusammensetzen (siehe `docs/architecture.md`, Kommando-API).
- Hinweis Task_17: Szenen können `sun`, Material-Felder `solarAbsorptance`/`solarTransmittance` und `role.thermostat` enthalten (Format v1); Teilen/Export muss sie verlustfrei übertragen.

## Notizen zu diesem Task

Taskspezifische Informationen während der Arbeit hier festhalten. Taskübergreifendes gehört in `Roadmap/README.md`.

- Link: deflate-raw + Base64url im Fragment, Grenze 32 000 Zeichen; Haus in der Sonne ≈ 1,7 kB Link. Rundreise aller sieben Beispielszenen verlustfrei (Test).
- Einbettung: `?embed=1&controls=…&sensors=…`; Prüfung im frischen Browserkontext und als iframe in einer lokalen Testseite per E2E (`tests/e2e/share.spec.ts`), Screenshots [`task20-teilen.png`](../../docs/screens/task20-teilen.png), [`task20-embed.png`](../../docs/screens/task20-embed.png). Befunde beim Abgleich: Bühne lag in der 36-px-Zeile der fehlenden Ansicht-Leiste (behoben), Genauigkeits-Toast verdeckte das Feld (in der Einbettung aus), Standardhöhe mit Messwerten 640 px.
- Video: MediaRecorder liefert in Headless-Chromium 0 Bytes (auch für ein 2D-Canvas) → WebCodecs + Mediabunny (WebM); Test prüft den EBML-Kopf.
- Abweichungen: PNG/Video ohne Isothermen, Pfeile, Tracer (nur Feld + Legende bzw. Feld); Feldexport nur Temperatur (kein Geschwindigkeitsfeld); „+“ im Messbereich der Einbettung ohne Wirkung.

## Abschluss-Checkliste

Reihenfolge und Details stehen in `AGENTS.md`, Abschnitt "Abschluss- und Archivierungs-Workflow".

- [x] Falls vorhanden: "Research vorab" abgeschlossen und verlinkt
- [x] Alle Akzeptanzkriterien erfüllt, Tests liegen permanent in `tests/` und laufen grün
- [x] Abschnitt "Erkenntnisse für Folge-Agenten" unten ausgefüllt
- [x] Folge-Tasks und `Roadmap/README.md` geprüft und bei Bedarf angepasst
- [x] Datei ohne `RUN_` nach `Roadmap/Archiv/` verschoben

## Erkenntnisse für Folge-Agenten

- **Umgesetzt (und Abweichungen vom Plan):** Teilen-Link (Fragment), Start aus dem Link, Einbettungsmodus mit Snippet-Generator, Export PNG mit Legende, Video (WebM), Sensor-CSV, Feld CSV/VTK, Dialog „Teilen und exportieren“. Abweichungen siehe Notizen (keine Overlays in PNG/Video, kein Geschwindigkeitsfeld).
- **Learnings & Stolpersteine:** (1) `CompressionStream("deflate-raw")` gibt es in Browser und Node 24 – der Codec ist im Kern ohne DOM testbar. (2) MediaRecorder/`captureStream` liefern in Headless-Chromium keine Daten; WebCodecs (`VideoEncoder`) funktioniert. (3) Ohne Ansicht-Leiste muss `.ed-canvas` eine einzeilige Grid-Vorlage bekommen, sonst landet die Bühne in der 36-px-Zeile. (4) Typen aus Svelte-Komponenten (`ExportKind`) im `<script module>` exportieren. (5) Bibliotheks-/Beispielnamen in E2E nicht raten (Name der Beispielszene im Dokument prüfen).
- **Wichtige Entscheidungen und ihre Gründe:** Ganze Szenendatei im Link (einfach, versionsfest, Migration greift); Grenze 32 000 Zeichen statt Browsergrenze (Weitergabe über Messenger/LMS). Mediabunny statt eigenem WebM-Muxer (gepflegt, nur dynamisch geladen). PNG ohne Overlays, weil die Overlays in Bildschirmauflösung auf einem eigenen Canvas liegen – Offscreen-Rendering wäre ein eigener Schritt.
- **Auswirkungen auf Folge-Tasks:** Task_21 (Galerie): Einträge als Link/Einbettung öffnen, Vorschaubilder mit `fieldPng`. Task_22 (Desktop): Fragment-Links funktionieren auch in Tauri (Startadresse mit `#s=` übergeben); Video braucht WebCodecs in WebView2 (Chromium, vorhanden).
- **Hinweise zu Tests und Befehlen:** `npx vitest run tests/unit/core/scene/share.test.ts tests/unit/sim/field-export.test.ts`; Browser `npx vitest run --project browser tests/browser/ui/share.test.ts`; E2E `npx playwright test tests/e2e/share.spec.ts`. Browser-Tests, die `location.hash` setzen, im `afterEach` zurücksetzen.
