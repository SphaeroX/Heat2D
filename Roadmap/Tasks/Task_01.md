# Task_01: Design-System festlegen (Abnahme)

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt, insbesondere den Abschnitt "Design-Abnahme".
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_01.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendetwas erstellt** wird.

**Typ: Design-Abnahme** – Dieser Task schreibt keinen Anwendungscode. Er ist erst fertig, wenn der Nutzer das Design ausdrücklich abgenommen hat.

## Ziel

Ein verbindliches Design-System für Heat2D liegt als Claude-Design-Artefakt vor und ist vom Nutzer abgenommen. Es trägt ein dichtes Profi-Werkzeug (Simulationsfeld im Mittelpunkt, Panels drumherum) in dunklem und hellem Theme, ist per Touch bedienbar und enthält die simulationsspezifischen Elemente (Farbskalen-Legenden mit Einheiten, Sensor-Marker, Genauigkeitsanzeige), damit alle späteren UI-Tasks ein einheitliches Erscheinungsbild umsetzen.

## Kontext & Abhängigkeiten

- **Voraussetzung:** Keine (erster Task).
- **Vorgaben aus dem Interview:**
  - Anmutung: **Profi-Werkzeug, dunkel** als Leitbild (Referenzen in Richtung Figma, Blender, VS Code): dichte, ruhige Panels, das Simulationsfeld ist der Star, UI-Chrome tritt zurück.
  - Themes: **dunkel und hell**, beide vollwertig.
  - Plattformen: Desktop-Browser, Windows-Desktop (Tauri) und **Tablet/Touch** (Mindestgröße für Touch-Ziele, Stift- und Fingerbedienung mitdenken).
  - Sprachen: **Deutsch und Englisch** – Komponenten müssen längere deutsche Beschriftungen vertragen.
  - Lernforschung (PhET, siehe Bericht): ruhiger Startzustand, wenig Text, direkte Manipulation im Feld; jedes visuelle Detail wird als physikalisch bedeutsam gelesen – keine dekorativen Effekte über dem Simulationsfeld.
  - Feldfarbskalen müssen wahrnehmungslinear sein (z. B. inferno/viridis/cividis, optional „Wärmebild"-Look); farbfehlsichtige Nutzer berücksichtigen (cividis-Option).
  - Keine Markenvorgaben vorhanden; Name „Heat2D" (Arbeitstitel).

## Umfang

**Gehört dazu:**

- Farbtokens (UI, Zustände, Semantik wie Warnung/Fehler/OK für die Genauigkeitsampel) für dunkles und helles Theme, WCAG-AA-Kontraste.
- Typografie (UI-Schrift, Mono-/Tabellenziffern für Messwerte), Abstände, Radien, Schatten/Ebenen, Icon-Stil.
- Grundkomponenten mit Zuständen (hover, focus, active, disabled, Fehler): Buttons, Icon-Buttons, Werkzeugleiste, Eingabefelder mit Einheit, Zahlen-Slider, Dropdown, Tabs, Panels/Inspector-Abschnitte, Listen, Dialog, Toast, Tooltip.
- Simulationsspezifische Elemente: Farbskalen-Legende mit Einheit und Min/Max, Sensor-Marker im Feld, Ampel/Badge für Genauigkeit und Regime, Zeitsteuerung (Play/Pause/Schritt/Reset, simulierte Zeit, Zeitraffer), Mini-Graph-Stil.
- Touch-Regeln (Mindestgröße der Ziele, Abstände) und Tastatur-Fokusdarstellung.

**Gehört nicht dazu:**

- Anwendungscode jeder Art, auch keine Theme- oder Token-Datei im Code (das übernimmt der erste Code-Task).
- Komplette Screens (Task_02).

## Umsetzungsschritte

1. Das Design als Claude-Design-Artefakt anlegen: Artifact-Tool mit `action: "quickstart"` aufrufen (`intent: "other"`) und den dort genannten Typ verwenden. Ohne Artifact-Tool eine eigenständige HTML-Datei unter `docs/design/` anlegen.
2. Farbpaletten für dunkles und helles Theme festlegen und Kontraste prüfen.
3. Typografie, Abstände, Radien, Ebenen und Icon-Stil festlegen.
4. Grundkomponenten mit allen Zuständen in beiden Themes darstellen.
5. Simulationsspezifische Elemente (Legende, Sensor-Marker, Ampel, Zeitsteuerung) entwerfen, inklusive Beispiel einer Feldfarbskala neben UI-Farben, um Kollisionen zu vermeiden.
6. Touch- und Fokusregeln dokumentieren und an einem Beispiel zeigen.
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

- Alle Tokens existieren für dunkles und helles Theme; Text- und Bedienelement-Kontraste erfüllen WCAG AA.
- Jede Grundkomponente ist mit allen Zuständen sichtbar; Touch-Mindestgröße ist als Wert festgelegt.
- Farbskalen-Legende, Sensor-Marker, Genauigkeitsampel und Zeitsteuerung sind enthalten.
- Der Nutzer hat das Design ausdrücklich abgenommen; der Abschnitt "Abnahme" ist vollständig ausgefüllt.
- `Roadmap/README.md` (Abschnitt "Design-Referenz") und `docs/design.md` enthalten den abgenommenen Stand.

## Offene Fragen / Annahmen

- Annahme: Dunkles Theme ist Standard beim ersten Start; mit dem Nutzer bestätigen.
- Offen: Logo/Wortmarke – nicht Teil dieses Tasks, falls der Nutzer eins möchte, separat klären.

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
