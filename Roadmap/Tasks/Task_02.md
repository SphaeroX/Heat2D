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

<!-- ABNAHME-OFFEN: Nach der ausdrücklichen Zustimmung des Nutzers ausfüllen und diese Zeile löschen. -->

- **Abgenommen am:**
- **Artefakt (Link/Pfad, Stand):**
- **Zustimmung des Nutzers (wörtlich):**
- **Änderungen gegenüber dem ersten Entwurf:**

## Akzeptanzkriterien

- Desktop- und Tablet-Layout des Haupt-Editors liegen vor und verwenden ausschließlich Elemente des abgenommenen Design-Systems.
- Alle Bereiche aus "Gehört dazu" sind enthalten; leere und befüllte Szene sind gezeigt.
- Der Nutzer hat das Design ausdrücklich abgenommen; der Abschnitt "Abnahme" ist vollständig ausgefüllt.
- `Roadmap/README.md` (Abschnitt "Design-Referenz") und `docs/design.md` enthalten den abgenommenen Stand.

## Offene Fragen / Annahmen

- Annahme: Sensorgraph sitzt im unteren oder rechten Panel; endgültig im Entwurf mit dem Nutzer klären.

## Notizen zu diesem Task

Taskspezifische Informationen während der Arbeit hier festhalten. Taskübergreifendes gehört in `Roadmap/README.md`.

## Abschluss-Checkliste

Reihenfolge und Details stehen in `AGENTS.md`, Abschnitte "Design-Abnahme" und "Abschluss- und Archivierungs-Workflow".

- [ ] Design vom Nutzer ausdrücklich abgenommen, Abschnitt "Abnahme" ausgefüllt
- [ ] `Roadmap/README.md` (Design-Referenz) und `docs/design.md` aktualisiert
- [ ] Abschnitt "Erkenntnisse für Folge-Agenten" unten ausgefüllt
- [ ] Folge-Tasks geprüft: UI-Tasks verweisen auf das abgenommene Design
- [ ] Datei ohne `RUN_` nach `Roadmap/Archiv/` verschoben

## Erkenntnisse für Folge-Agenten

<!-- ERKENNTNISSE-OFFEN: Vor der Archivierung ausfüllen und diese Zeile löschen. -->

Vor der Archivierung vom Agenten auszufüllen. Schreibe so, dass ein Agent, der diesen Task nie gesehen hat, davon bei späteren Tasks profitiert:

- **Umgesetzt (und Abweichungen vom Plan):**
- **Wichtige Design-Entscheidungen und ihre Gründe:**
- **Was der Nutzer ausdrücklich wollte oder abgelehnt hat:**
- **Auswirkungen auf Folge-Tasks (Tokens, Komponenten, Screens):**
