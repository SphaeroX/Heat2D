# Task_02: Haupt-Editor entwerfen (Abnahme)

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt, insbesondere den Abschnitt "Design-Abnahme".
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_02.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendetwas erstellt** wird.

**Typ: Design-Abnahme** – Dieser Task schreibt keinen Anwendungscode. Er ist erst fertig, wenn der Nutzer das Design ausdrücklich abgenommen hat.

## Ziel

Der Haupt-Editor – der zentrale Screen von Heat2D – ist auf Basis des abgenommenen Design-Systems als Claude-Design-Artefakt entworfen und vom Nutzer abgenommen. Er legt fest, wo Simulationsfeld, Werkzeuge, Eigenschaften, Zeitsteuerung, Sensoren/Graphen und Statusanzeigen sitzen – auf Desktop und Tablet.

## Kontext & Abhängigkeiten

- **Voraussetzung:** Task_01 archiviert (Design-System abgenommen; siehe `Roadmap/README.md`, Abschnitt "Design-Referenz", und `docs/design.md`).
- **Vorgaben aus dem Interview:**
  - Kern-Screen ist ausschließlich der **Haupt-Editor**; weitere Ansichten (Materialbibliothek, Einstellungen, Galerie) entstehen später als Erweiterungen des Artefakts vor dem jeweiligen Task.
  - Profi-Werkzeug, dunkel/hell, Touch, Deutsch/Englisch (siehe Task_01).
  - Leitidee aus dem Bericht: „Die Simulation läuft immer" – Editieren bei laufender Simulation; zusätzlich ein Knopf „stationär lösen".
  - Sichtbar sein müssen: Energiebilanz, Genauigkeitsampel (Modus „Interaktiv"/„Genau"), Regime-Anzeige (für Konvektion, später), simulierte Zeit und Zeitraffer, GPU/CPU-Modus.

## Umfang

**Gehört dazu:**

- Layout Desktop (z. B. 1440×900) und Tablet quer/hoch (z. B. 1180×820 / 820×1180), jeweils dunkel und hell (mindestens ein Theme vollständig, das andere an einer Ansicht gezeigt).
- Werkzeugleiste: Auswahl, Rechteck, Ellipse, Polygon, Sensor setzen, Hand/Zoom.
- Eigenschaften-Panel (Inspector) für ein ausgewähltes Teil: Material, Wärmequelle/feste Temperatur, Geometrie mit Einheiten.
- Zeitsteuerung: Play/Pause, Schritt, Reset auf t=0, simulierte Zeit, Zeitraffer, Knopf „stationär lösen", Modus Interaktiv/Genau.
- Sensor- und Graphbereich mit Live-Graph, Energiebilanzanzeige, Statusleiste (Auflösung, Schritte/s, GPU/CPU).
- Ansicht-Optionen: Farbskala wählen, Isothermen, Wärmestrompfeile, Stromlinien ein/aus.
- Leere Ausgangsszene (ruhiger Startzustand) und Szene mit Inhalt.

**Gehört nicht dazu:**

- Anwendungscode jeder Art, auch keine Theme- oder Token-Datei im Code (das übernimmt der erste Code-Task).
- Materialbibliothek-Dialog, Einstellungen, Galerie, Skriptkonsole (werden vor ihren Tasks ergänzt).

## Umsetzungsschritte

1. Das Design als Claude-Design-Artefakt anlegen: Artifact-Tool mit `action: "quickstart"` aufrufen (`intent: "design"`) und den dort genannten Typ verwenden; das abgenommene Design-System aus Task_01 als Grundlage wählen. Ohne Artifact-Tool eine eigenständige HTML-Datei unter `docs/design/` anlegen.
2. Desktop-Layout mit allen Bereichen aus "Gehört dazu" entwerfen.
3. Tablet-Layouts (quer und hoch) mit eingeklappten Panels entwerfen; Touch-Gesten (Pinch-Zoom, Zwei-Finger-Pan) notieren.
4. Zustände zeigen: leere Szene, ausgewähltes Teil, laufende Simulation mit Graph, Warnzustand der Genauigkeitsampel.
5. Deutsche und englische Beschriftung an mindestens einer Ansicht prüfen.
- Dem Nutzer den Link nennen, die wichtigsten Entscheidungen kurz erklären und ausdrücklich um Abnahme oder Änderungswünsche bitten.
- Änderungswünsche am selben Artefakt umsetzen und erneut vorlegen, bis der Nutzer ausdrücklich zustimmt.
- Abnahme unten im Abschnitt "Abnahme" dokumentieren, Link und Stand in `Roadmap/README.md` unter "Design-Referenz" eintragen, die abgenommenen Werte in `docs/design.md` festhalten.

## Abnahme

Ersetzt bei diesem Task die automatisierten Tests. Erst ausfüllen, wenn der Nutzer ausdrücklich zugestimmt hat; der Agent erklärt das Design nie selbst für abgenommen.

- **Abgenommen am:** 2026-12-02 – Abnahme per Delegation; finale Sichtprüfung durch den Nutzer steht aus.
- **Artefakt (Link/Pfad, Stand):** `docs/design/haupt-editor.html`, Stand 2026-12-02 (sechs Ansichten, Umschalter Einpassen/100 %), aufgebaut auf `docs/design/design-system.html`. Maße und Breakpoints: `docs/design.md`, Abschnitt "Haupt-Editor".
- **Zustimmung des Nutzers (wörtlich):** „Ja, Setup so anlegen und dann das Projekt selbstständig komplett programmieren, alle Roadmap-Tasks abarbeiten, bis alles komplett fertig ist. Ich schaue mir dann am Ende alles an. Du darfst die Entscheidungen etc. selber treffen.“ (im Chat, 2026-12-02). Design-Entscheidungen ausdrücklich an den Agenten delegiert. **Abnahme per Delegation; finale Sichtprüfung durch den Nutzer steht aus** – nach seiner Durchsicht kann sich das Layout noch ändern.
- **Änderungen gegenüber dem ersten Entwurf:** Keine Nutzer-Iteration (Delegation). Interne Korrekturen nach Sichtprüfung im Browser: Legendenbereich der leeren Szene von 10–60 °C auf 15–65 °C (20 °C wirkte als gesättigtes Violett unruhig), Icons im Desktop-Segmented „Thermisch“ entfernt (Umbruch bei 300 px), Sensor-Chip am rechten Feldrand gespiegelt (neue Variante `.sensor--flip`).

## Akzeptanzkriterien

- Desktop- und Tablet-Layout des Haupt-Editors liegen vor und verwenden ausschließlich Elemente des abgenommenen Design-Systems.
- Alle Bereiche aus "Gehört dazu" sind enthalten; leere und befüllte Szene sind gezeigt.
- Der Nutzer hat das Design ausdrücklich abgenommen; der Abschnitt "Abnahme" ist vollständig ausgefüllt.
- `Roadmap/README.md` (Abschnitt "Design-Referenz") und `docs/design.md` enthalten den abgenommenen Stand.

## Offene Fragen / Annahmen

- Annahme: Sensorgraph sitzt im unteren oder rechten Panel; endgültig im Entwurf mit dem Nutzer klären. → Entschieden (Delegation): unteres Panel, siehe Notizen.

## Notizen zu diesem Task

Taskspezifische Informationen während der Arbeit hier festhalten. Taskübergreifendes gehört in `Roadmap/README.md`.

- Wie in Task_01 als eigenständige HTML-Datei unter `docs/design/` statt Claude-Artefakt (Auftrag). Token- und Komponenten-CSS ist 1:1 derselbe Block wie in `design-system.html`; dazu kommt nur der Block `Editor-Layout` (`.ed-*`).
- Die Ansichten werden per JavaScript aus Bausteinen (Kopfleiste, Werkzeuge, Inspector, unteres Panel) und einem i18n-Wörterbuch DE/EN zusammengesetzt; das Temperaturfeld ist eine analytische Attrappe (Gauß-Glocken + Wand), gezeichnet mit der Inferno-LUT, inkl. Isothermen (5 K) und Wärmestrompfeilen.
- Zur Sensorgraph-Frage (offene Annahme): Graph sitzt auf Desktop im unteren Panel (unter dem Feld), weil das Feld 2:1 breit ist und der Platz unten sonst leer bliebe; rechts ist der Inspector.

## Abschluss-Checkliste

Reihenfolge und Details stehen in `AGENTS.md`, Abschnitte "Design-Abnahme" und "Abschluss- und Archivierungs-Workflow".

- [x] Design vom Nutzer ausdrücklich abgenommen, Abschnitt "Abnahme" ausgefüllt
- [x] `Roadmap/README.md` (Design-Referenz) und `docs/design.md` aktualisiert
- [x] Abschnitt "Erkenntnisse für Folge-Agenten" unten ausgefüllt
- [x] Folge-Tasks geprüft: UI-Tasks verweisen auf das abgenommene Design
- [ ] Datei ohne `RUN_` nach `Roadmap/Archiv/` verschoben

## Erkenntnisse für Folge-Agenten

Vor der Archivierung vom Agenten auszufüllen. Schreibe so, dass ein Agent, der diesen Task nie gesehen hat, davon bei späteren Tasks profitiert:

- **Umgesetzt (und Abweichungen vom Plan):** `docs/design/haupt-editor.html` mit Desktop befüllt (dunkel, Teil ausgewählt, Simulation läuft, Graph), Desktop leer (ruhiger Start), Desktop befüllt hell, Desktop Englisch mit Warnzustand, Tablet quer (Panels als Rail, Ansicht-Popover offen) und Tablet hoch (Bottom-Sheet-Inspector, Dock). Bereichs-/Maßtabelle auf der Seite und in `docs/design.md`. Abweichung: HTML-Datei statt Claude-Artefakt; Abnahme per Delegation.
- **Wichtige Design-Entscheidungen und ihre Gründe:** (1) Zeitsteuerung, „Stationär lösen“, Modus und Genauigkeitsampel stehen in der Kopfleiste und sind immer sichtbar – sie gehören zur Leitidee „die Simulation läuft immer“ und zur Plausibilitätsanzeige. (2) Werkzeuge links, Inspector rechts, Messwerte unten: bekanntes Profi-Muster (Figma/Blender), Feld bekommt die größte zusammenhängende Fläche. (3) Ansicht-Optionen als schmale Leiste direkt über dem Feld, weil sie das Feld betreffen. (4) Energiebilanz als eigene Spalte neben dem Graphen, Bilanzfehler zusätzlich als Badge – Genauigkeit ist ein Kernversprechen. (5) Tablet: Panels klappen zu Rail bzw. Bottom-Sheet, Werkzeuge im Hochformat unten (Daumenzone). (6) Leere Szene zeigt eine einzige Hinweis-Karte und Leerzustände statt Nullwerten.
- **Was der Nutzer ausdrücklich wollte oder abgelehnt hat:** Vorgaben aus dem Interview (Haupt-Editor als einziger Kern-Screen, Energiebilanz, Ampel mit Interaktiv/Genau, Regime-Anzeige, Zeit und Zeitraffer, GPU/CPU-Modus, Touch, DE/EN) sind alle umgesetzt. Entscheidungen am 2026-12-02 delegiert; er sieht sich alles am Ende an.
- **Auswirkungen auf Folge-Tasks (Tokens, Komponenten, Screens):** Task_03 baut die leere Editor-Hülle nach den Grid-Areas und Maßen in `docs/design.md` (Hinweis im Task ergänzt). Task_07 (Editor live) nutzt Werkzeugleiste, Auswahl-Box, Inspector-Inhalte und Gesten. Task_09 füllt Sensorliste, Graph, Energiebilanz und Ampel; Task_10 die Ansicht-Leiste und Legende; Task_12 zeigt im Status-Badge „CPU“ statt „GPU (WebGPU)“; Task_15 aktiviert den Schalter Stromlinien und den Zeitraffer; Task_14 füllt das Regime-Badge (Ra, laminar). Materialbibliothek-Dialog (Task_08), Skriptkonsole (Task_18), Teilen/Export (Task_20) und Galerie (Task_21) vor ihrem Task als neue Ansicht in `docs/design/` ergänzen.
