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

- Offen: UI-Framework (z. B. React, Svelte, Solid) – sollte bei der Projekt-Initialisierung entschieden sein; sonst hier mit dem Nutzer klären.
- Annahme: Felder als Storage-Buffer statt Texturen; die Entscheidung mit Begründung in der README festhalten.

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
