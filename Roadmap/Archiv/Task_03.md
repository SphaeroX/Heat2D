# Task_03: Durchstich: WebGPU-Gerüst

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_03.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Die App startet im Browser mit den abgenommenen Design-Tokens, erkennt WebGPU und lässt einen ersten WGSL-Compute-Shader ein 256²-Temperaturfeld diffundieren, das farbig dargestellt wird. Damit ist früh belegt, dass Stack, Build, Testing und GPU-Pfad zusammenpassen, und es gibt erste echte Messwerte zur Teilschrittrate.

## Kontext & Abhängigkeiten

- **Voraussetzung:** Task_02 archiviert; Projekt über `project-init` aufgesetzt (Build, Testing-Suite, `docs/`).
- **Relevantes Vorwissen:** Architektur-Schichten und Numerik-Leitlinien in `Roadmap/README.md`; Bericht `reports/Energy2D Nachfolger Recherche und Plan.md`, Abschnitte zu WebGPU-Status, Architektur und Leistung (Basilisk-Tabelle). Die Diffusion hier ist bewusst ein naiver expliziter Platzhalter-Kernel; der echte Löser kommt in Task_05. Abgenommenes Design: `Roadmap/README.md`, Abschnitt "Design-Referenz", und `docs/design.md`; Gestaltungswerte nur aus den zentralen Tokens.
- **Aus dem Design-System (Task_01):** `docs/design.md` enthält am Ende des Token-Abschnitts einen fertigen CSS-Block mit allen Custom Properties (`:root`/`[data-theme="dark"]`, `[data-theme="light"]`, `[data-density="touch"]`, `@media (pointer: coarse)`); er ist Grundlage der Token-Datei. Klassen- und Komponentenmuster stehen im Block `HEAT2D BASE + KOMPONENTEN` in `docs/design/design-system.html`. Für den Render-Pass die Inferno-Stützstellen aus `docs/design.md` verwenden (lineare Interpolation, 256er-LUT).
- **Aus dem Editor-Entwurf (Task_02):** Die Editor-Hülle folgt den Grid-Areas, Maßen und Breakpoints in `docs/design.md`, Abschnitt "Haupt-Editor" (Desktop: Spalten 48 px / 1fr / 300 px, Zeilen 44 px / 1fr / 212 px / 24 px); Vorlage `docs/design/haupt-editor.html`. Die Statusleiste zeigt ab hier Schritte/s und GPU/CPU-Badge.

## Umfang

**Gehört dazu:**

- Zentrale Token-Datei im Code (Farben, Typo, Abstände für dunkel/hell) aus `docs/design.md`; Theme-Umschaltung.
- Internationalisierungs-Infrastruktur (DE/EN) mit Zahlen- und Einheitenformatierung; alle sichtbaren Strings laufen ab jetzt darüber.
- Grundlayout des Haupt-Editors als leere Hülle (Bereiche aus dem Entwurf, noch ohne Funktion).
- WebGPU-Erkennung (Adapter, Device, relevante Limits/Features wie `shader-f16`, `timestamp-query`) mit klarer Meldung, wenn WebGPU fehlt; Behandlung von Geräteverlust (Ressourcen neu erzeugen).
- Ping-Pong-Feld 256² (f32) und ein expliziter 5-Punkt-Diffusionskernel in WGSL; Rendern des Feldes mit einer wahrnehmungslinearen Farbskala.
- Messung der Teilschritte pro Sekunde (bei 256², 512², 1024²) und Anzeige in der Statusleiste; Ergebnisse in `docs/` und README festhalten.
- Trennung der Schichten: Simulationscode ohne DOM-Abhängigkeit.

**Gehört nicht dazu:**

- Physikalisch korrekter Löser, Materialien, Randbedingungen (Task_04/05).
- Formen zeichnen (Task_06/07), CPU-Fallback (Task_12).
- Tauri-Paketierung (Task_22).

## Umsetzungsschritte

1. Token-Datei aus `docs/design.md` erzeugen und Theme-Umschaltung bauen.
2. i18n-Infrastruktur mit DE/EN einrichten; Formatierung von Zahlen mit Einheit.
3. Editor-Grundlayout als Hülle nach dem abgenommenen Entwurf anlegen.
4. WebGPU-Initialisierung mit Feature-/Limit-Abfrage, Fehlermeldung ohne WebGPU und Device-Lost-Behandlung implementieren.
5. Ping-Pong-Texturen bzw. Storage-Buffer und den expliziten Diffusionskernel anlegen; Anfangsbedingung (heißer Fleck) setzen.
6. Render-Pass mit Farbskala (z. B. inferno) für das Feld bauen.
7. Teilschrittraten messen (mehrere Gittergrößen, mehrere Schritte pro Frame) und dokumentieren.
8. Testinfrastruktur für GPU-Code einrichten (Headless-Browser mit WebGPU bzw. Software-Adapter) und dokumentieren.

## Tests

Alle Tests dieses Tasks werden permanent in `tests/` im Hauptverzeichnis des Projekts abgelegt (siehe `AGENTS.md`).

- Token-Werte im Code entsprechen `docs/design.md` (dunkel und hell).
- i18n: Jeder Schlüssel existiert in DE und EN; Zahlenformat DE nutzt Komma.
- WebGPU-Erkennung liefert ohne `navigator.gpu` den definierten Fallback-Zustand (Test mit gemocktem Navigator).
- Diffusionskernel: Summe des Feldes bleibt bei adiabaten Rändern bis auf f32-Rundung erhalten (GPU-Test, relative Abweichung < 1e-5 nach 1000 Schritten).
- Ein heißer Punkt wird symmetrisch verteilt (keine Richtungsasymmetrie wie bei Energy2D): Feld ist nach N Schritten spiegelsymmetrisch bis auf 1e-6 relativ.

## Akzeptanzkriterien

Der Task gilt erst als fertig, wenn alle Punkte erfüllt und durch Tests oder einen konkreten Befehl belegt sind:

- App startet mit `npm run dev` (bzw. Befehl aus `docs/`) und zeigt das animierte Feld in beiden Themes.
- Ohne WebGPU erscheint eine verständliche Meldung (DE/EN) statt eines Absturzes.
- Gemessene Teilschrittraten für 256², 512², 1024² auf der Entwicklungsmaschine stehen in `docs/` und in der README.
- Alle Tests in `tests/` laufen grün, inklusive mindestens eines echten GPU-Tests.
- Abgleich mit dem abgenommenen Entwurf: Die betroffenen Oberflächenteile wurden im Browser gegen das Design-Artefakt geprüft (Screenshot), Abweichungen sind keine oder im Artefakt nachgezogen und abgenommen.

## Offene Fragen / Annahmen

- ~~Offen: UI-Framework~~ → bei der Projekt-Initialisierung entschieden: Svelte 5 (Runes), siehe `docs/architecture.md`.
- Annahme bestätigt: Felder als Storage-Buffer statt Texturen; Begründung in `Roadmap/README.md` und `docs/architecture.md` ("GPU-Datenlayout").

## Notizen zu diesem Task

Taskspezifische Informationen während der Arbeit hier festhalten. Taskübergreifendes gehört in `Roadmap/README.md`.

- **Entscheidungen per Delegation** (Nutzer: „Du darfst die Entscheidungen etc. selber treffen.“): alle unten genannten Entscheidungen hat der Agent getroffen; Durchsicht durch den Nutzer steht aus.
- **WebGPU im Test-Browser:** Erst geprüft, ob die Playwright-Headless-Shell einen Adapter liefert. Mit den ursprünglichen Flags (`--enable-features=Vulkan`) nur SwiftShader; `--use-angle=d3d11` liefert die echte RTX 4080 Laptop GPU, aber `requestDevice` scheitert am fehlenden `dxcompiler.dll` → `--disable-dawn-features=use_dxc` (FXC). Software-Modus braucht zusätzlich `--use-angle=swiftshader`, sonst Geräteverlust beim ersten Canvas-Frame. Der volle Chromium-Kanal startete in der Agenten-Umgebung nicht (`spawn UNKNOWN`). Details: `docs/testing.md`.
- **Platzhalter-Kernel:** Flussform `c + α·(((w−c)+(e−c)) + ((s−c)+(n−c)))` mit geklemmten Nachbarindizes (Nullfluss). Die paarweise, kommutative Summation macht gespiegelte Zellen bitgleich → Symmetrietest besteht exakt (nicht nur bis 1e-6). α = 0,2 in der App, Test der Erhaltung mit α = 0,25.
- **Zeitanzeige:** Der Platzhalter hat keine physikalische Zeit (nur α); die Kopfleiste zeigt deshalb die Zahl der Teilschritte statt `hh:mm:ss`, Δt in der Statusleiste ist „–“. Task_05/07 ersetzt das durch die simulierte Zeit.
- **Szene:** heißer Fleck (Radius n/8, +50 K über T_ref = 20 °C) in adiabatem Quadrat n × n; Legende fest 20–70 °C. Canvas hat n × n Pixel und wird per CSS skaliert (`image-rendering: pixelated`).
- **Bedienelemente ohne Funktion** (Menüs, Rückgängig, Werkzeuge, Modus, Stationär lösen, Ansicht-Schalter, Einstellungen) sind sichtbar, aber `disabled` – Hülle nach Entwurf. Funktional: Start/Pause, Einzelschritt, Reset, Theme, Sprache, Inspector-Tab „Szene“ mit Auflösung (256²/512²/1024²) und Teilschritten je Bild (1–5000).
- **Abgleich mit dem Entwurf** (Screenshots 1440 × 900, dunkel/hell, DE/EN, ohne WebGPU, gegen `docs/design/haupt-editor.html` Ansicht „Desktop leer“): Grid-Areas, Maße, Kopfleiste, Werkzeugleiste, Inspector-Tabs, unteres Panel und Statusleiste stimmen. Abweichungen, bewusst und vorläufig, kein Design-Nachtrag nötig: (1) Auflösung/Teilschritte als native `<select class="select">` statt Dropdown-Button mit `.menu` (Task_07 stellt auf die Design-Komponente um); (2) Zeitanzeige = Schrittzahl (s. o.); (3) Inspector-Szene zeigt nur Auflösung und Teilschritte statt Größe/Ränder/Physik; (4) nur das Desktop-Layout, keine Breakpoints `compact`/Tablet (Task_07); (5) der Platzhalter-Szenenhinweis „Zeichne den ersten Körper“ entfällt, weil die Szene nicht leer ist. Der Hinweis „WebGPU ist nicht verfügbar“ nutzt die Hinweis-Karte `.ed-hint` aus dem Entwurf.
- **Biome und Svelte:** Biome 2 erkennt Nutzung im Svelte-Markup nicht → Override in `biome.json`. Die Design-CSS-Dateien sind vom Formatter ausgenommen (er hatte Selektoren umgebrochen; der Token-Test vergleicht wörtlich).
- **Bug unterwegs (TDD):** `$effect(() => runtime?.setGridSize(gridSize))` verfolgte `gridSize` nicht, solange `runtime` beim ersten Lauf `null` war (Optional Chaining wertet das Argument nicht aus). Regressionstest „Auflösung im Inspector wechselt das Gitter“ in `tests/browser/ui/app.test.ts`.
- **Tests (permanent):** `tests/unit/ui/theme/tokens.test.ts` (135 Token-Vergleiche dunkel/hell/unabhängig/Touch), `tests/unit/ui/theme/theme.test.ts`, `tests/unit/ui/i18n/i18n.test.ts`, `tests/unit/sim/gpu/detect.test.ts` (gemockter Navigator), `tests/unit/sim/gpu/gpu-context.test.ts` (Geräteverlust gemockt), `tests/unit/sim/initial.test.ts`, `tests/unit/render/colormap.test.ts`; GPU: `tests/browser/sim/gpu/diffusion-field.test.ts` (f64-Referenz, Erhaltung < 1e-5 nach 1000 Schritten, Symmetrie < 1e-6, Ping-Pong), `tests/browser/sim/gpu/gpu-context.test.ts` (echter Geräteverlust per `device.destroy()` + Neuaufbau), `tests/browser/render/field-renderer.test.ts` (LUT-Abbildung, y-Richtung), `tests/browser/ui/app.test.ts` (Meldung ohne WebGPU DE/EN, Theme, Sprache, Grid, Start mit GPU, Auflösung), `tests/browser/sim/gpu/step-rate.bench.test.ts`. Stand: `npm test` 12 Dateien / 188 Tests grün (Hardware); `HEAT2D_WEBGPU=swiftshader npm run test:browser` 5 Dateien / 19 Tests grün.

## Abschluss-Checkliste

Reihenfolge und Details stehen in `AGENTS.md`, Abschnitt "Abschluss- und Archivierungs-Workflow".

- [x] Falls vorhanden: "Research vorab" abgeschlossen und verlinkt (kein Research-Abschnitt in diesem Task)
- [x] Alle Akzeptanzkriterien erfüllt, Tests liegen permanent in `tests/` und laufen grün
- [x] Abschnitt "Erkenntnisse für Folge-Agenten" unten ausgefüllt
- [x] Folge-Tasks und `Roadmap/README.md` geprüft und bei Bedarf angepasst
- [x] Datei ohne `RUN_` nach `Roadmap/Archiv/` verschoben

## Erkenntnisse für Folge-Agenten

Vor der Archivierung vom Agenten auszufüllen. Schreibe so, dass ein Agent, der diesen Task nie gesehen hat, davon bei späteren Tasks profitiert:

- **Umgesetzt (und Abweichungen vom Plan):** App-Gerüst (`index.html`, `src/main.ts`, `vite.config.ts`, `src/ui/App.svelte` + Komponenten) mit Editor-Hülle im Desktop-Grid des Entwurfs; zentrale Token-Datei `src/ui/theme/tokens.css` (wörtlich aus `docs/design.md`) plus Komponenten-/Layout-CSS aus `docs/design/haupt-editor.html`; Theme dunkel/hell mit Speicherung; i18n DE/EN mit Zahlen-/Einheitenformat; WebGPU-Erkennung und GPU-Kontext mit Geräteverlust-Neuaufbau; Ping-Pong-Feld mit explizitem 5-Punkt-Kernel (WGSL); Render-Pass mit Inferno-LUT; Schritte/s in der Statusleiste; Messung 256²/512²/1024². Abweichungen: nur Desktop-Layout (keine Tablet-Breakpoints), Zeitanzeige = Schrittzahl, native Selects im Inspector, Bedienelemente ohne Funktion deaktiviert (Liste in den Notizen).
- **Learnings & Stolpersteine:** (1) Headless-Shell + WebGPU unter Windows: `--use-angle=d3d11 --disable-dawn-features=use_dxc` für echte GPU, `--use-webgpu-adapter=swiftshader --use-angle=swiftshader` für Software (sonst Geräteverlust beim Canvas). `shader-f16` fehlt im Hardware-Testmodus (FXC statt DXC). (2) `navigator.gpu` nur im sicheren Kontext. (3) Pfade in Node-Skripten unter Git-Bash nie als `/c/...` übergeben (Node legt sonst `C:\c\...` an). (4) Biome 2 + Svelte: Override nötig; Biome-Formatter nicht auf die Design-CSS loslassen. (5) Svelte 5: Werte in `$effect` vor `obj?.f(x)` lesen. (6) Vitest zeigt `console.log` nur mit `--silent=false`. (7) Die Dispatch-Kosten (~2 µs) dominieren bei kleinen Gittern; 1000 Teilschritte je Übermittlung sind 4× schneller als 100 (256²).
- **Wichtige Entscheidungen und ihre Gründe:** Storage-Buffer statt Texturen, zeilenweise ohne Halo, `j = 0` unten (freie Indizierung, Reduktionen, mehrere Felder einheitlich). Ein Compute-Pass mit einem Dispatch je Teilschritt und zwei festen Bind-Gruppen (kein Readback, keine CPU-Arbeit je Schritt). Render-Pass liest den Storage-Buffer direkt. rAF-Schleife übermittelt erst nach `onSubmittedWorkDone` neu (keine Warteschlangen-Stauung, ehrliche Schritte/s). GPU-Kontext meldet Verlust/Neuaufbau per Callback; Abonnenten bauen ihre Ressourcen selbst neu (Simulationszustand geht dabei verloren → Reset auf Anfangsfeld). Kein UI-Store-Framework: Zustand in `App.svelte` mit Runes, `t`/`locale` als Props.
- **Auswirkungen auf Folge-Tasks:** Task_05 ersetzt `src/sim/gpu/diffusion-field.ts`/`diffusion.wgsl` durch den echten Löser und übernimmt Layout, Ping-Pong-Muster, `GpuContext`, `FieldRenderer` und `SimRuntime`; die Messwerte (README) sind die Basis für das Frame-Budget. Task_07 stellt Selects auf die Design-Dropdowns um, ergänzt Breakpoints (compact/Tablet), aktiviert Werkzeuge und ersetzt die Schrittzahl durch simulierte Zeit. Task_10 erweitert `COLORMAPS` (viridis, cividis, Wärmebild) und die feste Legende (20–70 °C) um automatische Grenzen. Task_12 hängt den CPU-Modus an die Zustände `unsupported`/`no-adapter`/`error` aus `detectWebGpu` (statt der Meldungskarte). Hinweise in Task_05, 07, 10, 12 ergänzt.
- **Hinweise zu Tests und Befehlen:** `npm test` (Hardware-GPU unter Windows), `HEAT2D_WEBGPU=swiftshader npm run test:browser` (Software), Messung: `npx vitest run --project browser tests/browser/sim/gpu/step-rate.bench.test.ts --silent=false`. GPU-Testhelfer in `tests/browser/helpers/gpu.ts`. Svelte-Komponenten im Browser-Test mit `mount`/`unmount` aus `svelte` testen, Navigator und Storage als Props injizieren (`nav`, `storage`, `initialLocale`, `autoplay`).
